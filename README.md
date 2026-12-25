# Day 1 revision: sell 100 seats to 5,000 people at once

What I built: a concert booking backend (Bun + Express + Postgres in Docker) with signup, signin (JWT), seat holds that expire after 5 minutes, and checkout. A load test fires 5,000 buyers at 100 seats. Result: exactly 100 sold, no seat sold twice, in 3 runs out of 3.

How to use this file: read section 1 to remember where I went wrong, then cover the answers in section 3 and test myself. Before an interview, redo section 5 from an empty file.

---

## 1. Where I struggled (and the fix)

### Setup and environment
| What happened | Why | Remember |
|---|---|---|
| Docker install failed: "Virtual Machine Platform" missing, then WSL "corrupted" | Windows features were off or broken | Enable features with `dism` as admin, restart, install the WSL `.msi` |
| Typed `docker exec ...` inside the `booking=#` prompt | That prompt is psql (SQL), not PowerShell | `\r` clears, `\q` quits psql. Shell commands go in the shell |
| `password authentication failed` even with the right password | A **Windows-installed Postgres** owned port 5432, so my app was talking to the wrong server | `netstat -ano \| findstr :5432` then `tasklist /FI "PID eq <pid>"`. Moved Docker to **5433** |
| `failed to connect to the docker API` | Docker Desktop wasn't running | Open Docker Desktop first, then `docker start pg` |
| `No such container: pg` | The container was gone | Recreate with `docker run`, the volume keeps data |
| `Cannot POST /seats/hold` after adding the router | 1) router not mounted in `index.ts`, 2) an **old server** was still running | Check all terminals, one server only, always `--watch` |
| Reviewer saw an empty file | I hadn't saved | Ctrl+S, or turn on File → Auto Save |
| `.env` changes didn't apply | `.env` is read once at startup | Restart the server after editing `.env` |

### SQL and schema
| My mistake | Correct |
|---|---|
| `status ENUM('available',...)` inline | That's MySQL. Postgres: `CREATE TYPE seat_status AS ENUM (...)` first |
| `user_id SERIAL NOT NULL` | `SERIAL` creates a new counter. A reference is `INT REFERENCES users(id)`, nullable because free seats have no owner |
| `REFRENCES` | `REFERENCES` (typos in SQL fail at run time) |
| `DEFAULT now()+5` | Interval needs a type: `now() + interval '5 minutes'`, and it's set by the hold query, not a default |
| `INSERT ... SELECT 'available' FROM generate_series(...)` | Text doesn't auto-convert to an enum there: `'available'::seat_status` |
| Re-running `schema.sql` failed | Start it with `DROP TABLE IF EXISTS ...; DROP TYPE IF EXISTS ...;` |
| `WHERE email=email` | Compares the column to itself, so it matches **every row**. Must be `WHERE email = ${email}` |
| `RETURNING` on a `SELECT` | `RETURNING` is only for `INSERT` / `UPDATE` / `DELETE` |
| `status = available` (no quotes) | Text values need quotes: `'held'`. Without them Postgres reads a column name |
| `INSERT INTO orders (${seatId}, ${userId})` | `INSERT INTO orders (seat_id, user_id) VALUES (${seatId}, ${userId})` |
| Column `password` in the insert | Column names must match the schema exactly: `password_hash` |

