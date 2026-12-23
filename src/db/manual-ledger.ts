import {
  buildJournal,
  reverseJournal,
  summarizeLedger,
  type Journal,
  type JournalCommand,
  type LedgerAccount,
} from '../domain/ledger.ts';
import { parseBaht, toSafeSatang } from '../domain/money.ts';
import { bangkokDate } from '../domain/reporting-date.ts';
import {
  ledgerMigrationV2,
  ledgerMigrationV3,
  ledgerMigrationV4,
  ledgerMigrationV5,
  ledgerSchemaV1,
} from './ledger-schema.ts';

type Bind = number | string | null;
export type LedgerConnection = {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, ...params: Bind[]): Promise<{ changes: number }>;
  getAllAsync<T>(sql: string, ...params: Bind[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, ...params: Bind[]): Promise<T | null>;
};

export const accountSubtypes = [
  'bank',
  'cash',
  'e-wallet',
  'card',
  'broker cash',
] as const;
export type AccountSubtype = (typeof accountSubtypes)[number];
export type ExpenseSplit = Readonly<{ categoryId: string; amount: string }>;
export type EditableTransaction = {
  date: string;
  amount: string;
  note: string;
  merchant?: string;
} & (
  | { kind: 'income'; accountId: string; categoryId: string }
  | ({
      kind: 'expense';
      accountId: string;
    } & ({ categoryId: string } | { splits: readonly ExpenseSplit[] }))
  | {
      kind: 'transfer' | 'cardPayment';
      fromId: string;
      toId: string;
      fee?: string;
    }
);
type TransactionRecord =
  | EditableTransaction
  | {
      kind: 'refund';
      originalId: string;
      categoryId?: string;
      date: string;
      amount: string;
      note: string;
    };
export type ManualCommand =
  | TransactionRecord
  | {
      kind: 'account';
      name: string;
      subtype: AccountSubtype;
      date: string;
      opening: string;
    }
  | { kind: 'edit'; journalId: string; replacement: EditableTransaction }
  | { kind: 'undoEdit'; journalId: string }
  | { kind: 'undo'; journalId: string }
  | { kind: 'renameAccount'; accountId: string; name: string }
  | { kind: 'setArchived'; accountId: string; archived: boolean }
  | {
      kind: 'category';
      name: string;
      categoryKind: 'income' | 'expense';
      parentId?: string;
    }
  | {
      kind: 'reconcile';
      accountId: string;
      date: string;
      observed: string;
      expectedMinor: number;
    };

type Account = LedgerAccount & {
  name: string;
  subtype: string;
  opening_date: string;
  archived_at: string | null;
  parent_id: string | null;
};
type Entry = {
  id: string;
  kind: Journal['kind'];
  local_date: string;
  note: string;
  amount_minor: number;
  reversal_of: string | null;
  refund_of: string | null;
  replaces_id: string | null;
  merchant: string;
};
type PostingRow = {
  journal_id: string;
  account_id: string;
  signed_minor: number;
};
type JournalEntry = Entry & Journal;
export type LedgerSnapshot = Readonly<{
  accounts: readonly Account[];
  entries: readonly JournalEntry[];
  merchantRules: readonly {
    keyword: string;
    category_id: string;
    transaction_kind: string;
  }[];
  summary: ReturnType<typeof summarizeLedger>;
  observations: readonly BalanceObservation[];
}>;

type BalanceObservation = Readonly<{
  id: string;
  account_id: string;
  reporting_date: string;
  ledger_minor: number;
  observed_minor: number;
  adjustment_journal_id: string | null;
}>;

export async function ledgerTransaction<T>(
  db: LedgerConnection,
  operation: () => Promise<T>,
): Promise<T> {
  await db.execAsync('BEGIN IMMEDIATE');
  try {
    const result = await operation();
    await db.execAsync('COMMIT');
    return result;
  } catch (error) {
    try {
      await db.execAsync('ROLLBACK');
    } catch (rollbackError) {
      throw new AggregateError(
        [error, rollbackError],
        'Could not roll back the ledger transaction.',
      );
    }
    throw error;
  }
}

