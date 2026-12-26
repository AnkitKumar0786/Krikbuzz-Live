// No credentials, external push requests, or database needed.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import webpush from "web-push";
import {
    Device,
    Job,
    parseDevice,
    payloadFor,
    drainOne,
} from "../services/wicketPush.js";
const vapid = webpush.generateVAPIDKeys();
webpush.setVapidDetails(
    "mailto:test@example.org",
    vapid.publicKey,
    vapid.privateKey,
);
const sub = {
    endpoint: "https://fcm.googleapis.com/fcm/send/test",
    keys: {
        auth: randomBytes(16).toString("base64url"),
        p256dh: webpush.generateVAPIDKeys().publicKey,
    },
};
assert.deepEqual(parseDevice(sub), sub);
for (const endpoint of [
    "http://fcm.googleapis.com/test",
    "https://example.org/test",
    "https://localhost/test",
    "https://fcm.googleapis.com.evil.example/test",
]) {
    assert.equal(parseDevice({ ...sub, endpoint }), null);
}
assert.equal(parseDevice({ ...sub, keys: {} }), null);
const ball = {
    matchId: "demo",
    seq: 20,
    battingTeam: "IND",
    batsman: "Test batter",
    bowler: "Test bowler",
    isWicket: true,
    score: { runs: 34, wickets: 2, legalBalls: 19 },
};
assert.equal(payloadFor({ ...ball, isWicket: false }), null);
const payload = payloadFor(ball);
assert.match(payload.title, /34\/2/);
assert.match(payload.body, /3\.1 overs/);
const details = webpush.generateRequestDetails(sub, JSON.stringify(payload), {
    TTL: 60,
});
assert.equal(details.method, "POST");
assert.ok(details.body.length);
const job = {
    createdAt: new Date(),
    payload: JSON.stringify(payload),
    expiresAt: new Date(Date.now() + 90000),
};
let sent = 0,
    deleted = 0;
Job.findOneAndDelete = () => ({
    sort() {
        return this;
    },
    lean: async () => job,
});
Device.find = () => ({
    lean() {
        return this;
    },
    cursor() {
        return {
            async *[Symbol.asyncIterator]() {
                yield { ...sub, _id: 1 };
            },
            async close() { },
        };
    },
});
Device.deleteOne = async (query) => {
    assert.equal(query._id, 1);
    deleted++;
};
await drainOne(async (s, p) => {
    assert.deepEqual(s, sub);
    assert.equal(p, job.payload);
    sent++;
    throw Object.assign(Error(), { statusCode: 410 });
});
assert.equal(sent, 1);
assert.equal(deleted, 1);
console.log(
    "PASS wicket filter, payload, endpoint checks, Web Push encryption, expired subscription cleanup",
);