### TypeScript and JavaScript
| My mistake | Why it's wrong | Fix |
|---|---|---|
| `import {"schema.sql"} from "/"` | You never import `.sql` files. You run them once by hand | `import { sql } from "../db/pool"` |
| `import { request, response }` | Lowercase are runtime objects | `import type { Request, Response } from "express"` |
| `import { password } from "bun"` | Clashes with the user's `password` variable (shadowing) | Use the global `Bun.password.hash(...)` |
| Auto-imported `utf16EncodeAsString from "typescript/ast"` | Pressed Tab on a suggestion | Read every import the editor adds |
| `app = express()` in a controller | That creates a whole new server | Exactly one `express()`, in `index.ts` |
| `let schema = ...` | Never reassigned | `const` by default |
| `$(email)` | Plain text, not a variable | `${email}` |
| `` `INSERT ...` `` with no `tx` in front | Just a string, never runs, no error | `` await tx`INSERT ...` `` |
| No `await` on `Bun.password.hash` | Stored a `Promise<string>`, not a string | `await` anything slow or outside the program (DB, network, hashing) |
| No `return` after `res.status(400)` | Code kept running and tried to send a second reply | `return res.status(...)...` |
| `result.data?.email` | The `?.` was hiding the missing `return` | Once you return on failure, TypeScript knows `data` exists |
| `if (!result)` | `safeParse` always returns an object | `if (!result.success)` |
| `rows[0]`, `rows[1]` as id and email | `rows` is a list of rows, each row is an object | `rows[0].id`, `rows[0].email` |
| `if (rows === null)` / `if (!rows)` | No match gives an empty array `[]`, which is truthy | `if (!rows[0])` |
| `error === "23505"` | `error` is an object | `error instanceof SQL.PostgresError && error.errno === "23505"` |
| `const seatId = result.data` | That's the whole object `{ seatId }` | `const { seatId } = result.data` |

### Express and HTTP
| My mistake | Correct |
|---|---|
| Route `"/auth/signup"` while mounting at `/auth` | Paths join: `/auth` + `/signup`. Router path is just `/signup` |
| Thought `signup` vs `signup()` didn't matter | Pass the **function reference**. `signup()` runs it once at startup |
| Didn't know why `express.json()` goes first | Middleware runs in order. After the routes, `req.body` would be `undefined` |
| `json({ error })` to the client | Leaks internals. Log on the server, send a short safe message |
| Replied from inside `sql.begin(...)` | That only returns from the inner function. Return a value, check it **after** the transaction |
| `sql` inside the transaction | Runs on another connection, outside the transaction. Use `tx` for everything inside |
| Nested `sql.begin` inside `sql.begin` | Starts a separate transaction. You're already in one |

### Status codes (got several wrong)
| Code | Meaning | Used for |
|---|---|---|
| 200 | OK | signin, hold |
| **201** | Created | signup, checkout (not 200) |
| 400 | Bad input | Zod failures (not 403) |
| **401** | Who are you? / wrong credentials | missing or bad token, wrong password (not 403) |
| 403 | I know you, but you're not allowed | not used in this project |
| **409** | Clashes with existing data | duplicate email, sold out, hold expired (not 401/403) |
| **500** | Server broke | unexpected errors (not 503, which means "temporarily overloaded") |

### Concepts I had backwards
- **Hashing is not encryption.** Encryption can be reversed with a key. Hashing is one-way. Passwords are hashed, never encrypted.
- **Hashing isn't about the POST being visible.** HTTPS protects the password in transit. Hashing protects it if the **database leaks**.
- **JWT has nothing to do with hashing.** JWT is a signed token that proves "I'm user 5" on later requests.
- **You can't hash-then-compare at signin.** The random salt makes every hash different. Look up the user **by email**, then `Bun.password.verify(typed, storedHash)`.
- **`verify` is slow and needs `await`.** It re-runs the full hash with the stored salt.
- **Same error for wrong email and wrong password** stops attackers learning which emails are registered (user enumeration). I first thought it was the other way round.
- **The user id always comes from `req.userId`** (the verified token), never from `req.body`, or anyone could act as anyone.
- **Zod checks shape, the database checks existence.** Zod can't know which seats exist.
- **"Whoever comes first wins" is not what naive code does.** With check-then-act, **both** buyers win.

### Git
- `push` rejected: GitHub had a README commit I didn't have. `git pull origin main --allow-unrelated-histories` brought it in and caused a **merge conflict** in `README.md`.
- I pushed again before resolving it, and got rejected again. Fix: edit out the `<<<<<<<` `=======` `>>>>>>>` markers, `git add README.md`, `git commit`, `git push`.
- Lesson: when the code already exists locally, create the GitHub repo **empty**.

---

## 2. Core learnings

