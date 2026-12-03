"use client";

import { useEffect, useState } from "react";
import { removeSubscription, saveSubscription, sendTestNotification } from "./notification-actions";

type State = "checking" | "unsupported" | "install" | "denied" | "off" | "on";

function keyBytes(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function isIos(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isInstalled(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

async function currentState(): Promise<{ state: State; sub: PushSubscription | null }> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return { state: isIos() && !isInstalled() ? "install" : "unsupported", sub: null };
  }
  const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  const sub = await reg.pushManager.getSubscription();
  if (sub) return { state: "on", sub };
  return { state: Notification.permission === "denied" ? "denied" : "off", sub: null };
}

export function NotificationsCard({ publicKey }: { publicKey: string }) {
  const [state, setState] = useState<State>("checking");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  useEffect(() => {
    let live = true;
    currentState()
      .then(({ state, sub }) => {
        if (!live) return;
        setState(state);
        // Keeps this device linked to whoever is signed in now.
        if (sub) void saveSubscription(sub.toJSON());
      })
      .catch(() => live && setState("unsupported"));
    return () => {
      live = false;
    };
  }, []);

  async function run(step: () => Promise<{ text: string; error: boolean } | null>) {
    setBusy(true);
    setMessage(null);
    try {
      setMessage(await step());
    } catch {
      setMessage({ text: "Something went wrong. Try again.", error: true });
    } finally {
      setBusy(false);
    }
  }

  const turnOn = () =>
    run(async () => {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        return null;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
      const result = await saveSubscription(sub.toJSON());
      if (result?.error) {
        await sub.unsubscribe();
        return { text: result.error, error: true };
      }
      setState("on");
      return null;
    });

  const turnOff = () =>
    run(async () => {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await removeSubscription(sub.endpoint);
        await sub.unsubscribe();
      }
      setState("off");
      return null;
    });

  const test = () =>
    run(async () => {
      const result = await sendTestNotification();
      return result?.error ? { text: result.error, error: true } : { text: result?.ok ?? "Sent.", error: false };
    });

  if (state === "checking") return null;

  return (
    <section className="card sm:col-span-2">
      <h2 className="font-medium">Notifications</h2>
      {state === "on" && (
        <>
          <p className="mt-1 text-sm text-neutral-600">On for this device. You&apos;ll hear when something needs you.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn-secondary" disabled={busy} onClick={test}>
              Send a test
            </button>
            <button type="button" className="btn-secondary" disabled={busy} onClick={turnOff}>
              Turn off
            </button>
          </div>
        </>
      )}
      {state === "off" && (
        <>
          <p className="mt-1 text-sm text-neutral-600">
            Get a notification on this device when something needs you, such as an approval or a repayment.
          </p>
          <button type="button" className="btn-primary mt-3" disabled={busy} onClick={turnOn}>
            Turn on notifications
          </button>
        </>
      )}
      {state === "denied" && (
        <p className="mt-1 text-sm text-neutral-600">
          Notifications are blocked for this site. Allow them in your browser or phone settings, then reload.
        </p>
      )}
      {state === "install" && (
        <p className="mt-1 text-sm text-neutral-600">
          On iPhone, tap Share, then Add to Home Screen. Open the app from your home screen and turn notifications on
          here.
        </p>
      )}
      {state === "unsupported" && (
        <p className="mt-1 text-sm text-neutral-600">This browser can&apos;t show notifications. Try Chrome or Safari.</p>
      )}
      {message && (
        <p className={`mt-2 text-sm ${message.error ? "text-red-700" : "text-green-700"}`} role="status">
          {message.text}
        </p>
      )}
    </section>
  );
}
