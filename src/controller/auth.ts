// signup
// 1. validate req.body with zod (email format, password min 8 chars)
// 2. if invalid → reply code 400 with the errors, and STOP
// 3. hash the password (await — slow on purpose)
// 4. insert email + hashed password into users, using INSERT to get the new id back
// 5. if the insert fails because the email already exists → reply error code 409 and STOP
// 6. if it fails for any other reason → reply 500 error code
// 7. success → reply 201 with body {id,email}

import type { Request, Response } from "express";
import { SQL } from "bun";
import { sql } from "../db/pool";
import { z } from "zod";
import jwt from "jsonwebtoken";
const signupSchema = z.object({
  email: z.email(),
  password: z.string().min(8),
});

export async function signup(req: Request, res: Response) {
  const result = signupSchema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({
      message: "invalid password or email",
    });
  }
  const { email, password } = result.data;
  const hashedp = await Bun.password.hash(password);
  try {
    const rows = await sql`
    INSERT INTO users (email,password_hash)
    VALUES (${email},${hashedp})
    RETURNING id,email
    `;
    return res.status(201).json({
      id: rows[0].id,
      email: rows[0].email,
    });
  } catch (error) {
    if (error instanceof SQL.PostgresError && error.errno === "23505") {
    return res.status(409).json({ message: "email already registered" });
  }
  console.log(error);
  throw error;
  }
}

// signin
// 1. validate req.body with zod (email format, password = any non-empty string, NO min 8 here)
// 2. if invalid → reply 400 and STOP
// 3. find the user BY EMAIL ONLY: SELECT id, password_hash FROM users WHERE email = ...
// 4. if no row found → reply 401 "invalid email or password" and STOP
// 5. await Bun.password.verify(typed password, stored password_hash)
//    (verify re-hashes with the salt stored inside the hash — never hash-then-compare yourself)
// 6. if it doesn't match → reply 401 with the SAME message as step 4 and STOP
//    (same message so attackers can't tell which emails are registered)
// 7. create a token: jwt.sign({ sub: user id }, JWT_SECRET, { expiresIn: "1h" })
// 8. reply 200 with { token }
const signinSchema = z.object({
  email: z.email(),
  password: z.string().min(1),
});

export async function signin(req: Request, res: Response) {
  const result = signinSchema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({ message: "email and password required" });
  }
  const { email, password } = result.data;

  const rows = await sql`
    SELECT id, password_hash FROM users WHERE email = ${email}
  `;
  const user = rows[0];

  // same reply for unknown email and wrong password, so attackers can't tell which emails exist
  if (!user || !(await Bun.password.verify(password, user.password_hash))) {
    return res.status(401).json({ message: "invalid email or password" });
  }

  const token = jwt.sign({ sub: String(user.id) }, process.env.JWT_SECRET!, {
    expiresIn: "1h",
  });
  return res.status(200).json({ token });
}