### The race condition (the heart of the day)
Naive code looks, then grabs:
```
A: SELECT free seat → seat 7
B: SELECT free seat → seat 7      (A hasn't grabbed it yet)
A: UPDATE seat 7 → held by A
B: UPDATE seat 7 → held by B      (overwrites A — both were told "you hold seat 7")
```
Fix: look and grab in **one statement**, with a row lock:
```sql
UPDATE seats
SET status = 'held', user_id = ${userId}, hold_expires_at = now() + interval '5 minutes'
WHERE id = (
  SELECT id FROM seats
  WHERE status = 'available'
     OR (status = 'held' AND hold_expires_at < now())
  ORDER BY id
  LIMIT 1
  FOR UPDATE SKIP LOCKED
)
RETURNING id, hold_expires_at;
```
- `FOR UPDATE` locks the chosen row until the statement finishes.
- `SKIP LOCKED` makes other buyers skip locked rows instead of queueing behind them.
- No row returned means sold out, so reply 409.
- Expired holds count as free, so nothing has to "release" them.

### Checkout and transactions
Two writes must happen together (seat → `sold`, insert order), or not at all:
```ts
const sold = await sql.begin(async (tx) => {
  const rows = await tx`
    UPDATE seats SET status = 'sold'
    WHERE id = ${seatId} AND user_id = ${userId}
      AND status = 'held' AND hold_expires_at > now()
    RETURNING id`;
  if (!rows[0]) return null;
  await tx`INSERT INTO orders (seat_id, user_id) VALUES (${seatId}, ${userId})`;
  return rows[0];
});
if (!sold) return res.status(409).json({ message: "hold expired or not yours" });
```
Each `WHERE` condition stops a different case:
| Condition | Stops |
|---|---|
| `user_id = ${userId}` | buying someone else's hold |
| `status = 'held'` | buying an already-sold seat (double click) |
| `hold_expires_at > now()` | buying after your hold ran out |

### Defence in depth
1. Row locks stop double holds in the code.
2. `UNIQUE(seat_id)` on `orders` makes a double sale impossible at the database level, even if the code had a bug.
3. Same idea at signup: `UNIQUE(email)` catches two simultaneous signups. Catch Postgres error `23505` and reply 409.

### Auth flow
```
signin: check password → jwt.sign({ sub: "5" }, SECRET, { expiresIn: "1h" }) → { token }
later:  Authorization: Bearer <token>
        requireAuth: jwt.verify → req.userId = 5 → next()
        holdSeat reads req.userId
```
- A JWT is **signed, not encrypted**: anyone can read the payload, nobody can change it without the secret. Never put secrets in it.
- `Bearer` just means "whoever carries this token". A leaked token is as good as the user until it expires.
- Middleware is the guard at the door: check once, every route behind it is protected.

### HTTP request anatomy
- Request line (method + path), headers ("labels on the envelope"), body ("the letter").
- The token travels in a **header** because it's about the request (who's asking), not its data.

### Bun-specific gotchas
- `Bun.password.hash` uses argon2id with a salt by default. `Bun.password.verify` reads the salt from the hash.
- Bun's Postgres errors: the Postgres code (`23505`) is in **`errno`**. `code` is Bun's generic `ERR_POSTGRES_SERVER_ERROR`. Tutorials using the `pg` library check `error.code`, which won't work here.
- Express 5 automatically turns errors thrown in async handlers into a 500.
- Bun loads `.env` automatically.

### Load testing
- `Promise.all(tokens.map(buyer))` starts every buyer at once. A `for` loop with `await` runs one at a time and can never catch a race.
- The test skips the slow parts that aren't being tested: one password hash reused, tokens made directly with the same secret.
- First run had 61 network errors from a **cold start** (the connection backlog overflowed), but correctness held. Production answer: a queue or waiting room, rate limiting, more instances.

---

## 3. Interview questions (cover the answers and test yourself)

**Concurrency and databases**

<details><summary>1. What is a race condition? Give the seat example.</summary>
Two operations interleave so the result depends on timing. Two buyers both SELECT seat 7 as free before either UPDATEs it, so both are told they hold it.
</details>

<details><summary>2. What is check-then-act, and how do you fix it?</summary>
Reading state and acting on it in separate steps, leaving a gap. Fix: do both in one atomic statement (a conditional UPDATE), use row locks, or rely on a database constraint.
</details>

<details><summary>3. What do FOR UPDATE and SKIP LOCKED do? What happens without SKIP LOCKED?</summary>
FOR UPDATE locks the selected rows. SKIP LOCKED skips rows other transactions have locked. Without it, every buyer queues behind the same first row, so throughput collapses.
</details>

