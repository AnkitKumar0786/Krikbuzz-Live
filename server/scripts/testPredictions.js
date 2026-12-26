import assert from "node:assert/strict";
import { nextTarget, buckets, bucketFor, pointsFor } from "../services/predictionRules.js";

const match = { status: "LIVE", currentInnings: 1, cycle: 1, legalBalls: 0,
    currentOverDeliveries: 0, maxOvers: 20 };
assert.equal(nextTarget(match).over, 1);
match.currentOverDeliveries = 1; // wide, zero legal balls
assert.equal(nextTarget(match).over, 2);
match.legalBalls = 6;
match.currentOverDeliveries = 0;
assert.equal(nextTarget(match).over, 2);
match.currentOverDeliveries = 1; // no-ball at start of over 2
assert.equal(nextTarget(match).over, 3);
match.legalBalls = 114;
assert.equal(nextTarget(match), null);
Object.assign(match, { currentInnings: 2, legalBalls: 0, currentOverDeliveries: 0 });
assert.deepEqual(nextTarget(match), { cycle: 1, innings: 2, over: 1 });
match.status = "COMPLETED";
assert.equal(nextTarget(match), null);
assert.deepEqual([0, 5, 6, 10, 11, 30].map(bucketFor),
    ["0-5", "0-5", "6-10", "6-10", "11+", "11+"]);
assert.deepEqual(buckets.map(g => buckets.map(a => pointsFor(g, a))),
    [[10,3,0], [3,10,3], [0,3,10]]);
console.log("PASS: target, first wide/no-ball, innings, boundaries, scoring");
