import {
  accountSubtypes,
  type AccountSubtype,
  type LedgerSnapshot,
  type ManualCommand,
} from '../db/manual-ledger';
import { formatSatang } from '../domain/money';
import { bangkokDate } from '../domain/reporting-date';
import {
  cycles,
  holdingsFromTrades,
  holdingValue,
  quantityLabel,
  reviewedExpenses,
  subscriptionSummary,
  type Currency,
} from '../domain/tracking';
import {
  filterActivity,
  monthSummary,
  reportingMonth,
  walletAccounts,
} from '../services/ledger-views';
import {
  newManualCommandID,
  submitManualCommand,
} from '../services/manual-ledger';
import {
  latestWorkbookValuation,
  loadTracking,
  saveQuote,
  saveSubscription,
  saveTrade,
  type TrackingSnapshot,
} from '../services/tracking';

export type GeminiFunctionDeclaration = Readonly<{
  name: string;
  description: string;
  parameters: {
    type: 'OBJECT';
    properties: Record<string, unknown>;
    required?: readonly string[];
  };
}>;

export type GeminiFunctionCall = Readonly<{
  name: string;
  args: Record<string, unknown>;
}>;

export type PendingToolAction = Readonly<{
  id: string;
  tool: string;
  title: string;
  summary: string;
  details: readonly { label: string; value: string }[];
  status: 'pending' | 'saving' | 'saved' | 'cancelled' | 'failed';
  error?: string;
  execute: () => Promise<string>;
}>;

export const toolLabels: Record<string, string> = {
  get_accounts: 'Checking accounts…',
  get_categories: 'Checking categories…',
  get_month_summary: 'Reading monthly summary…',
  get_daily_spend: 'Reading daily spend…',
  get_subscriptions: 'Checking subscriptions…',
  get_investments: 'Checking investments…',
  search_transactions: 'Searching transactions…',
  create_expense: 'Preparing expense…',
  create_income: 'Preparing income…',
  create_transfer: 'Preparing transfer…',
  create_subscription: 'Preparing subscription…',
  record_trade: 'Preparing trade…',
  update_quote: 'Preparing price update…',
  create_account: 'Preparing new account…',
  create_category: 'Preparing new category…',
};

const writeToolNames = new Set([
  'create_expense',
  'create_income',
  'create_transfer',
  'create_subscription',
  'record_trade',
  'update_quote',
  'create_account',
  'create_category',
]);

export function isWriteTool(name: string): boolean {
  return writeToolNames.has(name);
}

