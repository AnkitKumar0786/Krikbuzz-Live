import { accessSync } from "node:fs";
import { fileURLToPath } from "node:url";
import "dotenv/config";
import express from "express";
import cors from "cors";

import authRoutes from "./routes/auth.routes.js";
import matchRoutes from "./routes/match.routes.js";

const app = express();

app.use(cors({
    origin: process.env.CLIENT_URL
}));

app.use(express.json());

// health check api
app.get("/api/health", (req,res)=>{
    res.status(200).json({
        status:"ok"
    });
});

app.use("/api/auth", authRoutes);
app.use("/api/matches", matchRoutes);

// Optional single-origin deployment. API and WebSocket routes keep their paths.
if (process.env.SERVE_CLIENT === "true") {
    const root = new URL("../client/dist/", import.meta.url);
    for (const file of ["index.html", "sw.js"]) accessSync(new URL(file, root));
    app.use(express.static(fileURLToPath(root), {
        index: "index.html",
        dotfiles: "ignore",
        maxAge: 0
    }));
}

export default app;
