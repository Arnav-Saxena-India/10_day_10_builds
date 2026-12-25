// Load test: 5,000 buyers race for 100 seats at the same moment.
// Run with the server already running:  bun loadtest/run.ts

import { SQL } from "bun";
import jwt from "jsonwebtoken";

const API = "http://localhost:3000";
const BUYERS = 5000;
const SEATS = 100;

const sql = new SQL(process.env.DATABASE_URL!);

// 1. Reset: empty every table, then put back 100 free seats
await sql`TRUNCATE orders, seats, users RESTART IDENTITY CASCADE`;
await sql`INSERT INTO seats (status) SELECT 'available'::seat_status FROM generate_series(1, ${SEATS})`;

// 2. Create 5,000 users in one statement. Hash once: the test is about seats, not passwords.
const hash = await Bun.password.hash("password123");
const users = await sql`
  INSERT INTO users (email, password_hash)
  SELECT 'user' || i || '@test.com', ${hash} FROM generate_series(1, ${BUYERS}) AS i
  RETURNING id
`;

// 3. Make a token per user directly, signed with the server's secret (skips 5,000 slow signins)
const tokens: string[] = users.map((u: { id: number }) =>
  jwt.sign({ sub: String(u.id) }, process.env.JWT_SECRET!, { expiresIn: "1h" }),
);

// One buyer: hold a seat, and if they got one, check out straight away
async function buyer(token: string): Promise<string> {
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  try {
    const hold = await fetch(`${API}/seats/hold`, { method: "POST", headers });
    if (hold.status !== 200) return `hold ${hold.status}`;
    const { seatId } = (await hold.json()) as { seatId: number };

    const pay = await fetch(`${API}/seats/checkout`, {
      method: "POST",
      headers,
      body: JSON.stringify({ seatId }),
    });
    return pay.status === 201 ? "bought" : `checkout ${pay.status}`;
  } catch {
    return "network error";
  }
}

// 4. Fire all 5,000 at once
console.log(`Firing ${BUYERS} buyers at ${SEATS} seats...`);
const start = performance.now();
const outcomes = await Promise.all(tokens.map(buyer));
const seconds = ((performance.now() - start) / 1000).toFixed(1);

// 5. Count what happened to each buyer
const counts: Record<string, number> = {};
for (const o of outcomes) counts[o] = (counts[o] ?? 0) + 1;
console.log(`Done in ${seconds}s`, counts);

// 6. Verify in the database: the pass condition
const [orders] = await sql`SELECT count(*)::int AS n FROM orders`;
const dupes = await sql`SELECT seat_id FROM orders GROUP BY seat_id HAVING count(*) > 1`;
const [sold] = await sql`SELECT count(*)::int AS n FROM seats WHERE status = 'sold'`;

console.log(`orders: ${orders.n} (want ${SEATS})`);
console.log(`seats sold: ${sold.n} (want ${SEATS})`);
console.log(`seats sold twice: ${dupes.length} (want 0)`);

const pass = orders.n === SEATS && sold.n === SEATS && dupes.length === 0;
console.log(pass ? "PASS " : "FAIL ");

await sql.close();
process.exit(pass ? 0 : 1);
