import type { LedgerSnapshot } from '../db/manual-ledger.ts';
import { filterActivity } from './ledger-views.ts';

function field(value: string): string {
  const safe =
    /^[\s\uFEFF]*[=+@\-＝＋＠－]/u.test(value) || /^[\t\r\n]/u.test(value)
      ? "'" + value
      : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function ledgerCSV(snapshot: LedgerSnapshot): string {
  const names = new Map(
    snapshot.accounts.map((account) => [account.id, account]),
  );
  const lines = [
    'transaction_id,date,type,currency,account_id,account,account_type,signed_satang,merchant,note',
  ];
  for (const entry of filterActivity(snapshot)) {
    for (const posting of entry.postings) {
      const account = names.get(posting.accountId);
      lines.push(
        [
          field(entry.id),
          field(entry.local_date),
          field(entry.kind),
          'THB',
          field(posting.accountId),
          field(account?.name ?? posting.accountId),
          field(account?.kind ?? 'equity'),
          String(posting.signedMinor),
          field(entry.merchant),
          field(entry.note),
        ].join(','),
      );
    }
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}
