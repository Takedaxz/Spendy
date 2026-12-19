import { toSafeSatang } from './money.ts';
import type { LedgerSnapshot } from '../db/manual-ledger.ts';
import { filterActivity } from '../services/ledger-views.ts';

export type Currency = 'THB' | 'USD';
export const cycles = {
  weekly: { label: 'Weekly', perYear: 52, days: 7, months: 0 },
  biweekly: { label: 'Every two weeks', perYear: 26, days: 14, months: 0 },
  monthly: { label: 'Monthly', perYear: 12, days: 0, months: 1 },
  quarterly: { label: 'Quarterly', perYear: 4, days: 0, months: 3 },
  yearly: { label: 'Yearly', perYear: 1, days: 0, months: 12 },
} as const;

export type Subscription = {
  id: string;
  name: string;
  keyword: string;
  account_id: string | null;
  category_id: string | null;
  cycle: keyof typeof cycles;
  currency: Currency;
  amount: string;
  fx: string;
  first_due: string;
  status: 'active' | 'paused' | 'cancelled';
};

export type InvestmentTrade = {
  sequence: number;
  id: string;
  date: string;
  symbol: string;
  portfolio: string;
  side: 'buy' | 'sell';
  currency: Currency;
  quantity: string;
  price: string;
  fee: string;
  fx: string;
};
export type InvestmentQuote = {
  symbol: string;
  currency: Currency;
  date: string;
  price: string;
  fx: string;
};

const scale = 10n ** 12n;

export function decimalUnits(input: string, allowZero = false): bigint {
  const value = input.trim();
  if (!/^\d{1,15}(?:\.\d{1,12})?$/.test(value)) {
    throw new Error('Enter a decimal with up to 12 decimal places.');
  }
  const [whole = '0', fraction = ''] = value.split('.');
  const units = BigInt(whole) * scale + BigInt(fraction.padEnd(12, '0'));
  if (!allowZero && units === 0n)
    throw new Error('Enter an amount greater than zero.');
  return units;
}

export function quantityLabel(quantity: bigint): string {
  const decimals = (quantity % scale)
    .toString()
    .padStart(12, '0')
    .replace(/0+$/, '');
  return (quantity / scale).toString() + (decimals ? '.' + decimals : '');
}

function rounded(numerator: bigint, divisor: bigint): bigint {
  return (numerator + divisor / 2n) / divisor;
}

export function exchangeRate(currency: Currency, rate: string): bigint {
  return currency === 'THB' ? scale : decimalUnits(rate);
}

export function dateValue(date: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith('0000'))
    throw new Error('Use a date in YYYY-MM-DD format.');
  const result = new Date(date + 'T00:00:00Z');
  if (
    !Number.isFinite(result.getTime()) ||
    result.toISOString().slice(0, 10) !== date
  )
    throw new Error('Enter a valid calendar date.');
  return result;
}

export function nextRenewal(
  date: string,
  cycle: Subscription['cycle'],
): string {
  const result = dateValue(date);
  const interval = cycles[cycle];
  if (interval.days) result.setUTCDate(result.getUTCDate() + interval.days);
  else {
    const day = result.getUTCDate();
    result.setUTCDate(1);
    result.setUTCMonth(result.getUTCMonth() + interval.months + 1, 0);
    result.setUTCDate(Math.min(day, result.getUTCDate()));
  }
  return result.toISOString().slice(0, 10);
}

export function subscriptionSummary(
  record: Subscription,
  expenses: ReturnType<typeof filterActivity>,
  today: string,
) {
  const keyword = record.keyword.trim().toLowerCase();
  const last = keyword
    ? expenses.find(
        (entry) =>
          entry.local_date <= today &&
          entry.merchant.toLowerCase().includes(keyword) &&
          (!record.account_id ||
            entry.postings.some(
              (row) =>
                row.accountId === record.account_id && row.signedMinor < 0,
            )) &&
          (!record.category_id ||
            entry.postings.some(
              (row) =>
                row.accountId === record.category_id && row.signedMinor > 0,
            )),
      )
    : undefined;
  const estimated =
    decimalUnits(record.amount, true) *
    exchangeRate(record.currency, record.fx);
  const monthlyMinor = toSafeSatang(
    rounded(
      estimated * BigInt(cycles[record.cycle].perYear) * 100n,
      scale * scale * 12n,
    ),
  );
  const next = last
    ? nextRenewal(last.local_date, record.cycle)
    : record.first_due;
  const days = next
    ? (dateValue(next).getTime() - dateValue(today).getTime()) / 86_400_000
    : null;
  return { last, next, days, monthlyMinor };
}

