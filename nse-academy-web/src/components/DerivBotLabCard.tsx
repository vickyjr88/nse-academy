import { TrackedAnchor } from "@/components/TrackedLink";
import { derivUrl } from "@/lib/deriv";

type Props = {
  /** Where the card sits; goes into the link's tags and the click event. */
  placement: "home_feature" | "forex_hub" | "derivatives_hub";
  variant?: "feature" | "compact";
};

/**
 * What the visitor is told before they follow the link. It says who runs the site, that Deriv is not licensed in Kenya, how we
 * earn (and that it grows with how much the traders we refer trade), and warns about the risk, because the site is about trading
 * products that can lose money. The licence line was checked against the CMA directory on 16 December 2026: Deriv is on none of
 * its lists (derivatives brokers, dealing and non-dealing online forex brokers, money managers).
 */
function Disclosure({ className }: { className: string }) {
  return (
    <p className={className}>
      Deriv Bot Lab is run by the NSE Academy team. Deriv is not licensed by the Capital Markets Authority (CMA) in Kenya;{" "}
      <a href="https://licensees.cma.or.ke/" target="_blank" rel="noopener noreferrer" className="underline hover:text-gray-700">
        check the CMA list yourself
      </a>
      . We earn a commission from Deriv that grows the more the traders we refer trade, so we gain when you trade more. Trading
      synthetic indices and forex is high risk, and you can lose all the money you stake. Start on the free demo account. This is
      education, not investment advice.
    </p>
  );
}

/** A link to Deriv Bot Lab (deriv.nseacademy.co.ke), our partner site for Deriv bots and live analytics. */
export default function DerivBotLabCard({ placement, variant = "feature" }: Props) {
  const link = (className: string) => (
    <TrackedAnchor
      href={derivUrl(placement)}
      target="_blank"
      rel="noopener"
      event="deriv_bot_lab_clicked"
      eventProps={{ placement }}
      className={className}
    >
      Visit Deriv Bot Lab →
    </TrackedAnchor>
  );

  if (variant === "compact") {
    return (
      <aside className="mt-16 rounded-3xl border border-gray-200 bg-gray-50 p-6 sm:p-8">
        <p className="text-xs font-bold uppercase tracking-widest text-emerald-700 mb-2">Partner site</p>
        <h2 className="text-xl font-bold text-gray-900 mb-2">Practise forex and Deriv bots on a demo account</h2>
        <p className="text-gray-600 mb-4 max-w-2xl">
          Deriv Bot Lab lets you run ready-made bots with a stake limit and a daily loss stop, and gives you live tick analytics and a
          risk-of-ruin calculator. Every bot starts on your demo account.
        </p>
        {link("inline-block bg-emerald-700 text-white font-bold px-6 py-3 rounded-xl hover:bg-emerald-800 transition-colors text-sm")}
        <Disclosure className="text-xs text-gray-500 mt-4 max-w-2xl" />
      </aside>
    );
  }

  return (
    <section className="py-16 border-b border-gray-100">
      <div className="max-w-5xl mx-auto px-4 sm:px-6">
        <div className="rounded-3xl border border-emerald-100 bg-emerald-50/60 p-8 sm:p-10">
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-700 mb-2">New · Partner site</p>
          <h2 className="text-2xl sm:text-3xl font-bold text-gray-900 mb-3">Deriv Bot Lab: bots that know when to stop</h2>
          <p className="text-gray-600 max-w-2xl mb-6">
            Run ready-made Deriv bots on a demo account first, with a stake limit and a daily loss stop on every one. Watch free live
            tick analytics and try the risk-of-ruin calculator before you risk any money. Deposits and withdrawals on Deriv work with
            M-Pesa.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8 text-sm">
            <div className="rounded-2xl bg-white border border-gray-100 p-4">
              <p className="font-semibold text-gray-900 mb-1">Hard risk limits</p>
              <p className="text-gray-500">Maximum stake, daily loss stop and trade limit on every bot.</p>
            </div>
            <div className="rounded-2xl bg-white border border-gray-100 p-4">
              <p className="font-semibold text-gray-900 mb-1">Demo first</p>
              <p className="text-gray-500">A free demo balance to test a bot before it touches your money.</p>
            </div>
            <div className="rounded-2xl bg-white border border-gray-100 p-4">
              <p className="font-semibold text-gray-900 mb-1">Free live analytics</p>
              <p className="text-gray-500">Digit statistics, streaks and volatility, streamed live.</p>
            </div>
          </div>
          {link("inline-block bg-emerald-700 text-white font-bold px-6 py-3.5 rounded-xl hover:bg-emerald-800 transition-colors text-sm shadow-md")}
          <Disclosure className="text-xs text-gray-500 mt-5 max-w-2xl" />
        </div>
      </div>
    </section>
  );
}
