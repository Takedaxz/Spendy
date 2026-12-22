import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useIsFocused } from 'expo-router/react-navigation';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState, type ReactElement } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import {
  newManualCommandID,
  submitManualCommand,
} from '../src/services/manual-ledger';
import { bangkokDate } from '../src/domain/reporting-date';
import {
  averageNativeCost,
  cycles,
  holdingsFromTrades,
  holdingValue,
  nativeHoldingValue,
  quantityLabel,
  reviewedExpenses,
  subscriptionSummary,
  type Currency,
} from '../src/domain/tracking';
import {
  latestWorkbookValuation,
  loadTracking,
  type TrackingSnapshot,
} from '../src/services/tracking';
import { Action, Notice, Panel, Screen, usePalette } from '../src/ui/spendy';
import { useAppLock } from '../src/ui/app-lock';

const tabs = [
  { id: 'all', label: 'All' },
  { id: 'subscriptions', label: 'Subscriptions' },
  { id: 'investments', label: 'Investments' },
] as const;
type Section = (typeof tabs)[number]['id'];

function money(currency: Currency, cents: bigint): string {
  const magnitude = cents < 0n ? -cents : cents;
  const whole = (magnitude / 100n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const fraction = (magnitude % 100n).toString().padStart(2, '0');
  return `${cents < 0n ? '-' : ''}${currency === 'THB' ? '฿' : 'USD '}${whole}.${fraction}`;
}

function dateLabel(date: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(date + 'T00:00:00Z'));
}

function fullDateLabel(date: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(date + 'T00:00:00Z'));
}

function edit(
  kind: 'subscription' | 'trade' | 'quote',
  params: Record<string, string> = {},
): Href {
  return { pathname: '/planning-editor', params: { ...params, kind } };
}