export const spendyToolDeclarations: readonly GeminiFunctionDeclaration[] = [
  {
    name: 'get_accounts',
    description:
      'List all wallet accounts (bank, cash, e-wallet, credit card, broker cash) with current balances in baht.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'get_categories',
    description: 'List all income and expense categories.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'get_month_summary',
    description:
      'Get income, net spending, savings, and category totals for a month (YYYY-MM). Defaults to the current Bangkok month.',
    parameters: {
      type: 'OBJECT',
      properties: {
        month: { type: 'STRING', description: 'Month in YYYY-MM format' },
      },
    },
  },
  {
    name: 'get_daily_spend',
    description:
      'Get daily net spending amounts for each day of a month (YYYY-MM), including average and peak day.',
    parameters: {
      type: 'OBJECT',
      properties: {
        month: { type: 'STRING', description: 'Month in YYYY-MM format' },
      },
    },
  },
  {
    name: 'get_subscriptions',
    description:
      'List all subscriptions (active, paused, cancelled) with renewal dates and estimated monthly THB total.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'get_investments',
    description:
      'List investment holdings from both workbook positions and Spendy trade history.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'search_transactions',
    description:
      'Search transactions by text query, month (YYYY-MM), kind, or account name. Returns up to 25 recent entries.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING' },
        month: { type: 'STRING', description: 'YYYY-MM' },
        kind: {
          type: 'STRING',
          enum: [
            'expense',
            'income',
            'transfer',
            'cardPayment',
            'refund',
            'adjustment',
          ],
        },
        account: { type: 'STRING', description: 'Account name or id' },
        limit: { type: 'INTEGER' },
      },
    },
  },
  {
    name: 'create_expense',
    description:
      'Prepare a new expense transaction for the user to confirm before saving.',
    parameters: {
      type: 'OBJECT',
      properties: {
        amount: {
          type: 'STRING',
          description: 'Amount in baht, e.g. "120.50"',
        },
        account: { type: 'STRING', description: 'Wallet account name or id' },
        category: {
          type: 'STRING',
          description: 'Expense category name or id',
        },
        date: { type: 'STRING', description: 'YYYY-MM-DD (Bangkok date)' },
        merchant: { type: 'STRING' },
        note: { type: 'STRING' },
      },
      required: ['amount', 'account', 'category'],
    },
  },
  {
    name: 'create_income',
    description:
      'Prepare a new income transaction for the user to confirm before saving.',
    parameters: {
      type: 'OBJECT',
      properties: {
        amount: { type: 'STRING', description: 'Amount in baht' },
        account: { type: 'STRING', description: 'Wallet account name or id' },
        category: { type: 'STRING', description: 'Income category name or id' },
        date: { type: 'STRING', description: 'YYYY-MM-DD' },
        merchant: { type: 'STRING' },
        note: { type: 'STRING' },
      },
      required: ['amount', 'account', 'category'],
    },
  },
  {
    name: 'create_transfer',
    description:
      'Prepare a transfer or credit card payment between two accounts for the user to confirm.',
    parameters: {
      type: 'OBJECT',
      properties: {
        amount: { type: 'STRING', description: 'Amount in baht' },
        fromAccount: { type: 'STRING' },
        toAccount: { type: 'STRING' },
        fee: { type: 'STRING', description: 'Optional transfer fee in baht' },
        date: { type: 'STRING', description: 'YYYY-MM-DD' },
        note: { type: 'STRING' },
        isCardPayment: { type: 'BOOLEAN' },
      },
      required: ['amount', 'fromAccount', 'toAccount'],
    },
  },
  {
    name: 'create_subscription',
    description:
      'Prepare a new recurring subscription for the user to confirm before saving.',
    parameters: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING' },
        amount: { type: 'STRING', description: 'Decimal amount, e.g. "349"' },
        currency: { type: 'STRING', enum: ['THB', 'USD'] },
        cycle: {
          type: 'STRING',
          enum: ['weekly', 'biweekly', 'monthly', 'quarterly', 'yearly'],
        },
        firstDue: { type: 'STRING', description: 'YYYY-MM-DD' },
        fx: { type: 'STRING', description: 'THB per USD if currency is USD' },
        keyword: { type: 'STRING', description: 'Optional merchant keyword' },
      },
      required: ['name', 'amount'],
    },
  },
  {
    name: 'record_trade',
    description:
      'Prepare an investment buy or sell trade for the user to confirm before saving.',
    parameters: {
      type: 'OBJECT',
      properties: {
        symbol: { type: 'STRING', description: 'Ticker symbol, e.g. VOO' },
        side: { type: 'STRING', enum: ['buy', 'sell'] },
        quantity: { type: 'STRING', description: 'Number of units' },
        price: { type: 'STRING', description: 'Price per unit' },
        currency: { type: 'STRING', enum: ['THB', 'USD'] },
        portfolio: { type: 'STRING', description: 'Broker or portfolio name' },
        fee: { type: 'STRING' },
        fx: { type: 'STRING', description: 'THB per USD if USD' },
        date: { type: 'STRING', description: 'YYYY-MM-DD' },
      },
      required: ['symbol', 'side', 'quantity', 'price'],
    },
  },
  {
    name: 'update_quote',
    description:
      'Prepare a market price update for an investment symbol for the user to confirm.',
    parameters: {
      type: 'OBJECT',
      properties: {
        symbol: { type: 'STRING' },
        price: { type: 'STRING' },
        currency: { type: 'STRING', enum: ['THB', 'USD'] },
        fx: { type: 'STRING' },
        date: { type: 'STRING', description: 'YYYY-MM-DD' },
      },
      required: ['symbol', 'price'],
    },
  },
  {
    name: 'create_account',
    description:
      'Prepare a new wallet account for the user to confirm before saving.',
    parameters: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING' },
        subtype: { type: 'STRING', enum: [...accountSubtypes] },
        opening: { type: 'STRING', description: 'Opening balance in baht' },
        date: { type: 'STRING', description: 'YYYY-MM-DD' },
      },
      required: ['name', 'subtype'],
    },
  },
  {
    name: 'create_category',
    description:
      'Prepare a new income or expense category for the user to confirm before saving.',
    parameters: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING' },
        categoryKind: { type: 'STRING', enum: ['expense', 'income'] },
        parentName: { type: 'STRING' },
      },
      required: ['name', 'categoryKind'],
    },
  },
];

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function validMonthOrCurrent(input: unknown): string {
  const raw = asString(input);
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(raw)) return raw;
  return reportingMonth(new Date());
}

