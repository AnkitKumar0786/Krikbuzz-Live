import { randomUUID } from "node:crypto";

// Keep capacity for interactive chat even when the demo runs all day.
// Reserve before sending because failed requests can count against the quota.
const limits = { commentary: 24, recap: 96, ask: 80, chat: 250 };
const day = 86_400_000;
const minute = 60_000;
let bus;
export function useAiBus(value) { bus = value; }

const reserveScript = `
local now = redis.call('TIME')
local ms = now[1]*1000 + math.floor(now[2]/1000)
if redis.call('EXISTS', KEYS[3]) == 1 then return 0 end
for i = 1,2 do
  redis.call('ZREMRANGEBYSCORE',KEYS[i],'-inf',ms-tonumber(ARGV[i]))
  if redis.call('ZCARD',KEYS[i]) >= tonumber(ARGV[i+2]) then return 0 end
end
for i = 1,2 do
  redis.call('ZADD',KEYS[i],ms,ARGV[5])
  redis.call('PEXPIRE',KEYS[i],ARGV[i])
end
return 1`;

let recent = [], blockedUntil = 0;
export async function reserve(kind, now = Date.now()) {
  if (!Object.hasOwn(limits, kind) || now < blockedUntil) return false;
  if (bus) {
    const prefix = bus.prefix + ":gemini:";
    return Boolean(await bus.redis.eval(reserveScript, {
      keys: [prefix + "minute", prefix + kind, prefix + "pause"],
      arguments: [String(minute),String(day),"12",String(limits[kind]),randomUUID()]
    }));
  }
  recent = recent.filter(r => now - r.at < day);
  if (recent.filter(r => now - r.at < minute).length >= 12 ||
      recent.filter(r => r.kind === kind).length >= limits[kind]) return false;
  recent.push({kind, at: now});
  return true;
}

export async function pause(ms) {
  blockedUntil = Date.now() + ms;
  if (bus) await bus.redis.set(bus.prefix + ":gemini:pause","1",{ PX: ms });
}