function SubscriptionsSection({
  snapshot,
  dark,
  onReload,
}: {
  snapshot: TrackingSnapshot;
  dark: boolean;
  onReload: () => void;
}): ReactElement {
  const color = usePalette();
  const router = useRouter();
  const [payingId, setPayingId] = useState<string>();
  const today = bangkokDate(new Date());
  const expenses = reviewedExpenses(snapshot.ledger);
  const accountsById = new Map(
    snapshot.ledger.accounts.map((account) => [account.id, account]),
  );

  function markPaid(
    item: TrackingSnapshot['subscriptions'][number],
    monthlyMinor: number,
  ): void {
    const decimal =
      item.currency === 'THB' ? item.amount : (monthlyMinor / 100).toFixed(2);
    const merchant = item.keyword.trim() || item.name;
    const account = item.account_id ? accountsById.get(item.account_id) : null;
    const category = item.category_id
      ? accountsById.get(item.category_id)
      : null;

    if (!account || !category || account.archived_at || category.archived_at) {
      router.navigate({
        pathname: '/quick-add',
        params: {
          mode: 'expense',
          amount: decimal,
          merchant,
          date: today,
          note: `Subscription · ${item.name}`,
          ...(account && !account.archived_at ? { accountId: account.id } : {}),
          ...(category && !category.archived_at
            ? { categoryId: category.id }
            : {}),
        },
      });
      return;
    }

    Alert.alert(
      'Mark subscription as paid?',
      `${item.name} · ฿${decimal}\nFrom ${account.name} · ${category.name} (${today})`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Record expense',
          onPress: () => {
            setPayingId(item.id);
            void (async () => {
              try {
                const commandId = await newManualCommandID();
                await submitManualCommand(commandId, {
                  kind: 'expense',
                  amount: decimal,
                  accountId: account.id,
                  categoryId: category.id,
                  date: today,
                  merchant,
                  note: `Subscription · ${item.name}`,
                });
                onReload();
              } catch (error) {
                Alert.alert(
                  'Could not record payment',
                  error instanceof Error
                    ? error.message
                    : 'Try again from Quick Add.',
                );
              } finally {
                setPayingId(undefined);
              }
            })();
          },
        },
      ],
    );
  }
  const records = snapshot.subscriptions.map((item) => ({
    item,
    result: subscriptionSummary(item, expenses, today),
  }));
  const active = records
    .filter(({ item }) => item.status === 'active')
    .sort((a, b) => a.result.next.localeCompare(b.result.next));
  const inactive = records.filter(({ item }) => item.status !== 'active');
  const monthly = active.reduce(
    (sum, { result }) => sum + BigInt(result.monthlyMinor),
    0n,
  );
  const ordered = [...active, ...inactive];

  return (
    <View style={plan.section}>
      <View style={plan.sectionHeader}>
        <Text
          accessibilityRole="header"
          style={[plan.sectionTitle, { color: color.ink }]}
        >
          Subscriptions
        </Text>
        <Text style={[plan.money, { color: color.muted }]}>
          {money('THB', monthly)}/mo
        </Text>
      </View>

      <Panel style={plan.list}>
        {!ordered.length ? (
          <View style={plan.empty}>
            <Notice>
              Add a recurring charge to track its next renewal and monthly
              estimate.
            </Notice>
          </View>
        ) : (
          ordered.map(({ item, result }, index) => {
            const current = item.status === 'active';
            const isOverdue =
              current && result.days !== null && result.days < 0;
            const isDueSoon =
              current &&
              result.days !== null &&
              result.days >= 0 &&
              result.days <= 7;
            const statusText = !current
              ? item.status === 'paused'
                ? 'Paused'
                : 'Cancelled'
              : result.days === null
                ? 'Set renewal date'
                : result.days < 0
                  ? `Overdue · ${dateLabel(result.next)}`
                  : result.days === 0
                    ? 'Renews today'
                    : `Renews ${dateLabel(result.next)}`;
            const subtitle = [
              statusText,
              item.cycle !== 'monthly' ? cycles[item.cycle].label : '',
            ]
              .filter(Boolean)
              .join(' · ');
            const badgeBg = !current
              ? dark
                ? '#2C2C2E'
                : '#E8E9ED'
              : isOverdue
                ? dark
                  ? '#3B1E22'
                  : '#FDECEE'
                : isDueSoon
                  ? dark
                    ? '#3A2E1A'
                    : '#FEF3E2'
                  : dark
                    ? '#2C2C2E'
                    : '#F2F2F7';
            const badgeTint = !current
              ? color.muted
              : isOverdue
                ? color.spend
                : isDueSoon
                  ? color.warning
                  : color.ink;

            const showPayAction = isOverdue || isDueSoon;

            return (
              <View
                key={item.id}
                style={[
                  plan.subBlock,
                  index > 0 && {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: color.line,
                  },
                ]}
              >
                <Pressable
                  accessibilityRole="link"
                  onPress={() =>
                    router.navigate(edit('subscription', { id: item.id }))
                  }
                  style={({ pressed }) => [
                    plan.item,
                    { opacity: pressed ? 0.6 : 1 },
                  ]}
                >
                  <View
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                    style={[plan.iconBadge, { backgroundColor: badgeBg }]}
                  >
                    <SymbolView
                      name={
                        !current
                          ? 'pause.circle'
                          : isOverdue
                            ? 'exclamationmark.circle'
                            : 'arrow.triangle.2.circlepath'
                      }
                      size={16}
                      weight="medium"
                      tintColor={badgeTint}
                    />
                  </View>
                  <View style={plan.itemText}>
                    <Text
                      style={[
                        plan.itemTitle,
                        { color: current ? color.ink : color.muted },
                      ]}
                    >
                      {item.name}
                    </Text>
                    <Text
                      style={[
                        plan.caption,
                        {
                          color: isOverdue
                            ? color.spend
                            : isDueSoon
                              ? color.warning
                              : color.muted,
                        },
                      ]}
                    >
                      {subtitle}
                    </Text>
                  </View>
                  <View style={plan.rightCol}>
                    <Text
                      style={[
                        plan.money,
                        { color: current ? color.ink : color.muted },
                      ]}
                    >
                      {item.currency === 'THB'
                        ? `฿${item.amount}`
                        : `${item.currency} ${item.amount}`}
                    </Text>
                    {(item.currency !== 'THB' || item.cycle !== 'monthly') && (
                      <Text style={[plan.smallCaption, { color: color.muted }]}>
                        {money('THB', BigInt(result.monthlyMinor))}/mo
                      </Text>
                    )}
                  </View>
                </Pressable>
                {showPayAction && (
                  <View style={plan.payRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ disabled: payingId === item.id }}
                      disabled={payingId === item.id}
                      onPress={() => markPaid(item, result.monthlyMinor)}
                      style={({ pressed }) => [
                        plan.payPill,
                        {
                          backgroundColor: isOverdue ? color.spend : color.ink,
                          opacity: pressed || payingId === item.id ? 0.6 : 1,
                        },
                      ]}
                    >
                      <SymbolView
                        name="checkmark.circle"
                        size={13}
                        weight="semibold"
                        tintColor={isOverdue ? '#FFFFFF' : color.panel}
                      />
                      <Text
                        style={[
                          plan.payLabel,
                          { color: isOverdue ? '#FFFFFF' : color.panel },
                        ]}
                      >
                        {payingId === item.id ? 'Recording…' : 'Mark as paid'}
                      </Text>
                    </Pressable>
                  </View>
                )}
              </View>
            );
          })
        )}
      </Panel>
    </View>
  );
}

