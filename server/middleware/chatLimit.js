import { randomUUID } from "node:crypto";
// In-memory sliding window. One server process, one quota per identity.
export function slidingLimit(limit, windowMs, now = Date.now) {
    const entries = new Map();
    function prune(times, time) {
        return times.filter((t) => t > time - windowMs);
    }
    const timer = setInterval(() => {
        const time = now();
        for (const [id, times] of entries) {
            if (!prune(times, time).length) entries.delete(id);
        }
    }, windowMs);
    timer.unref();

    return (req, res, next) => {
        const id = String(req.user?._id ?? req.ip);
        const time = now();
        const times = prune(entries.get(id) ?? [], time);
        if (times.length >= limit) {
            res.set(
                "Retry-After",
                String(Math.ceil((times[0] + windowMs - time) / 1000)),
            );
            return res
                .status(429)
                .json({ message: "Too many requests. Try again shortly." });
        }
        times.push(time);
        entries.set(id, times);
        return next();
    };
}

// One atomic sliding window, timed by Redis so node clock skew doesn't matter.

const windowScript = `
local t = redis.call('TIME')
local now = tonumber(t[1])*1000 + math.floor(tonumber(t[2])/1000)
local width = tonumber(ARGV[1])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now-width)
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[2]) then
  local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  return math.ceil((tonumber(oldest[2])+width-now)/1000)
end
redis.call('ZADD', KEYS[1], now, ARGV[3])
redis.call('PEXPIRE', KEYS[1], width)
return 0
`;

export function sharedLimit(kind, limit, width) {
    const local = slidingLimit(limit, width);
    return async (req, res, next) => {
        const bus = req.app.locals.bus;
        if (!bus) return local(req, res, next);
        const id = kind === "chat" ? String(req.user._id) : req.ip;
        let seconds;
        try {
            seconds = await bus.redis.eval(windowScript, {
                keys: [bus.prefix + ":quota:" + kind + ":" + id],
                arguments: [String(width), String(limit), randomUUID()],
            });
        } catch {
            return res
                .status(503)
                .json({ message: "Rate limit service unavailable. Please retry." });
        }
        if (seconds) {
            res.set("Retry-After", String(seconds));
            return res
                .status(429)
                .json({ message: "Too many requests. Try again shortly." });
        }
        return next();
    };
}
export const chatLimit = sharedLimit("chat", 5, 10000);
export const askLimit = sharedLimit("ask", 10, 60000);
