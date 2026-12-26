import assert from "node:assert/strict";
import { once } from "node:events";
import http from "node:http";
import WebSocket from "ws";
import { attachWebSocket } from "../services/websocket.service.js";

const server = http.createServer();
let resolve;
const promise = new Promise(done => { resolve = done; });
let connected;
const subscribed = new Promise(done => { connected = done; });
const live = attachWebSocket(server, {
    getLastSeq: () => { connected(); return promise; },
    publicBall: ball => ({ type: "ball", ...ball })
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const timeout = setTimeout(() => { throw Error("Timeout"); }, 5000);
try {
    const ws = new WebSocket("ws://127.0.0.1:" + server.address().port + "/ws?matchId=demo");
    const messages = [];
    const done = new Promise(accept => ws.on("message", raw => {
        messages.push(JSON.parse(raw));
        if (messages.length === 3) accept();
    }));
    await subscribed;
    const ball = { matchId: "demo", cycle: 1, seq: 1 };
    live.broadcastBall(ball);
    live.broadcastLeaderboard(ball, [{ points: 10 }]);
    resolve(0);
    await once(ws, "message");
    live.broadcastBall({ ...ball, seq: 2 });
    await done;
    assert.deepEqual(messages.map(m => m.type), ["ball","leaderboard","ball"]);
    assert.equal(messages[1].leaderboard[0].points, 10);
    assert.equal(messages[2].seq, 2);
    console.log("PASS: leaderboard during replay preserves ball sequence");
} finally {
    clearTimeout(timeout);
    live.close();
    server.close();
}