<details><summary>4. What is a transaction? What does ACID stand for?</summary>
A group of statements that commit together or roll back together. Atomicity, Consistency, Isolation, Durability. Checkout uses atomicity: seat sold and order inserted, or neither.
</details>

<details><summary>5. Why is UNIQUE(seat_id) on orders useful if the code already locks rows?</summary>
Defence in depth. If any code path has a bug, the database still refuses a second order for the same seat.
</details>

<details><summary>6. Two people sign up with the same email at the same millisecond. What happens?</summary>
UNIQUE(email) lets one INSERT succeed. The other fails with Postgres code 23505, which is caught and returned as 409. A SELECT-before-INSERT check is unnecessary and racy.
</details>

<details><summary>7. How do expired holds get released?</summary>
They don't need to be. The hold query treats "held with hold_expires_at in the past" as free, so the next buyer takes it over.
</details>

<details><summary>8. What does RETURNING do and why use it?</summary>
Returns the rows an INSERT/UPDATE/DELETE changed, so you get the new id or the claimed seat without a second query.
</details>

<details><summary>9. What is SQL injection and why are tagged templates (sql`...${x}`) safe?</summary>
Attacker input becomes part of the SQL text. Tagged templates send the SQL and the values separately (parameters), so a value can never change the query.
</details>

<details><summary>10. Your app has a pool of 10 connections and 5,000 requests arrive. What happens?</summary>
Requests wait in a queue for a free connection. Queries are milliseconds, so it drains fast. Raise the pool if waiting becomes the bottleneck.
</details>

**Auth and security**

<details><summary>11. Hashing vs encryption?</summary>
Encryption is reversible with a key. Hashing is one-way. Passwords are hashed: you only ever compare, never read them back.
</details>

<details><summary>12. Why use a slow hash (argon2/bcrypt) instead of SHA-256?</summary>
Slow hashes make guessing billions of passwords expensive after a leak. Fast hashes help the attacker.
</details>

<details><summary>13. What is a salt? How does verify work if every hash is different?</summary>
A random value mixed into each hash so identical passwords get different hashes. The salt is stored inside the hash string; verify re-hashes the typed password with that salt and compares.
</details>

<details><summary>14. Why give the same error for "no such email" and "wrong password"?</summary>
Different messages reveal which emails are registered (user enumeration).
</details>

<details><summary>15. Bonus: even with identical messages, how could timing leak which emails exist?</summary>
Unknown email returns fast (no verify), known email with wrong password is slow (~50 ms verify). Fix: run a dummy verify when the user isn't found.
</details>

<details><summary>16. What is a JWT made of? Is it encrypted?</summary>
Header.payload.signature, each base64url. Signed, not encrypted: anyone can read the payload, nobody can change it without the secret.
</details>

<details><summary>17. How does the server know a JWT wasn't tampered with?</summary>
It recomputes the signature from header + payload + its secret and compares. An edited payload no longer matches.
</details>

<details><summary>18. If JWT_SECRET leaks, what can an attacker do?</summary>
Forge valid tokens for any user id. Rotate the secret immediately (which logs everyone out).
</details>

<details><summary>19. How do you log someone out with JWTs?</summary>
You can't revoke a stateless token directly. Use short expiry plus refresh tokens, or a denylist (which adds a lookup). Sessions make logout easy but need server storage.
</details>

<details><summary>20. Sessions vs JWT?</summary>
Sessions: random id, server stores the mapping, easy revocation, needs a shared store. JWT: self-contained, no server storage, hard to revoke.
</details>

<details><summary>21. 401 vs 403?</summary>
401: not authenticated (who are you / bad credentials). 403: authenticated but not allowed.
</details>

<details><summary>22. Why must holdSeat take the user id from req.userId, never req.body?</summary>
The body is written by the client and can claim any id. req.userId comes from a token only the server can sign.
</details>

<details><summary>23. Why never send raw error objects to the client?</summary>
They leak internals (tables, constraints, queries). Log on the server, return a short safe message.
</details>

**Express and Node**

