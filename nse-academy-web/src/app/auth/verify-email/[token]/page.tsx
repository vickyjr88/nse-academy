"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { confirmEmail } from "@/lib/verify-email";

export default function VerifyEmailPage() {
  const token = decodeURIComponent(String(useParams().token ?? ""));
  const [state, setState] = useState<{ status: "working" } | { status: "done" } | { status: "failed"; reason: string }>({ status: "working" });

  useEffect(() => {
    let live = true;
    confirmEmail(token).then((reason) => live && setState(reason ? { status: "failed", reason } : { status: "done" }));
    return () => {
      live = false;
    };
  }, [token]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-sm">
        <Link href="/" className="text-2xl font-bold text-emerald-700">NSE Academy</Link>
        {state.status === "working" ? <p className="mt-6 text-gray-500" role="status">Confirming your email...</p> : null}
        {state.status === "done" ? (
          <>
            <h1 className="mt-6 text-2xl font-bold text-gray-900">Email confirmed</h1>
            <p className="mt-2 text-gray-600">Thank you. Your evening market digest will reach you from tonight.</p>
            <Link href="/dashboard" className="mt-6 inline-block rounded-xl bg-emerald-600 px-6 py-3 font-bold text-white hover:bg-emerald-700">Go to your dashboard</Link>
          </>
        ) : null}
        {state.status === "failed" ? (
          <>
            <h1 className="mt-6 text-2xl font-bold text-gray-900">This link did not work</h1>
            <p className="mt-2 text-gray-600" role="alert">{state.reason}</p>
            <Link href="/dashboard" className="mt-6 inline-block rounded-xl bg-emerald-600 px-6 py-3 font-bold text-white hover:bg-emerald-700">Sign in and ask for a new one</Link>
          </>
        ) : null}
      </div>
    </div>
  );
}
