import { getAccessToken } from "@/lib/ebook";

export interface Broker {
  id: string;
  name: string;
  cdaCode: string | null;
  feePercent: number;
  cdsRequired: boolean;
}

export interface Trade {
  id: string;
  userId: string;
  brokerId: string;
  broker: Broker;
  ticker: string;
  companyName: string | null;
  side: "BUY" | "SELL";
  quantity: number;
  pricePerShare: number;
  feesKes: number;
  totalKes: number;
  tradeDate: string;
  notes: string | null;
  source: "MANUAL" | "CDSC_IMPORT";
  /** True while the price is an estimate (a trade found on a CDSC statement). Editing the price clears it. */
  priceEstimated?: boolean;
  createdAt: string;
}

export interface PortfolioPosition {
  id: string;
  ticker: string;
  companyName: string | null;
  broker: { id: string; name: string };
  quantity: number;
  avgCost: number | null;
  /** IMPORT_PRICE = estimated from the market price on import day; MANUAL = typed by the user; TRADES = from the journal. */
  costSource: "IMPORT_PRICE" | "MANUAL" | "TRADES" | null;
  costDate: string | null;
  costBasisKes: number | null;
  currentPrice: number | null;
  marketValueKes: number | null;
  unrealizedGainKes: number | null;
}

export interface ConsolidatedPosition {
  ticker: string;
  companyName: string | null;
  quantity: number;
  avgCost: number | null;
  costEstimated: boolean;
  costBasisKes: number | null;
  currentPrice: number | null;
  marketValueKes: number | null;
  unrealizedGainKes: number | null;
}

export interface Portfolio {
  positions: PortfolioPosition[];
  consolidated: ConsolidatedPosition[];
  totalCostBasisKes: number;
  totalMarketValueKes: number;
  totalUnrealizedGainKes: number;
}

/** What a statement import did with the trades it found. Present on the import response only. */
export interface StatementTradeReport {
  recorded: number;
  alreadyRecorded: number;
  matchedYours: number;
  notPriced: { ticker: string; date: string; side: string; quantity: number }[];
  otherMovements: { ticker: string; date: string; particulars: string; quantity: number }[];
  unreadable: string[];
  outOfStep: string[];
}

export interface StatementImportRecord {
  id: string;
  filename: string;
  accountNo: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  holdingsRead: number;
  status: "completed" | "failed";
  error: string | null;
  createdAt: string;
  holdingsZeroed?: number;
  trades?: StatementTradeReport;
}

export interface CreateTradeInput {
  brokerId: string;
  ticker: string;
  companyName?: string;
  side: "BUY" | "SELL";
  quantity: number;
  pricePerShare: number;
  feesKes?: number;
  tradeDate: string;
  notes?: string;
}

function apiUrl(path: string): string {
  return `${process.env.NEXT_PUBLIC_API_URL}${path}`;
}

function authHeaders(): HeadersInit {
  const token = getAccessToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function handle<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message || `Request failed (${res.status})`);
  }
  return res.json();
}

export function listBrokers(): Promise<Broker[]> {
  return fetch(apiUrl("/brokers")).then((r) => handle<Broker[]>(r));
}

export interface TradeSummary {
  count: number;
  buys: number;
  sells: number;
  boughtKes: number;
  soldKes: number;
  feesKes: number;
  estimatedCount: number;
}

export interface PaginatedTrades {
  data: Trade[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  /** Totals over every trade the filters match, not just this page. */
  summary?: TradeSummary;
  /** Every stock the member has traded, for the filter list. */
  tickers?: string[];
}

export interface TradeFilters {
  page?: number;
  limit?: number;
  ticker?: string;
  side?: "BUY" | "SELL";
  source?: "MANUAL" | "CDSC_IMPORT";
  brokerId?: string;
  from?: string;
  to?: string;
}

export function listTrades(params?: TradeFilters): Promise<PaginatedTrades> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params ?? {})) if (v !== undefined && v !== "") qs.set(k, String(v));
  return fetch(apiUrl(`/journal/trades?${qs.toString()}`), { headers: authHeaders() }).then((r) =>
    handle<PaginatedTrades>(r),
  );
}

export function createTrade(input: CreateTradeInput): Promise<Trade> {
  return fetch(apiUrl("/journal/trades"), {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(input),
  }).then((r) => handle<Trade>(r));
}

export function updateTrade(id: string, input: Partial<CreateTradeInput>): Promise<Trade> {
  return fetch(apiUrl(`/journal/trades/${id}`), {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify(input),
  }).then((r) => handle<Trade>(r));
}

export function deleteTrade(id: string): Promise<{ success: boolean }> {
  return fetch(apiUrl(`/journal/trades/${id}`), {
    method: "DELETE",
    headers: authHeaders(),
  }).then((r) => handle<{ success: boolean }>(r));
}

export function getPortfolio(): Promise<Portfolio> {
  return fetch(apiUrl("/journal/portfolio"), { headers: authHeaders() }).then((r) =>
    handle<Portfolio>(r),
  );
}

/** Replaces a holding's (estimated) cost per share with the real one. */
export function setHoldingCost(holdingId: string, avgCost: number): Promise<{ id: string; avgCost: number }> {
  return fetch(apiUrl(`/journal/holdings/${encodeURIComponent(holdingId)}/cost`), {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ avgCost }),
  }).then((r) => handle<{ id: string; avgCost: number }>(r));
}

export function importStatement(file: File): Promise<StatementImportRecord> {
  const formData = new FormData();
  formData.append("file", file);
  return fetch(apiUrl("/journal/statements/import"), {
    method: "POST",
    headers: authHeaders(),
    body: formData,
  }).then((r) => handle<StatementImportRecord>(r));
}

export function listStatementImports(): Promise<StatementImportRecord[]> {
  return fetch(apiUrl("/journal/statements"), { headers: authHeaders() }).then((r) =>
    handle<StatementImportRecord[]>(r),
  );
}
