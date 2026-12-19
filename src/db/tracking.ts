import {
  dateValue,
  decimalUnits,
  exchangeRate,
  holdingsFromTrades,
  holdingValue,
  subscriptionSummary,
  type InvestmentQuote,
  type InvestmentTrade,
  type Subscription,
} from '../domain/tracking.ts';
import {
  ledgerTransaction,
  loadLedger,
  type LedgerConnection,
} from './manual-ledger.ts';

async function trades(db: LedgerConnection): Promise<InvestmentTrade[]> {
  return db.getAllAsync<InvestmentTrade>(
    'SELECT * FROM investment_trades ORDER BY date, sequence',
  );
}

type WorkbookHolding = {
  id: string;
  symbol: string;
  name: string;
  currency: 'THB' | 'USD';
  as_of: string;
  native_cost_minor: number;
  native_value_minor: number;
  thb_value_minor: number;
  thb_unrealized_minor: number;
  thb_realized_minor: number;
};

export function readTracking(db: LedgerConnection) {
  return ledgerTransaction(db, async () => ({
    ledger: await loadLedger(db),
    subscriptions: await db.getAllAsync<Subscription>(
      'SELECT * FROM subscriptions ORDER BY name, id',
    ),
    trades: await trades(db),
    workbookHoldings: await db.getAllAsync<WorkbookHolding>(
      'SELECT * FROM workbook_holdings ORDER BY symbol',
    ),
    quotes: await db.getAllAsync<InvestmentQuote>(
      'SELECT * FROM investment_quotes ORDER BY symbol, currency',
    ),
  }));
}

export function writeSubscription(
  db: LedgerConnection,
  value: Subscription,
): Promise<void> {
  return ledgerTransaction(db, async () => {
    if (
      !value.name.trim() ||
      value.name.length > 100 ||
      value.keyword.length > 100
    ) {
      throw new Error(
        'Enter a service name and a keyword of up to 100 characters.',
      );
    }
    if (value.first_due) dateValue(value.first_due);
    subscriptionSummary(value, [], value.first_due || '2000-01-01');
    if (value.account_id || value.category_id) {
      const ledger = await loadLedger(db);
      if (
        value.account_id &&
        !ledger.accounts.some(
          (account) =>
            account.id === value.account_id &&
            (account.kind === 'asset' || account.kind === 'liability'),
        )
      )
        throw new Error('Choose an account for the subscription.');
      if (
        value.category_id &&
        !ledger.accounts.some(
          (account) =>
            account.id === value.category_id && account.kind === 'expense',
        )
      )
        throw new Error('Choose an expense category for the subscription.');
    }
    await db.runAsync(
      `
      INSERT INTO subscriptions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name=excluded.name, keyword=excluded.keyword, account_id=excluded.account_id,
        category_id=excluded.category_id, cycle=excluded.cycle, currency=excluded.currency,
        amount=excluded.amount, fx=excluded.fx, first_due=excluded.first_due, status=excluded.status
    `,
      value.id,
      value.name.trim(),
      value.keyword.trim(),
      value.account_id,
      value.category_id,
      value.cycle,
      value.currency,
      value.amount.trim(),
      value.currency === 'THB' ? '1' : value.fx.trim(),
      value.first_due,
      value.status,
    );
  });
}

type TradeDraft = Omit<InvestmentTrade, 'sequence'>;

function tradeFields(value: TradeDraft) {
  return [
    value.date,
    value.symbol.trim().toUpperCase(),
    value.portfolio.trim(),
    value.side,
    value.currency,
    value.quantity.trim(),
    value.price.trim(),
    value.fee.trim() || '0',
    value.currency === 'THB' ? '1' : value.fx.trim(),
  ] as const;
}

