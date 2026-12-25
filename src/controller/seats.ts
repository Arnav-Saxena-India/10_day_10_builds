// holdSeat
// 1. get the user id from req.userID (set by requireAuth, NOT from req.body — why?)
// 2. run ONE query: lock a free (or expired-hold) seat, skip locked ones,
//    mark it held by this user for 5 minutes, return its id + expiry
// 3. if no row came back → reply 409 "sold out" and STOP
// 4. reply 200 ok  with { seatId, expiresAt }

import type { Request, Response } from "express";
import { sql } from "../db/pool";
export async function holdSeat(req:Request,res:Response){
    const userId = req.userId!;
    const rows= await sql`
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
RETURNING id, hold_expires_at
    `;
    const info=rows[0];
    if(!info){
        return res.status(409).json({ message: "seat not available" });
    }
    return res.status(200).json({
        seatId: info.id, 
        expiresAt: info.hold_expires_at,
    })

}