export function reviewedExpenses(ledger: LedgerSnapshot) {
  return filterActivity(ledger, { kind: 'expense' });
}

type Holding = {
  symbol: string;
  portfolio: string;
  currency: Currency;
  quantity: bigint;
  nativeCost: bigint;
  thbCost: bigint;
  realized: bigint;
  nativeRealized: bigint;
};

export function holdingsFromTrades(trades: readonly InvestmentTrade[]) {
  const holdings = new Map<string, Holding>();
  const ordered = [...trades].sort(
    (a, b) => a.date.localeCompare(b.date) || a.sequence - b.sequence,
  );
  for (const trade of ordered) {
    dateValue(trade.date);
    const key = JSON.stringify([trade.portfolio, trade.symbol, trade.currency]);
    const old = holdings.get(key) ?? {
      symbol: trade.symbol,
      portfolio: trade.portfolio,
      currency: trade.currency,
      quantity: 0n,
      nativeCost: 0n,
      thbCost: 0n,
      realized: 0n,
      nativeRealized: 0n,
    };
    const quantity = decimalUnits(trade.quantity);
    const gross = quantity * decimalUnits(trade.price);
    const fee = decimalUnits(trade.fee, true) * scale;
    const rate = exchangeRate(trade.currency, trade.fx);
    if (trade.side === 'buy') {
      const total = gross + fee;
      holdings.set(key, {
        ...old,
        quantity: old.quantity + quantity,
        nativeCost: old.nativeCost + rounded(total * 100n, scale * scale),
        thbCost:
          old.thbCost + rounded(total * rate * 100n, scale * scale * scale),
      });
    } else {
      if (quantity > old.quantity)
        throw new Error('Sell quantity exceeds the holdings on that date.');
      if (fee > gross)
        throw new Error('The trade fee exceeds the sale proceeds.');
      const nativeCost = rounded(old.nativeCost * quantity, old.quantity);
      const thbCost = rounded(old.thbCost * quantity, old.quantity);
      const proceeds = rounded(
        (gross - fee) * rate * 100n,
        scale * scale * scale,
      );
      holdings.set(key, {
        ...old,
        quantity: old.quantity - quantity,
        nativeCost: old.nativeCost - nativeCost,
        thbCost: old.thbCost - thbCost,
        realized: old.realized + proceeds - thbCost,
        nativeRealized:
          old.nativeRealized +
          rounded((gross - fee) * 100n, scale * scale) -
          nativeCost,
      });
    }
  }
  return [...holdings.values()].map((holding) => {
    toSafeSatang(holding.nativeCost);
    toSafeSatang(holding.thbCost);
    toSafeSatang(holding.realized);
    toSafeSatang(holding.nativeRealized);
    return holding;
  });
}

export function holdingValue(holding: Holding, quote: InvestmentQuote) {
  const price = decimalUnits(quote.price);
  const rate = exchangeRate(quote.currency, quote.fx);
  return toSafeSatang(
    rounded(holding.quantity * price * rate * 100n, scale * scale * scale),
  );
}

export function averageNativeCost(holding: Holding): string {
  if (!holding.quantity) return '0';
  return quantityLabel(
    rounded(holding.nativeCost * scale * scale, holding.quantity * 100n),
  );
}

export function nativeHoldingValue(
  holding: Holding,
  quote: InvestmentQuote,
): number {
  return toSafeSatang(
    rounded(holding.quantity * decimalUnits(quote.price) * 100n, scale * scale),
  );
}
