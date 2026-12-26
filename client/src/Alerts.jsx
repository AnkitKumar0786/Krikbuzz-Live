import "./wicket.css";
import React, { useState, useEffect } from "react";
import { api, base } from "./api";
import { worker } from "./offline";

const path = base + "/push";

function bytes(text) {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(
    atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4)),
    (c) => c.charCodeAt(0),
  );
}

function WicketBanner() {

  const [ball, show] = useState(null);

  useEffect(() => {
    let timer;

    const receive = ({ detail }) => {
      clearTimeout(timer);
      show(detail);
      timer = setTimeout(() => show(null), 8000);
    };

    window.addEventListener("krikbuzz-wicket", receive);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("krikbuzz-wicket", receive);
    };
  }, []);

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
    const receive = (e) => {
      if (e.data?.type === "push-receipt")
        setReceipt(e.data.text + " " + new Date().toLocaleTimeString());
    };
    navigator.serviceWorker?.addEventListener("message", receive);
    return () =>
      navigator.serviceWorker?.removeEventListener("message", receive);
  }, []);

  useEffect(() => {
    let active = true;

    async function check() {
      const r = await worker;

      if (!active) return;

      setReg(r);
      if (r?.getNotifications) {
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

      setSub(existing);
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

      if (!existing) {
        setNote("Browser alerts continue after sign-out. No emails are sent.");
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

      if (!user) {
        setNote(
          "Browser subscribed. Sign in to verify the server registration.",
        );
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
    try {
      if (sub) {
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
        created = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: bytes(key),
        });
        await api(path + "/subscribe", created.toJSON());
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
      <WicketBanner />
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
          disabled={busy || !reg?.pushManager || (!sub && !key)}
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
        {reg && "Notification" in window && (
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
