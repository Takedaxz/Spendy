import { bangkokDate } from '../domain/reporting-date';
import type { Currency } from '../domain/tracking';
import { saveLiveQuotes } from './live-quotes-store';
import { saveQuote } from './tracking';

export type QuoteTarget = Readonly<{
  symbol: string;
  currency: Currency;
}>;

export type FetchedQuote = Readonly<{
  symbol: string;
  currency: Currency;
  price: number;
  prevClose?: number;
  changePct?: number;
  date: string;
  fx?: number;
}>;

export type RefreshResult = Readonly<{
  updated: number;
  failed: readonly string[];
  usdThb?: number;
  quotes: Readonly<Record<string, FetchedQuote>>;
}>;

const requestTimeoutMs = 10_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function fetchJson(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), requestTimeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
      },
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchYahooChart(symbol: string): Promise<{
  price: number;
  prevClose?: number;
  currency?: string;
  date: string;
}> {
  const encoded = encodeURIComponent(symbol.trim());
  const data = await fetchJson(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encoded}?range=1d&interval=1d`,
  );
  if (
    !isRecord(data) ||
    !isRecord(data.chart) ||
    !Array.isArray(data.chart.result)
  ) {
    throw new Error(`Invalid response for ${symbol}`);
  }
  const first: unknown = data.chart.result[0];
  if (!isRecord(first) || !isRecord(first.meta)) {
    throw new Error(`No chart metadata for ${symbol}`);
  }
  const meta = first.meta;
  const price = meta.regularMarketPrice;
  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) {
    throw new Error(`Invalid price for ${symbol}`);
  }
  const rawPrev =
    typeof meta.chartPreviousClose === 'number'
      ? meta.chartPreviousClose
      : typeof meta.previousClose === 'number'
        ? meta.previousClose
        : undefined;
  const rawTime = meta.regularMarketTime;
  const date =
    typeof rawTime === 'number' && Number.isFinite(rawTime)
      ? bangkokDate(new Date(rawTime * 1000))
      : bangkokDate(new Date());
  return {
    price,
    ...(rawPrev !== undefined && Number.isFinite(rawPrev) && rawPrev > 0
      ? { prevClose: rawPrev }
      : {}),
    ...(typeof meta.currency === 'string' ? { currency: meta.currency } : {}),
    date,
  };
}

export async function fetchUsdThbRate(): Promise<number> {
  try {
    const data = await fetchJson('https://open.er-api.com/v6/latest/USD');
    if (isRecord(data) && isRecord(data.rates)) {
      const rate = data.rates.THB;
      if (typeof rate === 'number' && Number.isFinite(rate) && rate > 0) {
        return rate;
      }
    }
  } catch {
    // Fall through to Yahoo THB=X quote
  }
  const fx = await fetchYahooChart('THB=X');
  return fx.price;
}

function formatPrice(value: number): string {
  return value.toFixed(value >= 1 ? 2 : 4);
}

export async function refreshMarketQuotes(
  targets: readonly QuoteTarget[],
  saveableKeys?: ReadonlySet<string>,
): Promise<RefreshResult> {
  const uniqueMap = new Map<string, QuoteTarget>();
  for (const t of targets) {
    const symbol = t.symbol.trim().toUpperCase();
    if (!symbol) continue;
    const key = `${symbol}:${t.currency}`;
    if (!uniqueMap.has(key)) {
      uniqueMap.set(key, { symbol, currency: t.currency });
    }
  }
  const unique = Array.from(uniqueMap.values());
  if (unique.length === 0) {
    return { updated: 0, failed: [], quotes: {} };
  }

  const needsUsd = unique.some((t) => t.currency === 'USD');
  let usdThb: number | undefined;
  if (needsUsd) {
    try {
      usdThb = await fetchUsdThbRate();
    } catch {
      usdThb = undefined;
    }
  }

  const quotes: Record<string, FetchedQuote> = {};
  const toSave: FetchedQuote[] = [];
  const failed: string[] = [];

  await Promise.all(
    unique.map(async (target) => {
      const yahooSymbol =
        target.currency === 'THB' && !target.symbol.includes('.')
          ? `${target.symbol}.BK`
          : target.symbol;
      try {
        const chart = await fetchYahooChart(yahooSymbol);
        const changePct =
          chart.prevClose && chart.prevClose > 0
            ? ((chart.price - chart.prevClose) / chart.prevClose) * 100
            : undefined;
        const fx = target.currency === 'USD' ? usdThb : undefined;
        const fetched: FetchedQuote = {
          symbol: target.symbol,
          currency: target.currency,
          price: chart.price,
          ...(chart.prevClose !== undefined
            ? { prevClose: chart.prevClose }
            : {}),
          ...(changePct !== undefined ? { changePct } : {}),
          date: chart.date,
          ...(fx !== undefined ? { fx } : {}),
        };
        quotes[`${target.symbol}:${target.currency}`] = fetched;
        toSave.push(fetched);
      } catch {
        failed.push(target.symbol);
      }
    }),
  );

  const allFetched = Object.values(quotes);
  if (allFetched.length > 0) {
    try {
      await saveLiveQuotes(allFetched);
    } catch {
      // Keep live in-memory quotes even if caching fails.
    }
  }

  let updated = 0;
  for (const fetched of toSave) {
    const key = `${fetched.symbol}:${fetched.currency}`;
    const canSave = !saveableKeys || saveableKeys.has(key);
    if (canSave && (fetched.currency === 'THB' || fetched.fx !== undefined)) {
      try {
        await saveQuote({
          symbol: fetched.symbol,
          currency: fetched.currency,
          date: fetched.date,
          price: formatPrice(fetched.price),
          fx:
            fetched.currency === 'USD' && fetched.fx !== undefined
              ? fetched.fx.toFixed(4)
              : '',
        });
      } catch {
        // Keep the live in-memory quote visible even if persistence fails.
      }
    }
    updated += 1;
  }

  return {
    updated,
    failed,
    ...(usdThb !== undefined ? { usdThb } : {}),
    quotes,
  };
}
