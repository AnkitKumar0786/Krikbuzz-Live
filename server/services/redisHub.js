import { createClient } from "redis";
import { randomUUID } from "node:crypto";

// Redis carries transient events. Each instance owns its local WebSocket rooms.
export async function openBus(url, prefix, receive) {
  const origin = randomUUID(),
    channel = prefix + ":events";
  const redis = createClient({
    url,
    disableOfflineQueue: true,
    socket: {
      connectTimeout: 3000,
      reconnectStrategy: (retries) => Math.min(2000, 100 * (retries + 1)),
    },
  });
  const sub = redis.duplicate();
  for (const connection of [redis, sub])
    connection.on("error", (e) => console.error("Redis:", e.code ?? e.name));
  const close = () => {
    for (const client of [sub, redis]) if (client.isOpen) client.destroy();
  };
  let timer;
  try {
    await Promise.race([
      Promise.all([redis.connect(), sub.connect()]),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(Error("Redis connection timed out")),
          10000,
        );
      }),
    ]);
    await sub.subscribe(channel, (raw) => {
      try {
        const msg = JSON.parse(raw);
        if (msg.origin !== origin) receive(msg.event);
      } catch (e) {
        console.error("Redis event:", e.message);
      }
    });
  } catch (e) {
    close();
    throw e;
  } finally {
    clearTimeout(timer);
  }
  return {
    redis,
    prefix,
    close,
    get ready() {
      return redis.isReady && sub.isReady;
    },
    send(event) {
      // Never hold the simulation or an HTTP response open for Redis.
      redis
        .publish(channel, JSON.stringify({ origin, event }))
        .catch((e) => console.error("Publish:", e.name));
    },
  };
}

// Keep a contiguous process cursor, independent of each browser's replay cursor.
// If a publisher dies after commit, a small periodic query repairs the missed ball.
export function createRelay(live, source, match, notify) {
  let through = match.lastSeq,
    stopped = false,
    repair;
  const boardSeq = new Map();
  function deliver(ball, ended = false) {
    live.broadcastBall(ball);
    notify(ball, ended);
    through = ball.seq;
  }
  async function recover() {
    if (repair || stopped) return;
    repair = (async () => {
      const last = await source.getLastSeq(match.matchId);
      if (last == null || last <= through) return;
      const cursor = source.getHistory(match.matchId, through, last);
      try {
        for await (const b of cursor) {
          if (stopped) return;
          if (b.seq <= through) continue;
          if (b.seq !== through + 1)
            throw Error("Missing sequence " + (through + 1));
          deliver(b);
        }
      } finally {
        await cursor.close();
      }
    })()
      .catch((e) => console.error("Replay repair:", e.message))
      .finally(() => {
        repair = null;
      });
    await repair;
  }
  const timer = setInterval(recover, 450);
  timer.unref();
  function receive(e) {
    if (stopped) return;
    if (e.type === "delivery") {
      const b = e.ball;
      if (b.matchId !== match.matchId) {
        live.broadcastBall(b);
        return;
      }
      if (b.seq <= through) return;
      if (b.seq === through + 1) deliver(b, e.inningsCompleted);
      else void recover();
    } else if (e.type === "board") {
      const { matchId, seq } = e.ball;
      if (seq <= (boardSeq.get(matchId) ?? -1)) return;
      boardSeq.set(matchId, seq);
      live.broadcastLeaderboard(e.ball, e.leaderboard);
    } else if (["commentary", "recap", "chat"].includes(e.type))
      live.publish(e);
  }
  return {
    receive,
    async stop() {
      stopped = true;
      clearInterval(timer);
      await repair;
    },
  };
}
