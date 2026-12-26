// Standalone transport test. Uses real sockets and controlled in-memory history.
import assert from "node:assert/strict";
import http from "node:http";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import WebSocket from "ws";
import { attachWebSocket } from "../services/websocket.service.js";
import { createDeliveryQueue } from "../services/deliveryQueue.js";

const server = http.createServer();
const ball = seq => ({ matchId: "demo", seq });
let head = 3;
let ready = 0;
let release;
const pause = new Promise(resolve => { release = resolve; });
const live = attachWebSocket(server, {
    publicBall: b => ({ ...b, type: "ball" }),
    getLastSeq: async id => id === "demo" ? head : null,
    getHistory(id, since, through) {
        return {
            async *[Symbol.asyncIterator]() {
                ready++;
                await pause;
                for (let i = since + 1; i <= through; i++) yield ball(i);
            },
            async close() {}
        };
    }
});
const advance = createDeliveryQueue(async () => ({ ball: ball(++head) }),
    result => live.broadcastBall(result.ball));

async function waitFor(condition) {
    const end = performance.now() + 5000;
    while (!condition()) {
        if (performance.now() > end) throw Error("Timeout");
        await delay(2);
    }
}
server.listen(0, "127.0.0.1");
await once(server, "listening");
function connect(query) {
    const socket = new WebSocket("ws://127.0.0.1:" + server.address().port + "/ws?" + query);
    const received = [];
    socket.on("message", raw => received.push(JSON.parse(raw)));
    return { socket, received };
}

try {
    for (const query of ["matchId=demo&since=-1", "matchId=unknown",
        "matchId=demo&since=999", "since=0"]) {
        const [code] = await once(connect(query).socket, "close");
        assert.equal(code, 1008);
    }

    const clients = Array.from({ length: 50 }, () => connect("matchId=demo&since=1"));
    await waitFor(() => ready === 50);
    live.broadcastBall(ball(3)); // overlapping replay
    live.broadcastBall({ matchId: "other", seq: 4 });
    await Promise.all([advance("demo"), advance("demo")]);
    release();
    await waitFor(() => clients.every(c => c.received.length >= 4));
    const start = performance.now();
    await advance("demo");
    await waitFor(() => clients.every(c => c.received.length >= 5));
    const elapsed = performance.now() - start;
    for (const c of clients) {
        assert.deepEqual(c.received, [2, 3, 4, 5, 6].map(seq => ({ ...ball(seq), type: "ball" })));
    }
    console.log("50 local clients received live seq 6 in", elapsed.toFixed(1), "ms");
    assert.ok(elapsed < 1000);
    const first = clients[0].socket;
    first.close();
    await once(first, "close");
    await advance("demo");
    await advance("demo");
    const resumed = connect("matchId=demo&since=6");
    await waitFor(() => resumed.received.length >= 2);
    assert.deepEqual(resumed.received.map(b => b.seq), [7, 8]);
    console.log("PASS: validation, overlap, isolation, ordering, fan-out and reconnect");
} finally {
    release();
    live.close();
    server.close();
}