export async function initializeLedger(db: LedgerConnection): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  const readVersion = async (): Promise<number | undefined> =>
    (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))
      ?.user_version;
  if ((await readVersion()) === 5) return;
  // SQLite requires foreign keys off on this connection while rebuilding referenced tables.
  await db.execAsync('PRAGMA foreign_keys = OFF');
  try {
    await ledgerTransaction(db, async () => {
      const version = await readVersion();
      if (version === 5) return;
      if (version === 0) await db.execAsync(ledgerSchemaV1);
      else if (version !== 1 && version !== 2 && version !== 3 && version !== 4)
        throw new Error('Unsupported ledger database version.');
      if (version === 0 || version === 1) await db.execAsync(ledgerMigrationV2);
      if (version === 0 || version === 1 || version === 2)
        await db.execAsync(ledgerMigrationV3);
      if (version !== 4) await db.execAsync(ledgerMigrationV4);
      await db.execAsync(ledgerMigrationV5);
      if (await db.getFirstAsync('PRAGMA foreign_key_check')) {
        throw new Error('Ledger migration produced invalid references.');
      }
    });
  } finally {
    await db.execAsync('PRAGMA foreign_keys = ON');
  }
}

export async function loadLedger(
  db: LedgerConnection,
): Promise<LedgerSnapshot> {
  const accounts = await db.getAllAsync<Account>(
    "SELECT id, name, kind, subtype, opening_date, archived_at, parent_id FROM accounts WHERE kind != 'equity' ORDER BY name, id",
  );
  const rows = await db.getAllAsync<Entry>(
    'SELECT id, kind, local_date, note, amount_minor, reversal_of, refund_of, replaces_id, merchant FROM journal_entries ORDER BY local_date DESC, sequence DESC',
  );
  const postings = await db.getAllAsync<PostingRow>(
    'SELECT journal_id, account_id, signed_minor FROM postings ORDER BY journal_id, position',
  );
  const grouped = new Map<
    string,
    { accountId: string; signedMinor: number }[]
  >();
  for (const posting of postings) {
    let list = grouped.get(posting.journal_id);
    if (!list) {
      list = [];
      grouped.set(posting.journal_id, list);
    }
    list.push({
      accountId: posting.account_id,
      signedMinor: posting.signed_minor,
    });
  }
  const entries = rows.map((entry): JournalEntry => ({
    ...entry,
    postings: grouped.get(entry.id) ?? [],
  }));
  const observations = await db.getAllAsync<BalanceObservation>(
    'SELECT id, account_id, reporting_date, ledger_minor, observed_minor, adjustment_journal_id FROM balance_observations ORDER BY observed_at DESC, rowid DESC LIMIT 10',
  );
  const merchantRules = await db.getAllAsync<
    LedgerSnapshot['merchantRules'][number]
  >(
    'SELECT keyword, category_id, transaction_kind FROM workbook_merchant_rules ORDER BY priority, length(keyword) DESC, id',
  );
  return {
    accounts,
    entries,
    observations,
    merchantRules,
    summary: summarizeLedger(accounts, entries),
  };
}

export function readLedger(db: LedgerConnection): Promise<LedgerSnapshot> {
  return ledgerTransaction(db, () => loadLedger(db));
}

function validateDate(date: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith('0000'))
    throw new Error('Use a date in YYYY-MM-DD format.');
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date
  )
    throw new Error('Enter a valid calendar date.');
}

function requireOpenedAccounts(
  accounts: readonly Account[],
  journal: Journal,
  date: string,
): void {
  const active = new Map(
    accounts.map((account) => [account.id, account.opening_date]),
  );
  for (const { accountId } of journal.postings) {
    const opening = active.get(accountId);
    if (opening && date < opening)
      throw new Error('The transaction predates an account opening.');
  }
}

function requireAccountFromSnapshot(
  accounts: readonly Account[],
  id: string,
): Account {
  const account = accounts.find((candidate) => candidate.id === id);
  if (!account) throw new Error('Choose an existing account or category.');
  return account;
}

function validName(value: string): string {
  const name = value.trim();
  if (!name || name.length > 80)
    throw new Error('Enter a name of up to 80 characters.');
  return name;
}

function requireUniqueCategoryName(
  accounts: readonly Account[],
  name: string,
  kind: 'income' | 'expense',
  parentId: string | null,
  excludedId?: string,
): void {
  if (
    accounts.some(
      (account) =>
        account.id !== excludedId &&
        account.kind === kind &&
        account.parent_id === parentId &&
        account.name.toLowerCase() === name.toLowerCase(),
    )
  ) {
    throw new Error('A category with this name already exists here.');
  }
}

export function reconciliationDifference(
  observed: string,
  currentMinor: number,
): number {
  const amount = observed.trim();
  const observedMinor = amount.startsWith('-')
    ? -parseBaht(amount.slice(1))
    : parseBaht(amount);
  return toSafeSatang(BigInt(observedMinor) - BigInt(currentMinor));
}

