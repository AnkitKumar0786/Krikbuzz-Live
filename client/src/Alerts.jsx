import "./wicket.css";
import React, { useState, useEffect } from "react";
import { api, base } from "./api";
import { worker } from "./offline";

const path = base + "/push";
const consent = "krikbuzz:alerts:user";
const optedIn = user => Boolean(user?.id && sessionStorage.token &&
  sessionStorage.getItem(consent) === String(user.id));

// Unsubscribe at the browser even if the API is unreachable on sign-out.
export async function stopAlerts() {
  if (!sessionStorage.getItem(consent)) return;
  sessionStorage.removeItem(consent);
  window.dispatchEvent(new Event("alerts-off"));
  try {
    const r = await worker;
    const sub = await r?.pushManager?.getSubscription();
    if (sub) {
      void api(path + "/unsubscribe", sub.toJSON()).catch(() => {});
      await sub.unsubscribe();
    }
    for (const item of await r?.getNotifications?.() ?? []) {
      if (item.tag?.startsWith("krikbuzz-")) item.close();
    }
  } catch { /* Server expires the registration with its session. */ }
}

function bytes(text) {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(
    atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4)),
    (c) => c.charCodeAt(0),
  );
}

function WicketBanner({ user }) {

  const [ball, show] = useState(null);

  useEffect(() => {
    let timer;

    const receive = ({ detail }) => {
      if (!optedIn(user) || Notification.permission !== "granted") return;
      clearTimeout(timer);
      show(detail);
      timer = setTimeout(() => show(null), 8000);
    };

    window.addEventListener("krikbuzz-wicket", receive);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("krikbuzz-wicket", receive);
    };
  }, [user?.id]);

  if (!ball) return null;
  
  return (
    <div className="wicket-banner">
      <div role="status" aria-atomic="true">
        <strong>
          Wicket! {ball.battingTeam} {ball.score.runs}/{ball.score.wickets}
        </strong>
        <div>
          {ball.batsman} out · {ball.bowler} bowling
        </div>
        <small>Live feed · Delivery #{ball.seq}</small>
      </div>
      <button onClick={() => show(null)} aria-label="Dismiss wicket">
        ×
      </button>
    </div>
  );
}

