/** A small "Estimate" marker for a price, cost or gain that was worked out rather than taken from the member's own records. */
export function EstimateBadge({ title = "Worked out from an estimated price, not a figure you entered." }: { title?: string }) {
  return (
    <span
      title={title}
      className="inline-block align-middle text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 cursor-help"
    >
      Estimate
    </span>
  );
}
