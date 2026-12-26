import { useAiBus } from "./services/aiBudget.js";
import { installPush, startPush } from "./services/wicketPush.js";
let push;
import "dotenv/config";
import dns from "node:dns";

if (process.env.DNS_SERVERS)
    dns.setServers(process.env.DNS_SERVERS.split(",").map((x) => x.trim()));

import http from "node:http";
import mongoose from "mongoose";
import app from "./app.js";
import connectDB from "./config/db.js";
import {initializeDemoMatch, commitDelivery,} from "./services/match.service.js";
import { createDeliveryQueue } from "./services/deliveryQueue.js";
import { attachWebSocket } from "./services/websocket.service.js";
import { matchStream } from "./services/matchStream.js";
import { getLeaderboard } from "./services/prediction.service.js";
import Ball from "./models/ball.model.js";
import ChatMessage from "./models/chatMessage.model.js";
import { createCommentaryWorker } from "./services/commentary.service.js";
import { startRecaps } from "./services/recap.service.js";
import { openBus, createRelay } from "./services/redisHub.js";
import { startClock } from "./services/clusterClock.js";

const server = http.createServer(app);
const port = Number(process.env.PORT || 5000);
const interval = Number(process.env.BALL_INTERVAL_MS || 2500);
const prefix = process.env.REDIS_PREFIX || "krikbuzz";

let live,
    bus,
    relay,
    clock,
    commentary,
    recaps,
    closing = false;

function publish(event) {
    relay.receive(event);
    bus?.send(event);
}

async function gain() {
    const snapshot = await Ball.findOne({ matchId: "demo" })
        .sort({ seq: -1 })
        .select("seq cycle")
        .lean();
    commentary = createCommentaryWorker(Ball, publish, {
        matchId: "demo",
        lastSeq: snapshot?.seq ?? 0,
        cycle: snapshot?.cycle ?? 1,
    });
    recaps = startRecaps(publish);
    console.log("Simulator leader on port", port);
}

async function lose() {
    const workers = [commentary, recaps];
    commentary = recaps = null;
    await Promise.all(workers.map((w) => w?.stop()));
}

async function committed(result) {
    if (!result) return;
    const { ball, inningsCompleted, overCompleted } = result;
    publish({ type: "delivery", ball, inningsCompleted });
    if (ball.isWicket) push?.notify();
    if (
        overCompleted ||
        inningsCompleted ||
        (ball.innings === 1 && ball.over === 1 && ball.deliveryInOver === 1)
    ) {
        const { matchId, cycle, seq } = ball;
        const leaderboard = await getLeaderboard(matchId, cycle);
        publish({ type: "board", ball: { matchId, cycle, seq }, leaderboard });
    }
}

async function start() {
    if (!process.env.JWT_SECRET) throw Error("JWT_SECRET is missing");
    if (!process.env.REDIS_URL && process.env.REQUIRE_REDIS === "true")
        throw Error("REDIS_URL is missing");

    await connectDB();
    await installPush(app);

    push = startPush();

    const match = await initializeDemoMatch();

    await ChatMessage.createIndexes();
    await Ball.collection.createIndex({
        matchId: 1,
        commentaryStatus: 1,
        seq: -1,
    });

    live = attachWebSocket(server, matchStream);
    relay = createRelay(live, matchStream, match, (b, ended) => {
        commentary?.notify(b);
        if (ended) recaps?.notify();
    });

    if (process.env.REDIS_URL) {
        bus = await openBus(process.env.REDIS_URL, prefix, relay.receive);
        app.locals.bus = bus;
        useAiBus(bus);
    } 
    else console.warn("Single-instance mode. Set REDIS_URL before scaling.");
    app.locals.publish = publish;

    // Explicit admin requests remain additional deliveries on either API node.
    app.locals.advance = createDeliveryQueue(commitDelivery, committed);
    clock = await startClock(interval, gain, lose, async (owner) => {
        const result = await commitDelivery("demo", { owner, interval });
        await committed(result);
    });

    app.get("/api/ready", (_req, res) => {
        const ok = !closing && mongoose.connection.readyState === 1 && (!bus || bus.ready);
        res.status(ok ? 200 : 503).json({
            ready: ok,
            redis: bus ? bus.ready : "disabled",
            leader: clock.active,
        });
    });

    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, resolve);
    });

    console.log("Listening on", port, bus ? "with Redis" : "standalone");
}

async function shutdown() {
    if (closing) return;
    closing = true;

    const drained = server.listening
        ? new Promise((resolve) => server.close(resolve))
        : Promise.resolve();
    live?.close();
    
    try {
        await clock?.stop();
        await drained;
    } finally {
        await relay?.stop();
        await push?.stop();
        bus?.close();
        await mongoose.disconnect();
    }
}
try {
    await start();
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
} catch (e) {
    console.error("Startup failed:", e.message);
    await shutdown();
    process.exitCode = 1;
}
