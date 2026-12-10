"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { apiUrl, getAccessToken, isTokenUsable } from "@/lib/ebook";

/**
 * An add-on lesson's full text is never in the page. It is fetched from the API, which checks the reader has bought the
 * add-on; everyone else sees the preview and a way to buy.
 */
export default function AddonLessonBody({
  lessonDocumentId,
  preview,
  productId,
  priceKes,
}: {
  lessonDocumentId: string;
  preview: string;
  productId?: string;
  priceKes?: number;
}) {
  const [state, setState] = useState<"checking" | "owned" | "signed-out" | "locked" | "failed">("checking");
  const [body, setBody] = useState<string | null>(null);
  // The refusal names the product too, and is never out of date the way the cached shop list can be.
  const [refusedFor, setRefusedFor] = useState<string | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    const token = getAccessToken();
    const load = async () => {
      if (!isTokenUsable(token)) return "signed-out" as const;
      const res = await fetch(`${apiUrl()}/ebook/course-lesson/${encodeURIComponent(lessonDocumentId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) return "signed-out" as const;
      if (res.status === 403) {
        const refusal: { productId?: string } = await res.json().catch(() => ({}));
        if (!cancelled) setRefusedFor(refusal.productId);
        return "locked" as const;
      }
      if (!res.ok) return "failed" as const;
      const data: { body: string | null } = await res.json();
      if (!cancelled) setBody(data.body);
      return "owned" as const;
    };
    load()
      .catch(() => "failed" as const)
      .then((next) => {
        if (!cancelled) setState(next);
      });
    return () => {
      cancelled = true;
    };
  }, [lessonDocumentId]);

  const text = state === "owned" ? body || preview : preview;
  const buyId = refusedFor ?? productId;

  return (
    <div>
      {text ? (
        <div className="prose prose-sm max-w-none text-gray-700 leading-relaxed whitespace-pre-wrap font-sans">{text}</div>
      ) : (
        state === "owned" && <p className="text-gray-400 italic">No content for this lesson.</p>
      )}

      {state === "checking" && <p className="mt-6 text-sm text-gray-400">Checking your access…</p>}

      {state === "failed" && (
        <p className="mt-6 text-sm text-red-700" role="alert">
          The full lesson could not be loaded. Refresh the page to try again.
        </p>
      )}

      {(state === "signed-out" || state === "locked") && (
        <div className="mt-8 rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-5 text-center">
          <p className="text-sm font-semibold text-gray-900">The rest of this lesson comes with the course add-on.</p>
          <p className="text-sm text-gray-600 mt-1">One payment for the course and its ebook.</p>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            {buyId && (
              <Link
                href={`/ebooks/buy/${buyId}`}
                className="bg-emerald-700 text-white text-sm font-bold px-5 py-2.5 rounded-xl hover:bg-emerald-800 transition-colors"
              >
                {priceKes ? `Buy for KSh ${priceKes.toLocaleString("en-KE")}` : "Buy the add-on"}
              </Link>
            )}
            {state === "signed-out" && (
              <Link href="/auth/login?redirectTo=/dashboard/learn" className="text-sm font-semibold text-emerald-800 px-3 py-2.5">
                Already bought it? Log in
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
