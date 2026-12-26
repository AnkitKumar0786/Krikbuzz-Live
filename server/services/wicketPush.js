import mongoose from "mongoose";
import webpush from "web-push";
import { protect } from "../middleware/auth.middleware.js";
import { sharedLimit } from "../middleware/chatLimit.js";

const subSchema = new mongoose.Schema(
  {
    endpoint: { type: String, required: true, unique: true },
    keys: { auth: String, p256dh: String },
    userId: mongoose.Schema.Types.ObjectId,
    validUntil: Date,
  },
  { timestamps: true },
);
const jobSchema = new mongoose.Schema(
  {
    seq: { type: Number, unique: true },
    payload: String,
    expiresAt: { type: Date, expires: 0 },
  },
  { timestamps: true },
);
export const Device = mongoose.model("WicketDevice", subSchema);
export const Job = mongoose.model("DemoWicket", jobSchema);

export function enabled() {
  return Boolean(
    process.env.VAPID_PUBLIC_KEY &&
    process.env.VAPID_PRIVATE_KEY &&
    process.env.VAPID_SUBJECT,
  );
}

// Only allow HTTPS endpoints belonging to browser push providers.
export function parseDevice(value) {
  const { endpoint, keys } = value ?? {};
  if (typeof endpoint !== "string" || endpoint.length > 2048) return null;
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    return null;
  }
  const host = url.hostname;
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    url.hash ||
    url.pathname === "/" ||
    !(
      host === "fcm.googleapis.com" ||
      host === "updates.push.services.mozilla.com" ||
      host === "web.push.apple.com" ||
      host.endsWith(".push.apple.com") ||
      host.endsWith(".notify.windows.com")
    )
  )
    return null;
  function valid(s, n) {
    return (
      typeof s === "string" &&
      /^[A-Za-z0-9_-]+$/.test(s) &&
      Buffer.from(s, "base64url").length === n
    );
  }
  if (
    !valid(keys?.auth, 16) ||
    !valid(keys?.p256dh, 65) ||
    Buffer.from(keys.p256dh, "base64url")[0] !== 4
  )
    return null;
  return { endpoint: url.href, keys: { auth: keys.auth, p256dh: keys.p256dh } };
}
export async function installPush(app) {
  if (enabled()) {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT,
      process.env.VAPID_PUBLIC_KEY,
      process.env.VAPID_PRIVATE_KEY,
    );
  } else
    console.warn(
      "Push disabled. Configure the three VAPID variables to enable wicket alerts.",
    );
  await Promise.all([Device.createIndexes(), Job.createIndexes()]);
  const base = "/api/matches/demo/push";
  const limit = sharedLimit("push", 12, 60000);
  app.get(base, (_req, res) =>
    res.json({ publicKey: enabled() ? process.env.VAPID_PUBLIC_KEY : null }),
  );
  const handler = (fn) => async (req, res) => {
    const device = parseDevice(req.body);
    if (!device)
      return res
        .status(400)
        .json({ message: "Unsupported or invalid push subscription." });
    try {
      await fn(device, res, req);
    } catch {
      res
        .status(503)
        .json({ message: "Could not save alert preferences. Please retry." });
    }
  };
  app.post(
    base + "/subscribe",
    protect,
    limit,
    handler(async (device, res, req) => {
      if (!enabled())
        return res.status(503).json({ message: "Push is not configured." });
      await Device.updateOne(
        { endpoint: device.endpoint },
        { $set: { ...device, userId: req.user._id, validUntil: req.sessionExpires } },
        { upsert: true },
      );
      res.json({ subscribed: true });
    }),
  );
  // Never broadcast a test. Verify both browser keys against the saved device.
  const exact = (d, req) => ({
    userId: req.user._id, validUntil: { $gt: new Date() },
    endpoint: d.endpoint,
    "keys.auth": d.keys.auth,
    "keys.p256dh": d.keys.p256dh,
  });
  app.post(
    base + "/status",
    protect,
    limit,
    handler(async (d, res, req) => {
      res.json({ registered: Boolean(await Device.exists(exact(d, req))) });
    }),
  );
  app.post(
    base + "/test",
    protect,
    sharedLimit("push-test", 3, 60000),
    handler(async (d, res, req) => {
      if (!enabled())
        return res
          .status(503)
          .json({ message: "Push keys missing on this instance." });
      if (!(await Device.exists(exact(d, req))))
        return res
          .status(409)
          .json({ message: "Subscription missing. Turn alerts off, then on." });
      try {
        const receipt = await webpush.sendNotification(
          d,
          JSON.stringify({
            test: true,
            title: "Krikbuzz Live · Server test",
            body: "Web Push reached this browser. No wicket was recorded.",
          }),
          { TTL: 60, urgency: "high", timeout: 8000 },
        );
        res
          .status(202)
          .json({
            accepted: true,
            providerStatus: receipt?.statusCode ?? null,
          });
      } catch (e) {
        const status = e.statusCode;
        if (status === 410 || status === 404) {
          await Device.deleteOne(exact(d));
          return res
            .status(410)
            .json({
              message: "Expired subscription. Turn alerts off, then on.",
            });
        }
        const message = [401, 403].includes(status)
          ? "Push authentication failed. Check VAPID keys on both servers."
          : status === 429
            ? "Push provider rate limit. Retry later."
            : status
              ? "Push provider returned HTTP " + status + "."
              : "Push transport failed. Check backend connectivity and subscription keys.";
        res.status(502).json({ message });
      }
    }),
  );
  // The browser possesses the endpoint and its secret even after sign-out.
  app.post(
    base + "/unsubscribe",
    limit,
    handler(async (device, res) => {
      await Device.deleteOne({
        endpoint: device.endpoint,
        "keys.auth": device.keys.auth,
      });
      res.json({ subscribed: false });
    }),
  );
}

