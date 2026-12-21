import { useLocalSearchParams, type Href } from 'expo-router';
import { useIsFocused } from 'expo-router/react-navigation';
import { useEffect, useState, type ReactElement } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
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
import {
  Action,
  Heading,
  Notice,
  Panel,
  Row,
  Screen,
  styles,
  usePalette,
} from '../src/ui/spendy';
import { useAppLock } from '../src/ui/app-lock';

const tabs = [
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
  return `${cents < 0n ? '−' : ''}${currency === 'THB' ? '฿' : 'USD '}${whole}.${fraction}`;
}

function dateLabel(date: string): string {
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

function Summary({
  label,
  amount,
  detail,
}: {
  label: string;
  amount: string;
  detail: string;
}): ReactElement {
  const color = usePalette();
  return (
    <Panel
      style={{
        backgroundColor: color.hero,
        borderRadius: 24,
        padding: 22,
        gap: 8,
      }}
    >
      <Text style={{ color: color.heroMuted, fontSize: 15, fontWeight: '600' }}>
        {label}
      </Text>
      <Text
        selectable
        style={{
          color: color.heroText,
          fontSize: 36,
          fontWeight: '700',
          fontVariant: ['tabular-nums'],
          letterSpacing: -1,
        }}
      >
        {amount}
      </Text>
      <Text style={{ color: color.heroMuted, fontSize: 14, lineHeight: 20 }}>
        {detail}
      </Text>
    </Panel>
  );
}

function Status({
  label,
  attention = false,
  warning = false,
}: {
  label: string;
  attention?: boolean;
  warning?: boolean;
}): ReactElement {
  const color = usePalette();
  return (
    <Text
      style={{
        color: warning ? color.warning : attention ? color.spend : color.muted,
        fontSize: 14,
        fontWeight: '600',
        flexShrink: 1,
      }}
    >
      {label}
    </Text>
  );
}

function SubscriptionOverview({
  snapshot,
}: {
  snapshot: TrackingSnapshot;
}): ReactElement {
  const color = usePalette();
  const today = bangkokDate(new Date());
  const expenses = reviewedExpenses(snapshot.ledger);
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
  const overdue = active.filter(
    ({ result }) => result.days !== null && result.days < 0,
  ).length;
  const dueSoon = active.filter(
    ({ result }) =>
      result.days !== null && result.days >= 0 && result.days <= 7,
  ).length;
  const undated = active.filter(({ result }) => result.days === null);
  const groups = [
    {
      title: 'Overdue',
      entries: active.filter(
        ({ result }) => result.days !== null && result.days < 0,
      ),
    },
    {
      title: 'Upcoming',
      entries: active.filter(
        ({ result }) => result.days !== null && result.days >= 0,
      ),
    },
    { title: 'Date needed', entries: undated },
    { title: 'Paused and cancelled', entries: inactive },
  ];

  return (
    <>
      <Summary
        label="Estimated monthly cost"
        amount={money('THB', monthly)}
        detail={
          active.length
            ? [
                `${active.length} active`,
                overdue ? `${overdue} overdue` : '',
                dueSoon ? `${dueSoon} due within 7 days` : '',
                undated.length ? `${undated.length} need a date` : '',
              ]
                .filter(Boolean)
                .join(' · ')
            : 'No active subscriptions'
        }
      />
      <View style={styles.actions}>
        <Action label="Add subscription" href={edit('subscription')} primary />
      </View>
      {!records.length && (
        <Panel>
          <Notice>
            Add a recurring charge to see its next renewal and monthly estimate.
          </Notice>
        </Panel>
      )}
      {groups
        .filter(({ entries }) => entries.length > 0)
        .map(({ title, entries }) => (
          <View key={title} style={styles.section}>
            <Heading>{title}</Heading>
            {entries.map(({ item, result }) => {
              const current = item.status === 'active';
              const label = !current
                ? item.status === 'paused'
                  ? 'Paused'
                  : 'Cancelled'
                : result.days === null
                  ? 'Set a renewal date'
                  : result.days < 0
                    ? 'Overdue'
                    : result.days === 0
                      ? 'Due today'
                      : result.days <= 7
                        ? `Due in ${result.days}d`
                        : 'Upcoming';
              return (
                <Panel key={item.id} style={{ gap: 6 }}>
                  <Row
                    title={item.name}
                    subtitle={
                      cycles[item.cycle].label +
                      ' · ' +
                      item.currency +
                      ' ' +
                      item.amount
                    }
                    href={edit('subscription', { id: item.id })}
                  />
                  <View
                    style={[
                      styles.actions,
                      { justifyContent: 'space-between' },
                    ]}
                  >
                    <Status
                      label={label}
                      attention={
                        current && result.days !== null && result.days < 0
                      }
                      warning={current && result.days === null}
                    />
                    {current && result.next && (
                      <Text
                        style={{
                          color: color.muted,
                          fontSize: 14,
                          flexShrink: 1,
                        }}
                      >
                        {dateLabel(result.next)}
                      </Text>
                    )}
                  </View>
                  {(item.currency !== 'THB' || item.cycle !== 'monthly') && (
                    <Notice>
                      Estimated {money('THB', BigInt(result.monthlyMinor))} per
                      month
                    </Notice>
                  )}
                  {result.last && (
                    <Row
                      title="Last matched payment"
                      subtitle={dateLabel(result.last.local_date)}
                      minor={result.last.amount_minor}
                      separated
                      href={{
                        pathname: '/transaction/[id]',
                        params: { id: result.last.id },
                      }}
                    />
                  )}
                </Panel>
              );
            })}
          </View>
        ))}
    </>
  );
}

function InvestmentOverview({
  snapshot,
}: {
  snapshot: TrackingSnapshot;
}): ReactElement {
  const [showAll, setShowAll] = useState(false);
  const [source, setSource] = useState<'workbook' | 'trades'>();
  const color = usePalette();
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
      missing:
        total.missing + (value === undefined && holding.quantity > 0n ? 1 : 0),
      priced:
        total.priced + (value !== undefined && holding.quantity > 0n ? 1 : 0),
    }),
    { value: 0n, realized: 0n, unrealized: 0n, missing: 0, priced: 0 },
  );
  const recent = [...snapshot.trades].reverse();
  const workbook = latestWorkbookValuation(snapshot.workbookHoldings);
  const showWorkbook = Boolean(
    workbook && (source ?? 'workbook') === 'workbook',
  );

  return (
    <>
      {workbook && (
        <View style={styles.actions}>
          <Action
            label="Workbook positions"
            primary={showWorkbook}
            onPress={() => setSource('workbook')}
          />
          <Action
            label="Spendy trades"
            primary={!showWorkbook}
            onPress={() => setSource('trades')}
          />
        </View>
      )}
      {showWorkbook && workbook ? (
        <Summary
          label="Workbook market value"
          amount={money('THB', workbook.value)}
          detail={`Positions dated ${dateLabel(workbook.date)}`}
        />
      ) : (
        <Summary
          label={workbook ? 'Tracked market value' : 'Market value'}
          amount={totals.priced ? money('THB', totals.value) : '—'}
          detail={
            totals.missing
              ? `${totals.missing} holdings need a market price`
              : totals.priced
                ? 'Based on your manual prices and rates'
                : 'Record a trade and set a market price to see your portfolio value'
          }
        />
      )}
      <View style={styles.actions}>
        <Action label="Record trade" href={edit('trade')} primary />
      </View>
      {showWorkbook && (
        <View style={styles.section}>
          <Heading>Workbook positions</Heading>
          <Notice>Values as recorded in your workbook.</Notice>
          {snapshot.workbookHoldings.map((position) => (
            <Panel key={position.id} style={{ gap: 6 }}>
              <Row
                title={position.symbol}
                subtitle={`${position.name} · ${dateLabel(position.as_of)}`}
                minor={position.thb_value_minor}
              />
              <Notice>
                Cost ·{' '}
                {money(position.currency, BigInt(position.native_cost_minor))}
              </Notice>
              <Notice>
                Unrealized ·{' '}
                {money('THB', BigInt(position.thb_unrealized_minor))}
                {' · Realized · '}
                {money('THB', BigInt(position.thb_realized_minor))}
              </Notice>
            </Panel>
          ))}
        </View>
      )}
      {!showWorkbook && positions.length > 0 && (
        <Panel style={{ gap: 4 }}>
          <Notice>
            Realized gain or loss · {money('THB', totals.realized)}
          </Notice>
          {totals.priced > 0 && (
            <Notice>
              Unrealized on priced holdings · {money('THB', totals.unrealized)}
            </Notice>
          )}
        </Panel>
      )}
      {!showWorkbook && positions.length > 0 && (
        <View style={styles.section}>
          <Heading>Tracked holdings</Heading>
          {positions.map(({ holding, quote, value }) => {
            const nativeValue = quote
              ? nativeHoldingValue(holding, quote)
              : undefined;
            return (
              <Panel
                key={JSON.stringify([
                  holding.portfolio,
                  holding.symbol,
                  holding.currency,
                ])}
                style={{ gap: 8 }}
              >
                <Row
                  title={holding.symbol}
                  subtitle={`${holding.portfolio} · ${quantityLabel(holding.quantity)} units`}
                  {...(value === undefined ? {} : { minor: value })}
                />
                <Notice>
                  Avg cost · {holding.currency} {averageNativeCost(holding)}
                </Notice>
                <Notice>
                  Cost basis · {money('THB', holding.thbCost)} ·{' '}
                  {money(holding.currency, holding.nativeCost)}
                </Notice>
                <Notice>
                  Realized · {money('THB', holding.realized)} ·{' '}
                  {money(holding.currency, holding.nativeRealized)}
                </Notice>
                {quote && value !== undefined && nativeValue !== undefined ? (
                  <>
                    <Notice>
                      Unrealized ·{' '}
                      {money('THB', BigInt(value) - holding.thbCost)} ·{' '}
                      {money(
                        holding.currency,
                        BigInt(nativeValue) - holding.nativeCost,
                      )}
                    </Notice>
                    <Text style={{ color: color.muted, fontSize: 13 }}>
                      Price {holding.currency} {quote.price} ·{' '}
                      {dateLabel(quote.date)}
                    </Text>
                  </>
                ) : (
                  <Status label="Price needed" warning />
                )}
                <View style={styles.actions}>
                  <Action
                    label={quote ? 'Update price' : 'Set price'}
                    href={edit('quote', {
                      symbol: holding.symbol,
                      currency: holding.currency,
                    })}
                  />
                </View>
              </Panel>
            );
          })}
        </View>
      )}
      {!showWorkbook && recent.length > 0 && (
        <View style={styles.section}>
          <Heading>Trade history</Heading>
          <Panel style={{ gap: 0 }}>
            {recent
              .slice(0, showAll ? recent.length : 6)
              .map((trade, index) => (
                <Row
                  key={trade.id}
                  title={`${trade.symbol} · ${trade.side === 'buy' ? 'Buy' : 'Sell'}`}
                  subtitle={`${dateLabel(trade.date)} · ${trade.quantity} units · ${trade.portfolio}`}
                  href={edit('trade', { id: trade.id })}
                  separated={index > 0}
                />
              ))}
            {recent.length > 6 && (
              <Action
                label={showAll ? 'Show recent trades' : 'Show all trades'}
                onPress={() => setShowAll(!showAll)}
              />
            )}
          </Panel>
        </View>
      )}
    </>
  );
}

