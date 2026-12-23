import { toSafeSatang } from './money.ts';

const openingEquity = 'system:opening-equity';
const adjustmentEquity = 'system:adjustment-equity';

type AccountKind = 'asset' | 'liability' | 'income' | 'expense' | 'equity';

export type LedgerAccount = Readonly<{
  id: string;
  kind: Exclude<AccountKind, 'equity'>;
  parent_id?: string | null;
}>;

type Allocation = Readonly<{ accountId: string; amountMinor: number }>;

export type JournalCommand =
  | Readonly<{
      kind: 'opening' | 'adjustment';
      accountId: string;
      signedMinor: number;
    }>
  | Readonly<{
      kind: 'income';
      accountId: string;
      incomeId: string;
      amountMinor: number;
    }>
  | Readonly<{
      kind: 'expense';
      accountId: string;
      amountMinor: number;
      splits: readonly Allocation[];
    }>
  | Readonly<{
      kind: 'transfer';
      fromId: string;
      toId: string;
      amountMinor: number;
      fee?: Allocation;
    }>
  | Readonly<{
      kind: 'cardPayment';
      fromId: string;
      cardId: string;
      amountMinor: number;
    }>
  | Readonly<{
      kind: 'refund';
      accountId: string;
      expenseId: string;
      amountMinor: number;
    }>;

type Posting = Readonly<{ accountId: string; signedMinor: number }>;

export type Journal = Readonly<{
  kind: JournalCommand['kind'] | 'reversal';
  postings: readonly Posting[];
}>;

function indexAccounts(
  accounts: readonly LedgerAccount[],
): Map<string, AccountKind> {
  const index = new Map<string, AccountKind>([
    [openingEquity, 'equity'],
    [adjustmentEquity, 'equity'],
  ]);
  for (const account of accounts) {
    if (!account.id.trim() || index.has(account.id)) {
      throw new Error('Ledger account IDs must be nonempty and unique.');
    }
    index.set(account.id, account.kind);
  }
  return index;
}

function requireAccount(
  index: ReadonlyMap<string, AccountKind>,
  id: string,
  ...kinds: AccountKind[]
): void {
  const kind = index.get(id);
  if (!kind || !kinds.includes(kind))
    throw new Error('Ledger account is missing or has an invalid kind.');
}

function requireSatang(amount: number): void {
  if (!Number.isSafeInteger(amount) || amount === 0) {
    throw new RangeError(
      'A posting requires a nonzero safe integer satang amount.',
    );
  }
}

function requirePositive(amount: number): void {
  requireSatang(amount);
  if (amount < 0) throw new RangeError('The amount must be positive.');
}

function assertBalanced(postings: readonly Posting[]): void {
  let total = 0n;
  for (const posting of postings) {
    requireSatang(posting.signedMinor);
    total += BigInt(posting.signedMinor);
  }
  if (postings.length < 2 || total !== 0n)
    throw new Error('The journal must contain at least two balanced postings.');
}

