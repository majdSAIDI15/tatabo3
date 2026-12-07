"use client";

import { useEffect, useState } from "react";

export function RegisterServiceWorker() {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    }
  }, []);
  return null;
}

/** Tracks connectivity: browser events plus failures reported by the app (fetch errors). */
export function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    const onFail = () => setOnline(false);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    window.addEventListener("majlis:network-fail", onFail);
    window.addEventListener("majlis:network-ok", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      window.removeEventListener("majlis:network-fail", onFail);
      window.removeEventListener("majlis:network-ok", update);
    };
  }, []);
  return online;
}

export function OfflineBanner({ online }: { online: boolean }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`no-print fixed inset-x-0 top-0 z-50 flex justify-center transition-transform duration-200 ${online ? "-translate-y-full" : "translate-y-0"}`}
    >
      <div className="m-2 rounded-full bg-unexcused px-4 py-1.5 text-sm font-semibold text-white shadow-lg">
        لا يوجد اتصال بالإنترنت — التسجيل معطّل مؤقتًا
      </div>
    </div>
  );
}
