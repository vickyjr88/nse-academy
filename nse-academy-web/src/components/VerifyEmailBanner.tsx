"use client";

import { useEffect, useState } from "react";
import { isEmailConfirmed, resendConfirmation } from "@/lib/verify-email";

/** Shown on the dashboard until the member has confirmed their address, because the evening digest waits for it. */
export default function VerifyEmailBanner() {
  const [show, setShow] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    isEmailConfirmed().then((ok) => live && setShow(ok === false));
    return () => {
      live = false;
    };
  }, []);

  if (!show) return null;

  async function resend() {
    setBusy(true);
    setNote("");
    try {
      const already = await resendConfirmation();
      if (already) setShow(false);
      else setNote("Sent. Check your inbox, and your spam folder.");
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Could not send that.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-950" role="status">
      <p className="text-sm">
        <strong>Confirm your email.</strong> We sent you a link. Your evening market digest starts once you press it.
        {note ? <span className="ml-2 font-semibold">{note}</span> : null}
      </p>
      <button type="button" onClick={resend} disabled={busy} className="rounded-lg border border-amber-400 bg-white px-4 py-2 text-sm font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60">
        {busy ? "Sending..." : "Send it again"}
      </button>
    </div>
  );
}
