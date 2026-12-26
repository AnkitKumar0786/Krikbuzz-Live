import { applyBall } from "./score";
import { useState, useEffect } from "react";
import { api, base, origin } from "./api";

function merge(old, incoming, key, limit) {
  const map = new Map(old.map((x) => [x[key], x]));
  for (const x of incoming) {
    const prev = map.get(x[key]);
    if (!prev?.commentary || x.commentary) map.set(x[key], x);
  }
  return [...map.values()]
    .sort((a, b) =>
      key === "seq"
        ? a.seq - b.seq
        : a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
    )
    .slice(-limit);
}


function combineRecaps(previous, incoming, cycle) {
  const entries = new Map();
  for (const item of [...previous, ...incoming]) {
    if (item.cycle < cycle - 1 || item.cycle > cycle) continue;
    const key = item.cycle + "-" + item.innings;
    if (item.source !== "PENDING" || !entries.has(key)) entries.set(key, item);
  }
  return [...entries.values()].sort(
    (a, b) => b.cycle - a.cycle || b.innings - a.innings,
  );
}

export function useMatch() {
  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [messages, setMessages] = useState([]);
  const [recaps, setRecaps] = useState(null);
  const [board, setBoard] = useState([]);
  const [status, setStatus] = useState("Connecting");
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);

  useEffect(() => {
    let stopped = false,
      socket,
      timer,
      cursor,
      cycle,
      generation = 0,
      boardVersion = 0,
      delay = 800;
    function reset(next) {
      cycle = next;
      setMessages([]);
      setBalls([]);
      setBoard([]);
      setRecaps((old) => old && combineRecaps(old, [], next));
    }
    async function recover() {
      const version = ++generation,
        stamp = boardVersion;
      try {
        const [history, chat, ranks, reports] = await Promise.allSettled([
          api(base + "/balls?since=" + Math.max(0, cursor - 60)),
          api(base + "/chat"),
          api(base + "/leaderboard"),
          api(base + "/recaps"),
        ]);
        if (stopped || version !== generation) return;
        if (reports.value)
          setRecaps((old) =>
            combineRecaps(old ?? [], reports.value.recaps, cycle),
          );
        if (history.value)
          setBalls((old) =>
            merge(
              old,
              history.value.balls.filter(
                (b) => b.cycle === cycle && b.seq <= cursor,
              ),
              "seq",
              60,
            ),
          );
        if (chat.value)
          setMessages((old) =>
            merge(
              old,
              chat.value.messages.filter((m) => m.cycle === cycle),
              "id",
              50,
            ),
          );
        if (ranks.value?.cycle === cycle && stamp === boardVersion)
          setBoard(ranks.value.leaderboard);
        setError(
          [history, chat, ranks, reports].find((r) => r.reason)?.reason
            .message || "",
        );
      } catch (e) {
        if (!stopped) setError(e.message);
      }
    }
    async function connect() {
      if (stopped || !navigator.onLine) return;
      try {
        if (cursor === undefined) {
          const { match: m } = await api(base);
          if (stopped || !navigator.onLine) return;
          setMatch(m);
          cursor = m.lastSeq;
          reset(m.cycle);
        }
        const ws = new WebSocket(
          origin.replace(/^http/, "ws") + "/ws?matchId=demo&since=" + cursor,
        );
        socket = ws;
        ws.onopen = () => {
          if (stopped) return;
          setStatus("Live");
          recover();
        };
        ws.onmessage = ({ data }) => {
          if (stopped || ws.readyState !== 1) return;
          const e = JSON.parse(data);
          if (e.type === "ball") {
            if (e.seq <= cursor) return;
            if (e.seq !== cursor + 1) {
              ws.close();
              return;
            }
            delay = 800;
            cursor = e.seq;
            if (e.cycle !== cycle) {
              reset(e.cycle);
              recover();
            }
            // Alert only on fresh, contiguous socket deliveries. Never on REST history.
            if (
              e.isWicket &&
              Math.abs(Date.now() - Date.parse(e.createdAt)) < 10000
            ) {
              window.dispatchEvent(
                new CustomEvent("krikbuzz-wicket", { detail: e }),
              );
            }
            setBalls((old) => merge(old, [e], "seq", 60));
            // Update immediately, including during replay.
            setMatch((m) => applyBall(m, e));
            return;
          }
          if (e.type === "recap") {
            setRecaps((old) => combineRecaps(old ?? [], [e], cycle));
            return;
          }
          if (e.cycle !== cycle) return;
          if (e.type === "chat")
            setMessages((old) => merge(old, [e], "id", 50));
          if (e.type === "leaderboard") {
            boardVersion++;
            setBoard(e.leaderboard);
          }
          if (e.type === "commentary")
            setBalls((old) =>
              old.map((b) =>
                b.seq === e.seq ? { ...b, ...e, type: "ball" } : b,
              ),
            );
        };
        ws.onclose = (e) => {
          if (e.code === 1008) cursor = undefined;
          reconnect();
        };
      } catch (e) {
        if (!stopped) {
          setError(e.message);
          reconnect();
        }
      }
    }
    function reconnect() {
      if (stopped || !navigator.onLine) return;
      setStatus("Reconnecting");
      timer = setTimeout(connect, delay);
      delay = Math.min(delay * 2, 10000);
    }
    function lost() {
      clearTimeout(timer);
      socket?.close();
      setStatus("Reconnecting");
    }
    function restored() {
      clearTimeout(timer);
      if (!socket || socket.readyState === WebSocket.CLOSED) connect();
    }
    window.addEventListener("offline", lost);
    window.addEventListener("online", restored);
    connect();
    return () => {
      window.removeEventListener("offline", lost);
      window.removeEventListener("online", restored);
      stopped = true;
      clearTimeout(timer);
      socket?.close();
    };
  }, [attempt]);

  // Reconcile innings changes and player stats. Ignore stale REST responses.
  useEffect(() => {
    if (!match || match.status !== "FINISHING") return;
    let cancelled = false;
    const timer = setTimeout(
      () =>
        api(base)
          .then(({ match: m }) => {
            if (!cancelled)
              setMatch((old) => (old.lastSeq === m.lastSeq ? m : old));
          })
          .catch((e) => {
            if (!cancelled) setError(e.message);
          }),
      150,
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [match?.lastSeq, attempt]);
  return {
    match,
    balls,
    messages,
    board,
    recaps,
    status,
    error,
    retry: () => retry((x) => x + 1),
  };
}