async function insertJournal(
  db: LedgerConnection,
  id: string,
  journal: Journal,
  details: {
    date: string;
    now: string;
    amount: number;
    note: string;
    reversalOf?: string;
    refundOf?: string;
    replacesId?: string;
    merchant?: string;
  },
): Promise<void> {
  await db.runAsync(
    'INSERT INTO journal_entries (id, kind, local_date, created_at, amount_minor, note, reversal_of, refund_of, replaces_id, merchant) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    id,
    journal.kind,
    details.date,
    details.now,
    details.amount,
    details.note,
    details.reversalOf ?? null,
    details.refundOf ?? null,
    details.replacesId ?? null,
    details.merchant ?? '',
  );
  for (const [position, posting] of journal.postings.entries()) {
    await db.runAsync(
      'INSERT INTO postings VALUES (?, ?, ?, ?)',
      id,
      position,
      posting.accountId,
      posting.signedMinor,
    );
  }
}

function activeEntry(
  entries: readonly JournalEntry[],
  id: string,
): JournalEntry {
  const entry = entries.find((candidate) => candidate.id === id);
  if (!entry || entries.some(({ reversal_of }) => reversal_of === id))
    throw new Error('This transaction is unavailable or already undone.');
  return entry;
}

async function reverseActiveEntry(
  db: LedgerConnection,
  entries: readonly JournalEntry[],
  original: JournalEntry,
  id: string,
  now: string,
): Promise<void> {
  if (original.kind === 'opening' || original.kind === 'reversal')
    throw new Error('Choose an active transaction or adjustment.');
  const reversed = new Set(entries.map(({ reversal_of }) => reversal_of));
  if (
    entries.some(
      (entry) => entry.refund_of === original.id && !reversed.has(entry.id),
    )
  )
    throw new Error('Undo the linked refunds first.');
  await insertJournal(db, id, reverseJournal(original), {
    date: original.local_date,
    now,
    amount: original.amount_minor,
    note: original.note,
    merchant: original.merchant,
    reversalOf: original.id,
  });
}

