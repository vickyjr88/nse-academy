import Link from "next/link";
import FollowButton from "@/components/FollowButton";
import { CorporateAction, KIND_LABEL, dayLabel, daysUntil, money } from "@/lib/corporate-actions";

/** Announcements as a table. With `today` it says how long until the register closes. `showTicker` is off on a company's own page. */
export default function ActionList({ actions, today, showTicker = true, follow = true }: { actions: CorporateAction[]; today?: string; showTicker?: boolean; follow?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-gray-100">
      <table className="w-full text-left text-sm">
        <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
          <tr>
            {showTicker ? <th scope="col" className="px-4 py-3">Stock</th> : null}
            <th scope="col" className="px-4 py-3">What</th>
            <th scope="col" className="px-4 py-3 text-right">Per share</th>
            <th scope="col" className="px-4 py-3">Register closes</th>
            <th scope="col" className="px-4 py-3">Paid</th>
            {follow ? <th scope="col" className="px-4 py-3"><span className="sr-only">Follow</span></th> : null}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {actions.map((a) => {
            const left = today && a.booksCloseOn ? daysUntil(today, a.booksCloseOn) : null;
            return (
              <tr key={a.id}>
                {showTicker ? (
                  <td className="whitespace-nowrap px-4 py-3 font-bold">
                    <Link href={`/companies/${a.ticker}`} className="text-gray-900 hover:text-emerald-700">{a.ticker}</Link>
                  </td>
                ) : null}
                <td className="min-w-56 px-4 py-3 text-gray-700">
                  <span className="mr-2 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-600">{KIND_LABEL[a.kind] ?? "Announcement"}</span>
                  {a.headline}
                  {a.sourceUrl ? (
                    <>
                      {" "}
                      <a href={a.sourceUrl} target="_blank" rel="noopener noreferrer" className="whitespace-nowrap text-xs font-semibold text-emerald-700 hover:underline">Source</a>
                    </>
                  ) : null}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-gray-900">{money(a.amountKes)}</td>
                <td className="whitespace-nowrap px-4 py-3 tabular-nums text-gray-900">
                  {dayLabel(a.booksCloseOn)}
                  {left != null && left >= 0 ? (
                    <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-semibold ${left <= 7 ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800"}`}>
                      {left === 0 ? "today" : left === 1 ? "tomorrow" : `in ${left} days`}
                    </span>
                  ) : null}
                </td>
                <td className="whitespace-nowrap px-4 py-3 tabular-nums text-gray-700">{dayLabel(a.paymentOn)}</td>
                {follow ? <td className="px-4 py-3 text-right"><FollowButton ticker={a.ticker} compact /></td> : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