export function Alerts({ user, login, saved }) {
  const [reg, setReg] = useState(null),
    [key, setKey] = useState(null);
  const [sub, setSub] = useState(null),
    [busy, setBusy] = useState(false);
  const [note, setNote] = useState("Checking this browser…"),
    [receipt, setReceipt] = useState("");
  const [onlineKey, setOnlineKey] = useState(false);

  useEffect(() => {
    const off = () => { setSub(null); setOnlineKey(false); setReceipt(""); };
    window.addEventListener("alerts-off", off);
    const receive = (e) => {
      if (optedIn(user) && e.data?.type === "push-receipt")
        setReceipt(e.data.text + " " + new Date().toLocaleTimeString());
    };
    navigator.serviceWorker?.addEventListener("message", receive);
    return () => {
      window.removeEventListener("alerts-off", off);
      navigator.serviceWorker?.removeEventListener("message", receive);
    };
  }, [user?.id]);

  useEffect(() => {
    let active = true;

    async function check() {
      const r = await worker;

      if (!active) return;

      setReg(r);
      if (!user) {
        setNote("Sign in and choose Get browser alerts to receive wickets.");
        return;
      }
      if (optedIn(user) && r?.getNotifications) {
        r.getNotifications()
          .then((items) => {
            const latest = items
              .filter((n) => n.tag?.startsWith("krikbuzz-demo-"))
              .sort((a, b) => b.timestamp - a.timestamp)[0];
            if (active && latest)
              setReceipt(
                (old) =>
                  old ||
                  "Browser still lists wicket #" +
                  latest.data?.seq +
                  " in its notifications.",
              );
          })
          .catch(() => { });
      }
      setOnlineKey(false);

      if (!r) {
        setNote(
          import.meta.env.DEV
            ? "Run npm run build and npm run preview for push and offline mode."
            : "Service worker unavailable. Use HTTPS or localhost.",
        );
        return;
      }

      if (!r.pushManager || !("Notification" in window)) {
        setNote("Push is unavailable in this browser.");
        return;
      }

      const existing = await r.pushManager.getSubscription();
      if (!active) return;

      setSub(optedIn(user) ? existing : null);
      const { publicKey } = await api(path);

      if (!active) return;
      setKey(publicKey);

      if (!publicKey) {
        setNote(
          "Missing VAPID settings. Restart both servers after configuring them.",
        );
        return;
      }

      if (Notification.permission === "denied") {
        setNote(
          "Notifications blocked. Reset this site's permission and reload.",
        );
        return;
      }

      if (!existing || !optedIn(user)) {
        setNote("Wicket alerts are off. Sign-out turns them off again.");
        return;
      }

      const old = existing.options?.applicationServerKey;
      const current = bytes(publicKey);

      if (
        old &&
        (old.byteLength !== current.length ||
          new Uint8Array(old).some((x, i) => x !== current[i]))
      ) {
        setNote("This browser has an old push key. Turn alerts off, then on.");
        return;
      }


      
      const result = await api(path + "/status", existing.toJSON());
      if (!active) return;
      setOnlineKey(result.registered);
      setNote(
        result.registered
          ? "Browser and server registration verified."
          : "Server registration missing. Turn alerts off, then on.",
      );
    }
    check().catch((e) => {
      if (active) setNote("Registration check failed. " + e.message);
    });
    return () => {
      active = false;
    };
  }, [user?.id]);
  async function toggle() {
    if (!sub && !user) {
      login();
      return;
    }
    setBusy(true);
    setReceipt("");
    let created;
    const token = sessionStorage.token;
    try {
      if (sub) {
        sessionStorage.removeItem(consent);
        setOnlineKey(false);
        const removal = api(path + "/unsubscribe", sub.toJSON()).catch(
          () => null,
        );
        await sub.unsubscribe();
        const removed = await removal;
        setSub(null);
        setOnlineKey(false);
        setNote(
          removed
            ? "Wicket alerts turned off."
            : "Alerts off locally. Server cleanup pending.",
        );
      } else {
        if ((await Notification.requestPermission()) !== "granted")
          throw Error("Enable notifications in site permissions.");
        const previous = await reg.pushManager.getSubscription();
        if (previous) await previous.unsubscribe();
        if (!token || token !== sessionStorage.token) throw Error("Sign in again.");
        created = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: bytes(key),
        });
        await api(path + "/subscribe", created.toJSON());
        if (token !== sessionStorage.token) throw Error("Sign in again.");
        sessionStorage.setItem(consent, String(user.id));
        setSub(created);
        setOnlineKey(true);
        setNote(
          Notification.permission === "granted"
            ? "Wicket alerts enabled on this device."
            : "Subscription saved, but the browser reports display permission " +
            Notification.permission +
            ". Check site permissions.",
        );
      }
    } catch (e) {
      if (created) await created.unsubscribe().catch(() => { });
      setNote(e.message || "Could not update alerts.");
    } finally {
      setBusy(false);
    }
  }
  async function test(remote) {
    setReceipt("");
    setBusy(true);
    try {
      if (remote) {
        const r = await api(path + "/test", sub.toJSON());
        setNote(
          "Provider accepted the request" +
          (r.providerStatus ? " (HTTP " + r.providerStatus + ")" : "") +
          ". Watch for a worker receipt.",
        );
      } else {
        if (Notification.permission !== "granted")
          throw Error(
            "Display permission is " +
            Notification.permission +
            " for " +
            location.origin +
            ". Check this site’s browser permissions.",
          );
        await reg.showNotification("Krikbuzz Live · Local test", {
          body: "Browser display test only.",
          icon: "/icon-192.png",
          tag: "local-" + Date.now(),
        });
        setNote(
          "Browser accepted local display. No banner? Check OS notifications and Do Not Disturb.",
        );
      }
    } catch (e) {
      setNote(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {optedIn(user) && sub && onlineKey && <WicketBanner user={user} />}
      <div className="tools20">
        <span>
          {reg && saved
            ? "✓ Scorecard saved offline"
            : reg
              ? "Offline storage unavailable"
              : "Krikbuzz Live"}
        </span>
        <button
          aria-pressed={Boolean(sub)}
          disabled={busy || (!!user && (!reg?.pushManager || (!sub && !key)))}
          onClick={toggle}
        >
          {busy
            ? "Updating…"
            : sub
              ? "Turn off wicket alerts"
              : "Get browser alerts"}
        </button>
        <small role="status">{note}</small>
        {receipt && <small role="status">{receipt}</small>}
        {optedIn(user) && onlineKey && reg && "Notification" in window && (
          <details style={{ width: "100%" }}>
            <summary style={{ cursor: "pointer", padding: "8px 0" }}>
              Test notifications
            </summary>
            <div className="row">
              <button disabled={busy} onClick={() => test(false)}>
                Local test
              </button>
              <button
                disabled={busy || !sub || !user || !onlineKey}
                onClick={() => test(true)}
              >
                Server test
              </button>
            </div>
            <p>
              The server test requires sign-in and a verified subscription. It
              only targets this browser.
            </p>
          </details>
        )}
      </div>
    </>
  );
}
