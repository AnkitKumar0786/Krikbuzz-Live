import "dotenv/config";
import assert from "node:assert/strict";
import WebSocket from "ws";
import { setTimeout as wait } from "node:timers/promises";

const single = process.argv.includes("--single");
const origin = (process.env.BASE_URL || "http://127.0.0.1:5000").replace(/\/$/, "");
const urls = single ? [origin, origin] : [
  process.env.NODE_A || "http://127.0.0.1:5000",
  process.env.NODE_B || "http://127.0.0.1:5001",
];
const sockets = [];
const matchPath = "/api/matches/demo";
async function get(node, path) {
  const r = await fetch(urls[node] + path, {
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(r.status, 200);
  return r.json();
}
async function until(test) {
  const start = Date.now();
  while (!test()) {
    if (Date.now() - start > 30000)
      throw Error("Timed out waiting for deliveries");
    await wait(15);
  }
}
function connect(i, since) {
  const ws = new WebSocket(
    urls[i].replace(/^http/, "ws") + "/ws?matchId=demo&since=" + since,
  );
  const state = { ws, balls: [], times: [], error: null };
  sockets.push(state);
  ws.on("error", (e) => (state.error = e));
  ws.on("message", (raw) => {
    const e = JSON.parse(raw);
    if (e.type !== "ball") return;
    state.times.push(Date.now());
    state.balls.push(e);
    if (e.seq !== since + state.balls.length)
      state.error = Error("Gap or duplicate at " + e.seq);
  });
  return state;
}
try {
  const ready = await Promise.all((single ? [0] : [0, 1]).map((i) => get(i, "/api/ready")));
  assert.ok(ready.every((x) => x.ready && (single || x.redis === true)));
  assert.equal(
    ready.filter((x) => x.leader).length,
    1,
    "Expected one simulator leader",
  );
  const since = (await get(0, matchPath)).match.lastSeq;
  const fans = Array.from({ length: 50 }, (_, i) => connect(i % 2, since));
  await until(() => fans.every((f) => f.ws.readyState === WebSocket.OPEN));
  // Measure only balls created after all connections have opened.
  const start = (await get(1, matchPath)).match.lastSeq;
  await until(() => fans.every((f) => f.balls.length >= start - since + 5));
  let maxGap = 0;
  const samples = [];
  let worst = 0,
    spread = 0;
  for (let index = start - since; index < start - since + 5; index++) {
    const times = fans.map((f) => f.times[index]);
    const first = fans[0].balls[index];
    for (const f of fans) {
      if (f.error) throw f.error;
      assert.equal(f.balls[index].seq, first.seq);
      assert.deepEqual(f.balls[index].score, first.score);
    }
    const created = Date.parse(first.createdAt);
    if (index > start - since)
      maxGap = Math.max(
        maxGap,
        created - Date.parse(fans[0].balls[index - 1].createdAt),
      );
    samples.push(...times.map((t) => t - created));
    spread = Math.max(spread, Math.max(...times) - Math.min(...times));
    const age = Math.max(...times) - Date.parse(first.createdAt);
    assert.ok(
      Number.isFinite(age) && age >= 0,
      "Missing timestamp or clock skew",
    );
    worst = Math.max(worst, age);
  }
  console.log(
    "50 clients, 5 balls each. Worst creation-to-receipt",
    worst,
    "ms. Largest arrival spread",
    spread,
    "ms.",
  );
  samples.sort((a, b) => a - b);
  console.log(
    "p95 receipt",
    samples[Math.ceil(samples.length * 0.95) - 1],
    "ms. Largest ball creation gap",
    maxGap,
    "ms",
  );
  assert.ok(maxGap <= 3000, "Demo exceeded 3 second cadence");
  assert.ok(worst < 1000, "Missed 1 s target. Check clock sync and network.");
  const resume = fans[0].balls.at(-1).seq;
  fans[0].ws.close();
  await until(() => fans[1].balls.at(-1).seq >= resume + 2);
  const moved = connect(1, resume);
  await until(() => moved.balls.length >= 3);
  if (moved.error) throw moved.error;
  const stored = await get(1, matchPath + "/balls?since=" + resume);
  assert.deepEqual(
    moved.balls.slice(0, 3).map((b) => [b.seq, b.event, b.score]),
    stored.balls.slice(0, 3).map((b) => [b.seq, b.event, b.score]),
  );
  console.log(
    single ? "PASS ordered replay on the public endpoint" : "PASS ordered replay on a different instance followed by live delivery",
  );
} finally {
  for (const f of sockets) f.ws.terminate();
}