export function writeInvestmentTrade(
  db: LedgerConnection,
  value: TradeDraft,
  today: string,
  edit?: { original: InvestmentTrade; receipt: string; now: string },
): Promise<void> {
  return ledgerTransaction(db, async () => {
    const [date, symbol, portfolio] = tradeFields(value);
    dateValue(date);
    if (date > today)
      throw new Error('Enter a trade date no later than today.');
    if (
      !/^[A-Z0-9.:-]{1,20}$/.test(symbol) ||
      !portfolio ||
      portfolio.length > 80
    )
      throw new Error('Enter a symbol and portfolio name.');
    const fields = tradeFields(value);
    const recorded = await db.getFirstAsync<InvestmentTrade>(
      'SELECT * FROM investment_trades WHERE id = ?',
      value.id,
    );
    if (
      recorded &&
      JSON.stringify(tradeFields(recorded)) === JSON.stringify(fields)
    )
      return;
    if (edit) {
      if (
        !recorded ||
        edit.original.id !== value.id ||
        JSON.stringify(tradeFields(edit.original)) !==
          JSON.stringify(tradeFields(recorded))
      ) {
        throw new Error(
          'This trade changed after you opened it. Reopen it to edit.',
        );
      }
      await db.runAsync(
        `
        UPDATE investment_trades SET date=?,symbol=?,portfolio=?,side=?,currency=?,quantity=?,price=?,fee=?,fx=?
        WHERE id=?
      `,
        ...fields,
        value.id,
      );
      await db.runAsync(
        'INSERT INTO command_receipts VALUES (?,?)',
        edit.receipt,
        JSON.stringify({
          kind: 'editInvestmentTrade',
          before: recorded,
          after: { ...value, sequence: recorded.sequence },
        }),
      );
      await db.runAsync(
        'INSERT INTO audit_events VALUES (?,?,?)',
        edit.receipt,
        'editInvestmentTrade',
        edit.now,
      );
    } else {
      if (recorded)
        throw new Error(
          'This trade was already recorded with different details.',
        );
      await db.runAsync(
        `
        INSERT INTO investment_trades (id,date,symbol,portfolio,side,currency,quantity,price,fee,fx)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
        value.id,
        ...fields,
      );
    }
    checkValuations(
      await trades(db),
      await db.getAllAsync<InvestmentQuote>('SELECT * FROM investment_quotes'),
    );
  });
}

export function writeInvestmentQuote(
  db: LedgerConnection,
  value: InvestmentQuote,
  today: string,
): Promise<void> {
  return ledgerTransaction(db, async () => {
    dateValue(value.date);
    if (value.date > today)
      throw new Error('Enter a price date no later than today.');
    decimalUnits(value.price);
    exchangeRate(value.currency, value.fx);
    const symbol = value.symbol.trim().toUpperCase();
    const recorded = await trades(db);
    if (
      !recorded.some(
        (trade) => trade.symbol === symbol && trade.currency === value.currency,
      )
    )
      throw new Error('Record a trade for this symbol and currency first.');
    await db.runAsync(
      `
      INSERT INTO investment_quotes VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(symbol,currency) DO UPDATE SET date=excluded.date, price=excluded.price, fx=excluded.fx
    `,
      symbol,
      value.currency,
      value.date,
      value.price.trim(),
      value.currency === 'THB' ? '1' : value.fx.trim(),
    );
    checkValuations(
      recorded,
      await db.getAllAsync<InvestmentQuote>('SELECT * FROM investment_quotes'),
    );
  });
}

function checkValuations(
  all: readonly InvestmentTrade[],
  quotes: readonly InvestmentQuote[],
): void {
  const holdings = holdingsFromTrades(all);
  for (const quote of quotes) {
    dateValue(quote.date);
    decimalUnits(quote.price);
    exchangeRate(quote.currency, quote.fx);
    for (const holding of holdings) {
      if (
        holding.symbol === quote.symbol &&
        holding.currency === quote.currency
      )
        holdingValue(holding, quote);
    }
  }
}

export async function checkTrackingBackup(db: LedgerConnection): Promise<void> {
  const records = await db.getAllAsync<Subscription>(
    'SELECT * FROM subscriptions',
  );
  for (const item of records) {
    if (item.first_due) dateValue(item.first_due);
    subscriptionSummary(item, [], item.first_due || '2000-01-01');
  }
  checkValuations(
    await trades(db),
    await db.getAllAsync<InvestmentQuote>('SELECT * FROM investment_quotes'),
  );
}
