"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { unsubscribeReminders } from "@/lib/reminders";

function Unsubscribe() {
  const params = useSearchParams();
  const u = params.get("u") ?? "";
  const t = params.get("t") ?? "";
  const [state, setState] = useState<"working" | "done" | "invalid">(u && t ? "working" : "invalid");

  useEffect(() => {
    if (!u || !t) return;
    let live = true;
    unsubscribeReminders(u, t).then((ok) => live && setState(ok ? "done" : "invalid"));
    return () => { live = false; };
  }, [u, t]);

  return (
    <main className="mx-auto max-w-md px-6 py-24 text-center">
      {state === "working" ? <p className="text-gray-500">Turning off tips and reminders…</p> : null}
      {state === "done" ? (
        <>
          <h1 className="mb-3 text-2xl font-bold text-gray-900">You will not get tips and reminders</h1>
          <p className="mb-6 text-gray-600">
            We have stopped them. Receipts, password resets and the alerts you set up still come, and the evening digest has its
            own switch. You can turn reminders back on any time in your account settings.
          </p>
          <Link href="/dashboard/account" className="font-medium text-emerald-700 underline">Go to account settings</Link>
        </>
      ) : null}
      {state === "invalid" ? (
        <>
          <h1 className="mb-3 text-2xl font-bold text-gray-900">This link did not work</h1>
          <p className="mb-6 text-gray-600">It may be incomplete or out of date. Sign in and turn reminders off in your account settings instead.</p>
          <Link href="/dashboard/account" className="font-medium text-emerald-700 underline">Go to account settings</Link>
        </>
      ) : null}
    </main>
  );
}

export default function RemindersUnsubscribePage() {
  return (
    <Suspense fallback={null}>
      <Unsubscribe />
    </Suspense>
  );
}