async function applyCommand(
  db: LedgerConnection,
  snapshot: LedgerSnapshot,
  id: string,
  command: ManualCommand,
  now: string,
): Promise<void> {
  const { accounts, entries } = snapshot;
  if (command.kind === 'renameAccount') {
    const account = requireAccountFromSnapshot(accounts, command.accountId);
    const name = validName(command.name);
    if (account.kind === 'income' || account.kind === 'expense')
      requireUniqueCategoryName(
        accounts,
        name,
        account.kind,
        account.parent_id,
        account.id,
      );
    await db.runAsync(
      'UPDATE accounts SET name = ? WHERE id = ?',
      name,
      account.id,
    );
    return;
  }
  if (command.kind === 'setArchived') {
    const account = requireAccountFromSnapshot(accounts, command.accountId);
    if (
      command.archived &&
      accounts.some(
        ({ parent_id, archived_at }) =>
          parent_id === account.id && !archived_at,
      )
    )
      throw new Error('Archive the active subcategories first.');
    if (
      !command.archived &&
      account.parent_id &&
      requireAccountFromSnapshot(accounts, account.parent_id).archived_at
    )
      throw new Error('Restore the parent category first.');
    if (
      command.archived &&
      ['income:general', 'expense:general', 'expense:fees'].includes(account.id)
    )
      throw new Error('This default category is required for posting.');
    await db.runAsync(
      'UPDATE accounts SET archived_at = ? WHERE id = ?',
      command.archived ? now : null,
      account.id,
    );
    return;
  }
  if (command.kind === 'category') {
    const parent = command.parentId
      ? requireAccountFromSnapshot(accounts, command.parentId)
      : undefined;
    if (
      parent &&
      (parent.kind !== command.categoryKind ||
        parent.archived_at ||
        parent.parent_id)
    )
      throw new Error('Choose an active parent category at the top level.');
    if (command.categoryKind !== 'income' && command.categoryKind !== 'expense')
      throw new Error('Choose an income or expense category.');
    const name = validName(command.name);
    requireUniqueCategoryName(
      accounts,
      name,
      command.categoryKind,
      parent?.id ?? null,
    );
    await db.runAsync(
      "INSERT INTO accounts (id, name, kind, subtype, opening_date, parent_id) VALUES (?, ?, ?, 'category', '0001-01-01', ?)",
      id,
      name,
      command.categoryKind,
      parent?.id ?? null,
    );
    return;
  }
  if (command.kind === 'undo') {
    const original = activeEntry(entries, command.journalId);
    await reverseActiveEntry(db, entries, original, id, now);
    return;
  }
  if (command.kind === 'edit' || command.kind === 'undoEdit') {
    const current = activeEntry(entries, command.journalId);
    if (command.kind === 'edit') {
      if (
        current.kind !== command.replacement.kind ||
        !['income', 'expense', 'transfer', 'cardPayment'].includes(current.kind)
      )
        throw new Error('Choose a matching transaction type to edit.');
      await reverseActiveEntry(db, entries, current, `${id}:reversal`, now);
      await recordTransaction(
        db,
        snapshot,
        id,
        command.replacement,
        now,
        current.id,
      );
      return;
    }
    const original = entries.find(
      ({ id: originalId }) => originalId === current.replaces_id,
    );
    if (!original) throw new Error('This transaction has no edit to undo.');
    await reverseActiveEntry(db, entries, current, `${id}:reversal`, now);
    await insertJournal(db, id, original, {
      date: original.local_date,
      now,
      amount: original.amount_minor,
      note: original.note,
      merchant: original.merchant,
      ...(original.replaces_id ? { replacesId: original.replaces_id } : {}),
    });
    return;
  }

  if (command.kind !== 'reconcile' && command.kind !== 'account') {
    await recordTransaction(db, snapshot, id, command, now);
    return;
  }
  validateDate(command.date);
  const today = bangkokDate(new Date(now));
  if (command.date > today) throw new Error('Enter today or an earlier date.');
  if (command.kind === 'reconcile') {
    const account = requireAccountFromSnapshot(accounts, command.accountId);
    const current = snapshot.summary.balances.get(account.id);
    if (
      account.archived_at ||
      current === undefined ||
      command.date !== today ||
      command.date < account.opening_date
    )
      throw new Error(
        'Use an active account and today’s reporting date to reconcile.',
      );
    if (current !== command.expectedMinor)
      throw new Error('The balance changed. Review the difference again.');
    const difference = reconciliationDifference(command.observed, current);
    const observed = toSafeSatang(BigInt(current) + BigInt(difference));
    if (difference !== 0) {
      const journal = buildJournal(accounts, {
        kind: 'adjustment',
        accountId: account.id,
        signedMinor: account.kind === 'liability' ? -difference : difference,
      });
      await insertJournal(db, id, journal, {
        date: command.date,
        now,
        amount: Math.abs(difference),
        note: 'Balance reconciliation',
      });
    }
    await db.runAsync(
      'INSERT INTO balance_observations VALUES (?, ?, ?, ?, ?, ?, ?)',
      id,
      account.id,
      command.date,
      now,
      current,
      observed,
      difference ? id : null,
    );
    return;
  }
  const name = validName(command.name);
  if (!accountSubtypes.includes(command.subtype))
    throw new Error('Choose a valid account type.');
  const opening = command.opening.trim() ? parseBaht(command.opening) : 0;
  const account: Account = {
    id,
    name,
    subtype: command.subtype,
    opening_date: command.date,
    kind: command.subtype === 'card' ? 'liability' : 'asset',
    archived_at: null,
    parent_id: null,
  };
  await db.runAsync(
    'INSERT INTO accounts (id, name, kind, subtype, opening_date) VALUES (?, ?, ?, ?, ?)',
    id,
    name,
    account.kind,
    account.subtype,
    command.date,
  );
  if (opening) {
    const journal = buildJournal([...accounts, account], {
      kind: 'opening',
      accountId: id,
      signedMinor: account.kind === 'liability' ? -opening : opening,
    });
    await insertJournal(db, id, journal, {
      date: command.date,
      now,
      amount: opening,
      note: name,
    });
  }
}

