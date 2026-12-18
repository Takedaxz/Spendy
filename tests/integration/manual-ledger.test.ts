import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import {
  initializeLedger,
  readLedger,
  writeLedger,
  type LedgerConnection,
  type ManualCommand,
} from '../../src/db/manual-ledger.ts';
import { bangkokDate } from '../../src/domain/reporting-date.ts';
import {
  filterActivity,
  monthSummary,
  reportingMonth,
} from '../../src/services/ledger-views.ts';
import {
  ledgerMigrationV2,
  ledgerSchemaV1,
} from '../../src/db/ledger-schema.ts';

function connection(database: DatabaseSync): LedgerConnection {
  return {
    async execAsync(sql): Promise<void> {
      database.exec(sql);
    },
    async runAsync(sql, ...params): Promise<{ changes: number }> {
      return { changes: Number(database.prepare(sql).run(...params).changes) };
    },
    async getAllAsync<T>(
      sql: string,
      ...params: (number | string | null)[]
    ): Promise<T[]> {
      return database.prepare(sql).all(...params) as T[];
    },
    async getFirstAsync<T>(
      sql: string,
      ...params: (number | string | null)[]
    ): Promise<T | null> {
      return (database.prepare(sql).get(...params) as T | undefined) ?? null;
    },
  };
}

test('account, posting, transfer, refund and reversal persist across reopening', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'spendy-manual-ledger-'));
  const filename = join(directory, 'ledger.sqlite');
  let database = new DatabaseSync(filename);
  let db = connection(database);
  const now = '2026-12-16T17:30:00.000Z';
  assert.equal(bangkokDate(new Date(now)), '2026-12-17');
  const date = '2026-12-17';
  const save = (id: string, command: ManualCommand) =>
    writeLedger(db, id, command, now);
  try {
    await initializeLedger(db);
    await save('bank', {
      kind: 'account',
      name: 'Bank',
      subtype: 'bank',
      date,
      opening: '10000',
    });
    await save('cash', {
      kind: 'account',
      name: 'Cash',
      subtype: 'cash',
      date,
      opening: '',
    });
    await save('card', {
      kind: 'account',
      name: 'Card',
      subtype: 'card',
      date,
      opening: '100',
    });
    const expense = {
      kind: 'expense',
      accountId: 'card',
      categoryId: 'expense:food',
      amount: '500',
      date,
      note: 'Test meal',
    } as const;
    await save('expense', expense);
    await save('expense', expense);
    await assert.rejects(
      save('expense', { ...expense, amount: '501' }),
      /reused/,
    );
    await save('salary', {
      kind: 'income',
      accountId: 'bank',
      categoryId: 'income:general',
      amount: '35000',
      date,
      note: '',
    });
    await save('cash-transfer', {
      kind: 'transfer',
      fromId: 'bank',
      toId: 'cash',
      amount: '2000',
      fee: '10',
      date,
      note: '',
    });
    await save('card-payment', {
      kind: 'cardPayment',
      fromId: 'bank',
      toId: 'card',
      amount: '500',
      date,
      note: '',
    });
    await save('refund', {
      kind: 'refund',
      originalId: 'expense',
      amount: '100',
      date,
      note: '',
    });
    await assert.rejects(
      save('too-much', {
        kind: 'refund',
        originalId: 'expense',
        amount: '401',
        date,
        note: '',
      }),
      /exceeds/,
    );
    await assert.rejects(
      save('invalid-undo', { kind: 'undo', journalId: 'expense' }),
      /linked refunds/,
    );
    await assert.rejects(
      save('future', { ...expense, date: '2026-12-18' }),
      /earlier date/,
    );
    assert.equal(
      database.prepare('SELECT COUNT(*) AS n FROM command_receipts').get()?.n,
      8,
    );
    assert.equal(
      database.prepare('SELECT COUNT(*) AS n FROM audit_events').get()?.n,
      8,
    );

    database.close();
    database = new DatabaseSync(filename);
    db = connection(database);
    await initializeLedger(db);
    const restored = await readLedger(db);
    assert.deepEqual(
      restored.summary.balances,
      new Map([
        ['bank', 4_249_000],
        ['card', 0],
        ['cash', 200_000],
      ]),
    );
    assert.equal(restored.summary.incomeMinor, 3_500_000);
    assert.equal(restored.summary.spendingMinor, 41_000);

    await save('undo-refund', { kind: 'undo', journalId: 'refund' });
    const undone = await save('undo-expense', {
      kind: 'undo',
      journalId: 'expense',
    });
    assert.equal(undone.summary.spendingMinor, 1_000);
    assert.equal(undone.summary.balances.get('card'), -40_000);
    assert.ok(undone.entries.some(({ id }) => id === 'expense'));
    await assert.rejects(
      save('another-undo', { kind: 'undo', journalId: 'expense' }),
      /already undone/,
    );
  } finally {
    database.close();
    rmSync(directory, { recursive: true });
  }
});

