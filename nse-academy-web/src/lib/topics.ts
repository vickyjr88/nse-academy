// The Stocks, Forex, Crypto and Derivatives content hubs. Every legal or licensing statement here carries its source, and the page says when
// it was checked. When a fact changes, change it here and move CHECKED_ON.

export const CHECKED_ON = "2026-12-11";
export const CHECKED_ON_LABEL = "11 December 2026";

export type TopicSlug = "stocks" | "forex" | "crypto" | "derivatives";

export interface Source {
  label: string;
  url: string;
}

export interface Half {
  id: string;
  /** The tag (case ignored) that puts an article in this half. */
  tag: string;
  heading: string;
  intro: string;
  facts: { text: string; source: Source }[];
  /** Shows the Deriv Bot Lab card, with its disclosure, in this half. */
  derivCard?: boolean;
}

export interface Topic {
  slug: TopicSlug;
  /** The blog category the hub lists, exactly as the CMS spells it. */
  category: "Investor Education" | "Forex" | "Crypto" | "Derivatives";
  /** True when the whole category belongs to this hub, so its articles and category filter point back here.
   *  Investor Education also carries the NSE course and plan offers, so the stocks hub only lists it. */
  ownsCategory: boolean;
  guidesHeading: string;
  /** Pages on this site that help with the same job. */
  tools?: { title: string; href: string; text: string }[];
  metaTitle: string;
  metaDescription: string;
  heading: string;
  /** The question the page answers first, and its answer in a couple of sentences. */
  question: string;
  answer: string;
  facts: { text: string; source: Source }[];
  /** When this hub's facts were last checked, if that differs from CHECKED_ON. */
  checkedOnLabel?: string;
  /** Splits the page into labelled halves. An article belongs to the half whose tag it carries; the rest sit under "Start here". */
  halves?: Half[];
  faqs: { q: string; a: string }[];
  /** Picks the matching guide out of the ebook catalogue. */
  ebookMatch: RegExp;
}

const FOREX_REGS: Source = {
  label: "Online Foreign Exchange Trading Regulations, Kenya Law",
  url: "https://new.kenyalaw.org/akn/ke/act/ln/2017/226/eng@2023-10-06",
};
const CMA_REGISTER: Source = { label: "CMA licensee directory", url: "https://licensees.cma.or.ke/" };
const VASP_ACT: Source = {
  label: "Virtual Asset Service Providers Act, 2025, Kenya Law",
  url: "https://new.kenyalaw.org/akn/ke/act/2025/20/eng@2025-11-04",
};
const VASP_NOTICE: Source = {
  label: "CBK and CMA public notice, 13 November 2026",
  url: "https://www.cma.or.ke/download/68/public_notice/6923/vasps-cma-cbk-public-notice.pdf",
};
const KRA_EXCISE: Source = {
  label: "KRA public notice on the Finance Act, 2025",
  url: "https://www.kra.go.ke/news-center/public-notices/2236-kutoza-ushuru-wa-bidhaa-kwenye-huduma-za-bidhaa-zinazoweza-kutozwa-ushuru-ulioanzishwa-na-sheria-ya-fedha.%2C-2025",
};

