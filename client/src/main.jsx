import { readSaved, savePublicScore } from "./offline";
import { Alerts, stopAlerts } from "./Alerts";
import "./offline.css";
import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import { api, base } from "./api";
import { useMatch } from "./useMatch";
import "./style.css";
import "./recaps.css";

function Form({ children, submit, label, reset = false }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function send(e) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setError("");
    try {
      await submit(Object.fromEntries(new FormData(form)));
      if (reset) form.reset();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={send}>
      {children}
      <button disabled={busy}>{busy ? "Sending…" : label}</button>
      {error && <small role="alert">{error}</small>}
    </form>
  );
}

function Auth({ onUser, close }) {
  const [signup, toggle] = useState(false);
  const dialog = useRef();
  useEffect(() => {
    dialog.current.showModal();
  }, []);
  const title = signup ? "Create account" : "Sign in";
  return (
    <dialog ref={dialog} onCancel={close} aria-label={title}>
      <div className="row">
        <h2>{title}</h2>
        <button className="plain" onClick={close}>
          Close
        </button>
      </div>
      <Form
        key={title}
        label={title}
        submit={async (body) => {
          const { token, user } = await api(
            "/auth/" + (signup ? "signup" : "login"),
            body,
          );
          sessionStorage.setItem("token", token);
          onUser(user);
          close();
        }}
      >
        {signup && (
          <input
            required
            name="name"
            minLength={2}
            maxLength={50}
            autoComplete="name"
            aria-label="Name"
            placeholder="Display name"
          />
        )}
        <input
          required
          name="email"
          type="email"
          autoComplete="email"
          aria-label="Email"
          placeholder="Email"
        />
        <input
          required
          name="password"
          minLength={8}
          type="password"
          autoComplete={signup ? "new-password" : "current-password"}
          aria-label="Password"
          placeholder="Password · 8+ characters"
        />
      </Form>
      <button className="plain" onClick={() => toggle(!signup)}>
        {signup ? "Already registered? Sign in" : "New here? Create account"}
      </button>
    </dialog>
  );
}

function mark(b) {
  return { WICKET: "W", WIDE: "Wd", NO_BALL: "Nb" }[b.event] ?? b.totalRuns;
}

function Chip({ b }) {
  return <strong className={"chip " + b.event}>{mark(b)}</strong>;
}

