import type { LedgerSnapshot } from '../db/manual-ledger.ts';
import { summarizeLedger } from '../domain/ledger.ts';
import { bangkokDate } from '../domain/reporting-date.ts';

export type LedgerEntry = LedgerSnapshot['entries'][number];
export type LedgerAccountView = LedgerSnapshot['accounts'][number];

export const transactionLabels: Record<LedgerEntry['kind'], string> = {
  expense: 'Expense',
  income: 'Income',
  transfer: 'Transfer',
  cardPayment: 'Card payment',
  refund: 'Refund',
  opening: 'Opening balance',
  reversal: 'Reversal',
  adjustment: 'Balance adjustment',
};

export function accountLabel(account: LedgerAccountView): string {
  if (account.kind === 'liability') return 'Credit card';
  if (account.subtype === 'e-wallet') return 'E-wallet';
  return account.subtype.charAt(0).toUpperCase() + account.subtype.slice(1);
}

export function walletAccounts(snapshot: LedgerSnapshot): LedgerAccountView[] {
  return snapshot.accounts.filter(
    ({ kind }) => kind === 'asset' || kind === 'liability',
  );
}

export function reversedEntries(entries: readonly LedgerEntry[]): Set<string> {
  const reversed = new Set<string>();
  for (const entry of entries) {
    if (entry.reversal_of) reversed.add(entry.reversal_of);
  }
  return reversed;
}

export function filterActivity(
  snapshot: LedgerSnapshot,
  filters: Readonly<{
    query?: string;
    accountId?: string;
    kind?: LedgerEntry['kind'];
    month?: string;
    includeCorrections?: boolean;
  }> = {},
): LedgerEntry[] {
  const reversed = reversedEntries(snapshot.entries);
  const names = new Map(snapshot.accounts.map(({ id, name }) => [id, name]));
  const query = filters.query?.trim().toLocaleLowerCase();
  return snapshot.entries.filter((entry) => {
    if (
      !filters.includeCorrections &&
      (entry.kind === 'reversal' || reversed.has(entry.id))
    )
      return false;
    if (filters.kind && entry.kind !== filters.kind) return false;
    if (filters.month && !entry.local_date.startsWith(filters.month + '-'))
      return false;
    if (
      filters.accountId &&
      !entry.postings.some(({ accountId }) => accountId === filters.accountId)
    )
      return false;
    if (!query) return true;
    return [
      transactionLabels[entry.kind],
      entry.local_date,
      entry.merchant,
      entry.note,
      ...entry.postings.map(({ accountId }) => names.get(accountId) ?? ''),
    ].some((field) => field.toLocaleLowerCase().includes(query));
  });
}

export function reportingMonth(instant: Date, offset: number = 0): string {
  const month = new Date(bangkokDate(instant).slice(0, 7) + '-01T00:00:00Z');
  month.setUTCMonth(month.getUTCMonth() + offset);
  return month.toISOString().slice(0, 7);
}

export function monthLabel(month: string): string {
  return new Intl.DateTimeFormat('en', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(month + '-01T00:00:00Z'));
}

/** Include reversing postings in their original period and refunds in the date they were recorded for. */
export function monthSummary(
  snapshot: LedgerSnapshot,
  month: string,
): LedgerSnapshot['summary'] {
  return summarizeLedger(
    snapshot.accounts,
    snapshot.entries.filter(({ local_date }) =>
      local_date.startsWith(month + '-'),
    ),
  );
}

export function sixMonthTrend(
  snapshot: LedgerSnapshot,
  instant: Date,
  endingOffset: number,
): readonly {
  month: string;
  offset: number;
  incomeMinor: number;
  spendingMinor: number;
}[] {
  return Array.from({ length: 6 }, (_, index) => {
    const offset = endingOffset - 5 + index;
    const month = reportingMonth(instant, offset);
    const { incomeMinor, spendingMinor } = monthSummary(snapshot, month);
    return { month, offset, incomeMinor, spendingMinor };
  });
}