const NSE_RULES: Source = {
  label: "NSE Trading Rules for Equity Securities",
  url: "https://www.nse.co.ke/wp-content/uploads/NSE-Equity-Trading-Rules-Amended-Jul-2025.pdf",
};
const NSE_HOURS: Source = {
  label: "NSE press release on trading hours, 17 November 2026",
  url: "https://www.nse.co.ke/wp-content/uploads/PRESS-RELEASE-NSE-ADVANCES-BOLD-GLOBAL-EXCHANGE-AMBITION-AS-CMA-APPROVES-EXTENDED-TRADING-HOURS-.pdf",
};
const LICENSING_REGS: Source = {
  label: "Capital Markets (Licensing Requirements) Regulations, 2025, Kenya Law",
  url: "https://new.kenyalaw.org/akn/ke/act/ln/2025/197/eng@2025-12-11",
};
const DERIV_CHECKED = "16 December 2026";
const NEXT_INDEX: Source = { label: "NSE NEXT: equity index futures", url: "https://www.nse.co.ke/derivatives/equity-index-futures/" };
const NEXT_SSF: Source = { label: "NSE NEXT: single stock futures", url: "https://www.nse.co.ke/derivatives/single-stock-futures/" };
const NEXT_OPTIONS_NOTICE: Source = {
  label: "NSE market notice 003DER/NSE/2026, 16 June 2026",
  url: "https://www.nse.co.ke/derivatives/wp-content/uploads/sites/6/2026/06/Market-Notice-Listing-of-Options-on-Futures-Contracts.pdf",
};
const NEXT_MARGIN_NOTICE: Source = {
  label: "NSE market notice 004DER/NSE/2026, 11 September 2026",
  url: "https://www.nse.co.ke/derivatives/wp-content/uploads/sites/6/2026/09/Initial-Margin-Review-September-2026.pdf",
};
const NEXT_FAQ: Source = { label: "NSE NEXT: frequently asked questions", url: "https://www.nse.co.ke/derivatives/faq/" };
const DERIV_REGULATORY: Source = { label: "Deriv: regulatory information", url: "https://deriv.com/regulatory/" };
const DERIV_SYNTHETIC: Source = { label: "Deriv: Synthetic Indices", url: "https://deriv.com/markets/synthetic/" };
const DERIV_OPTIONS: Source = { label: "Deriv: options", url: "https://deriv.com/trade/options" };
const ESMA_CFD: Source = {
  label: "ESMA, Product Intervention Analysis: CFDs, 1 June 2018",
  url: "https://www.esma.europa.eu/sites/default/files/library/esma50-162-215_product_intervention_analysis_cfds.pdf",
};
const INCOME_TAX: Source = { label: "Income Tax Act, Kenya Law", url: "https://new.kenyalaw.org/akn/ke/act/1973/16" };

