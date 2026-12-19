import type { LedgerSnapshot } from '../db/manual-ledger.ts';
import { toSafeSatang } from '../domain/money.ts';
import { bangkokDate } from '../domain/reporting-date.ts';
import { monthSummary, reportingMonth } from '../services/ledger-views.ts';

const sharedCategories = [
  { id: 'expense:food', label: 'Food' },
  { id: 'expense:transport', label: 'Transport' },
  { id: 'expense:fees', label: 'Fees' },
] as const;

export type SpendingPeriod = Readonly<{
  month: string;
  incomeSatang: number;
  netSpendingSatang: number;
  categories: readonly { label: string; netSpendingSatang: number }[];
}>;

export type SpendingReport = Readonly<{
  currency: 'THB';
  timeZone: 'Asia/Bangkok';
  asOf: string;
  periods: readonly [SpendingPeriod, SpendingPeriod];
}>;

/** Custom labels and individual records stay local. Known categories include their children. */
export function spendingReport(
  ledger: LedgerSnapshot,
  instant: Date,
): SpendingReport {
  const asOf = bangkokDate(instant);
  const datedLedger = {
    ...ledger,
    entries: ledger.entries.filter(({ local_date }) => local_date <= asOf),
  };
  const period = (month: string): SpendingPeriod => {
    const summary = monthSummary(datedLedger, month);
    const categories = sharedCategories.map(({ id, label }) => ({
      label,
      netSpendingSatang: summary.categoryTotals.get(id) ?? 0,
    }));
    const namedTotal = categories.reduce(
      (total, row) => total + BigInt(row.netSpendingSatang),
      0n,
    );
    return {
      month,
      incomeSatang: summary.incomeMinor,
      netSpendingSatang: summary.spendingMinor,
      categories: [
        ...categories,
        {
          label: 'Other spending',
          netSpendingSatang: toSafeSatang(
            BigInt(summary.spendingMinor) - namedTotal,
          ),
        },
      ],
    };
  };
  return {
    currency: 'THB',
    timeZone: 'Asia/Bangkok',
    asOf,
    periods: [
      period(reportingMonth(instant)),
      period(reportingMonth(instant, -1)),
    ],
  };
}
