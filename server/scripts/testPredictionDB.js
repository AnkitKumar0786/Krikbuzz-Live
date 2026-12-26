// Run on a development replica set. Only the unique test match is removed.
import "dotenv/config";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import connectDB from "../config/db.js";
import Match from "../models/match.model.js";
import Ball from "../models/ball.model.js";
import Prediction from "../models/prediction.model.js";
import { india, australia } from "../data/teams.js";
import { createMatch } from "../services/matchEngine.service.js";
import { commitDelivery } from "../services/match.service.js";
import { submitPrediction, getLeaderboard, settlePredictions } from "../services/prediction.service.js";
import { bucketFor, pointsFor } from "../services/predictionRules.js";

const matchId = "test" + new mongoose.Types.ObjectId().toString();
const fan = name => ({ name, _id: new mongoose.Types.ObjectId() });
const alice = fan("Alice");
const body = { cycle: 1, innings: 1, over: 1, bucket: "0-5" };
const submit = (user, changes = {}) => submitPrediction(matchId, user, { ...body, ...changes });
await connectDB();
let created = false;
try {
    await Prediction.createIndexes();
    await Match.create(createMatch(india, australia, 20, matchId));
    created = true;
    assert.equal((await submit(alice, { bucket: "bad" })).status, 400);
    const duplicate = await Promise.all([submit(alice), submit(alice)]);
    assert.deepEqual(duplicate.map(r => r.status).sort(), [201,409]);
    assert.equal((await submit(fan("Bob"), { bucket: "11+" })).status, 201);
    const [first, race] = await Promise.all([commitDelivery(matchId), submit(fan("Cara"))]);
    assert.ok([201,409].includes(race.status));
    assert.equal((await submit(fan("Late"))).status, 409);
    let result = first;
    for (let i = 0; i < 60 && !result.overCompleted && !result.inningsCompleted; i++) {
        result = await commitDelivery(matchId);
    }
    assert.ok(result.overCompleted || result.inningsCompleted);
    const board = await getLeaderboard(matchId, 1);
    assert.equal(board.length, race.status === 201 ? 3 : 2);
    for (const row of board) {
        const guess = row.name === "Bob" ? "11+" : "0-5";
        assert.equal(row.points, pointsFor(guess, bucketFor(result.overRuns)));
    }
    await Match.db.transaction(session => settlePredictions(result, session));
    assert.deepEqual(await getLeaderboard(matchId, 1), board);
    assert.deepEqual(await getLeaderboard(matchId, 2), []);
    console.log("PASS: duplicate, concurrent first delivery, lock, scoring, retry, cycle");
} finally {
    try {
        if (created) {
            await Prediction.deleteMany({ matchId });
            await Ball.deleteMany({ matchId });
            await Match.deleteOne({ matchId });
        }
    } finally {
        await mongoose.disconnect();
    }
}