function Score({ m, balls }) {
  const s = m.score;
  const batters = m.battingStats.filter((p) => p.hasBatted && !p.isOut);
  const bowler = m.bowlingStats.find((p) => p.playerId === m.currentBowlerId);
  const recent = balls.filter((b) => b.innings === m.currentInnings).slice(-6);
  const need = m.target != null ? Math.max(0, m.target - s.runs) : null;
  const left = m.maxOvers * 6 - s.legalBalls;
  return (
    <section className="hero">
      <div className="pitch">
        <div>
          <div className="eyebrow">
            Demo {m.cycle}　·　{m.maxOvers} overs　·　Innings {m.currentInnings}
          </div>
          <h1>
            {m.teamA.name} <i>vs</i> {m.teamB.name}
          </h1>
          <div className="score" aria-live="polite" aria-atomic="true">
            {m.battingTeam}{" "}
            <b>
              {s.runs}/{s.wickets}
            </b>{" "}
            <span>{s.overs} ov</span>
          </div>
          <div className="metrics">
            <span>
              Run rate <b>{Number(s.runRate).toFixed(2)}</b>
            </span>
            <span>
              Extras <b>{m.extras}</b>
            </span>
            {need !== null && (
              <>
                <span>
                  Target <b>{m.target}</b>
                </span>
                {left > 0 && !m.result && (
                  <span>
                    Required <b>{((need * 6) / left).toFixed(2)}</b>
                  </span>
                )}
              </>
            )}
          </div>
          {(m.result || need !== null) && (
            <p className="chase">
              {m.result ||
                m.battingTeam +
                " need " +
                need +
                " runs from " +
                left +
                " balls"}
            </p>
          )}
        </div>
        <div className="last">
          <div className="eyebrow">Last six deliveries</div>
          <div className="recent">
            {Array.from({ length: 6 }, (_, i) =>
              recent[i] ? (
                <Chip key={recent[i].seq} b={recent[i]} />
              ) : (
                <span className="ghost" aria-hidden="true" key={"empty" + i}>
                  ·
                </span>
              ),
            )}
          </div>
        </div>
      </div>
      {m.status === "LIVE" && (
        <div className="players">
          <div>
            <div className="label">At the crease</div>
            {batters.map((p) => (
              <div className="row" key={p.playerId}>
                <span>{p.name}</span>
                <b>
                  {p.runs} <small>({p.balls})</small>
                </b>
              </div>
            ))}
          </div>
          <div>
            <div className="label">Bowling</div>
            {bowler ? (
              <>
                <div className="row">
                  <span>{bowler.name}</span>
                  <b>
                    {bowler.wickets}/{bowler.runsConceded}
                  </b>
                </div>
                <small>
                  {Math.floor(bowler.legalBalls / 6)}.{bowler.legalBalls % 6}{" "}
                  overs
                </small>
              </>
            ) : (
              <span>Over complete</span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function Ask({ m, answer, setAnswer }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const field = useRef();
  async function ask(question) {
    if (!question.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await api(base + "/ask", { question });
      setAnswer({ ...result, cycle: m.cycle, question });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const prompts = [
    "Who is bowling right now?",
    "Who is on strike?",
    "Who is the top scorer?",
    "What is the current partnership?",
    "Who hit the last boundary?",
    "Who hit the most sixes?",
    "Who is the most economical bowler?",
    "What happened on the last ball?",
    "How many runs this over?",
    ...(m.legalBalls >= 30 ? ["How many runs in the last 5 overs?"] : []),
    ...(m.battingStats.filter((p) => p.hasBatted).length >= 2
      ? ["Compare " + m.battingStats[0].name + " and " + m.battingStats[1].name]
      : []),
    m.target != null ? "How many runs are needed?" : "How many balls are left?",
  ];
  return (
    <>
      <h2>Ask the match</h2>
      <p>
        Ask about this match’s score, players or chase. Answers reflect the
        moment you ask. Try “What happened on ball 7.3?” for the third legal
        ball of the eighth over.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(field.current.value);
        }}
      >
        <input
          ref={field}
          required
          name="question"
          aria-label="Question"
          maxLength={300}
          placeholder="Ask a match question"
        />
        <button disabled={busy}>Ask</button>
      </form>
      <div role="status">
        {busy ? (
          <p>Checking match data…</p>
        ) : (
          !error &&
          answer?.cycle === m.cycle && (
            <div className="answer">
              <small>{answer.question}</small>
              <strong>{answer.answer}</strong>
            </div>
          )
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="label">Try a question</div>
      <div className="suggest">
        {prompts.map((q) => (
          <button
            key={q}
            disabled={busy}
            onClick={() => {
              field.current.value = q;
              ask(q);
            }}
          >
            {q}
          </button>
        ))}
      </div>
    </>
  );
}

function Predict({ m, user, login, live }) {
  const over =
    Math.floor(m.score.legalBalls / 6) +
    1 +
    Number(m.currentOverDeliveries > 0);
  const key = [user?.id, m.cycle, m.currentInnings, over].join("-");
  const [pick, setPick] = useState({}),
    [busy, setBusy] = useState(false);
  async function vote(bucket) {
    if (!user) return login();
    setBusy(true);
    try {
      await api(base + "/predictions", {
        cycle: m.cycle,
        innings: m.currentInnings,
        over,
        bucket,
      });
      setPick({
        key,
        bucket,
        ok: true,
        text: "Prediction saved · " + bucket + " runs",
      });
    } catch (e) {
      setPick({ key, text: e.message });
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="predict">
      <h2>Predict the over</h2>
      {over > m.maxOvers || m.status !== "LIVE" ? (
        <p>Waiting for the next innings.</p>
      ) : (
        <>
          <p>
            Runs in over <b>{over}</b> of innings {m.currentInnings}?
          </p>
          <div className="picks">
            {["0-5", "6-10", "11+"].map((b) => (
              <button
                key={b}
                aria-pressed={pick.key === key && pick.bucket === b}
                disabled={!live || busy || (pick.key === key && pick.ok)}
                onClick={() => vote(b)}
              >
                {b}
              </button>
            ))}
          </div>
          <p role="status">
            {pick.key === key ? pick.text : "Exact +10 · Adjacent +3"}
          </p>
        </>
      )}
    </section>
  );
}

function Card({ m }) {
  const rows = [...m.completedInnings];
  if (!rows.some((i) => i.innings === m.currentInnings))
    rows.push({ ...m, innings: m.currentInnings });
  return rows.reverse().map((i) => (
    <article key={i.innings}>
      <h2>
        {i.battingTeam} · {i.runs}/{i.wickets}
      </h2>
      <table>
        <thead>
          <tr>
            <th>Batter</th>
            <th>R</th>
            <th>B</th>
            <th>4s</th>
            <th>6s</th>
            <th title="Strike rate">SR</th>
          </tr>
        </thead>
        <tbody>
          {i.battingStats
            .filter((p) => p.hasBatted)
            .map((p) => (
              <tr key={p.playerId}>
                <td>
                  {p.name}
                  {!p.isOut && " *"}
                </td>
                <td>{p.runs}</td>
                <td>{p.balls}</td>
                <td>{p.fours}</td>
                <td>{p.sixes}</td>
                <td>{p.balls ? ((100 * p.runs) / p.balls).toFixed(1) : "–"}</td>
              </tr>
            ))}
        </tbody>
      </table>
      <p>* Not out · Extras {i.extras}</p>
      <table>
        <thead>
          <tr>
            <th>Bowler</th>
            <th>Ov</th>
            <th>R</th>
            <th>W</th>
            <th>Economy</th>
          </tr>
        </thead>
        <tbody>
          {i.bowlingStats
            .filter((p) => p.legalBalls || p.runsConceded || p.wickets)
            .map((p) => (
              <tr key={p.playerId}>
                <td>{p.name}</td>
                <td>
                  {Math.floor(p.legalBalls / 6)}.{p.legalBalls % 6}
                </td>
                <td>{p.runsConceded}</td>
                <td>{p.wickets}</td>
                <td>
                  {p.legalBalls
                    ? ((6 * p.runsConceded) / p.legalBalls).toFixed(2)
                    : "–"}
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    </article>
  ));
}

function Recaps({ m, recaps, error }) {
  return (
    <div className="reports">
      <h2>Innings recaps</h2>
      <p>From this demo and the previous match</p>
      <div role="status">
        {!recaps && !error && <p>Loading recaps…</p>}
        {!recaps && error && <p>Recaps unavailable. Use Retry above.</p>}
        {recaps && !recaps.some((r) => r.cycle === m.cycle) && (
          <p className="waiting">
            {m.currentInnings === 1 && m.status === "LIVE"
              ? "The first recap will appear when this innings ends."
              : "Waiting for the current recap…"}
          </p>
        )}
        {recaps?.map((r) => (
          <article key={r.cycle + "-" + r.innings}>
            <div className="label">
              Demo {r.cycle} · Innings {r.innings} · {r.team}
            </div>
            {r.source === "PENDING" ? (
              <p>Preparing highlights…</p>
            ) : (
              <>
                <h3>{r.summary}</h3>
                <ol>
                  {r.highlights.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ol>
                <small>
                  {r.source === "GEMINI"
                    ? "Selected by Gemini"
                    : "Match data recap"}{" "}
                  · Through delivery #{r.asOfSeq}
                </small>
              </>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}
function App() {
  const {
    match: m,
    balls,
    messages,
    board,
    recaps,
    status,
    error,
    retry,
  } = useMatch();
  const [user, setUser] = useState(null),
    [auth, setAuth] = useState(false);
  const [tab, setTab] = useState(
    new URLSearchParams(location.search).get("view") === "scorecard"
      ? "Scorecard"
      : "Feed",
  ),
    [answer, setAnswer] = useState(null);
  const [saved, setSaved] = useState(readSaved);
  const [online, setOnline] = useState(navigator.onLine);
  const offline =
    !online || status === "Reconnecting" || (!m && saved && status !== "Live");
  useEffect(() => {
    const change = () => setOnline(navigator.onLine);
    const open = (e) => {
      if (e.data?.type === "show-scorecard") setTab("Scorecard");
    };
    window.addEventListener("online", change);
    window.addEventListener("offline", change);
    navigator.serviceWorker?.addEventListener("message", open);
    return () => {
      window.removeEventListener("online", change);
      window.removeEventListener("offline", change);
      navigator.serviceWorker?.removeEventListener("message", open);
    };
  }, []);
  useEffect(() => {
    if (m && status === "Live") setSaved(savePublicScore(m, balls));
  }, [m, balls, status]);
  const login = () => setAuth(true);
  useEffect(() => {
    if (!user) return;
    // The API verifies the JWT. This timer only clears local UI on expiry.
    const token = sessionStorage.token;
    try {
      const data = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      const until = JSON.parse(atob(data)).exp * 1000;
      if (!Number.isFinite(until)) return;
      let timer;
      const check = () => {
        if (sessionStorage.token !== token) return;
        if (Date.now() < until) {
          timer = setTimeout(check, Math.min(2e9, until - Date.now()));
        } else {
          sessionStorage.removeItem("token");
          window.dispatchEvent(new Event("expired"));
        }
      };
      check();
      return () => clearTimeout(timer);
    } catch { /* Auth responses still control access. */ }
  }, [user]);
  useEffect(() => {
    const expired = () => { void stopAlerts(); setUser(null); };
    window.addEventListener("expired", expired);
    if (sessionStorage.token)
      api("/auth/me")
        .then((r) => setUser(r.user))
        .catch(expired);
    return () => window.removeEventListener("expired", expired);
  }, []);
  return (
    <>
      <a href="#views" className="skip">
        Skip to match views
      </a>
      <header>
        <div className="row wrap">
          <strong className="logo">
            <span className="seam" aria-hidden="true" />
            Krikbuzz <em>Live</em>
          </strong>
          <span role="status" className={status === "Live" ? "green" : ""}>
            ● {online ? status : "Offline"}
          </span>
          {offline ? null : user ? (
            <button
              title={user.name}
              onClick={() => {
                void stopAlerts();
                sessionStorage.removeItem("token");
                setUser(null);
              }}
            >
              Sign out
            </button>
          ) : (
            <button onClick={login}>Sign in</button>
          )}
        </div>
      </header>
      {!offline && auth && (
        <Auth onUser={setUser} close={() => setAuth(false)} />
      )}
      <main className="wrap">
        {!offline && error && (
          <p role="alert">
            {error} <button onClick={retry}>Retry</button>
          </p>
        )}
        {offline ? (
          <>
            <div className="offline20" role="status">
              <b>
                {online ? "Reconnecting" : "Offline"} ·{" "}
                {m || saved ? "Last known score" : "No saved scorecard"}
              </b>
              {saved && (
                <time dateTime={new Date(saved.savedAt).toISOString()}>
                  Saved {new Date(saved.savedAt).toLocaleString()}
                </time>
              )}
              <p>
                {m || saved
                  ? "Live updates and interactions resume when connected."
                  : online
                    ? "The free server may be waking up. We’ll retry automatically."
                    : "Open the match online once to save it on this device."}
              </p>
              {online && <button onClick={retry}>Retry</button>}
            </div>
            {(m || saved) && (
              <>
                <Score
                  m={m ?? saved.match}
                  balls={balls.length ? balls : (saved?.balls ?? [])}
                />
                <section id="views">
                  <h2>Scorecard</h2>
                  <Card m={m ?? saved.match} />
                </section>
              </>
            )}
          </>
        ) : !m ? (
          <p role="status">Connecting to the match… The first visit can take a minute.</p>
        ) : (
          <>
            <Score m={m} balls={balls} />
            <Alerts key={user?.id ?? "guest"} user={user} login={login} saved={saved} />
            <div className={"grid " + (tab === "Feed" ? "feed" : "")}>
              <div>
                <nav id="views" aria-label="Match views">
                  {["Feed", "Scorecard", "Chat", "Ask AI", "Recaps"].map(
                    (t) => (
                      <button
                        key={t}
                        aria-pressed={tab === t}
                        onClick={() => setTab(t)}
                      >
                        {t}
                      </button>
                    ),
                  )}
                </nav>
                <section>
                  {tab === "Recaps" && (
                    <Recaps m={m} recaps={recaps} error={error} />
                  )}
                  {tab === "Feed" && (
                    <>
                      <div className="row heading">
                        <h2>Ball by ball</h2>
                        <small>Newest first</small>
                      </div>
                      {!balls.length && <p>Waiting for the first delivery…</p>}
                      {balls
                        .slice()
                        .reverse()
                        .map((b) => (
                          <div className="delivery" key={b.seq}>
                            <Chip b={b} />
                            <div>
                              <b>
                                Innings {b.innings} · Over {b.over} · Ball{" "}
                                {b.deliveryInOver}
                              </b>
                              <p>
                                {b.commentary ||
                                  b.bowler +
                                  " to " +
                                  b.batsman +
                                  " · " +
                                  b.event.replaceAll("_", " ")}
                              </p>
                            </div>
                            <b>
                              {b.score.runs}/{b.score.wickets}
                            </b>
                          </div>
                        ))}
                    </>
                  )}
                  {tab === "Scorecard" && <Card m={m} />}
                  {tab === "Chat" && (
                    <>
                      <h2>Fan chat</h2>
                      {user ? (
                        <Form
                          label="Send"
                          reset
                          submit={(body) => api(base + "/chat", body)}
                        >
                          <input
                            aria-label="Chat message"
                            name="text"
                            placeholder="Join the conversation"
                            maxLength={300}
                            required
                          />
                        </Form>
                      ) : (
                        <button onClick={login}>Sign in to chat</button>
                      )}
                      {!messages.length && <p>No messages yet.</p>}
                      <div aria-live="polite" aria-relevant="additions">
                        {messages
                          .slice()
                          .reverse()
                          .map((x) => (
                            <p className="message" key={x.id}>
                              <b>{x.name}</b>　{x.text}
                            </p>
                          ))}
                      </div>
                    </>
                  )}
                  {tab === "Ask AI" && (
                    <Ask
                      key={m.cycle}
                      m={m}
                      answer={answer}
                      setAnswer={setAnswer}
                    />
                  )}
                </section>
              </div>
              <aside>
                <Predict
                  m={m}
                  user={user}
                  login={login}
                  live={status === "Live"}
                />
                <section>
                  <h2>Leaderboard</h2>
                  {!board.length && (
                    <p>Rankings appear after a predicted over ends.</p>
                  )}
                  {board.map((r, i) => (
                    <p className="row rank" key={r.userId}>
                      <span>
                        <strong>{i + 1}</strong> {r.name}
                        {r.userId === user?.id ? " (you)" : ""}
                      </span>
                      <b>{r.points} pts</b>
                    </p>
                  ))}
                </section>
              </aside>
            </div>
          </>
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
