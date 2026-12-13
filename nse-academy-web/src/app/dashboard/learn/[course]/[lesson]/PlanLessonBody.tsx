"use client";

import { useEffect, useState } from "react";
import { apiUrl, getAccessToken } from "@/lib/ebook";

/**
 * A premium lesson's full text is never in the page. It is fetched from the API, which checks the reader's plan;
 * everyone else sees the preview, and LessonActions below says which plan opens it.
 */
export default function PlanLessonBody({ lessonDocumentId, preview }: { lessonDocumentId: string; preview: string }) {
  const [state, setState] = useState<"checking" | "open" | "preview" | "failed">("checking");
  const [body, setBody] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const token = getAccessToken();
    const load = async () => {
      if (!token) return "preview" as const;
      const res = await fetch(`${apiUrl()}/ebook/course-lesson/${encodeURIComponent(lessonDocumentId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401 || res.status === 403) return "preview" as const;
      if (!res.ok) return "failed" as const;
      const data: { body: string | null } = await res.json();
      if (!cancelled) setBody(data.body);
      return "open" as const;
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

  return (
    <div>
      <div className="prose prose-sm max-w-none text-gray-700 leading-relaxed whitespace-pre-wrap font-sans">
        {body || preview}
      </div>

      {state === "checking" && <p className="mt-6 text-sm text-gray-400">Checking your access…</p>}
      {state === "preview" && <p className="mt-6 text-sm text-gray-400">This is a preview of the lesson.</p>}
      {state === "failed" && (
        <p className="mt-6 text-sm text-red-700" role="alert">
          The full lesson could not be loaded. Refresh the page to try again.
        </p>
      )}
    </div>
  );
}
