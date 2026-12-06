"use client";

import { Download, RefreshCw, Share, X } from "lucide-react";
import { useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const DISMISS_KEY = "maideen-lms:install-dismissed";

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIosSafari() {
  const ua = window.navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (ua.includes("Mac") && "ontouchend" in document);
  return ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
}

/**
 * Registers the service worker (production only), offers a reload when a new
 * version is deployed, and shows an "Install the app" card: the browser's own
 * install prompt where supported, Add to Home Screen steps on iPhone/iPad.
 */
export function Pwa() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [iosHint, setIosHint] = useState(false);

  // Service worker + updates
  useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    let reloading = false;
    let requested = false;
    const onControllerChange = () => {
      if (reloading || !requested) return;
      reloading = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
    (window as Window & { __lmsRequestUpdate?: () => void }).__lmsRequestUpdate = () => {
      requested = true;
    };

    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((registration) => {
        if (registration.waiting && navigator.serviceWorker.controller) setWaiting(registration.waiting);
        registration.addEventListener("updatefound", () => {
          const worker = registration.installing;
          worker?.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) setWaiting(worker);
          });
        });
      })
      .catch(() => undefined);

    return () => navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
  }, []);

  // Install prompt
  useEffect(() => {
    if (isStandalone() || localStorage.getItem(DISMISS_KEY) === "1") return;
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setPromptEvent(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    // iPhone/iPad Safari never fires beforeinstallprompt; show the manual steps after a moment.
    const timer = isIosSafari() ? setTimeout(() => setIosHint(true), 4000) : null;
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      if (timer) clearTimeout(timer);
    };
  }, []);

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, "1");
    setPromptEvent(null);
    setIosHint(false);
  };

  const install = async () => {
    if (!promptEvent) return;
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome !== "accepted") dismiss();
    setPromptEvent(null);
  };

  if (waiting) {
    return (
      <Card>
        <RefreshCw className="h-5 w-5" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">A new version is available</p>
          <p className="mt-0.5 text-xs text-muted-foreground">Reload to get the latest Maideen LMS.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            (window as Window & { __lmsRequestUpdate?: () => void }).__lmsRequestUpdate?.();
            waiting.postMessage({ type: "SKIP_WAITING" });
          }}
          className="rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground"
        >
          Reload
        </button>
      </Card>
    );
  }

  if (promptEvent || iosHint) {
    return (
      <Card onClose={dismiss}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icons/icon-192.png" alt="" className="h-11 w-11 rounded-xl" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Install Maideen LMS</p>
          {promptEvent ? (
            <>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Open your courses from your home screen, full screen, like an app.
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={install}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground"
                >
                  <Download className="h-4 w-4" aria-hidden /> Install
                </button>
                <button type="button" onClick={dismiss} className="rounded-lg px-3 py-1.5 text-sm hover:bg-muted">
                  Not now
                </button>
              </div>
            </>
          ) : (
            <p className="mt-0.5 text-xs text-muted-foreground">
              Tap <Share className="inline h-3.5 w-3.5 align-text-bottom" aria-label="Share" /> then{" "}
              <span className="font-medium text-foreground">Add to Home Screen</span>.
            </p>
          )}
        </div>
      </Card>
    );
  }

  return null;
}

function Card({ children, onClose }: { children: React.ReactNode; onClose?: () => void }) {
  return (
    <div
      role="dialog"
      aria-live="polite"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto flex max-w-md items-start gap-3 rounded-2xl border bg-card p-4 text-card-foreground shadow-2xl sm:left-auto sm:right-4 sm:mx-0"
    >
      {children}
      {onClose ? (
        <button type="button" onClick={onClose} aria-label="Dismiss" className="rounded-lg p-1 text-muted-foreground hover:bg-muted">
          <X className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  );
}
