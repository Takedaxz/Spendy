import type { JournalCommand, LedgerAccount } from '../src/domain/ledger.ts';

export const sampleAccounts = [
  { id: 'bank', kind: 'asset', label: 'Bank' },
  { id: 'cash', kind: 'asset', label: 'Cash' },
  { id: 'card', kind: 'liability', label: 'Card outstanding' },
  { id: 'salary', kind: 'income', label: 'Salary' },
  { id: 'food', kind: 'expense', label: 'Food' },
  { id: 'travel', kind: 'expense', label: 'Travel' },
  { id: 'fees', kind: 'expense', label: 'Transfer fees' },
] as const satisfies readonly (LedgerAccount & { label: string })[];

export const sampleTransactions: readonly Readonly<{
  label: string;
  command: JournalCommand;
}>[] = [
  {
    label: 'Open bank with ฿10,000',
    command: { kind: 'opening', accountId: 'bank', signedMinor: 1_000_000 },
  },
  {
    label: 'Receive ฿35,000 salary',
    command: {
      kind: 'income',
      accountId: 'bank',
      incomeId: 'salary',
      amountMinor: 3_500_000,
    },
  },
  {
    label: 'Pay ฿100 for food',
    command: {
      kind: 'expense',
      accountId: 'bank',
      amountMinor: 10_000,
      splits: [{ accountId: 'food', amountMinor: 10_000 }],
    },
  },
  {
    label: 'Transfer ฿2,000 to cash with a ฿10 fee',
    command: {
      kind: 'transfer',
      fromId: 'bank',
      toId: 'cash',
      amountMinor: 200_000,
      fee: { accountId: 'fees', amountMinor: 1_000 },
    },
  },
  {
    label: 'Charge ฿500 to card across two categories',
    command: {
      kind: 'expense',
      accountId: 'card',
      amountMinor: 50_000,
      splits: [
        { accountId: 'food', amountMinor: 20_000 },
        { accountId: 'travel', amountMinor: 30_000 },
      ],
    },
  },
  {
    label: 'Pay ฿500 off the card',
    command: {
      kind: 'cardPayment',
      fromId: 'bank',
      cardId: 'card',
      amountMinor: 50_000,
    },
  },
  {
    label: 'Refund ฿100 to the card',
    command: {
      kind: 'refund',
      accountId: 'card',
      expenseId: 'travel',
      amountMinor: 10_000,
    },
  },
  {
    label: 'Reconcile a ฿50 bank difference',
    command: { kind: 'adjustment', accountId: 'bank', signedMinor: 5_000 },
  },
];