<details><summary>24. What is middleware? What does next() do? What if you forget it?</summary>
A function that runs before the route handler. next() passes the request on. Forget it (and don't reply) and the request hangs until timeout.
</details>

<details><summary>25. Why does the order of app.use matter?</summary>
Middleware runs in the order added. express.json() after the routes means req.body is undefined in the handlers.
</details>

<details><summary>26. Why return after res.status(...).json(...)?</summary>
Sending a reply doesn't stop the function. Without return, code continues and may try to send a second response ("headers already sent").
</details>

<details><summary>27. signup vs signup() when registering a route?</summary>
Pass the function reference so Express calls it per request. signup() runs it once at startup and passes its return value.
</details>

<details><summary>28. What does await do? What do you get without it?</summary>
Waits for a Promise to resolve. Without it you get the Promise object itself, e.g. Promise&lt;string&gt; instead of the hash.
</details>

<details><summary>29. parse vs safeParse in Zod?</summary>
parse throws on invalid data. safeParse returns { success, data | error } so you can reply 400 yourself.
</details>

<details><summary>30. A request has no body (hold) vs a body (checkout). When do you validate?</summary>
Whenever the client sends input. Hold has none (the token is checked by middleware). Checkout's seatId must be validated.
</details>

**System design follow-ups**

<details><summary>31. How would this scale to a million buyers?</summary>
Put a queue or virtual waiting room in front, rate limit, run multiple app instances behind a load balancer, tune the DB pool, and consider Redis for fast seat holds with Postgres as the source of truth.
</details>

<details><summary>32. Why were there network errors only on the first load-test run?</summary>
Cold start: the server and DB pool weren't warm, and the connection backlog overflowed during the burst. Correctness still held.
</details>

<details><summary>33. Why does the load test use Promise.all and not a for loop with await?</summary>
A loop sends one request at a time, so nothing races. Promise.all puts thousands in flight at once, which is what exposes race conditions.
</details>

---

## 4. Commands cheat sheet

**Daily start**
```powershell
# open Docker Desktop first
docker start pg
bun --watch src/index.ts
```

**Postgres in Docker**
```powershell
docker run -d --name pg -e POSTGRES_PASSWORD=pass -e POSTGRES_DB=booking -p 5433:5432 -v pgdata:/var/lib/postgresql/data postgres:16
docker exec -it pg psql -U postgres -d booking          # SQL prompt (\dt tables, \q quit)
Get-Content src/db/schema.sql | docker exec -i pg psql -U postgres -d booking
docker exec -it pg psql -U postgres -c "ALTER USER postgres PASSWORD 'pass';"
docker ps / docker stop pg / docker rm pg
```

**Who's using a port**
```powershell
netstat -ano | findstr :5432
tasklist /FI "PID eq <pid>"
taskkill /PID <pid> /F
```

**Load test**
```powershell
bun loadtest/run.ts
```

**Git**
```
git status / git add . / git commit -m "..." / git push
git log --oneline / git diff
git pull origin main --allow-unrelated-histories
git merge --abort
```

---

## 5. Empty-file rewrite checklist (the pass test)

Rewrite from memory, in a new folder. Tick each one, and note anything I had to look up.

- [ ] `schema.sql`: users, seat_status enum, seats, orders with `UNIQUE(seat_id)`, seed 100 seats with the `::seat_status` cast
- [ ] `pool.ts`: one shared `SQL` from `DATABASE_URL`
- [ ] signup: Zod, `Bun.password.hash`, `INSERT ... RETURNING`, 409 on `errno === "23505"`, 201
- [ ] signin: lookup by email, `Bun.password.verify`, same 401 for both failures, `jwt.sign`, 200
- [ ] `requireAuth`: Bearer header, `jwt.verify`, `req.userId`, `next()`
- [ ] hold: the single `UPDATE` with `FOR UPDATE SKIP LOCKED`, 409 when sold out
- [ ] checkout: Zod, `sql.begin` with `tx` for both statements, the three `WHERE` conditions, return value checked after the transaction, 201
- [ ] routes + `index.ts`: `express.json()` first, mount `/auth` and `/seats`, guard with `seatsRouter.use(requireAuth)`
- [ ] load test passes 3 times

Looked up during rewrite:
-