test('monthly insights and activity agree across a Bangkok month boundary and a prior-period edit', async () => {
  const database = new DatabaseSync(':memory:');
  try {
    const db = connection(database);
    await initializeLedger(db);
    const now = '2026-11-30T17:03:00.000Z';
    const save = (id: string, command: ManualCommand) =>
      writeLedger(db, id, command, now);
    assert.equal(reportingMonth(new Date(now)), '2026-12');
    assert.equal(reportingMonth(new Date(now), -1), '2026-11');
    await save('cash', {
      kind: 'account',
      name: 'Travel Cash',
      subtype: 'cash',
      date: '2026-11-01',
      opening: '500',
    });
    const meal = {
      kind: 'expense',
      accountId: 'cash',
      categoryId: 'expense:food',
      amount: '100',
      date: '2026-11-30',
      note: 'Dinner',
      merchant: 'Cafe',
    } as const;
    await save('meal', meal);
    const edited = await save('edit-meal', {
      kind: 'edit',
      journalId: 'meal',
      replacement: { ...meal, amount: '120' },
    });
    assert.deepEqual(
      filterActivity(edited, {
        query: 'travel cash',
        accountId: 'cash',
        kind: 'expense',
        month: '2026-11',
      }).map(({ id }) => id),
      ['edit-meal'],
    );
    assert.equal(
      filterActivity(edited, { includeCorrections: true, query: 'cafe' })
        .length,
      3,
    );
    assert.equal(monthSummary(edited, '2026-11').spendingMinor, 12000);

    const refunded = await save('refund', {
      kind: 'refund',
      originalId: 'edit-meal',
      date: '2026-12-01',
      amount: '20',
      note: 'Partial refund',
    });
    assert.equal(
      monthSummary(refunded, '2026-11').categoryTotals.get('expense:food'),
      12000,
    );
    assert.equal(
      monthSummary(refunded, '2026-12').categoryTotals.get('expense:food'),
      -2000,
    );
    assert.deepEqual(
      filterActivity(refunded, { month: '2026-12' }).map(({ id }) => id),
      ['refund'],
    );
    assert.equal(refunded.summary.balances.get('cash'), 40000);
  } finally {
    database.close();
  }
});

test('an invalid posting rolls back the account, journal and command receipt', async () => {
  const database = new DatabaseSync(':memory:');
  try {
    const db = connection(database);
    await initializeLedger(db);
    await db.execAsync(
      "CREATE TRIGGER refuse_credit BEFORE INSERT ON postings WHEN new.signed_minor < 0 BEGIN SELECT RAISE(ABORT, 'simulated write failure'); END;",
    );
    await assert.rejects(
      writeLedger(
        db,
        'bank',
        {
          kind: 'account',
          name: 'Bank',
          subtype: 'bank',
          date: '2026-12-16',
          opening: '100',
        },
        '2026-12-16T10:00:00.000Z',
      ),
      /simulated write failure/,
    );
    assert.equal(
      database
        .prepare("SELECT COUNT(*) AS n FROM accounts WHERE id = 'bank'")
        .get()?.n,
      0,
    );
    assert.equal(
      database.prepare('SELECT COUNT(*) AS n FROM journal_entries').get()?.n,
      0,
    );
    assert.equal(
      database.prepare('SELECT COUNT(*) AS n FROM command_receipts').get()?.n,
      0,
    );
  } finally {
    database.close();
  }
});

