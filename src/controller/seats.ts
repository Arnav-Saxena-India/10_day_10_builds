// holdSeat
// 1. get the user id from req.userID (set by requireAuth, NOT from req.body — why?)
// 2. run ONE query: lock a free (or expired-hold) seat, skip locked ones,
//    mark it held by this user for 5 minutes, return its id + expiry
// 3. if no row came back → reply 409 "sold out" and STOP
// 4. reply 200 ok  with { seatId, expiresAt }

import type { Request, Response } from "express";
import {z} from "zod";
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

const checkoutSchema = z.object({
    seatId: z.number().int().positive(),
});

// checkout
// 1. validate req.body with zod: seatId must be a valid zod integer present in our dataset
// 2. if invalid → reply 403  and STOP
// 3. get userId from req.userId
// 4. start a transaction:
//    a. UPDATE seats SET status='sold'
//       WHERE id = seatId AND user_id = req.body.id AND status = 'held' AND hold_expires_at greater than now()
//       RETURNING id
//    b. if no row → reply 409 "hold expired or not yours" and STOP
//    c. INSERT INTO orders (seat_id, user_id)
// 5. reply 201 with { seatId }

export async function checkout(req:Request,res:Response){
    const result= checkoutSchema.safeParse(req.body);
    if(!result.success){
        return res.status(400).json({
            "message":"invalid seat number "
        })
    }
    const {seatId} = result.data;
    const userId = req.userId;
    const sold= await sql.begin(async (tx)=>{
        const rows=await tx`UPDATE seats SET status='sold'
        WHERE id=${seatId} AND user_id =${userId} AND STATUS='held' AND hold_expires_at > now()
        RETURNING id
        `
        if(!rows[0])return null;
        await tx`INSERT INTO orders (seat_id, user_id) VALUES (${seatId}, ${userId})`;
        return rows[0];
    });
    if(!sold){
        return res.status(409).json({
            "message":" hold expires or not yours"
        })
    }
    return res.status(201).json({
        "seatId":seatId,
    });
}