export default function PlanningScreen(): ReactElement {
  const { section: requested } = useLocalSearchParams<{ section?: string }>();
  const [selected, setSelected] = useState<Section>();
  const section =
    selected ?? (requested === 'investments' ? 'investments' : 'subscriptions');
  const [snapshot, setSnapshot] = useState<TrackingSnapshot>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const color = usePalette();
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
    <Screen>
      <View
        style={{
          flexDirection: 'row',
          gap: 4,
          backgroundColor: color.panel,
          borderRadius: 18,
          padding: 4,
        }}
      >
        {tabs.map((tab) => (
          <Pressable
            key={tab.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab.id === section }}
            onPress={() => setSelected(tab.id)}
            style={{
              flex: 1,
              minHeight: 46,
              justifyContent: 'center',
              alignItems: 'center',
              padding: 8,
              borderRadius: 14,
              backgroundColor: tab.id === section ? color.accent : color.panel,
            }}
          >
            <Text
              style={{
                color: tab.id === section ? color.onAccent : color.ink,
                textAlign: 'center',
                fontSize: 15,
                fontWeight: '700',
              }}
            >
              {tab.label}
            </Text>
          </Pressable>
        ))}
      </View>
      {error ? (
        <Panel>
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
      ) : section === 'subscriptions' ? (
        <SubscriptionOverview snapshot={snapshot} />
      ) : (
        <InvestmentOverview snapshot={snapshot} />
      )}
    </Screen>
  );
}
