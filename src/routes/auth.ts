import {Router} from "express";
import { signup } from "../controller/auth";

export const authRouter = Router();

authRouter.post("/signup",signup);
