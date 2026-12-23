// signup
// 1. validate req.body with zod (email format, password min 8 chars)
// 2. if invalid → reply code 400 with the errors, and STOP
// 3. hash the password (await — slow on purpose)
// 4. insert email + hashed password into users, using INSERT to get the new id back
// 5. if the insert fails because the email already exists → reply error code 409 and STOP
// 6. if it fails for any other reason → reply 500 error code
// 7. success → reply 201 with body {id,email}

import type { Request, Response } from "express";
import { sql } from "../db/pool";
import { z } from "zod";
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
    console.log(error);
    throw error;
  }
}
