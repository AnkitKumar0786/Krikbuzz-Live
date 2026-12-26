import { origin } from "./api";
const key = "krikbuzz:score:v1:" + origin;

export function readSaved() {
  try {
    const entry = JSON.parse(localStorage.getItem(key));
    const m = entry?.match;
    if (
      m?.matchId === "demo" &&
      m.score &&
      m.teamA &&
      m.teamB &&
      Array.isArray(m.battingStats) &&
      Array.isArray(m.bowlingStats) &&
      Array.isArray(m.completedInnings) &&
      Array.isArray(entry.balls)
    )
      return entry;
  } catch {}
  return null;
}

export function savePublicScore(match, balls) {
  // Only data from the public match stream. Never persist auth, chat or API responses here.
  const entry = {
    match,
    balls: balls
      .filter((b) => b.cycle === match.cycle && b.seq <= match.lastSeq)
      .slice(-6),
    savedAt: Date.now(),
  };
  try {
    const old = readSaved();
    if (
      old?.match?.lastSeq > match.lastSeq &&
      old.match.cycle === match.cycle &&
      old.match._id === match._id &&
      Date.now() - old.savedAt < 30000
    )
      return old;
    if (old?.match?.lastSeq === match.lastSeq) entry.savedAt = old.savedAt;
    localStorage.setItem(key, JSON.stringify(entry));
    return entry;
  } catch {
    return null;
  }
}
export const worker =
  import.meta.env.PROD && window.isSecureContext && "serviceWorker" in navigator
    ? navigator.serviceWorker
        .register("/sw.js", { updateViaCache: "none" })
        .then(() => navigator.serviceWorker.ready)
        .catch(() => null)
    : Promise.resolve(null);