function validDateOrToday(input: unknown): string {
  const raw = asString(input);
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  return bangkokDate(new Date());
}

function resolveAccount(
  snapshot: LedgerSnapshot,
  ref: string,
  allowedKinds: readonly ('asset' | 'liability' | 'income' | 'expense')[],
) {
  const target = ref.trim().toLocaleLowerCase();
  const candidates = snapshot.accounts.filter(
    (account) => allowedKinds.includes(account.kind) && !account.archived_at,
  );
  return (
    candidates.find((account) => account.id === ref.trim()) ??
    candidates.find((account) => account.name.toLocaleLowerCase() === target) ??
    candidates.find((account) =>
      account.name.toLocaleLowerCase().includes(target),
    )
  );
}

export async function executeReadTool(
  call: GeminiFunctionCall,
  ledger: LedgerSnapshot,
  trackingCache: { current?: TrackingSnapshot },
): Promise<Record<string, unknown>> {
  const ensureTracking = async (): Promise<TrackingSnapshot> => {
    if (!trackingCache.current) trackingCache.current = await loadTracking();
    return trackingCache.current;
  };

  switch (call.name) {
    case 'get_accounts': {
      return {
        accounts: walletAccounts(ledger).map((account) => {
          const raw = ledger.summary.balances.get(account.id) ?? 0;
          const signed = account.kind === 'liability' ? -raw : raw;
          return {
            id: account.id,
            name: account.name,
            kind: account.kind,
            subtype: account.subtype,
            archived: Boolean(account.archived_at),
            balanceBaht: formatSatang(signed),
          };
        }),
        netWorthBaht: formatSatang(ledger.summary.netWorthMinor),
      };
    }
    case 'get_categories': {
      return {
        categories: ledger.accounts
          .filter(
            (account) =>
              (account.kind === 'expense' || account.kind === 'income') &&
              !account.archived_at,
          )
          .map((account) => ({
            id: account.id,
            name: account.name,
            kind: account.kind,
            parentId: account.parent_id,
          })),
      };
    }
    case 'get_month_summary': {
      const month = validMonthOrCurrent(call.args.month);
      const summary = monthSummary(ledger, month);
      const names = new Map(ledger.accounts.map((a) => [a.id, a]));
      return {
        month,
        incomeBaht: formatSatang(summary.incomeMinor),
        netSpendingBaht: formatSatang(summary.spendingMinor),
        netCashFlowBaht: formatSatang(
          BigInt(summary.incomeMinor) - BigInt(summary.spendingMinor),
        ),
        categories: Array.from(summary.categoryTotals.entries())
          .map(([id, minor]) => ({
            name: names.get(id)?.name ?? id,
            kind: names.get(id)?.kind ?? 'expense',
            amountBaht: formatSatang(minor),
          }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      };
    }
    case 'get_daily_spend': {
      const month = validMonthOrCurrent(call.args.month);
      const [yearText, monthText] = month.split('-');
      const totalDays = new Date(
        Date.UTC(Number(yearText), Number(monthText), 0),
      ).getUTCDate();
      const byDay = Array.from({ length: totalDays }, () => 0);
      for (const entry of filterActivity(ledger, { month })) {
        const d = Number(entry.local_date.slice(8, 10));
        if (d < 1 || d > totalDays) continue;
        if (entry.kind === 'expense')
          byDay[d - 1] = (byDay[d - 1] ?? 0) + entry.amount_minor;
        else if (entry.kind === 'refund')
          byDay[d - 1] = (byDay[d - 1] ?? 0) - entry.amount_minor;
      }
      const total = byDay.reduce((sum, v) => sum + Math.max(0, v), 0);
      return {
        month,
        totalBaht: formatSatang(total),
        averagePerDayBaht: formatSatang(Math.round(total / totalDays)),
        days: byDay
          .map((minor, idx) => ({
            day: idx + 1,
            netSpendingBaht: formatSatang(minor),
            minor,
          }))
          .filter((d) => d.minor !== 0)
          .map(({ day, netSpendingBaht }) => ({ day, netSpendingBaht })),
      };
    }
    case 'get_subscriptions': {
      const tracking = await ensureTracking();
      const today = bangkokDate(new Date());
      const expenses = reviewedExpenses(tracking.ledger);
      const items = tracking.subscriptions.map((sub) => {
        const summary = subscriptionSummary(sub, expenses, today);
        return {
          name: sub.name,
          status: sub.status,
          cycle: cycles[sub.cycle].label,
          amount: `${sub.currency} ${sub.amount}`,
          monthlyEstimateBaht: formatSatang(summary.monthlyMinor),
          nextRenewal: summary.next || null,
          daysUntilRenewal: summary.days,
        };
      });
      return { subscriptions: items };
    }
    case 'get_investments': {
      const tracking = await ensureTracking();
      const workbook = latestWorkbookValuation(tracking.workbookHoldings);
      const quotes = new Map(
        tracking.quotes.map((q) => [`${q.symbol}:${q.currency}`, q]),
      );
      const tracked = holdingsFromTrades(tracking.trades).map((holding) => {
        const quote = quotes.get(`${holding.symbol}:${holding.currency}`);
        const value = quote ? holdingValue(holding, quote) : undefined;
        return {
          symbol: holding.symbol,
          portfolio: holding.portfolio,
          currency: holding.currency,
          units: quantityLabel(holding.quantity),
          marketValueBaht: value !== undefined ? formatSatang(value) : null,
          unrealizedBaht:
            value !== undefined
              ? formatSatang(BigInt(value) - holding.thbCost)
              : null,
        };
      });
      return {
        workbookTotalBaht: workbook ? formatSatang(workbook.value) : null,
        workbookHoldings: tracking.workbookHoldings.map((h) => ({
          symbol: h.symbol,
          name: h.name,
          asOf: h.as_of,
          valueBaht: formatSatang(h.thb_value_minor),
          unrealizedBaht: formatSatang(h.thb_unrealized_minor),
        })),
        trackedHoldings: tracked,
      };
    }
    case 'search_transactions': {
      const query = asString(call.args.query);
      const rawMonth = asString(call.args.month);
      const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(rawMonth)
        ? rawMonth
        : undefined;
      const rawKind = asString(call.args.kind);
      const validKinds = new Set([
        'expense',
        'income',
        'transfer',
        'cardPayment',
        'refund',
        'adjustment',
      ]);
      const kind = validKinds.has(rawKind)
        ? (rawKind as
            | 'expense'
            | 'income'
            | 'transfer'
            | 'cardPayment'
            | 'refund'
            | 'adjustment')
        : undefined;
      const accountRef = asString(call.args.account);
      const account = accountRef
        ? resolveAccount(ledger, accountRef, ['asset', 'liability'])
        : undefined;
      const limit =
        typeof call.args.limit === 'number' && call.args.limit > 0
          ? Math.min(25, Math.floor(call.args.limit))
          : 15;
      const names = new Map(ledger.accounts.map((a) => [a.id, a.name]));
      const entries = filterActivity(ledger, {
        ...(query ? { query } : {}),
        ...(month ? { month } : {}),
        ...(kind ? { kind } : {}),
        ...(account ? { accountId: account.id } : {}),
      }).slice(0, limit);
      return {
        count: entries.length,
        transactions: entries.map((entry) => ({
          date: entry.local_date,
          kind: entry.kind,
          merchant: entry.merchant || null,
          note: entry.note || null,
          amountBaht: formatSatang(entry.amount_minor),
          accounts: entry.postings
            .map((p) => names.get(p.accountId))
            .filter(Boolean),
        })),
      };
    }
    default:
      return { error: `Unknown tool: ${call.name}` };
  }
}

export function buildPendingWriteAction(
  call: GeminiFunctionCall,
  ledger: LedgerSnapshot,
  onLedgerUpdate: (snapshot: LedgerSnapshot) => void,
): { action?: PendingToolAction; response: Record<string, unknown> } {
  const id = `${call.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  switch (call.name) {
    case 'create_expense':
    case 'create_income': {
      const isExpense = call.name === 'create_expense';
      const amount = asString(call.args.amount);
      const accountRef = asString(call.args.account);
      const categoryRef = asString(call.args.category);
      const date = validDateOrToday(call.args.date);
      const merchant = asString(call.args.merchant);
      const note = asString(call.args.note);
      const account = resolveAccount(ledger, accountRef, [
        'asset',
        'liability',
      ]);
      const category = resolveAccount(ledger, categoryRef, [
        isExpense ? 'expense' : 'income',
      ]);
      if (!account) {
        return {
          response: {
            error: `Account "${accountRef}" not found. Call get_accounts to see valid names.`,
          },
        };
      }
      if (!category) {
        return {
          response: {
            error: `Category "${categoryRef}" not found. Call get_categories to see valid names.`,
          },
        };
      }
      const command: ManualCommand = isExpense
        ? {
            kind: 'expense',
            amount,
            accountId: account.id,
            categoryId: category.id,
            date,
            merchant,
            note,
          }
        : {
            kind: 'income',
            amount,
            accountId: account.id,
            categoryId: category.id,
            date,
            merchant,
            note,
          };
      const details = [
        { label: 'Amount', value: `฿${amount}` },
        { label: 'Account', value: account.name },
        { label: 'Category', value: category.name },
        { label: 'Date', value: date },
        ...(merchant ? [{ label: 'Merchant', value: merchant }] : []),
        ...(note ? [{ label: 'Note', value: note }] : []),
      ];
      return {
        action: {
          id,
          tool: call.name,
          title: isExpense ? 'Add Expense' : 'Add Income',
          summary: `${isExpense ? 'Expense' : 'Income'} of ฿${amount}`,
          details,
          status: 'pending',
          execute: async () => {
            const cmdId = await newManualCommandID();
            onLedgerUpdate(await submitManualCommand(cmdId, command));
            return `${isExpense ? 'Expense' : 'Income'} saved.`;
          },
        },
        response: {
          status: 'awaiting_user_confirmation',
          message:
            'Shown a confirmation card to the user. They must tap Confirm to save.',
        },
      };
    }
    case 'create_transfer': {
      const amount = asString(call.args.amount);
      const fromRef = asString(call.args.fromAccount);
      const toRef = asString(call.args.toAccount);
      const fee = asString(call.args.fee);
      const date = validDateOrToday(call.args.date);
      const note = asString(call.args.note);
      const isCardPayment = call.args.isCardPayment === true;
      const from = resolveAccount(ledger, fromRef, ['asset', 'liability']);
      const to = resolveAccount(ledger, toRef, ['asset', 'liability']);
      if (!from || !to) {
        return {
          response: {
            error:
              'Source or destination account not found. Call get_accounts.',
          },
        };
      }
      const command: ManualCommand = {
        kind: isCardPayment ? 'cardPayment' : 'transfer',
        amount,
        fromId: from.id,
        toId: to.id,
        ...(fee ? { fee } : {}),
        date,
        note,
      };
      return {
        action: {
          id,
          tool: call.name,
          title: isCardPayment ? 'Card Payment' : 'Transfer',
          summary: `฿${amount} from ${from.name} to ${to.name}`,
          details: [
            { label: 'Amount', value: `฿${amount}` },
            { label: 'From', value: from.name },
            { label: 'To', value: to.name },
            ...(fee ? [{ label: 'Fee', value: `฿${fee}` }] : []),
            { label: 'Date', value: date },
            ...(note ? [{ label: 'Note', value: note }] : []),
          ],
          status: 'pending',
          execute: async () => {
            const cmdId = await newManualCommandID();
            onLedgerUpdate(await submitManualCommand(cmdId, command));
            return `${isCardPayment ? 'Card payment' : 'Transfer'} saved.`;
          },
        },
        response: { status: 'awaiting_user_confirmation' },
      };
    }
    case 'create_subscription': {
      const name = asString(call.args.name);
      const amount = asString(call.args.amount);
      const currency: Currency =
        asString(call.args.currency) === 'USD' ? 'USD' : 'THB';
      const rawCycle = asString(call.args.cycle);
      const cycle: keyof typeof cycles =
        rawCycle in cycles ? (rawCycle as keyof typeof cycles) : 'monthly';
      const firstDue = validDateOrToday(call.args.firstDue);
      const fx = currency === 'USD' ? asString(call.args.fx) || '35' : '1';
      const keyword = asString(call.args.keyword) || name;
      return {
        action: {
          id,
          tool: call.name,
          title: 'Add Subscription',
          summary: `${name} · ${currency} ${amount}/${cycle}`,
          details: [
            { label: 'Name', value: name },
            { label: 'Amount', value: `${currency} ${amount}` },
            { label: 'Cycle', value: cycles[cycle].label },
            { label: 'First due', value: firstDue },
          ],
          status: 'pending',
          execute: async () => {
            await saveSubscription({
              name,
              keyword,
              account_id: null,
              category_id: null,
              cycle,
              currency,
              amount,
              fx,
              first_due: firstDue,
              status: 'active',
            });
            return 'Subscription saved.';
          },
        },
        response: { status: 'awaiting_user_confirmation' },
      };
    }
    case 'record_trade': {
      const symbol = asString(call.args.symbol).toUpperCase();
      const side = asString(call.args.side) === 'sell' ? 'sell' : 'buy';
      const quantity = asString(call.args.quantity);
      const price = asString(call.args.price);
      const currency: Currency =
        asString(call.args.currency) === 'USD' ? 'USD' : 'THB';
      const portfolio = asString(call.args.portfolio) || 'Default';
      const fee = asString(call.args.fee) || '0';
      const fx = currency === 'USD' ? asString(call.args.fx) || '35' : '1';
      const date = validDateOrToday(call.args.date);
      return {
        action: {
          id,
          tool: call.name,
          title: `Record ${side === 'buy' ? 'Buy' : 'Sell'} Trade`,
          summary: `${symbol} · ${quantity} units @ ${currency} ${price}`,
          details: [
            { label: 'Symbol', value: symbol },
            { label: 'Side', value: side === 'buy' ? 'Buy' : 'Sell' },
            { label: 'Quantity', value: quantity },
            { label: 'Price', value: `${currency} ${price}` },
            { label: 'Portfolio', value: portfolio },
            { label: 'Date', value: date },
          ],
          status: 'pending',
          execute: async () => {
            const tradeId = await newManualCommandID();
            await saveTrade({
              id: tradeId,
              date,
              symbol,
              portfolio,
              side,
              currency,
              quantity,
              price,
              fee,
              fx,
            });
            return 'Trade recorded.';
          },
        },
        response: { status: 'awaiting_user_confirmation' },
      };
    }
    case 'update_quote': {
      const symbol = asString(call.args.symbol).toUpperCase();
      const price = asString(call.args.price);
      const currency: Currency =
        asString(call.args.currency) === 'USD' ? 'USD' : 'THB';
      const fx = currency === 'USD' ? asString(call.args.fx) || '35' : '1';
      const date = validDateOrToday(call.args.date);
      return {
        action: {
          id,
          tool: call.name,
          title: 'Update Market Price',
          summary: `${symbol} · ${currency} ${price}`,
          details: [
            { label: 'Symbol', value: symbol },
            { label: 'Price', value: `${currency} ${price}` },
            { label: 'Date', value: date },
          ],
          status: 'pending',
          execute: async () => {
            await saveQuote({ symbol, currency, date, price, fx });
            return 'Market price updated.';
          },
        },
        response: { status: 'awaiting_user_confirmation' },
      };
    }
    case 'create_account': {
      const name = asString(call.args.name);
      const rawSubtype = asString(call.args.subtype);
      const subtype: AccountSubtype = accountSubtypes.includes(
        rawSubtype as AccountSubtype,
      )
        ? (rawSubtype as AccountSubtype)
        : 'bank';
      const opening = asString(call.args.opening) || '0';
      const date = validDateOrToday(call.args.date);
      return {
        action: {
          id,
          tool: call.name,
          title: 'Create Account',
          summary: `${name} (${subtype})`,
          details: [
            { label: 'Name', value: name },
            { label: 'Type', value: subtype },
            { label: 'Opening balance', value: `฿${opening}` },
            { label: 'Date', value: date },
          ],
          status: 'pending',
          execute: async () => {
            const cmdId = await newManualCommandID();
            onLedgerUpdate(
              await submitManualCommand(cmdId, {
                kind: 'account',
                name,
                subtype,
                opening,
                date,
              }),
            );
            return 'Account created.';
          },
        },
        response: { status: 'awaiting_user_confirmation' },
      };
    }
    case 'create_category': {
      const name = asString(call.args.name);
      const categoryKind =
        asString(call.args.categoryKind) === 'income' ? 'income' : 'expense';
      const parentName = asString(call.args.parentName);
      const parent = parentName
        ? resolveAccount(ledger, parentName, [categoryKind])
        : undefined;
      return {
        action: {
          id,
          tool: call.name,
          title: 'Create Category',
          summary: `${name} (${categoryKind})`,
          details: [
            { label: 'Name', value: name },
            { label: 'Kind', value: categoryKind },
            ...(parent ? [{ label: 'Parent', value: parent.name }] : []),
          ],
          status: 'pending',
          execute: async () => {
            const cmdId = await newManualCommandID();
            onLedgerUpdate(
              await submitManualCommand(cmdId, {
                kind: 'category',
                name,
                categoryKind,
                ...(parent ? { parentId: parent.id } : {}),
              }),
            );
            return 'Category created.';
          },
        },
        response: { status: 'awaiting_user_confirmation' },
      };
    }
    default:
      return { response: { error: `Unknown write tool: ${call.name}` } };
  }
}
