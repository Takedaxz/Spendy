import { checkTrackingBackup } from './tracking.ts';
import {
  ledgerTransaction,
  loadLedger,
  type LedgerConnection,
} from './manual-ledger.ts';

const tables = {
  accounts: [
    'id',
    'name',
    'kind',
    'subtype',
    'opening_date',
    'archived_at',
    'parent_id',
  ],
  journal_entries: [
    'sequence',
    'id',
    'kind',
    'local_date',
    'created_at',
    'amount_minor',
    'note',
    'reversal_of',
    'refund_of',
    'replaces_id',
    'merchant',
  ],
  postings: ['journal_id', 'position', 'account_id', 'signed_minor'],
  command_receipts: ['id', 'request_json'],
  audit_events: ['command_id', 'action', 'occurred_at'],
  balance_observations: [
    'id',
    'account_id',
    'reporting_date',
    'observed_at',
    'ledger_minor',
    'observed_minor',
    'adjustment_journal_id',
  ],
  subscriptions: [
    'id',
    'name',
    'keyword',
    'account_id',
    'category_id',
    'cycle',
    'currency',
    'amount',
    'fx',
    'first_due',
    'status',
  ],
  investment_trades: [
    'sequence',
    'id',
    'date',
    'symbol',
    'portfolio',
    'side',
    'currency',
    'quantity',
    'price',
    'fee',
    'fx',
  ],
  investment_quotes: ['symbol', 'currency', 'date', 'price', 'fx'],
  workbook_holdings: [
    'id',
    'symbol',
    'name',
    'currency',
    'as_of',
    'native_cost_minor',
    'native_value_minor',
    'thb_value_minor',
    'thb_unrealized_minor',
    'thb_realized_minor',
  ],
  workbook_merchant_rules: [
    'id',
    'keyword',
    'category_id',
    'transaction_kind',
    'priority',
  ],
} as const;
const names = Object.keys(tables) as (keyof typeof tables)[];
const order = {
  accounts: 'id',
  journal_entries: 'sequence',
  postings: 'journal_id, position',
  command_receipts: 'id',
  audit_events: 'command_id',
  balance_observations: 'rowid',
  subscriptions: 'id',
  investment_trades: 'sequence',
  investment_quotes: 'symbol, currency',
  workbook_holdings: 'id',
  workbook_merchant_rules: 'id',
} as const;

type Value = string | number | null;
export type BackupRows = Record<keyof typeof tables, Value[][]>;
export type LedgerBackup = Readonly<{ schema: 5; rows: BackupRows }>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValue(value: unknown): value is Value {
  return (
    value === null ||
    typeof value === 'string' ||
    (typeof value === 'number' && Number.isSafeInteger(value))
  );
}

export function parseLedgerBackup(value: unknown): LedgerBackup {
  if (
    !isRecord(value) ||
    (value.schema !== 3 && value.schema !== 4 && value.schema !== 5) ||
    !isRecord(value.rows)
  ) {
    throw new Error('This ledger backup version is unsupported.');
  }
  const input = value.rows;
  const added = new Set<string>();
  if (value.schema < 5) {
    added.add('workbook_holdings');
    added.add('workbook_merchant_rules');
  }
  if (value.schema < 4) {
    for (const name of [
      'subscriptions',
      'investment_trades',
      'investment_quotes',
    ])
      added.add(name);
  }
  if (Object.keys(input).length !== names.length - added.size)
    throw new Error('The ledger backup has unexpected tables.');
  const rows = Object.fromEntries(
    names.map((name) => {
      const records = added.has(name) ? [] : input[name];
      if (!Array.isArray(records) || records.length > 150_000) {
        throw new Error('The ledger backup has an invalid table.');
      }
      for (const record of records as unknown[]) {
        if (
          !Array.isArray(record) ||
          record.length !== tables[name].length ||
          !record.every(isValue)
        ) {
          throw new Error('The ledger backup has an invalid record.');
        }
      }
      return [name, records];
    }),
  ) as BackupRows;
  return { schema: 5, rows };
}

async function readBackupRows(db: LedgerConnection): Promise<LedgerBackup> {
  const rows = {} as BackupRows;
  for (const name of names) {
    const columns = tables[name];
    const records = await db.getAllAsync<Record<string, Value>>(
      `SELECT ${columns.join(', ')} FROM ${name} ORDER BY ${order[name]}`,
    );
    rows[name] = records.map((record) =>
      columns.map((column) => {
        const value = record[column];
        if (!isValue(value))
          throw new Error('A ledger value cannot be backed up safely.');
        return value;
      }),
    );
  }
  return { schema: 5, rows };
}

export function readLedgerBackup(db: LedgerConnection): Promise<LedgerBackup> {
  return ledgerTransaction(db, () => readBackupRows(db));
}

export function replaceLedgerFromBackup(
  db: LedgerConnection,
  backup: LedgerBackup,
  expected?: (current: LedgerBackup) => void,
): Promise<void> {
  return ledgerTransaction(db, async () => {
    if (expected) expected(await readBackupRows(db));
    await db.execAsync('PRAGMA defer_foreign_keys = ON');
    for (const name of [...names].reverse())
      await db.execAsync(`DELETE FROM ${name}`);
    for (const name of names) {
      const columns = tables[name];
      const statement = `INSERT INTO ${name} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`;
      for (const record of backup.rows[name])
        await db.runAsync(statement, ...record);
    }
    if (await db.getFirstAsync('PRAGMA foreign_key_check')) {
      throw new Error('The ledger backup contains invalid references.');
    }
    const defaults = await db.getFirstAsync<{ total: number }>(`
      SELECT count(*) AS total FROM accounts WHERE
        (kind = 'equity' AND id IN ('system:opening-equity', 'system:adjustment-equity'))
        OR (kind = 'income' AND id = 'income:general' AND archived_at IS NULL)
        OR (kind = 'expense' AND id IN ('expense:general', 'expense:fees') AND archived_at IS NULL)
    `);
    const invalidParent = await db.getFirstAsync(`
      SELECT 1 FROM accounts AS child JOIN accounts AS parent ON child.parent_id = parent.id
      WHERE child.kind NOT IN ('income', 'expense') OR child.kind != parent.kind
         OR parent.parent_id IS NOT NULL OR (parent.archived_at IS NOT NULL AND child.archived_at IS NULL)
      LIMIT 1
    `);
    if (defaults?.total !== 5 || invalidParent)
      throw new Error(
        'The ledger backup has invalid account or category data.',
      );
    await loadLedger(db);
    await checkTrackingBackup(db);
  });
}
