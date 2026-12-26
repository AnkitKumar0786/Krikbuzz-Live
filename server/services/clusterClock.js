import mongoose from "mongoose";
import { randomUUID } from "node:crypto";

// A shared clock for one automatic demo. All times use MongoDB server time.
const clocks = () => mongoose.connection.db.collection("simulationClocks");
const id = "demo";
const epoch = new Date(0);

export async function claimTick(session, owner, interval) {
  const result = await clocks().updateOne(
    {
      _id: id,
      owner,
      $expr: {
        $and: [{ $gt: ["$expires", "$$NOW"] }, { $lte: ["$due", "$$NOW"] }],
      },
    },
    [{ $set: { due: { $add: ["$$NOW", interval] } } }],
    { session },
  );
  return result.matchedCount === 1;
}

export async function startClock(interval, onGain, onLoss, tick) {
  if (!Number.isInteger(interval) || interval < 100 || interval > 3000)
    throw Error("Invalid BALL_INTERVAL_MS");
  const owner = randomUUID();
  const clock = clocks();
  try {
    await clock.updateOne(
      { _id: id },
      { $setOnInsert: { expires: epoch, due: epoch } },
      { upsert: true },
    );
  } catch (e) {
    if (e.code !== 11000) throw e;
  }
  let active = false,
    stopped = false,
    timer,
    pending;
  async function lose() {
    if (active) {
      active = false;
      await onLoss();
    }
  }
  async function step() {
    let delay = 220;
    try {
      const doc = await clock.findOneAndUpdate(
        {
          _id: id,
          $or: [{ owner }, { $expr: { $lte: ["$expires", "$$NOW"] } }],
        },
        [
          {
            $set: {
              owner,
              expires: { $add: ["$$NOW", 1200] },
              checked: "$$NOW",
            },
          },
        ],
        { returnDocument: "after", includeResultMetadata: false },
      );
      if (!doc) {
        await lose();
        return;
      }
      if (!active) {
        await onGain();
        active = true;
      }
      const wait = doc.due - doc.checked;
      if (wait <= 0 && !stopped) {
        const started = Date.now();
        await tick(owner);
        delay = Math.min(
          delay,
          Math.max(10, interval - (Date.now() - started)),
        );
      } else delay = Math.min(delay, Math.max(10, wait));
    } catch (e) {
      console.error("Demo clock:", e.message);
      await lose();
    } finally {
      if (!stopped) timer = setTimeout(run, delay);
    }
  }
  function run() {
    pending = step().catch((e) =>
      console.error("Clock transition:", e.message),
    );
  }
  run();
  return {
    get active() {
      return active;
    },
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await pending;
      await lose();
      await clock.updateOne({ _id: id, owner }, { $set: { expires: epoch } });
    },
  };
}