export const TOPICS: Record<TopicSlug, Topic> = {
  stocks: {
    slug: "stocks",
    category: "Investor Education",
    ownsCategory: false,
    guidesHeading: "Stock investing and trading guides",
    metaTitle: "How to Buy Shares in Kenya: NSE Investing and Trading | NSE Academy",
    metaDescription:
      "How to buy and sell shares on the Nairobi Securities Exchange: CDS account, brokers, fees, trading hours, price limits and tax, with official sources.",
    heading: "Shares and the NSE",
    question: "How do I buy shares in Kenya?",
    answer:
      "Open a CDS account through a CMA-licensed stockbroker or investment bank, then give them an order saying which share, how many and at what price. The Nairobi Securities Exchange matches it with a seller, and the trade settles within three working days.",
    facts: [
      { text: "Orders reach the exchange through a licensed stockbroker or investment bank. Check the name on the CMA directory before you send money.", source: CMA_REGISTER },
      { text: "On a trade of up to KSh 100,000 the total fee is capped at 2.10% of the value, paid when you buy and again when you sell.", source: LICENSING_REGS },
      { text: "Continuous trading starts at 9.31 am, Monday to Friday except public holidays. The close moves from 3.00 pm to 4.00 pm on 4 January 2027.", source: NSE_HOURS },
      { text: "On a normal day a share cannot trade more than 10% above or below the previous session's average price, or 5% on the Recovery Board.", source: NSE_RULES },
      { text: "A resident's dividend has 5% withholding tax taken off, which is the final tax. Gains on shares sold on the NSE are not charged capital gains tax.", source: INCOME_TAX },
    ],
    faqs: [
      {
        q: "How far must a share rise before I make money?",
        a: "At the 2.10% maximum fee on both the purchase and the sale, a share has to rise about 4.3% before you break even.",
      },
      {
        q: "Can I buy and sell the same share on one day?",
        a: "Yes. Day trading on the Nairobi Securities Exchange was approved in 2021. Fees on both trades and the daily price limit make it hard to profit.",
      },
      {
        q: "What is the difference between investing and trading in shares?",
        a: "An investor holds for years and is paid through dividends and long-term growth. A trader buys to sell again soon, and is paid only if the price moves far enough to cover the costs.",
      },
      {
        q: "How do I check whether a stockbroker is licensed in Kenya?",
        a: "Search the company's registered name on the CMA licensee directory at licensees.cma.or.ke, typing the address yourself.",
      },
      {
        q: "Is this investment advice?",
        a: "No. These guides are education. They do not tell you which share to buy or sell, and share prices can fall.",
      },
    ],
    tools: [
      { title: "Listed companies", href: "/companies", text: "What each NSE company does, its sector and dividends." },
      { title: "Daily market report", href: "/market-report", text: "Gainers, losers and value traded after each session." },
      { title: "Dividend calendar", href: "/dividends", text: "When registers close and when dividends are paid." },
      { title: "Compare broker fees", href: "/brokers-compare", text: "Fees across licensed Kenyan stockbrokers." },
      { title: "Calculators", href: "/calculators", text: "Fees, dividend yield, growth and income targets." },
      { title: "Investor profiler", href: "/investor-profiler", text: "A free 10-question quiz on how you invest." },
      { title: "Stock Advisor", href: "/dashboard/stocks", text: "For Premium members: shares matched to your profile." },
    ],
    ebookMatch: /complete\s+investor/i,
  },
  forex: {
    slug: "forex",
    category: "Forex",
    ownsCategory: true,
    guidesHeading: "Forex guides and articles",
    metaTitle: "Forex Trading in Kenya: Rules, Brokers and Risk | NSE Academy",
    metaDescription:
      "Is forex trading legal in Kenya, which brokers are licensed and how much can you lose? Plain answers with official sources, plus guides for beginners.",
    heading: "Forex trading in Kenya",
    question: "Is forex trading legal in Kenya?",
    answer:
      "Yes. Online forex trading is legal in Kenya through a broker licensed by the Capital Markets Authority (CMA). Running a forex brokerage or managing other people's forex money without a CMA licence is an offence.",
    facts: [
      { text: "Online forex brokers and money managers must be licensed by the CMA.", source: FOREX_REGS },
      { text: "A broker may offer leverage of at most 400 times your deposit.", source: FOREX_REGS },
      { text: "Licensed brokers may not offer currency pairs involving the Kenya shilling, or binary options.", source: FOREX_REGS },
      { text: "Client money must be kept in a separate account at a licensed bank, and brokers may not take or pay cash.", source: FOREX_REGS },
      {
        text: `On ${CHECKED_ON_LABEL} the CMA directory listed 16 non-dealing brokers, 2 dealing brokers and 3 money managers.`,
        source: CMA_REGISTER,
      },
    ],
    faqs: [
      {
        q: "How do I check whether a forex broker is licensed in Kenya?",
        a: "Search the company's registered name on the CMA licensee directory at licensees.cma.or.ke, typing the address yourself. Match the company name and licence number, not only the brand or app name.",
      },
      {
        q: "How much money do I need to start forex trading?",
        a: "Practising on a demo account costs nothing. Before using real money, only put in an amount you could lose entirely without missing rent, school fees, food or a loan repayment. Brokers set their own minimum deposits.",
      },
      {
        q: "Can I make a guaranteed monthly income from forex?",
        a: "No. Nobody can guarantee a return from forex trading. A promise of fixed or guaranteed returns is a reason to walk away and, if you have paid, to report it to the Directorate of Criminal Investigations.",
      },
      {
        q: "Does NSE Academy give forex signals or recommend a broker?",
        a: "No. NSE Academy publishes education only. It does not sell signals, manage money, recommend brokers or give investment advice.",
      },
    ],
    ebookMatch: /forex/i,
  },
  crypto: {
    slug: "crypto",
    category: "Crypto",
    ownsCategory: true,
    guidesHeading: "Crypto guides and articles",
    metaTitle: "Crypto in Kenya: Law, Tax and Safety Explained | NSE Academy",
    metaDescription:
      "Is crypto legal in Kenya, who needs a licence, what is taxed and how do scams work? Plain answers with official sources, plus guides for beginners.",
    heading: "Crypto in Kenya",
    question: "Is crypto legal in Kenya?",
    answer:
      "Crypto is not legal tender in Kenya. The law does not ban owning it, but since 4 November 2025 businesses that offer crypto services in or from Kenya must be licensed under the Virtual Asset Service Providers Act, 2025.",
    facts: [
      { text: "The Central Bank of Kenya and the Capital Markets Authority share the licensing of crypto businesses.", source: VASP_ACT },
      { text: "The regulations were published on 22 July 2026, and anyone providing or planning to provide these services must apply for a licence.", source: VASP_NOTICE },
      { text: "Businesses already operating had one year to comply. That period ended on 4 November 2026.", source: VASP_ACT },
      { text: `On ${CHECKED_ON_LABEL} the CMA directory listed no licensed virtual asset service providers.`, source: CMA_REGISTER },
      { text: "Excise duty of 10% applies to the fees that virtual asset providers charge.", source: KRA_EXCISE },
    ],
    faqs: [
      {
        q: "How do I check whether a crypto platform is licensed in Kenya?",
        a: "Look for the exact company name on the Central Bank of Kenya and Capital Markets Authority websites, typing the addresses yourself. Registering a company is not the same as holding a virtual asset licence.",
      },
      {
        q: "Do I pay tax on crypto in Kenya?",
        a: "A 10% excise duty applies to providers' fees. Gains may also be taxable income depending on what you do, so keep records of every transaction and ask the Kenya Revenue Authority or a registered tax adviser how to declare yours.",
      },
      {
        q: "Can I buy crypto with M-Pesa?",
        a: "People commonly do so through person-to-person trades, which carry a risk of fake payment messages, reversals and frozen accounts. Check a platform's licence status first and never release crypto until the money shows in your own M-Pesa balance.",
      },
      {
        q: "Does NSE Academy recommend coins or exchanges?",
        a: "No. NSE Academy publishes education only. It does not recommend coins or platforms and does not give investment advice.",
      },
    ],
    ebookMatch: /crypto/i,
  },
  derivatives: {
    slug: "derivatives",
    category: "Derivatives",
    ownsCategory: true,
    guidesHeading: "Derivatives guides and articles",
    checkedOnLabel: DERIV_CHECKED,
    metaTitle: "Derivatives in Kenya: NSE Futures, Options and Deriv Explained | NSE Academy",
    metaDescription:
      "Can you trade futures and options in Kenya? How the NSE derivatives market works, whether Deriv is licensed, and how much you can lose. Plain answers with official sources.",
    heading: "Derivatives in Kenya",
    question: "Can I trade derivatives in Kenya?",
    answer:
      "Yes, in two very different ways. The regulated route is the NSE's derivatives market, NEXT, through a licensed broker. Offshore platforms such as Deriv also accept Kenyans, but Deriv is not on any Capital Markets Authority (CMA) licence list, and on either route you can lose all the money you put in.",
    facts: [
      {
        text: "The NSE's derivatives market, NEXT, trades equity index futures, single stock futures and options on single stock futures, all settled in cash.",
        source: NEXT_INDEX,
      },
      { text: "Gains and losses on NEXT futures are worked out and settled every day, not only when you close the position.", source: NEXT_SSF },
      {
        text: "Online forex trading, which the regulations say includes contracts for difference (CFDs) on foreign assets, needs a CMA licence.",
        source: FOREX_REGS,
      },
      {
        text: `On ${DERIV_CHECKED} the CMA directory listed 13 licensed derivatives brokers. Deriv was on none of its lists: derivatives brokers, online forex brokers and money managers.`,
        source: CMA_REGISTER,
      },
      {
        text: "Deriv's regulatory page names regulators in the British Virgin Islands, the Cayman Islands, Mauritius, Vanuatu and Labuan, among others. It names no Kenyan regulator.",
        source: DERIV_REGULATORY,
      },
    ],
    halves: [
      {
        id: "nse",
        tag: "NSE NEXT",
        heading: "On the NSE: regulated futures and options",
        intro:
          "NEXT is run by the Nairobi Securities Exchange. You trade through a licensed member, a stockbroker or investment bank that the NSE has approved for derivatives, and every trade is cleared by the exchange's clearing house.",
        facts: [
          {
            text: "Single stock futures exist on 15 NSE shares, including Safaricom, KCB, Equity, Co-op Bank and KenGen. Contracts expire in March, June, September and December, on the third Thursday at 3.00 pm.",
            source: NEXT_SSF,
          },
          {
            text: "One single stock future covers 100 shares when the share trades below KSh 100, and 10 shares when it trades above. Trading runs from 9.00 am to 3.00 pm.",
            source: NEXT_SSF,
          },
          {
            text: "One NSE 25 index future is worth KSh 100 for every index point. The Mini NSE 25, Mini NSE 10 and Banking Sector contracts are worth KSh 10 a point.",
            source: NEXT_INDEX,
          },
          {
            text: "From 18 September 2026 the initial margin, the deposit you must hold per contract, was KSh 425 for a December 2026 Safaricom future and KSh 37,000 for a December 2026 NSE 25 index future. The NSE reviews these amounts, and clients may have to top up.",
            source: NEXT_MARGIN_NOTICE,
          },
          {
            text: "Options on futures were listed from 19 June 2026 for Safaricom, KCB, Equity, Co-op Bank, I&M and KenGen, with premiums priced by the Black-76 model.",
            source: NEXT_OPTIONS_NOTICE,
          },
          {
            text: "Market fees add up to 0.17% of the contract value on single stock futures, 0.14% on index futures and 0.085% on options, before your broker's own charges.",
            source: NEXT_SSF,
          },
          {
            text: "The NSE warns that people who write (sell) options can lose more than the amount they put in.",
            source: NEXT_FAQ,
          },
        ],
      },
      {
        id: "offshore",
        tag: "Offshore",
        heading: "Offshore platforms such as Deriv",
        intro:
          "These platforms are based outside Kenya and sell CFDs, options and bots to Kenyans online. They are not on the CMA's licence lists, so the protections that come with a licensed broker do not apply to them in Kenya.",
        derivCard: true,
        facts: [
          {
            text: "The Kenyan rules that keep client money in a separate bank account and cap leverage at 400 times your deposit bind CMA-licensed brokers.",
            source: FOREX_REGS,
          },
          {
            text: "Deriv says its synthetic indices are produced by a cryptographically secure random number generator and are not affected by real-world news, and that any historical pattern is coincidental.",
            source: DERIV_SYNTHETIC,
          },
          {
            text: "Deriv describes its digital options as paying a fixed payout if your prediction is correct.",
            source: DERIV_OPTIONS,
          },
          {
            text: "The Kenyan regulations stop CMA-licensed brokers from offering binary options, which they define as a bet on the near-future price of an asset for a fixed amount.",
            source: FOREX_REGS,
          },
          {
            text: "ESMA's 2018 analysis of CFDs, drawing on national regulators' evidence, said a clear majority of retail client accounts had typically lost money.",
            source: ESMA_CFD,
          },
        ],
      },
    ],
    faqs: [
      {
        q: "Is Deriv legal in Kenya?",
        a: "Deriv is not licensed by the Capital Markets Authority and is not on any of its licence lists. We have not found a Kenyan law that either allows or forbids an individual to trade on it, and we cannot give legal advice. The CMA is the body to ask. Our full explanation is in the guide Is Deriv legal in Kenya?",
      },
      {
        q: "How do I trade futures on the NSE?",
        a: "Open a derivatives account with an approved trading member, sign the risk documents and deposit the initial margin. The NSE publishes the list of approved members on its derivatives website. Check the broker's name on the CMA directory too.",
      },
      {
        q: "Can I lose more than I deposit?",
        a: "On futures, yes in principle: gains and losses are settled daily, so a fast price move can use up your margin and you may be asked for more money or have the position closed. Writing options can lose more than you put in. Buying an option risks only the premium you paid.",
      },
      {
        q: "Do synthetic indices follow real markets?",
        a: "No. Deriv says they are simulated and unaffected by real-world news, so there are no company results or economic data to study. That is also why no bot or strategy can reliably predict them.",
      },
      {
        q: "Is a derivatives profit taxed in Kenya?",
        a: "We have not found a Kenya Revenue Authority ruling that settles how forex, CFD or futures profits are taxed, so we do not state one. Keep records of every trade and ask the KRA or a registered tax adviser how to declare yours.",
      },
      {
        q: "Does NSE Academy recommend a derivatives broker or platform?",
        a: "No. NSE Academy publishes education only. We earn a commission from Deriv on traders we refer to Deriv Bot Lab, which grows the more they trade, and we say so wherever we link to it. This is not investment advice.",
      },
    ],
    ebookMatch: /derivative/i,
  },
};

export const topicForCategory = (category: string): Topic | null =>
  Object.values(TOPICS).find((t) => t.ownsCategory && t.category === category) ?? null;