export function payloadFor(ball) {
  if (ball.matchId !== "demo" || !ball.isWicket) return null;
  const { runs, wickets, legalBalls } = ball.score;
  return {
    title: "Wicket! " + ball.battingTeam + " " + runs + "/" + wickets,
    body:
      ball.batsman +
      " is out · " +
      ball.bowler +
      " bowling · " +
      Math.floor(legalBalls / 6) +
      "." +
      (legalBalls % 6) +
      " overs",
    tag: "krikbuzz-demo-" + ball.seq,
    seq: ball.seq,
  };
}
export async function queueWicket(ball, session) {
  if (!enabled()) return;
  const payload = payloadFor(ball);
  if (payload)
    await Job.create(
      [
        {
          seq: ball.seq,
          payload: JSON.stringify(payload),
          expiresAt: new Date(Date.now() + 90000),
        },
      ],
      { session },
    );
}

export async function drainOne(send = webpush.sendNotification.bind(webpush)) {
  // Atomic claim across API processes. Prefer a missed alert after a crash over duplicate sends.
  const job = await Job.findOneAndDelete({ expiresAt: { $gt: new Date() } })
    .sort({ seq: 1 })
    .lean();
  if (!job) return false;
  let sent = 0,
    failed = 0;
  const devices = Device.find({ userId: { $exists: true }, validUntil: { $gt: new Date() }, createdAt: { $lte: job.createdAt } })
    .lean()
    .cursor();
  async function deliver(d) {
    const subscription = parseDevice(d);
    if (!subscription) {
      failed++;
      return;
    }
    try {
      await send(subscription, job.payload, {
        TTL: 60,
        urgency: "high",
        timeout: 5000,
      });
      sent++;
    } catch (e) {
      failed++;
      if ([404, 410].includes(e.statusCode)) {
        await Device.deleteOne({ _id: d._id, "keys.auth": d.keys.auth });
      } else console.warn("Wicket push failed", e.statusCode ?? "transport");
    }
  }
  // Bound outbound concurrency and stop delivering stale jobs.
  let batch = [];
  try {
    for await (const d of devices) {
      if (Date.now() > job.expiresAt.getTime()) break;
      batch.push(d);
      if (batch.length === 12) {
        await Promise.allSettled(batch.map(deliver));
        batch = [];
      }
    }
    await Promise.allSettled(batch.map(deliver));
  } finally {
    await devices.close();
  }
  if (process.env.PUSH_DEBUG === "true")
    console.info("Wicket push", { seq: job.seq, accepted: sent, failed });
  return true;
}
export function startPush() {
  if (!enabled()) return;
  let pending,
    timer,
    stopped = false;
  function notify() {
    if (stopped || pending) return;
    clearTimeout(timer);
    pending = (async () => {
      while (!stopped && (await drainOne())) { }
    })()
      .catch(() => console.error("Wicket worker unavailable"))
      .finally(() => {
        pending = null;
        if (!stopped) {
          timer = setTimeout(notify, 15000);
          timer.unref();
        }
      });
  }
  notify();
  return {
    notify,
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await pending;
    },
  };
}