test('upgrades a V1 ledger and manages categories, archiving and confirmed reconciliation', async () => {
  const database = new DatabaseSync(':memory:');
  try {
    database.exec(ledgerSchemaV1);
    database.exec(`
      INSERT INTO accounts VALUES ('wallet', 'Wallet', 'asset', 'cash', '2026-12-15');
      INSERT INTO journal_entries VALUES
        (1, 'wallet', 'opening', '2026-12-15', '2026-12-15T00:00:00Z', 10000, '', NULL, NULL),
        (2, 'expense-old', 'expense', '2026-12-15', '2026-12-15T01:00:00Z', 1000, '', NULL, NULL),
        (3, 'undo-old', 'reversal', '2026-12-15', '2026-12-15T02:00:00Z', 1000, '', 'expense-old', NULL);
      INSERT INTO postings VALUES
        ('wallet', 0, 'wallet', 10000), ('wallet', 1, 'system:opening-equity', -10000),
        ('expense-old', 0, 'expense:food', 1000), ('expense-old', 1, 'wallet', -1000),
        ('undo-old', 0, 'expense:food', -1000), ('undo-old', 1, 'wallet', 1000);
      INSERT INTO command_receipts VALUES ('wallet', '{}');
      INSERT INTO audit_events VALUES ('wallet', 'account', '2026-12-15T00:00:00Z');
    `);
    const db = connection(database);
    await initializeLedger(db);
    await initializeLedger(db);
    assert.equal(
      database.prepare('PRAGMA user_version').get()?.user_version,
      3,
    );
    assert.equal(
      database.prepare('PRAGMA foreign_keys').get()?.foreign_keys,
      1,
    );
    assert.deepEqual(database.prepare('PRAGMA foreign_key_check').all(), []);
    const migrated = await readLedger(db);
    assert.equal(migrated.entries.length, 3);
    assert.equal(migrated.summary.balances.get('wallet'), 10000);
    assert.equal(
      migrated.entries.find(({ id }) => id === 'undo-old')?.reversal_of,
      'expense-old',
    );
    assert.equal(
      database.prepare('SELECT count(*) AS n FROM audit_events').get()?.n,
      1,
    );

    const now = '2026-12-16T12:00:00.000Z';
    const date = '2026-12-16';
    const save = (id: string, command: ManualCommand) =>
      writeLedger(db, id, command, now);
    await save('rename', {
      kind: 'renameAccount',
      accountId: 'wallet',
      name: 'Cash at home',
    });
    await save('child', {
      kind: 'category',
      name: 'Lunch',
      categoryKind: 'expense',
      parentId: 'expense:food',
    });
    await assert.rejects(
      save('depth', {
        kind: 'category',
        name: 'Noodles',
        categoryKind: 'expense',
        parentId: 'child',
      }),
      /top level/,
    );
    await assert.rejects(
      save('duplicate', {
        kind: 'category',
        name: 'lunch',
        categoryKind: 'expense',
        parentId: 'expense:food',
      }),
      /already exists/,
    );
    await assert.rejects(
      save('archive-parent', {
        kind: 'setArchived',
        accountId: 'expense:food',
        archived: true,
      }),
      /subcategories/,
    );
    await save('archive', {
      kind: 'setArchived',
      accountId: 'wallet',
      archived: true,
    });
    assert.equal((await readLedger(db)).summary.netWorthMinor, 10000);
    await assert.rejects(
      save('blocked', {
        kind: 'expense',
        amount: '10',
        accountId: 'wallet',
        categoryId: 'child',
        date,
        note: '',
      }),
      /archived/,
    );
    await save('restore', {
      kind: 'setArchived',
      accountId: 'wallet',
      archived: false,
    });
    await save('expense', {
      kind: 'expense',
      amount: '10',
      accountId: 'wallet',
      categoryId: 'child',
      date,
      note: '',
    });
    const observation = {
      kind: 'reconcile',
      accountId: 'wallet',
      date,
      observed: '95',
      expectedMinor: 9000,
    } as const;
    await assert.rejects(
      save('stale', { ...observation, expectedMinor: 10000 }),
      /changed/,
    );
    await assert.rejects(
      save('past', { ...observation, date: '2026-12-15' }),
      /today/,
    );
    const reconciled = await save('reconcile', observation);
    assert.equal(reconciled.summary.balances.get('wallet'), 9500);
    assert.equal(reconciled.summary.spendingMinor, 1000);
    assert.equal(reconciled.observations.length, 1);
    assert.equal(
      reconciled.observations[0]?.adjustment_journal_id,
      'reconcile',
    );
    assert.equal(
      reconciled.accounts.find(({ id }) => id === 'wallet')?.name,
      'Cash at home',
    );
    const undone = await save('undo-reconcile', {
      kind: 'undo',
      journalId: 'reconcile',
    });
    assert.equal(undone.summary.balances.get('wallet'), 9000);
    assert.equal(undone.observations.length, 1);
  } finally {
    database.close();
  }
});

