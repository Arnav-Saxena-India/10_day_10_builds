import { Router } from "express";
import { holdSeat,checkout } from "../controller/seats";
import { requireAuth } from "../middleware/auth";

export const seatsRouter = Router();

seatsRouter.use(requireAuth);                    // the guard, in front of every route below
seatsRouter.post("/hold", holdSeat);
seatsRouter.post("/checkout", checkout);