"use client";

import { useEffect, useState } from "react";
import { useAccessToken } from "@/lib/ebook";
import { getRemindersPreference, setRemindersPreference } from "@/lib/reminders";

/** The settings switch for tips and reminders: learning nudges, "pick up where you left off" and plan reminders. */
export default function RemindersToggle() {
  const token = useAccessToken();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!token) return;
    let live = true;
    getRemindersPreference().then((v) => live && setEnabled(v)).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [token]);

  async function flip(next: boolean) {
    setBusy(true);
    setFailed(false);
    try {
      setEnabled(await setRemindersPreference(next));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-gray-50">
      <div>
        <p className="text-sm font-medium text-gray-900">Tips and reminders</p>
        <p className="text-sm text-gray-600 mt-1">
          Occasional emails, and app notifications if you switched those on, to help you pick up a lesson, use your plan or finish
          something you started. Never more than two a week. Receipts and security emails still come.
        </p>
        {failed ? <p className="mt-2 text-sm text-red-600">Could not load or save this setting. Please try again.</p> : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={enabled === true}
        aria-label="Tips and reminders"
        disabled={busy || enabled === null}
        onClick={() => flip(!enabled)}
        className={`shrink-0 relative h-7 w-12 rounded-full transition-colors disabled:opacity-60 ${enabled ? "bg-emerald-700" : "bg-gray-300"}`}
      >
        <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${enabled ? "left-5" : "left-0.5"}`} />
      </button>
    </div>
  );
}
