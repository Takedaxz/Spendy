import type { Currency } from '../domain/tracking';
import { withLedger } from './manual-ledger';
import type { FetchedQuote } from './market-quotes';

type LiveQuoteRow = {
  symbol: string;
  currency: string;
  price: number;
  prev_close: number | null;
  change_pct: number | null;
  fx: number | null;
  date: string;
  updated_at: number;
};

async function ensureTable(
  db: Parameters<Parameters<typeof withLedger>[0]>[0],
): Promise<void> {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS live_quotes (
      symbol TEXT NOT NULL,
      currency TEXT NOT NULL,
      price REAL NOT NULL,
      prev_close REAL,
      change_pct REAL,
      fx REAL,
      date TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (symbol, currency)
    )
  `);
}

export async function loadLiveQuotes(): Promise<Record<string, FetchedQuote>> {
  return withLedger(async (db) => {
    await ensureTable(db);
    const rows = await db.getAllAsync<LiveQuoteRow>(
      'SELECT * FROM live_quotes',
    );
    const map: Record<string, FetchedQuote> = {};
    for (const row of rows) {
      const currency: Currency = row.currency === 'THB' ? 'THB' : 'USD';
      map[`${row.symbol}:${currency}`] = {
        symbol: row.symbol,
        currency,
        price: row.price,
        ...(row.prev_close !== null ? { prevClose: row.prev_close } : {}),
        ...(row.change_pct !== null ? { changePct: row.change_pct } : {}),
        ...(row.fx !== null ? { fx: row.fx } : {}),
        date: row.date,
      };
    }
    return map;
  });
}

export async function saveLiveQuotes(
  items: readonly FetchedQuote[],
): Promise<void> {
  if (items.length === 0) return;
  const now = Date.now();
  await withLedger(async (db) => {
    await ensureTable(db);
    for (const item of items) {
      await db.runAsync(
        `
        INSERT INTO live_quotes (symbol, currency, price, prev_close, change_pct, fx, date, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(symbol, currency) DO UPDATE SET
          price=excluded.price,
          prev_close=excluded.prev_close,
          change_pct=excluded.change_pct,
          fx=excluded.fx,
          date=excluded.date,
          updated_at=excluded.updated_at
        `,
        item.symbol,
        item.currency,
        item.price,
        item.prevClose ?? null,
        item.changePct ?? null,
        item.fx ?? null,
        item.date,
        now,
      );
    }
  });
}
