import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  sampleAccounts as accounts,
  sampleTransactions,
} from '../../fixtures/financial-core.ts';
import {
  buildJournal,
  reverseJournal,
  summarizeLedger,
} from '../../src/domain/ledger.ts';
import { formatSatang, parseBaht } from '../../src/domain/money.ts';

test('format baht exactly for individual balances and account totals', () => {
  assert.equal(formatSatang(0), '฿0.00');
  assert.equal(formatSatang(-1), '−฿0.01');
  assert.equal(formatSatang(123_456), '฿1,234.56');
  assert.equal(
    formatSatang(90_071_992_547_409_123n),
    '฿900,719,925,474,091.23',
  );
});

test('parse decimal baht exactly into safe integer satang', () => {
  assert.equal(parseBaht('0'), 0);
  assert.equal(parseBaht(' 123.45 '), 12_345);
  assert.equal(parseBaht('90071992547409.91'), Number.MAX_SAFE_INTEGER);
  for (const bad of [
    '-1',
    '+1',
    '1.005',
    '1e2',
    '1,000',
    'NaN',
    '1.',
    '',
    '90071992547409.92',
  ]) {
    assert.throws(() => parseBaht(bad), /valid|range/i);
  }
});

test('posting examples preserve cash, card debt, income and net spending', () => {
  const journals = sampleTransactions.map(({ command }) =>
    buildJournal(accounts, command),
  );
  for (const journal of journals) {
    assert.equal(
      journal.postings.reduce((total, value) => total + value.signedMinor, 0),
      0,
    );
  }
  assert.deepEqual(summarizeLedger(accounts, journals), {
    balances: new Map([
      ['bank', 4_244_000],
      ['cash', 200_000],
      ['card', -10_000],
    ]),
    categoryTotals: new Map([
      ['salary', 3_500_000],
      ['food', 30_000],
      ['travel', 20_000],
      ['fees', 1_000],
    ]),
    incomeMinor: 3_500_000,
    spendingMinor: 51_000,
    netWorthMinor: 4_454_000,
  });
  assert.deepEqual(
    journals.map((_, index) => {
      const { spendingMinor } = summarizeLedger(
        accounts,
        journals.slice(0, index + 1),
      );
      return spendingMinor;
    }),
    [0, 0, 10_000, 11_000, 61_000, 61_000, 51_000, 51_000],
  );
});

test('reversal cancels every posting and leaves the original intact', () => {
  const original = buildJournal(accounts, {
    kind: 'expense',
    accountId: 'card',
    amountMinor: 100,
    splits: [{ accountId: 'food', amountMinor: 100 }],
  });
  const reversal = reverseJournal(original);
  assert.equal(original.postings[0]?.signedMinor, 100);
  assert.equal(
    summarizeLedger(accounts, [original, reversal]).spendingMinor,
    0,
  );
  assert.equal(
    summarizeLedger(accounts, [original, reversal]).balances.get('card'),
    0,
  );
  assert.throws(() => reverseJournal(reversal), /reversal/i);
});

test('rejects invalid instructions and oversized balances without rounding', () => {
  assert.throws(
    () =>
      buildJournal(accounts, {
        kind: 'expense',
        accountId: 'bank',
        amountMinor: 100,
        splits: [{ accountId: 'food', amountMinor: 99 }],
      }),
    /split/i,
  );
  assert.throws(
    () =>
      buildJournal(accounts, {
        kind: 'transfer',
        fromId: 'bank',
        toId: 'bank',
        amountMinor: 100,
      }),
    /distinct/i,
  );
  assert.throws(
    () =>
      buildJournal(accounts, {
        kind: 'cardPayment',
        fromId: 'bank',
        cardId: 'cash',
        amountMinor: 100,
      }),
    /kind/i,
  );
  assert.throws(
    () =>
      buildJournal(accounts, {
        kind: 'income',
        accountId: 'missing',
        incomeId: 'salary',
        amountMinor: 100,
      }),
    /account/i,
  );
  const opening = buildJournal(accounts, {
    kind: 'opening',
    accountId: 'bank',
    signedMinor: Number.MAX_SAFE_INTEGER,
  });
  assert.throws(() => summarizeLedger(accounts, [opening, opening]), /range/i);
});