async function recordTransaction(
  db: LedgerConnection,
  { accounts, entries }: LedgerSnapshot,
  id: string,
  command: TransactionRecord,
  now: string,
  replacesId?: string,
): Promise<void> {
  validateDate(command.date);
  if (command.date > bangkokDate(new Date(now)))
    throw new Error('Enter today or an earlier date.');
  const amount = parseBaht(command.amount);
  const note = command.note.trim();
  const merchant =
    command.kind === 'refund' ? '' : (command.merchant?.trim() ?? '');
  const allowZeroExpense =
    command.kind === 'expense' && !('splits' in command) && amount === 0;
  if (
    (!allowZeroExpense && amount === 0) ||
    note.length > 160 ||
    merchant.length > 100
  )
    throw new Error(
      'Enter a positive amount, a note up to 160 characters, and a merchant up to 100 characters.',
    );
  let posting: JournalCommand;
  switch (command.kind) {
    case 'income':
      posting = {
        kind: 'income',
        accountId: command.accountId,
        incomeId: command.categoryId,
        amountMinor: amount,
      };
      break;
    case 'expense': {
      const allocations =
        'splits' in command
          ? command.splits.map(({ categoryId, amount: splitAmount }) => ({
              accountId: categoryId,
              amountMinor: parseBaht(splitAmount),
            }))
          : [{ accountId: command.categoryId, amountMinor: amount }];
      if (
        new Set(allocations.map(({ accountId }) => accountId)).size !==
        allocations.length
      )
        throw new Error('Use each split category only once.');
      posting = {
        kind: 'expense',
        accountId: command.accountId,
        amountMinor: amount,
        splits: allocations,
      };
      break;
    }
    case 'transfer': {
      const fee = command.fee?.trim() ? parseBaht(command.fee) : 0;
      posting = {
        kind: 'transfer',
        fromId: command.fromId,
        toId: command.toId,
        amountMinor: amount,
        ...(fee
          ? { fee: { accountId: 'expense:fees', amountMinor: fee } }
          : {}),
      };
      break;
    }
    case 'cardPayment':
      if (command.fee?.trim())
        throw new Error('Fees are supported on transfers.');
      posting = {
        kind: 'cardPayment',
        fromId: command.fromId,
        cardId: command.toId,
        amountMinor: amount,
      };
      break;
    case 'refund': {
      const original = activeEntry(entries, command.originalId);
      const funding = original.postings.find(
        ({ signedMinor }) => signedMinor < 0,
      );
      const allocations = original.postings.filter(
        ({ signedMinor }) => signedMinor > 0,
      );
      const category =
        allocations.find(({ accountId }) => accountId === command.categoryId) ??
        (command.categoryId === undefined && allocations.length === 1
          ? allocations[0]
          : undefined);
      if (original.kind !== 'expense' || !funding || !category)
        throw new Error('Choose a category from the original expense.');
      const reversed = new Set(entries.map(({ reversal_of }) => reversal_of));
      const remaining = entries.reduce((balance, entry) => {
        if (entry.refund_of !== original.id || reversed.has(entry.id))
          return balance;
        const credit = entry.postings.find(
          ({ accountId }) => accountId === category.accountId,
        );
        return balance + BigInt(credit?.signedMinor ?? 0);
      }, BigInt(category.signedMinor));
      if (command.date < original.local_date || BigInt(amount) > remaining)
        throw new Error(
          'The refund date or amount exceeds the available category allocation.',
        );
      posting = {
        kind: 'refund',
        accountId: funding.accountId,
        expenseId: category.accountId,
        amountMinor: amount,
      };
      break;
    }
  }
  const journal = buildJournal(accounts, posting);
  requireOpenedAccounts(accounts, journal, command.date);
  if (
    command.kind !== 'refund' &&
    journal.postings.some(
      ({ accountId }) =>
        accounts.find(({ id: candidate }) => candidate === accountId)
          ?.archived_at,
    )
  ) {
    throw new Error(
      'Restore archived accounts or categories before recording new activity.',
    );
  }
  await insertJournal(db, id, journal, {
    date: command.date,
    now,
    amount,
    note,
    merchant,
    ...(replacesId ? { replacesId } : {}),
    ...(command.kind === 'refund' ? { refundOf: command.originalId } : {}),
  });
}

export function writeLedger(
  db: LedgerConnection,
  id: string,
  command: ManualCommand,
  now: string,
): Promise<LedgerSnapshot> {
  if (!id || id.startsWith('system:'))
    throw new Error('Invalid ledger command ID.');
  return ledgerTransaction(db, async () => {
    const request = JSON.stringify(command);
    const receipt = await db.getFirstAsync<{ request_json: string }>(
      'SELECT request_json FROM command_receipts WHERE id = ?',
      id,
    );
    if (receipt) {
      if (receipt.request_json !== request)
        throw new Error('Command ID was reused with different details.');
      return loadLedger(db);
    }
    await applyCommand(db, await loadLedger(db), id, command, now);
    await db.runAsync(
      'INSERT INTO command_receipts VALUES (?, ?)',
      id,
      request,
    );
    await db.runAsync(
      'INSERT INTO audit_events VALUES (?, ?, ?)',
      id,
      command.kind,
      now,
    );
    return loadLedger(db);
  });
}
