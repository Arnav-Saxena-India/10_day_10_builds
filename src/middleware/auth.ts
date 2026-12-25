// requireAuth: the guard in front of every seat route
// 1. read the Authorization header
// 2. missing or not "Bearer ..." → 401, stop
// 3. cut off "Bearer " to get the token
// 4. jwt.verify it; fake or expired → 401, stop
// 5. put the user id from the token into req.userId
// 6. call next() so the real route runs

import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    return res.status(401).json({ message: "missing token" });
  }
  const token = header.slice("Bearer ".length);

  let payload: jwt.JwtPayload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET!) as jwt.JwtPayload;
  } catch {
    return res.status(401).json({ message: "invalid or expired token" });
  }

  req.userId = Number(payload.sub);
  next();
}
