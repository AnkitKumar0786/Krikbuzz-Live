import assert from "node:assert/strict";
import http from "node:http";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import WebSocket from "ws";
import { attachWebSocket } from "../services/websocket.service.js";
import { moderate } from "../services/gemini.service.js";
import { answerMatch, refusal } from "../services/ask.service.js";
import { describe, createCommentaryWorker } from "../services/commentary.service.js";
import { slidingLimit } from "../middleware/chatLimit.js";

let time = 0;
const limit = slidingLimit(5, 10000, () => time);
const request = id => limit({user:{_id:id}}, {
    set(){}, status(code){ return { json: () => code }; }
}, () => 200);
for (let i = 0; i < 5; ++i) assert.equal(request("a"), 200);
time = 9999;
assert.equal(request("a"), 429);
assert.equal(request("b"), 200);
time = 10000;
assert.equal(request("a"), 200);
const fail = async () => { throw Error("timeout"); };
assert.equal(await moderate("test", async () => "ALLOW"), 201);
assert.equal(await moderate("test", async () => "BLOCK"), 422);
assert.equal(await moderate("unrecognized phrase", fail), 503);
assert.equal(await moderate("unrecognized phrase", async () => "unknown"), 503);

const match = { matchId:"demo", cycle:1, lastSeq:0, legalBalls:45, runs:65, wickets:2,
    currentInnings:2, status:"LIVE", maxOvers:20, extras:1, target:151, battingTeam:"IND",
    teamA:{id:"IND",name:"India"}, teamB:{id:"AUS",name:"Australia"},
    battingStats:[], bowlingStats:[], completedInnings:[] };
assert.equal(await answerMatch("What is the score?", match, fail), "India 65/2 after 7.3 overs.");
assert.equal(await answerMatch("Chase update?", match, async () => "chase"),
    "India need 86 runs from 75 balls.");
assert.equal(await answerMatch("Who will win?", match, async () => "score"), refusal);
assert.equal(await answerMatch("Unknown", match, async () => "Made up 999"), refusal);
const ball = { matchId:"demo", cycle:1, seq:1, _id:"abc", event:"FOUR", totalRuns:4,
    batsman:"Rohit", bowler:"Starc", score:{runs:65,wickets:2} };
assert.equal((await describe(ball, fail)).source, "FALLBACK");
assert.match((await describe(ball, async () => "2")).commentary, /FOUR.*65\/2/);
let finish;
const slow = new Promise(done => { finish = done; });
const events = [];
const fakeBall = {
    schema:{path:()=>({enumValues:["PENDING","READY"]})},
    find(){ return { sort(){return this;}, limit(){return this;}, async lean(){return [ball];} }; },
    async updateOne(filter, patch) {
        assert.equal(filter.commentaryStatus,"PENDING");
        assert.equal(patch.$set.commentaryStatus,"READY");
        return {modifiedCount:1};
    }
};
const worker = createCommentaryWorker(fakeBall, e => events.push(e), match, () => slow);
assert.equal(worker.notify(ball), undefined);
await wait(20);
assert.equal(events.length, 0);
finish("1");
await wait(20);
await worker.stop();
assert.equal(events[0].seq, 1);
assert.equal(events[0].type, "commentary");

const server = http.createServer();
let release, ready;
const paused = new Promise(done => { release = done; });
const subscribed = new Promise(done => { ready = done; });
const live = attachWebSocket(server, {
    getLastSeq(){ready(); return paused;},
    publicBall: b => ({ ...b, type:"ball" })
});
server.listen(0,"127.0.0.1");
await once(server,"listening");
const timer = setTimeout(() => {throw Error("Socket test timeout");}, 4000);
try {
    const ws = new WebSocket("ws://127.0.0.1:" + server.address().port + "/ws?matchId=demo");
    const received = [];
    const done = new Promise(resolve => ws.on("message", raw => {
        received.push(JSON.parse(raw));
        if (received.length === 4) resolve();
    }));
    await subscribed;
    live.publish({type:"chat",matchId:"other",text:"ignored"});
    live.broadcastBall(ball);
    live.publish({type:"chat",matchId:"demo",text:"Hello"});
    live.publish(events[0]);
    release(0);
    await once(ws,"message");
    live.broadcastBall({...ball,seq:2});
    await done;
    assert.deepEqual(received.map(e=>e.type),["ball","chat","commentary","ball"]);
    assert.equal(received.at(-1).seq,2);
} finally {
    clearTimeout(timer);
    live.close();
    server.close();
}
console.log("PASS: rate limit, moderation, grounded answers, async worker, fallback, socket replay");
