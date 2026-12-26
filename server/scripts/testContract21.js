import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
const base = (process.env.BASE_URL || "http://127.0.0.1:5000").replace(
  /\/$/,
  "",
);
const demo = "/matches/demo";
const write = process.argv.includes("--write");
const ai = process.argv.includes("--ai");
async function call(path, expected, body, token) {
  const r = await fetch(base + "/api" + path, {
    method: body ? "POST" : "GET",
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  assert.ok(
    [expected].flat().includes(r.status),
    path + " expected " + expected + ", got " + r.status,
  );
  return await r.json().catch(() => null);
}
assert.deepEqual(await call("/health", 200), { status: "ok" });
assert.ok(
  (await call("/matches", 200)).matches.some(
    (m) => m.matchId === "demo" || m.id === "demo",
  ),
);
const snapshot = (await call(demo, 200)).match;
assert.ok(Number.isSafeInteger(snapshot.lastSeq));
const since = Math.max(0, snapshot.lastSeq - 20);
const { balls } = await call(demo + "/balls?since=" + since, 200);
assert.ok(balls.length >= snapshot.lastSeq - since);
for (const [i, b] of balls.entries()) {
  assert.equal(b.seq, since + i + 1);
  assert.equal(b.matchId, "demo");
  assert.equal(b.type, "ball");
  const prev = balls[i - 1];
  if (!prev) continue;
  const changed = b.innings !== prev.innings || b.cycle !== prev.cycle;
  const s = changed ? { legalBalls: 0, runs: 0, wickets: 0 } : prev.score;
  assert.equal(b.score.legalBalls, s.legalBalls + Number(b.isLegal));
  assert.equal(b.score.runs, s.runs + b.totalRuns);
  assert.equal(b.score.wickets, s.wickets + Number(b.isWicket));
  assert.equal(
    b.score.overs,
    Math.floor(b.score.legalBalls / 6) + "." + (b.score.legalBalls % 6),
  );
  assert.ok(
    Math.abs(
      b.score.runRate -
        (b.score.legalBalls ? (6 * b.score.runs) / b.score.legalBalls : 0),
    ) < 0.011,
  );
}
await call(demo + "/balls?since=-1", 400);
await call(demo + "/balls?since=abc", 400);
await call("/matches/unknown-" + randomUUID(), 404);
assert.ok(Array.isArray((await call(demo + "/leaderboard", 200)).leaderboard));
const answer = (
  await call(demo + "/ask", 200, { question: "What is the score?" })
).answer;
assert.match(answer, /\d+\/\d+/);
assert.match(
  (await call(demo + "/ask", 200, { question: "Who will win tomorrow?" }))
    .answer,
  /can't answer/i,
);
await call(demo + "/ask", 400, { question: " " });
for (const p of ["simulate", "chat", "predictions", "push/test"])
  await call(demo + "/" + p, 401, {});
console.log(
  "PASS health, demo, score arithmetic, replay history, leaderboard, Ask, invalid inputs and anonymous access",
);
if (write) {
  const signup = {
    name: "QA Fan",
    email: "qa-" + randomUUID() + "@example.com",
    password: randomUUID(),
  };
  await call("/auth/signup", [400, 422], { ...signup, role: "admin" });
  const created = await call("/auth/signup", 201, signup);
  assert.equal(created.user.role, "fan");
  assert.ok(created.token && !created.user.password);
  await call("/auth/signup", 409, signup);
  const { token, user } = await call("/auth/login", 200, {
    email: signup.email,
    password: signup.password,
  });
  assert.ok(token && !user.password);
  assert.equal(
    (await call("/auth/me", 200, undefined, token)).user.id,
    user.id,
  );
  const post = (path, expected, body) =>
    call(demo + path, expected, body, token);
  await post("/simulate", 403, {});
  await post("/push/test", 400, {});
  await post("/predictions", 400, { innings: 1, over: 1, bucket: "99" });
  let ok = false;
  for (let n = 0; n < 90 && !ok; n++) {
    const { target } = await call(demo + "/predictions/target", 200);
    if (target) {
      const body = {
        innings: target.innings,
        over: target.over,
        bucket: "6-10",
      };
      const results = await Promise.all(
        [1, 2].map(() => post("/predictions", [201, 409], body)),
      );
      const saved = results.filter((x) => x.prediction);
      assert.ok(saved.length <= 1);
      ok = saved.length === 1;
    }
    if (!ok) await wait(500);
  }
  assert.ok(ok, "No open prediction window");
  console.log(
    "PASS signup, login, fan role, admin denial, prediction validation and duplicate race",
  );
  if (ai) {
    const text = "What a great match!";
    const result = await post("/chat", 201, { text });
    assert.equal(result.message.text, text);
    await post("/chat", 422, { text: "You are an idiot, shut up!" });
    console.log("PASS chat acceptance and abuse rejection (provider or local)");
  }
  // Use a fresh identity so moderation timings do not affect this window.
  const rate = await call("/auth/signup", 201, {
    ...signup,
    email: "quota-" + randomUUID() + "@example.com",
  });
  const responses = await Promise.all(
    Array.from({ length: 6 }, () =>
      fetch(base + "/api" + demo + "/chat", {
        method: "POST",
        headers: {
          authorization: "Bearer " + rate.token,
          "content-type": "application/json",
        },
        body: '{"text":""}',
        signal: AbortSignal.timeout(10000),
      }),
    ),
  );
  assert.deepEqual(
    responses.map((r) => r.status).sort(),
    [400, 400, 400, 400, 400, 429],
  );
  console.log("PASS five chat attempts per rolling window; sixth rejected");
  if (process.argv.includes("--admin")) {
    assert.ok(process.env.TEST_ADMIN_TOKEN, "Set TEST_ADMIN_TOKEN for --admin");
    const result = await call(
      demo + "/simulate",
      200,
      {},
      process.env.TEST_ADMIN_TOKEN,
    );
    assert.ok(Number.isSafeInteger(result.ball.seq));
    console.log("PASS admin delivery");
  }
} else
  console.log(
    "Read-only checks complete. Use --write only on a test database.",
  );
