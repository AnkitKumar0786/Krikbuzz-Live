import { queueWicket } from "./wicketPush.js";
import { claimTick } from "./clusterClock.js";
import Recap from "../models/recap.model.js";
import { recapJob } from "./recap.service.js";
import Match from "../models/match.model.js";
import Ball from "../models/ball.model.js";

import { india, australia } from "../data/teams.js";
import { generateDelivery } from "../utils/deliveryGenerator.js";

import {
  createMatch,
  restartMatch,
  applyDelivery,
} from "./matchEngine.service.js";

import Prediction from "../models/prediction.model.js";
import { settlePredictions } from "./prediction.service.js";

const fields = "-_id -__v -createdAt -updatedAt";

export async function initializeDemoMatch() {
  // Ensure database indexes exist
  await Match.createIndexes();

  await Ball.createIndexes();
  await Prediction.createIndexes();
  await Recap.createIndexes();

  const matchId = "demo";

  // Find existing match
  const existing = await Match.findOne({
    matchId,
  })
    .select(fields)
    .lean();

  if (existing) {
    return existing;
  }

  // Prevent accidental sequence reset
  if (await Ball.exists({ matchId })) {
    const concurrent = await Match.findOne({ matchId }).select(fields).lean();
    if (concurrent) return concurrent;

    throw new Error(
      "Missing demo snapshot with existing history. Restore the snapshot before starting.",
    );
  }

  // Create match only if it doesn't exist
  try {
    await Match.updateOne(
      { matchId },

      {
        $setOnInsert: createMatch(india, australia),
      },

      {
        upsert: true,
        runValidators: true,
      },
    );
  } catch (e) {
    if (e.code !== 11000) throw e;
  }

  return Match.findOne({ matchId }).select(fields).lean();
}

export async function commitDelivery(matchId = "demo", tick = null) {
  // Preserve the random draw if transaction retries
  const roll = Math.random();

  return Match.db.transaction(
    async (session) => {
      // Reserving the due time and writing the ball commit or roll back together.
      if (tick && !(await claimTick(session, tick.owner, tick.interval)))
        return null;

      // Read current match
      const saved = await Match.findOne({
        matchId,
      })
        .select(fields)
        .session(session)
        .lean();

      if (!saved) {
        throw new Error("Unknown match: " + matchId);
      }

      // Restart completed match automatically
      const state = saved.status === "COMPLETED" ? restartMatch(saved) : saved;

      // Generate next delivery
      const outcome = generateDelivery(state, () => roll);

      // Apply cricket scoring engine
      const result = applyDelivery(state, outcome);

      // Update match state
      const write = await Match.updateOne(
        {
          matchId,
          lastSeq: saved.lastSeq,
        },

        {
          $set: result.updatedMatch,
          $inc: { __v: 1 },
        },

        {
          session,
          runValidators: true,
        },
      );

      if (write.matchedCount !== 1) {
        throw new Error("Stale match state");
      }

      // Insert ball document
      const [record] = await Ball.create([result.ball], { session });

      // Score before the delivery transaction commits.
      await settlePredictions(result, session);
      if (result.ball.isWicket) await queueWicket(result.ball, session);
      if (result.inningsCompleted) {
        await Recap.create([recapJob(result)], { session });
      }

      return {
        ...result,
        ball: record.toObject(),
      };
    },

    {
      readPreference: "primary",

      writeConcern: {
        w: "majority",
      },
    },
  );
}
