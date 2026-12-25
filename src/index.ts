import express  from "express";
import {authRouter} from "./routes/auth"
import { seatsRouter } from "./routes/seats";

const app=express();
app.use(express.json())
app.use("/auth",authRouter);
app.use("/seats",seatsRouter);
app.listen(3000,()=>console.log("server live on localhost :3000"));

