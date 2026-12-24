import { withLedger } from './manual-ledger';

export type ZeroConfirmation = Readonly<{
  subscription_id: string;
  due_date: string;
  paid_date: string;
}>;

async function ensureTable(
  db: Parameters<Parameters<typeof withLedger>[0]>[0],
): Promise<void> {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS subscription_confirmations (
      subscription_id TEXT NOT NULL,
      due_date TEXT NOT NULL,
      paid_date TEXT NOT NULL,
      PRIMARY KEY (subscription_id, due_date)
    )
  `);
}

export async function loadZeroConfirmations(): Promise<
  Record<string, readonly string[]>
> {
  return withLedger(async (db) => {
    await ensureTable(db);
    const rows = await db.getAllAsync<ZeroConfirmation>(
      'SELECT subscription_id, due_date, paid_date FROM subscription_confirmations',
    );
    const map: Record<string, string[]> = {};
    for (const row of rows) {
      const list = map[row.subscription_id] ?? [];
      list.push(row.due_date);
      map[row.subscription_id] = list;
    }
    return map;
  });
}

export async function recordZeroConfirmation(
  subscriptionId: string,
  dueDate: string,
  paidDate: string,
): Promise<void> {
  await withLedger(async (db) => {
    await ensureTable(db);
    await db.runAsync(
      `
      INSERT INTO subscription_confirmations (subscription_id, due_date, paid_date)
      VALUES (?, ?, ?)
      ON CONFLICT(subscription_id, due_date) DO UPDATE SET paid_date=excluded.paid_date
      `,
      subscriptionId,
      dueDate,
      paidDate,
    );
  });
}
