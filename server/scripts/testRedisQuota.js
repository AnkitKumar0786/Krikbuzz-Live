import { reserve, useAiBus } from "../services/aiBudget.js";
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { openBus } from "../services/redisHub.js";
import { chatLimit, askLimit } from "../middleware/chatLimit.js";
import { setTimeout as wait } from "node:timers/promises";
if (!process.env.REDIS_URL) throw Error("Set REDIS_URL");
const prefix = "krikbuzz-test:" + randomUUID();
const received = [];
const a = await openBus(process.env.REDIS_URL, prefix, (e) =>
  received.push(["a", e]),
);
let b;
try {
  b = await openBus(process.env.REDIS_URL, prefix, (e) =>
    received.push(["b", e]),
  );
  a.send({ type: "chat", id: 42 });
  for (let i = 0; !received.length && i < 100; i++) await wait(20);
  assert.deepEqual(received, [["b", { type: "chat", id: 42 }]]);
  const attempt = (bus, limit, id) =>
    limit(
      { app: { locals: { bus } }, ip: id, user: { _id: id } },
      {
        set() {},
        status(code) {
          return { json: () => code };
        },
      },
      () => 200,
    );
  for (const [limiter, count] of [
    [chatLimit, 5],
    [askLimit, 10],
  ]) {
    const results = await Promise.all(
      Array.from({ length: count + 3 }, (_, i) =>
        attempt(i % 2 ? a : b, limiter, "shared"),
      ),
    );
    assert.equal(results.filter((code) => code === 200).length, count);
    assert.equal(results.filter((code) => code === 429).length, 3);
    assert.equal(await attempt(a, limiter, "other"), 200);
  }
  const slots = await Promise.all(Array.from({length: 18}, (_,i) => {
    useAiBus(i % 2 ? a : b);
    return reserve("chat");
  }));
  assert.equal(slots.filter(Boolean).length,12);
  useAiBus(null);
  console.log("PASS shared Gemini minute budget");
  console.log(
    "PASS Pub/Sub, no self-echo, concurrent shared chat and Ask quotas, separate identities",
  );
} finally {
  a.close();
  b?.close();
}