function buildPostings(
  index: ReadonlyMap<string, AccountKind>,
  command: JournalCommand,
): Posting[] {
  switch (command.kind) {
    case 'opening':
    case 'adjustment':
      requireAccount(index, command.accountId, 'asset', 'liability');
      return [
        { accountId: command.accountId, signedMinor: command.signedMinor },
        {
          accountId:
            command.kind === 'opening' ? openingEquity : adjustmentEquity,
          signedMinor: -command.signedMinor,
        },
      ];
    case 'income':
      requireAccount(index, command.accountId, 'asset');
      requireAccount(index, command.incomeId, 'income');
      requirePositive(command.amountMinor);
      return [
        { accountId: command.accountId, signedMinor: command.amountMinor },
        { accountId: command.incomeId, signedMinor: -command.amountMinor },
      ];
    case 'expense': {
      requireAccount(index, command.accountId, 'asset', 'liability');
      const allowZero =
        command.amountMinor === 0 && command.splits.length === 1;
      if (!allowZero) requirePositive(command.amountMinor);
      let splitTotal = 0n;
      const allocations = command.splits.map(
        ({ accountId, amountMinor }): Posting => {
          requireAccount(index, accountId, 'expense');
          if (!allowZero) requirePositive(amountMinor);
          splitTotal += BigInt(amountMinor);
          return { accountId, signedMinor: amountMinor };
        },
      );
      if (splitTotal !== BigInt(command.amountMinor))
        throw new Error('Expense splits must equal the funding amount.');
      return [
        ...allocations,
        { accountId: command.accountId, signedMinor: -command.amountMinor },
      ];
    }
    case 'transfer': {
      if (command.fromId === command.toId)
        throw new Error('A transfer requires distinct accounts.');
      requireAccount(index, command.fromId, 'asset');
      requireAccount(index, command.toId, 'asset');
      requirePositive(command.amountMinor);
      const postings: Posting[] = [
        { accountId: command.toId, signedMinor: command.amountMinor },
      ];
      let outgoing = BigInt(command.amountMinor);
      if (command.fee) {
        requireAccount(index, command.fee.accountId, 'expense');
        requirePositive(command.fee.amountMinor);
        outgoing += BigInt(command.fee.amountMinor);
        postings.push({
          accountId: command.fee.accountId,
          signedMinor: command.fee.amountMinor,
        });
      }
      return [
        ...postings,
        { accountId: command.fromId, signedMinor: toSafeSatang(-outgoing) },
      ];
    }
    case 'cardPayment':
      requireAccount(index, command.fromId, 'asset');
      requireAccount(index, command.cardId, 'liability');
      requirePositive(command.amountMinor);
      return [
        { accountId: command.cardId, signedMinor: command.amountMinor },
        { accountId: command.fromId, signedMinor: -command.amountMinor },
      ];
    case 'refund':
      requireAccount(index, command.accountId, 'asset', 'liability');
      requireAccount(index, command.expenseId, 'expense');
      requirePositive(command.amountMinor);
      return [
        { accountId: command.accountId, signedMinor: command.amountMinor },
        { accountId: command.expenseId, signedMinor: -command.amountMinor },
      ];
  }
}

export function buildJournal(
  accounts: readonly LedgerAccount[],
  command: JournalCommand,
): Journal {
  const postings = buildPostings(indexAccounts(accounts), command);
  assertBalanced(postings);
  return { kind: command.kind, postings };
}

/** Build inverse postings. The write transaction owns the original link and replay checks. */
export function reverseJournal(journal: Journal): Journal {
  if (journal.kind === 'reversal')
    throw new Error('A reversal cannot be reversed directly.');
  assertBalanced(journal.postings);
  return {
    kind: 'reversal',
    postings: journal.postings.map(({ accountId, signedMinor }) => ({
      accountId,
      signedMinor: -signedMinor,
    })),
  };
}

type LedgerSummary = Readonly<{
  balances: ReadonlyMap<string, number>;
  categoryTotals: ReadonlyMap<string, number>;
  incomeMinor: number;
  spendingMinor: number;
  netWorthMinor: number;
}>;

/** Summarize journals already selected for the desired reporting cutoff. */
export function summarizeLedger(
  accounts: readonly LedgerAccount[],
  journals: readonly Journal[],
): LedgerSummary {
  const index = indexAccounts(accounts);
  const totals = new Map<string, bigint>();
  for (const journal of journals) {
    assertBalanced(journal.postings);
    for (const { accountId, signedMinor } of journal.postings) {
      if (!index.has(accountId))
        throw new Error('Posting references an unknown ledger account.');
      totals.set(
        accountId,
        (totals.get(accountId) ?? 0n) + BigInt(signedMinor),
      );
    }
  }

  const balances = new Map<string, number>();
  const categoryTotals = new Map<string, bigint>();
  let income = 0n;
  let spending = 0n;
  let netWorth = 0n;
  for (const { id, kind, parent_id } of accounts) {
    const total = totals.get(id) ?? 0n;
    const balance = toSafeSatang(total);
    switch (kind) {
      case 'asset':
      case 'liability':
        balances.set(id, kind === 'liability' ? toSafeSatang(-total) : balance);
        netWorth += total;
        break;
      case 'income':
        income -= total;
        break;
      case 'expense':
        spending += total;
        break;
    }
    if (kind === 'income' || kind === 'expense') {
      const recognized = kind === 'income' ? -total : total;
      categoryTotals.set(id, (categoryTotals.get(id) ?? 0n) + recognized);
      if (parent_id) {
        categoryTotals.set(
          parent_id,
          (categoryTotals.get(parent_id) ?? 0n) + recognized,
        );
      }
    }
  }
  return {
    balances,
    categoryTotals: new Map(
      Array.from(categoryTotals, ([id, total]) => [id, toSafeSatang(total)]),
    ),
    incomeMinor: toSafeSatang(income),
    spendingMinor: toSafeSatang(spending),
    netWorthMinor: toSafeSatang(netWorth),
  };
}
