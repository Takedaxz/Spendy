import type { BackupRows, LedgerBackup } from './ledger-backup.ts';

type Cell = BackupRows['accounts'][number][number];
type Row = Cell[];

function sameText(left: Cell | undefined, right: Cell | undefined): boolean {
  return normalize(left) === normalize(right);
}

function normalize(value: Cell | undefined): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

function accountKey(value: Cell | undefined): string {
  const normalized = normalize(value);
  return ['kbank', 'kasikorn', 'kasikornbank'].includes(normalized)
    ? 'kbank'
    : normalized;
}

export type WorkbookMerge = {
  archive: LedgerBackup;
  accounts: number;
  linkedAccounts: number;
  categories: number;
  transactions: number;
  matched: number;
  subscriptions: number;
  holdings: number;
  merchantRules: number;
  trades: number;
};

export function mergeWorkbook(
  current: LedgerBackup,
  workbook: LedgerBackup,
  includePossibleDuplicates = false,
): WorkbookMerge {
  const rows = Object.fromEntries(
    Object.entries(current.rows).map(([name, entries]) => [
      name,
      entries.map((row: Row) => [...row]),
    ]),
  ) as BackupRows;
  const incoming = workbook.rows;
  const result: WorkbookMerge = {
    archive: { schema: 5, rows },
    accounts: 0,
    linkedAccounts: 0,
    categories: 0,
    transactions: 0,
    matched: 0,
    subscriptions: 0,
    holdings: 0,
    merchantRules: 0,
    trades: 0,
  };
  const ids = new Map<Cell, Cell>();
  const opening = (entries: BackupRows, account: Cell) => {
    const posting = entries.postings.find(
      (row) =>
        row[2] === account &&
        entries.journal_entries.some(
          (journal) => journal[1] === row[0] && journal[2] === 'opening',
        ),
    );
    const entry =
      posting &&
      entries.journal_entries.find((journal) => journal[1] === posting[0]);
    return { entry, amount: posting?.[3] ?? 0 };
  };

  const orderedAccounts = [...incoming.accounts].sort(
    (a, b) => Number(!!a[6]) - Number(!!b[6]),
  );
  for (const row of orderedAccounts) {
    const [id, name, kind, , day, , parent] = row;
    if (typeof id !== 'string' || typeof day !== 'string')
      throw new Error('A workbook account ID or opening date is missing.');
    const direct = rows.accounts.find((entry) => entry[0] === id);
    if (direct) {
      ids.set(id, id);
      continue;
    }
    if (!id.startsWith('workbook:'))
      throw new Error('The selected file is not a prepared workbook import.');
    const wallet = kind === 'asset' || kind === 'liability';
    const mappedParent = parent ? (ids.get(parent) ?? parent) : null;
    const candidates = rows.accounts.filter(
      (entry) =>
        entry[2] === kind &&
        !entry[5] &&
        (wallet
          ? accountKey(entry[1]) === accountKey(name)
          : sameText(entry[1], name) && entry[6] === mappedParent),
    );
    if (candidates.length > 1)
      throw new Error(
        `More than one Spendy account or category matches ${name}. Review the names before importing.`,
      );
    const existing = candidates[0];
    if (!existing) {
      rows.accounts.push([...row.slice(0, 6), mappedParent]);
      ids.set(id, id);
      if (wallet) result.accounts += 1;
      else result.categories += 1;
      continue;
    }
    const existingId = existing[0];
    if (existingId === undefined)
      throw new Error('A matching account has no ID.');
    ids.set(id, existingId);
    if (wallet) {
      const previous = opening(rows, existingId);
      const source = opening(incoming, id);
      if (previous.amount !== source.amount) {
        throw new Error(
          `The opening balance for ${name} differs between the workbook and Spendy. Review that account before importing.`,
        );
      }
      if (typeof existing[4] === 'string' && day < existing[4])
        existing[4] = day;
      if (
        previous.entry &&
        typeof previous.entry[3] === 'string' &&
        day < previous.entry[3]
      )
        previous.entry[3] = day;
      result.linkedAccounts += 1;
    }
  }

  const remap = (value: Cell) => ids.get(value) ?? value;
  const walletIds = new Set(
    rows.accounts
      .filter((row) => row[2] === 'asset' || row[2] === 'liability')
      .map((row) => row[0]),
  );
  const journalIds = new Set(rows.journal_entries.map((row) => row[1]));
  const reversed = new Set(
    rows.journal_entries.flatMap((row) => (row[7] == null ? [] : [row[7]])),
  );
  const spentMatches = new Set<Cell>();
  const localEntries = rows.journal_entries.filter(
    (row) =>
      row[1] != null &&
      !reversed.has(row[1]) &&
      !String(row[1]).startsWith('workbook:'),
  );
  const entriesById = (entry: Row, records: Row[]) =>
    records.filter((row) => row[0] === entry[1]);
  const walletSignature = (postings: Row[]) =>
    JSON.stringify(
      postings
        .filter((row) => walletIds.has(row[2]))
        .map((row) => [row[2], row[3]])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    );

  let sequence = rows.journal_entries.reduce(
    (max, row) => Math.max(max, Number(row[0])),
    0,
  );
  for (const entry of incoming.journal_entries) {
    const id = entry[1];
    if (journalIds.has(id)) {
      if (entry[2] !== 'opening') result.matched += 1;
      continue;
    }
    if (
      typeof id !== 'string' ||
      !id.startsWith('workbook:') ||
      entry[7] ||
      entry[8] ||
      entry[9]
    )
      throw new Error('The prepared workbook has an unsupported transaction.');
    const sourcePostings = entriesById(entry, incoming.postings);
    const postings = sourcePostings.map(
      (row) => [row[0], row[1], remap(row[2] ?? null), row[3]] as Row,
    );
    if (entry[2] === 'opening') {
      const sourceAccount = sourcePostings.find(
        (row) => row[2] !== 'system:opening-equity',
      )?.[2];
      if (sourceAccount !== undefined && remap(sourceAccount) !== sourceAccount)
        continue;
    } else {
      const signature = walletSignature(postings);
      const choices = localEntries.filter(
        (old) =>
          !spentMatches.has(old[1] ?? null) &&
          old[2] === entry[2] &&
          old[3] === entry[3] &&
          old[5] === entry[5] &&
          walletSignature(entriesById(old, rows.postings)) === signature,
      );
      const exact = choices.find((old) =>
        [old[10], old[4]].some(
          (label) =>
            !!normalize(label) &&
            [entry[10], entry[4]].some((incomingLabel) =>
              sameText(label, incomingLabel),
            ),
        ),
      );
      const candidate =
        exact ??
        (!includePossibleDuplicates && choices.length === 1
          ? choices[0]
          : undefined);
      if (candidate) {
        spentMatches.add(candidate[1] ?? null);
        result.matched += 1;
        continue;
      }
      result.transactions += 1;
    }
    rows.journal_entries.push([++sequence, ...entry.slice(1)]);
    rows.postings.push(...postings);
  }

  function add(
    name: 'subscriptions' | 'workbook_holdings' | 'workbook_merchant_rules',
    index: number[],
  ): number {
    const existing = new Set(rows[name].map((row) => row[0]));
    const fresh = incoming[name].filter((row) => !existing.has(row[0]));
    rows[name].push(
      ...fresh.map((row) =>
        row.map((value, column) =>
          index.includes(column) ? remap(value) : value,
        ),
      ),
    );
    return fresh.length;
  }
  result.subscriptions = add('subscriptions', [3, 4]);
  result.holdings = add('workbook_holdings', []);
  result.merchantRules = add('workbook_merchant_rules', [2]);
  let tradeSequence = rows.investment_trades.reduce(
    (max, row) => Math.max(max, Number(row[0])),
    0,
  );
  const tradeIds = new Set(rows.investment_trades.map((row) => row[1]));
  for (const row of incoming.investment_trades) {
    if (tradeIds.has(row[1])) continue;
    rows.investment_trades.push([++tradeSequence, ...row.slice(1)]);
    result.trades += 1;
  }
  const quoteKeys = new Set(
    rows.investment_quotes.map((row) => JSON.stringify(row.slice(0, 2))),
  );
  for (const row of incoming.investment_quotes) {
    if (!quoteKeys.has(JSON.stringify(row.slice(0, 2))))
      rows.investment_quotes.push([...row]);
  }
  const priorReceipts = new Set(rows.command_receipts.map((row) => row[0]));
  rows.command_receipts.push(
    ...incoming.command_receipts.filter((row) => !priorReceipts.has(row[0])),
  );
  rows.audit_events.push(
    ...incoming.audit_events.filter((row) => !priorReceipts.has(row[0])),
  );
  return result;
}