function InvestmentsSection({
  snapshot,
  dark,
}: {
  snapshot: TrackingSnapshot;
  dark: boolean;
}): ReactElement {
  const [showAll, setShowAll] = useState(false);
  const [source, setSource] = useState<'workbook' | 'trades'>();
  const color = usePalette();
  const router = useRouter();
  const quotes = new Map(
    snapshot.quotes.map((quote) => [
      `${quote.symbol}:${quote.currency}`,
      quote,
    ]),
  );
  const positions = holdingsFromTrades(snapshot.trades).map((holding) => {
    const quote = quotes.get(`${holding.symbol}:${holding.currency}`);
    return {
      holding,
      quote,
      value: quote ? holdingValue(holding, quote) : undefined,
    };
  });
  const totals = positions.reduce(
    (total, { holding, value }) => ({
      value: total.value + (value === undefined ? 0n : BigInt(value)),
      realized: total.realized + holding.realized,
      unrealized:
        total.unrealized +
        (value === undefined ? 0n : BigInt(value) - holding.thbCost),
      priced:
        total.priced + (value !== undefined && holding.quantity > 0n ? 1 : 0),
    }),
    { value: 0n, realized: 0n, unrealized: 0n, priced: 0 },
  );
  const recent = [...snapshot.trades].reverse();
  const workbook = latestWorkbookValuation(snapshot.workbookHoldings);
  const showWorkbook = Boolean(
    workbook && (source ?? 'workbook') === 'workbook',
  );
  const headerTotal =
    showWorkbook && workbook
      ? money('THB', workbook.value)
      : totals.priced
        ? money('THB', totals.value)
        : '—';

  return (
    <View style={plan.section}>
      <View style={plan.sectionHeader}>
        <Text
          accessibilityRole="header"
          style={[plan.sectionTitle, { color: color.ink }]}
        >
          Investments
        </Text>
        <Text
          style={[
            plan.money,
            {
              color:
                showWorkbook || totals.priced ? color.positive : color.muted,
            },
          ]}
        >
          {headerTotal}
        </Text>
      </View>

      {workbook && (
        <View style={plan.sourceRow}>
          {(['workbook', 'trades'] as const).map((option) => {
            const active = showWorkbook
              ? option === 'workbook'
              : option === 'trades';
            return (
              <Pressable
                key={option}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setSource(option)}
                style={({ pressed }) => [
                  plan.chip,
                  {
                    backgroundColor: active ? color.ink : color.panel,
                    opacity: pressed ? 0.65 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    plan.chipLabel,
                    { color: active ? color.panel : color.ink },
                  ]}
                >
                  {option === 'workbook' ? 'Workbook' : 'Trades'}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {showWorkbook ? (
        <Panel style={plan.list}>
          {snapshot.workbookHoldings.map((position, index) => {
            const unrealized = BigInt(position.thb_unrealized_minor);
            return (
              <View
                key={position.id}
                style={[
                  plan.item,
                  index > 0 && {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: color.line,
                  },
                ]}
              >
                <View style={plan.itemText}>
                  <Text style={[plan.itemTitle, { color: color.ink }]}>
                    {position.symbol}
                  </Text>
                  <Text style={[plan.caption, { color: color.muted }]}>
                    {position.name} · Updated {dateLabel(position.as_of)}
                  </Text>
                </View>
                <View style={plan.rightCol}>
                  <Text style={[plan.money, { color: color.ink }]}>
                    {money('THB', BigInt(position.thb_value_minor))}
                  </Text>
                  <Text
                    style={[
                      plan.smallMoney,
                      {
                        color:
                          unrealized > 0n
                            ? color.positive
                            : unrealized < 0n
                              ? color.spend
                              : color.muted,
                      },
                    ]}
                  >
                    {(unrealized > 0n ? '+' : '') + money('THB', unrealized)}
                  </Text>
                </View>
              </View>
            );
          })}
        </Panel>
      ) : (
        <>
          <Panel style={plan.list}>
            {!positions.length ? (
              <View style={plan.empty}>
                <Notice>
                  Record a trade and set a market price to track your holdings.
                </Notice>
              </View>
            ) : (
              positions.map(({ holding, quote, value }, index) => {
                const unrealized =
                  value === undefined
                    ? undefined
                    : BigInt(value) - holding.thbCost;
                const nativeValue = quote
                  ? nativeHoldingValue(holding, quote)
                  : undefined;
                return (
                  <View
                    key={JSON.stringify([
                      holding.portfolio,
                      holding.symbol,
                      holding.currency,
                    ])}
                    style={[
                      plan.holdingBlock,
                      index > 0 && {
                        borderTopWidth: StyleSheet.hairlineWidth,
                        borderTopColor: color.line,
                      },
                    ]}
                  >
                    <View style={plan.holdingTop}>
                      <View style={plan.itemText}>
                        <Text style={[plan.itemTitle, { color: color.ink }]}>
                          {holding.symbol}
                        </Text>
                        <Text style={[plan.caption, { color: color.muted }]}>
                          {quantityLabel(holding.quantity)} units ·{' '}
                          {holding.portfolio}
                          {quote ? ` · ${dateLabel(quote.date)}` : ''}
                        </Text>
                      </View>
                      <View style={plan.rightCol}>
                        <Text style={[plan.money, { color: color.ink }]}>
                          {value === undefined
                            ? '—'
                            : money('THB', BigInt(value))}
                        </Text>
                        {unrealized !== undefined ? (
                          <Text
                            style={[
                              plan.smallMoney,
                              {
                                color:
                                  unrealized > 0n
                                    ? color.positive
                                    : unrealized < 0n
                                      ? color.spend
                                      : color.muted,
                              },
                            ]}
                          >
                            {(unrealized > 0n ? '+' : '') +
                              money('THB', unrealized)}
                          </Text>
                        ) : (
                          <Text
                            style={[
                              plan.smallCaption,
                              { color: color.warning },
                            ]}
                          >
                            Price needed
                          </Text>
                        )}
                      </View>
                    </View>
                    <View style={plan.holdingMeta}>
                      <Text style={[plan.smallCaption, { color: color.muted }]}>
                        Avg {holding.currency} {averageNativeCost(holding)}
                        {quote && nativeValue !== undefined
                          ? ` · Price ${holding.currency} ${quote.price}`
                          : ''}
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() =>
                          router.navigate(
                            edit('quote', {
                              symbol: holding.symbol,
                              currency: holding.currency,
                            }),
                          )
                        }
                        style={({ pressed }) => [
                          plan.inlinePill,
                          {
                            backgroundColor: dark ? '#2C2C2E' : '#F2F2F7',
                            opacity: pressed ? 0.65 : 1,
                          },
                        ]}
                      >
                        <Text
                          style={[plan.inlinePillText, { color: color.ink }]}
                        >
                          {quote ? 'Update price' : 'Set price'}
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })
            )}
          </Panel>

          {recent.length > 0 && (
            <View style={plan.subSection}>
              <Text
                accessibilityRole="header"
                style={[plan.subHeading, { color: color.muted }]}
              >
                Trade History
              </Text>
              <Panel style={plan.list}>
                {recent
                  .slice(0, showAll ? recent.length : 6)
                  .map((trade, index) => (
                    <Pressable
                      key={trade.id}
                      accessibilityRole="link"
                      onPress={() =>
                        router.navigate(edit('trade', { id: trade.id }))
                      }
                      style={({ pressed }) => [
                        plan.item,
                        index > 0 && {
                          borderTopWidth: StyleSheet.hairlineWidth,
                          borderTopColor: color.line,
                        },
                        { opacity: pressed ? 0.6 : 1 },
                      ]}
                    >
                      <View style={plan.itemText}>
                        <Text style={[plan.itemTitle, { color: color.ink }]}>
                          {trade.symbol} ·{' '}
                          {trade.side === 'buy' ? 'Buy' : 'Sell'}
                        </Text>
                        <Text style={[plan.caption, { color: color.muted }]}>
                          {fullDateLabel(trade.date)} · {trade.quantity} units ·{' '}
                          {trade.portfolio}
                        </Text>
                      </View>
                      <SymbolView
                        name="chevron.right"
                        size={13}
                        weight="semibold"
                        tintColor={color.muted}
                      />
                    </Pressable>
                  ))}
                {recent.length > 6 && (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setShowAll(!showAll)}
                    style={({ pressed }) => [
                      plan.moreRow,
                      {
                        borderTopWidth: StyleSheet.hairlineWidth,
                        borderTopColor: color.line,
                        opacity: pressed ? 0.6 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        plan.chipLabel,
                        { color: dark ? color.ink : color.accent },
                      ]}
                    >
                      {showAll ? 'Show recent trades' : 'Show all trades'}
                    </Text>
                  </Pressable>
                )}
              </Panel>
            </View>
          )}
        </>
      )}
    </View>
  );
}

export default function PlanningScreen(): ReactElement {
  const { section: requested } = useLocalSearchParams<{ section?: string }>();
  const router = useRouter();
  const [selected, setSelected] = useState<Section>();
  const section: Section =
    selected ??
    (requested === 'investments'
      ? 'investments'
      : requested === 'subscriptions'
        ? 'subscriptions'
        : 'all');
  const [snapshot, setSnapshot] = useState<TrackingSnapshot>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const color = usePalette();
  const dark = useColorScheme() === 'dark';
  const focused = useIsFocused();
  const { state: appLock } = useAppLock();
  const activationRevision = appLock?.revision;

  useEffect(() => {
    if (!focused) return;
    let active = true;
    void loadTracking().then(
      (data) => {
        if (active) {
          setSnapshot(data);
          setError(false);
        }
      },
      () => {
        if (active) setError(true);
      },
    );
    return () => {
      active = false;
    };
  }, [focused, retry, activationRevision]);

  return (
    <>
      <Stack.Screen options={{ title: 'Planning' }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Menu
          icon="plus"
          title="Add item"
          accessibilityLabel="Add subscription or record trade"
        >
          <Stack.Toolbar.MenuAction
            onPress={() => router.navigate(edit('subscription'))}
          >
            Add subscription
          </Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction
            onPress={() => router.navigate(edit('trade'))}
          >
            Record trade
          </Stack.Toolbar.MenuAction>
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>

      <Screen
        backgroundColor={dark ? '#141414' : color.canvas}
        contentStyle={plan.screen}
      >
        <View style={[plan.segmentBar, { backgroundColor: color.panel }]}>
          {tabs.map((tab) => {
            const active = tab.id === section;
            return (
              <Pressable
                key={tab.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => setSelected(tab.id)}
                style={[
                  plan.segment,
                  { backgroundColor: active ? color.ink : 'transparent' },
                ]}
              >
                <Text
                  style={[
                    plan.segmentLabel,
                    { color: active ? color.panel : color.muted },
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {error ? (
          <Panel style={plan.card}>
            <Notice>Could not load subscriptions and investments.</Notice>
            <Action
              label="Try again"
              onPress={() => {
                setError(false);
                setRetry((value) => value + 1);
              }}
            />
          </Panel>
        ) : !snapshot ? (
          <ActivityIndicator accessibilityLabel="Loading subscriptions and investments" />
        ) : (
          <>
            {(section === 'all' || section === 'subscriptions') && (
              <SubscriptionsSection
                snapshot={snapshot}
                dark={dark}
                onReload={() => setRetry((value) => value + 1)}
              />
            )}
            {(section === 'all' || section === 'investments') && (
              <InvestmentsSection snapshot={snapshot} dark={dark} />
            )}
          </>
        )}
      </Screen>
    </>
  );
}

const plan = StyleSheet.create({
  screen: { gap: 16, paddingTop: 12 },
  card: { borderRadius: 22, padding: 16, gap: 12 },
  segmentBar: {
    flexDirection: 'row',
    borderRadius: 22,
    padding: 4,
    gap: 2,
  },
  segment: {
    flex: 1,
    minHeight: 38,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  segmentLabel: { fontSize: 13, fontWeight: '600' },
  section: { gap: 8 },
  subSection: { gap: 8, paddingTop: 6 },
  subHeading: { fontSize: 13, fontWeight: '600', paddingHorizontal: 4 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: { fontSize: 16, fontWeight: '600' },
  list: { borderRadius: 22, padding: 0, gap: 0 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 15,
    paddingVertical: 11,
    minHeight: 58,
  },
  subBlock: { gap: 0 },
  payRow: {
    paddingHorizontal: 15,
    paddingBottom: 11,
    paddingLeft: 59,
    flexDirection: 'row',
  },
  payPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 16,
    minHeight: 32,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  payLabel: { fontSize: 12, fontWeight: '600' },
  iconBadge: {
    width: 34,
    height: 34,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemText: { flex: 1, minWidth: 0, gap: 2 },
  itemTitle: { fontSize: 15, fontWeight: '500' },
  caption: { fontSize: 13 },
  smallCaption: { fontSize: 12 },
  rightCol: { alignItems: 'flex-end', gap: 2, flexShrink: 0 },
  money: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 14,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  smallMoney: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  sourceRow: { flexDirection: 'row', gap: 8 },
  chip: {
    borderRadius: 20,
    minHeight: 34,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  chipLabel: { fontSize: 13, fontWeight: '600' },
  holdingBlock: { paddingHorizontal: 15, paddingVertical: 11, gap: 8 },
  holdingTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  holdingMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  inlinePill: {
    borderRadius: 14,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  inlinePillText: { fontSize: 12, fontWeight: '600' },
  moreRow: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: { padding: 16 },
});
