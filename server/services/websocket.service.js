import WebSocket, {WebSocketServer} from "ws";
import {  setTimeout as delay } from "node:timers/promises";
import {parseSince} from "./deliveryQueue.js";

const MAX_BYTES = 1024 * 1024;
const MAX_PENDING = 500;

export function attachWebSocket(server, source) {

    const wss = new WebSocketServer({
        server,
        path: "/ws",
        maxPayload: 4096,
        perMessageDeflate: false
    });

    const rooms = new Map();


    function sendBall(client, seq, json) {
        const { ws } = client;
        if (ws.readyState !== WebSocket.OPEN) {
            return false;
        }
        // Prevent duplicate deliveries
        if (seq <= client.lastSent) {
            return true;
        }

        // Detect missing deliveries
        if (seq !== client.lastSent + 1) {
            ws.close(
                1011,
                "Sequence gap. Reconnect"
            );
            return false;
        }

        // Protect against slow clients
        if (
            ws.bufferedAmount +
            Buffer.byteLength(json) > MAX_BYTES
        ) {
            ws.terminate();
            return false;
        }

        ws.send(json, error => {
            if (error) {
                ws.terminate();
            }
        });

        client.lastSent = seq;
        return true;
    }

    function broadcastBall(ball) {

        const room = rooms.get(ball.matchId);
        if (!room) return;

        const json = JSON.stringify(
            source.publicBall(ball)
        );

        for (const client of room) {
            const { ws, pending } = client;
            if (ws.readyState !== WebSocket.OPEN) {
                continue;
            }

            if (client.replaying) {
                if (pending.length >= MAX_PENDING) {
                    ws.terminate();
                }
                else {
                    pending.push({
                        seq: ball.seq,
                        json
                    });
                }
            }
            else {
                sendBall(client, ball.seq, json);
            }
        }
    }

    function sendSnapshot(ws, json) {

        if (ws.readyState !== WebSocket.OPEN) {
            return;
        }
        if ( ws.bufferedAmount + Buffer.byteLength(json) > MAX_BYTES) {
            ws.terminate();
            return;
        }

        ws.send(json, error => {
            if (error) {
                ws.terminate();
            }
        });
    }

    function publish(event) {

        const room = rooms.get(event.matchId);
        if (!room) return;

        const json = JSON.stringify(event);

        for (const client of room) {
            if (client.ws.readyState !== WebSocket.OPEN) {
                continue;
            }
            if (!client.replaying) {
                sendSnapshot( client.ws, json );
            }
            else if (client.pending.length >= MAX_PENDING) {
                client.ws.terminate();
            }
            else {
                client.pending.push({auxiliary: true,json});
            }
        }
    }

    function broadcastLeaderboard(ball, leaderboard) {
        const {matchId,cycle, seq } = ball;

        const room = rooms.get(matchId);
        if (!room) return;

        const json = JSON.stringify({
            type: "leaderboard",
            matchId,
            cycle,
            asOfSeq: seq,
            leaderboard
        });

        for (const client of room) {
            if (client.replaying) {
                client.snapshot = json;
            }
            else {
                sendSnapshot(client.ws, json);
            }
        }
    }


    async function replay(client, matchId, since) {

        const { ws } = client;
        const through = await source.getLastSeq(matchId);

        if (ws.readyState !== WebSocket.OPEN) {
            return;
        }

        if (through === null) {
            return ws.close(1008, "Unknown match");
        }

        if (since > through) {
            return ws.close(
                1008,
                "since exceeds lastSeq"
            );
        }

        if (since < through) {
            const cursor = source.getHistory(
                matchId,
                since,
                through
            );

            try {
                for await (const ball of cursor) {
                    const deadline = Date.now() + 10000;

                    while (ws.bufferedAmount > MAX_BYTES / 2) {
                        if (ws.readyState !== WebSocket.OPEN) {
                            return;
                        }
                        if (Date.now() > deadline) {
                            return ws.terminate();
                        }
                        await delay(20);
                    }

                    const json = JSON.stringify(
                        source.publicBall(ball)
                    );

                    if (!sendBall(client, ball.seq, json)) {
                        return;
                    }
                }
            } finally {
                await cursor.close();
            }
        }

        if (ws.readyState !== WebSocket.OPEN) {
            return;
        }

        if (client.lastSent !== through) {
            return ws.close(
                1011,
                "Incomplete history. Reconnect"
            );
        }

        // Send buffered live deliveries
        for (const { seq, json, auxiliary} of client.pending) {

            if (auxiliary) {
                sendSnapshot(ws, json);
                continue;
            }

            if (!sendBall(client, seq, json)) {
                return;
            }
        }

        client.pending.length = 0;
        client.replaying = false;
        if (client.snapshot) {
            sendSnapshot(ws, client.snapshot);
            client.snapshot = null;
        }
    }


    wss.on("connection", (ws, request) => {

        ws.on("error", () => ws.terminate());

        const params = new URL(request.url, "http://localhost").searchParams;

        const matchId = params.get("matchId")?.trim();

        const since = parseSince(params.get("since") ?? "0");

        if (
            !matchId ||
            since === null ||
            params.getAll("since").length > 1 ||
            params.getAll("matchId").length > 1
        ) {
            return ws.close(
                1008,
                "Invalid matchId or since"
            );
        }

        const client = {
            ws,
            lastSent: since,
            replaying: true,
            pending: []
        };

        // Join room before database operations
        if (!rooms.has(matchId)) {
            rooms.set(matchId, new Set());
        }

        const room = rooms.get(matchId);
        room.add(client);
        ws.isAlive = true;

        ws.on("pong", () => {
            ws.isAlive = true;
        });

        ws.once("close", () => {
            room.delete(client);
            client.pending.length = 0;

            if (room.size === 0) {
                rooms.delete(matchId);
            }
        });

        replay(client, matchId, since)
            .catch(error => {
                console.error(
                    "WebSocket replay:",
                    error.message
                );

                if (ws.readyState === WebSocket.OPEN) {
                    ws.close(1011, "Replay failed");
                }
            });
    });


    const timer = setInterval(() => {

        for (const ws of wss.clients) {
            if (ws.readyState !== WebSocket.OPEN) {
                continue;
            }

            if (!ws.isAlive) {
                ws.terminate();
                continue;
            }

            ws.isAlive = false;
            ws.ping();
        }
    }, 30000);

    timer.unref();


    function close() {

        clearInterval(timer);

        for (const ws of wss.clients) {
            ws.terminate();
        }

        wss.close();
    }

    return { broadcastBall, broadcastLeaderboard, publish, close };
}