test('upgrades V2 and preserves effective balances across split refunds, edits and undo', async () => {
  const database = new DatabaseSync(':memory:');
  try {
    database.exec(ledgerSchemaV1);
    database.exec('PRAGMA foreign_keys = OFF');
    database.exec(ledgerMigrationV2);
    database.exec(`
      INSERT INTO accounts (id, name, kind, subtype, opening_date)
      VALUES ('wallet', 'Wallet', 'asset', 'cash', '2026-12-15');
      INSERT INTO balance_observations VALUES
        ('match', 'wallet', '2026-12-15', '2026-12-15T00:00:00Z', 0, 0, NULL);
      INSERT INTO journal_entries
        (id, kind, local_date, created_at, amount_minor, note)
      VALUES ('old-income', 'income', '2026-12-15', '2026-12-15T01:00:00Z', 50000, 'Seed salary');
      INSERT INTO postings
      VALUES ('old-income', 0, 'wallet', 50000), ('old-income', 1, 'income:general', -50000);
    `);
    const db = connection(database);
    await initializeLedger(db);
    const date = '2026-12-16';
    const save = (id: string, command: ManualCommand) =>
      writeLedger(db, id, command, '2026-12-16T09:00:00.000Z');
    const before = await readLedger(db);
    assert.equal(before.observations[0]?.id, 'match');
    assert.equal(before.entries[0]?.merchant, '');
    assert.equal(before.summary.balances.get('wallet'), 50000);

    await save('drinks', {
      kind: 'category',
      name: 'Drinks',
      categoryKind: 'expense',
      parentId: 'expense:food',
    });
    const purchase = {
      kind: 'expense',
      accountId: 'wallet',
      amount: '120',
      date,
      note: 'Lunch',
      merchant: 'Cafe',
      splits: [
        { categoryId: 'expense:food', amount: '40' },
        { categoryId: 'drinks', amount: '80' },
      ],
    } as const;
    const posted = await save('purchase', purchase);
    assert.equal(posted.summary.categoryTotals.get('expense:food'), 12000);
    assert.equal(posted.summary.categoryTotals.get('drinks'), 8000);
    await assert.rejects(
      save('invalid-total', { ...purchase, amount: '121' }),
      /splits must equal/,
    );

    const refund = {
      kind: 'refund',
      originalId: 'purchase',
      categoryId: 'drinks',
      date,
      amount: '30',
      note: '',
    } as const;
    const refunded = await save('refund', refund);
    assert.equal(refunded.summary.spendingMinor, 9000);
    assert.equal(refunded.summary.categoryTotals.get('expense:food'), 9000);
    assert.equal(refunded.summary.categoryTotals.get('drinks'), 5000);
    await assert.rejects(
      save('wrong-category', { ...refund, categoryId: 'expense:transport' }),
      /original expense/,
    );
    await assert.rejects(
      save('over-refund', { ...refund, amount: '50.01' }),
      /available category/,
    );

    const edit = {
      kind: 'edit',
      journalId: 'purchase',
      replacement: {
        ...purchase,
        date: '2026-12-15',
        merchant: 'New Cafe',
        amount: '100',
        splits: [
          { categoryId: 'expense:food', amount: '40' },
          { categoryId: 'drinks', amount: '60' },
        ],
      },
    } as const;
    await assert.rejects(save('edit-purchase', edit), /linked refunds/);
    await save('undo-refund', { kind: 'undo', journalId: 'refund' });
    database.exec(`
      CREATE TRIGGER block_replacement BEFORE INSERT ON journal_entries
      WHEN new.id = 'edit-purchase' BEGIN SELECT RAISE(ABORT, 'simulated replacement failure'); END;
    `);
    await assert.rejects(
      save('edit-purchase', edit),
      /simulated replacement failure/,
    );
    const afterFailure = await readLedger(db);
    assert.equal(
      afterFailure.entries.some(
        ({ reversal_of }) => reversal_of === 'purchase',
      ),
      false,
    );
    assert.equal(afterFailure.summary.balances.get('wallet'), 38000);
    database.exec('DROP TRIGGER block_replacement');

    const updated = await save('edit-purchase', edit);
    assert.equal(updated.summary.balances.get('wallet'), 40000);
    assert.equal(updated.summary.categoryTotals.get('expense:food'), 10000);
    assert.equal(
      updated.entries.find(({ id }) => id === 'purchase')?.local_date,
      date,
    );
    assert.equal(
      updated.entries.find(({ id }) => id === 'edit-purchase')?.merchant,
      'New Cafe',
    );
    assert.deepEqual(await save('edit-purchase', edit), updated);
    await assert.rejects(save('stale-edit', edit), /already undone/);

    const restored = await save('undo-edit', {
      kind: 'undoEdit',
      journalId: 'edit-purchase',
    });
    assert.equal(restored.summary.balances.get('wallet'), 38000);
    assert.equal(restored.summary.categoryTotals.get('expense:food'), 12000);
    assert.equal(restored.summary.categoryTotals.get('drinks'), 8000);
    assert.equal(
      restored.entries.find(({ id }) => id === 'undo-edit')?.merchant,
      'Cafe',
    );
    assert.deepEqual(database.prepare('PRAGMA foreign_key_check').all(), []);
  } finally {
    database.close();
  }
});
