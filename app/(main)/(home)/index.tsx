import { Stack, useFocusEffect, useRouter, type Href } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useState, type ReactElement } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useColorScheme,
  useWindowDimensions,
} from 'react-native';
import { formatSatang } from '../../../src/domain/money';
import { bangkokDate } from '../../../src/domain/reporting-date';
import {
  reviewedExpenses,
  subscriptionSummary,
} from '../../../src/domain/tracking';
import {
  accountLabel,
  filterActivity,
  monthLabel,
  monthSummary,
  reportingMonth,
  transactionLabels,
  walletAccounts,
} from '../../../src/services/ledger-views';
import {
  latestWorkbookValuation,
  loadTracking,
  type TrackingSnapshot,
} from '../../../src/services/tracking';
import {
  Action,
  Heading,
  LedgerStatus,
  Notice,
  Panel,
  Screen,
  usePalette,
} from '../../../src/ui/spendy';
import { useLedger } from '../../../src/ui/use-ledger';

const compactNumber = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

let cachedTracking: TrackingSnapshot | undefined;

type Tone = 'positive' | 'spend';

function HomeMoney({
  minor,
  hidden,
  large = false,
  tone,
  showPlus = false,
}: {
  minor: number | bigint;
  hidden: boolean;
  large?: boolean;
  tone?: Tone | undefined;
  showPlus?: boolean;
}): ReactElement {
  const color = usePalette();
  return (
    <Text
      accessibilityLabel={hidden ? 'Amount hidden' : undefined}
      style={[
        home.money,
        large && home.largeMoney,
        { color: !hidden && tone ? color[tone] : color.ink },
      ]}
    >
      {hidden
        ? '฿••••••'
        : (showPlus && minor > 0 ? '+' : '') + formatSatang(minor)}
    </Text>
  );
}

function Metric({
  label,
  minor,
  hidden,
  tone,
  dot = false,
  bar,
}: {
  label: string;
  minor: number | bigint;
  hidden: boolean;
  tone?: Tone;
  dot?: boolean;
  bar?: { ratio: number; tone: Tone } | undefined;
}): ReactElement {
  const color = usePalette();
  return (
    <View style={home.metric}>
      <View style={home.metricLabel}>
        {dot && tone && (
          <View
            accessible={false}
            style={[home.dot, { backgroundColor: color[tone] }]}
          />
        )}
        <Text style={[home.caption, { color: color.muted }]}>{label}</Text>
      </View>
      <HomeMoney minor={minor} hidden={hidden} tone={tone} />
      {bar && !hidden && (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[home.track, { backgroundColor: color.line }]}
        >
          <View
            style={[
              home.track,
              {
                backgroundColor: color[bar.tone],
                width: `${bar.ratio * 100}%`,
              },
            ]}
          />
        </View>
      )}
    </View>
  );
}

function SectionHeader({
  title,
  action,
  href,
}: {
  title: string;
  action: string;
  href: Href;
}): ReactElement {
  const color = usePalette();
  const router = useRouter();
  const dark = useColorScheme() === 'dark';
  return (
    <View style={home.sectionHeader}>
      <Text
        accessibilityRole="header"
        style={[home.sectionTitle, { color: color.ink }]}
      >
        {title}
      </Text>
      <Pressable
        accessibilityRole="link"
        onPress={() => router.navigate(href)}
        accessibilityLabel={`${action} ${title.toLowerCase()}`}
        style={({ pressed }) => [
          home.sectionAction,
          { opacity: pressed ? 0.6 : 1 },
        ]}
      >
        <Text style={{ color: dark ? color.ink : color.accent, fontSize: 15 }}>
          {action}
        </Text>
      </Pressable>
    </View>
  );
}

function Shortcut({
  title,
  subtitle,
  href,
  icon,
  tint,
  pending = 0,
}: {
  title: string;
  subtitle: string;
  href: Href;
  icon: string;
  tint: string;
  pending?: number;
}): ReactElement {
  const color = usePalette();
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.navigate(href)}
      accessibilityLabel={
        pending ? `${title}, ${pending} pending` : `${title}, ${subtitle}`
      }
      style={({ pressed }) => [
        home.shortcut,
        { backgroundColor: color.panel, opacity: pressed ? 0.65 : 1 },
      ]}
    >
      <View style={home.shortcutTop}>
        <Text accessible={false} style={[home.shortcutIcon, { color: tint }]}>
          {icon}
        </Text>
        {pending > 0 && (
          <Text
            accessible={false}
            style={[
              home.badge,
              { backgroundColor: color.ink, color: color.panel },
            ]}
          >
            {pending > 99 ? '99+' : pending}
          </Text>
        )}
      </View>
      <Text style={[home.shortcutTitle, { color: color.ink }]}>{title}</Text>
      <Text style={[home.caption, { color: color.muted }]}>{subtitle}</Text>
    </Pressable>
  );
}

function HomeItem({
  title,
  subtitle,
  minor,
  hidden,
  href,
  separated,
  mark,
  tone,
  showPlus,
}: {
  title: string;
  subtitle: string;
  minor: number;
  hidden: boolean;
  href: Href;
  separated: boolean;
  mark?: string;
  tone?: Tone | undefined;
  showPlus?: boolean;
}): ReactElement {
  const color = usePalette();
  const router = useRouter();
  const { fontScale } = useWindowDimensions();
  const tint = tone ? color[tone] : color.accent;
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.navigate(href)}
      accessibilityLabel={`${title}, ${subtitle}, ${hidden ? 'Amount hidden' : formatSatang(minor)}`}
      style={({ pressed }) => [
        home.item,
        separated && {
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: color.line,
        },
        { opacity: pressed ? 0.6 : 1 },
      ]}
    >
      {mark && (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[home.itemMark, { backgroundColor: tint + '22' }]}
        >
          <Text style={{ color: tint, fontSize: 16, fontWeight: '700' }}>
            {mark}
          </Text>
        </View>
      )}
      <View
        style={[home.itemContent, fontScale > 1.3 && home.itemContentStacked]}
      >
        <View style={home.itemText}>
          <Text style={[home.itemTitle, { color: color.ink }]}>{title}</Text>
          <Text style={[home.caption, { color: color.muted }]}>{subtitle}</Text>
        </View>
        <HomeMoney
          minor={minor}
          hidden={hidden}
          tone={tone}
          showPlus={showPlus ?? false}
        />
      </View>
    </Pressable>
  );
}

export default function HomeScreen(): ReactElement {
  const router = useRouter();
  const state = useLedger();
  const color = usePalette();
  const dark = useColorScheme() === 'dark';
  const { width, fontScale } = useWindowDimensions();
  const [hidden, setHidden] = useState(false);
  const [tracking, setTracking] = useState<TrackingSnapshot | undefined>(
    cachedTracking,
  );
  useEffect(() => {
    let active = true;
    void loadTracking().then(
      (data) => {
        cachedTracking = data;
        if (active) setTracking(data);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, []);
  useFocusEffect(
    useCallback(() => {
      let focused = true;
      void loadTracking().then(
        (data) => {
          cachedTracking = data;
          if (focused) setTracking(data);
        },
        () => undefined,
      );
      return () => {
        focused = false;
      };
    }, []),
  );

  const snapshot = state.error ? undefined : state.snapshot;
  const accounts = snapshot ? walletAccounts(snapshot) : [];
  const activeAccounts = accounts.filter(({ archived_at }) => !archived_at);
  const assetAccount = activeAccounts.find(({ kind }) => kind === 'asset');
  const liabilityAccount = activeAccounts.find(
    ({ kind }) => kind === 'liability',
  );
  const preview =
    assetAccount && liabilityAccount
      ? [assetAccount, liabilityAccount]
      : activeAccounts.slice(0, 2);
  let assets = 0n;
  let liabilities = 0n;
  const names = new Map(
    snapshot?.accounts.map((account) => [account.id, account]),
  );
  if (snapshot) {
    for (const { id, kind } of accounts) {
      const amount = BigInt(snapshot.summary.balances.get(id) ?? 0);
      if (kind === 'asset') assets += amount;
      else liabilities += amount;
    }
  }

  const now = new Date();
  const month = reportingMonth(now);
  const totals = snapshot && monthSummary(snapshot, month);
  const scale =
    totals && totals.incomeMinor >= 0 && totals.spendingMinor >= 0
      ? Math.max(totals.incomeMinor, totals.spendingMinor)
      : 0;
  const recent = snapshot
    ? filterActivity(snapshot)
        .filter(({ kind }) => kind !== 'opening')
        .slice(0, 3)
    : [];
  const expenses = snapshot && tracking ? reviewedExpenses(snapshot) : [];
  let dueSoon = 0;
  let overdue = 0;
  const dueAlerts: {
    id: string;
    name: string;
    days: number;
    next: string;
  }[] = [];
  if (tracking) {
    const today = bangkokDate(now);
    for (const item of tracking.subscriptions) {
      if (item.status !== 'active') continue;
      const { days, next } = subscriptionSummary(item, expenses, today);
      if (days === null) continue;
      if (days < 0) {
        overdue++;
        dueAlerts.push({ id: item.id, name: item.name, days, next });
      } else if (days <= 7) {
        dueSoon++;
        dueAlerts.push({ id: item.id, name: item.name, days, next });
      }
    }
    dueAlerts.sort((a, b) => a.days - b.days);
  }
  const hasOverdue = overdue > 0;
  const topDue = dueAlerts[0];
  const dueHeadline =
    dueAlerts.length === 1 && topDue
      ? topDue.days < 0
        ? `${topDue.name} overdue`
        : topDue.days === 0
          ? `${topDue.name} due today`
          : `${topDue.name} due in ${topDue.days}d`
      : hasOverdue
        ? `${overdue} subscription${overdue === 1 ? '' : 's'} overdue`
        : `${dueSoon} subscription${dueSoon === 1 ? '' : 's'} due soon`;
  const dueDetail =
    dueAlerts.length === 1 && topDue
      ? `Renews ${topDue.next} · Tap to review`
      : `${dueAlerts
          .slice(0, 3)
          .map((item) => item.name)
          .join(
            ', ',
          )}${dueAlerts.length > 3 ? ` +${dueAlerts.length - 3}` : ''} · Tap to review`;
  const workbook =
    tracking && latestWorkbookValuation(tracking.workbookHoldings);
  const stackedShortcuts = width < 370 || fontScale > 1.15;

  return (
    <>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={hidden ? 'eye.slash' : 'eye'}
          accessibilityLabel={hidden ? 'Show amounts' : 'Hide amounts'}
          hidden={!accounts.length}
          onPress={() => setHidden((value) => !value)}
        >
          {hidden ? 'Show amounts' : 'Hide amounts'}
        </Stack.Toolbar.Button>
        <Stack.Toolbar.Button
          icon="gearshape"
          accessibilityLabel="Settings"
          onPress={() => router.navigate('/settings')}
        >
          Settings
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
      <Screen
        backgroundColor={dark ? '#141414' : color.canvas}
        contentStyle={home.screen}
      >
        <LedgerStatus state={state} />
        {snapshot && !accounts.length && (
          <Panel style={home.welcome}>
            <Heading>Welcome to Spendy</Heading>
            <Notice>
              Add an account to see your balances and spending here.
            </Notice>
            <Action
              label="Add an account"
              href={{ pathname: '/quick-add', params: { mode: 'account' } }}
              primary
            />
          </Panel>
        )}
        {snapshot && totals && accounts.length > 0 && (
          <>
            <Panel style={home.card}>
              <View style={home.balance}>
                <Text
                  accessibilityRole="header"
                  style={[home.caption, { color: color.heroMuted }]}
                >
                  Net Worth
                </Text>
                <HomeMoney
                  minor={snapshot.summary.netWorthMinor}
                  hidden={hidden}
                  large
                />
              </View>
              <View
                style={[
                  home.metrics,
                  home.divider,
                  { borderTopColor: color.line },
                ]}
              >
                <Metric
                  label="Assets"
                  minor={assets}
                  hidden={hidden}
                  dot
                  tone="positive"
                />
                <Metric
                  label="Liabilities"
                  minor={-liabilities}
                  hidden={hidden}
                  dot
                  tone="spend"
                />
              </View>
            </Panel>

            <Panel style={home.card}>
              <View style={home.sectionHeader}>
                <Text
                  accessibilityRole="header"
                  style={[home.sectionTitle, { color: color.ink }]}
                >
                  {monthLabel(month)}
                </Text>
                <Text style={[home.caption, { color: color.muted }]}>
                  Bangkok (ICT)
                </Text>
              </View>
              <View style={home.metrics}>
                <Metric
                  label="Income"
                  minor={totals.incomeMinor}
                  hidden={hidden}
                  tone="positive"
                  bar={
                    scale > 0
                      ? { ratio: totals.incomeMinor / scale, tone: 'positive' }
                      : undefined
                  }
                />
                <Metric
                  label="Net Spending"
                  minor={totals.spendingMinor}
                  hidden={hidden}
                  bar={
                    scale > 0
                      ? { ratio: totals.spendingMinor / scale, tone: 'spend' }
                      : undefined
                  }
                />
              </View>
            </Panel>

            {dueAlerts.length > 0 && (
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={`${dueHeadline}. ${dueDetail}`}
                onPress={() =>
                  router.navigate({
                    pathname: '/planning',
                    params: { section: 'subscriptions' },
                  })
                }
                style={({ pressed }) => [
                  home.alertCard,
                  {
                    backgroundColor: hasOverdue
                      ? dark
                        ? '#3B1E22'
                        : '#FDECEE'
                      : dark
                        ? '#3A2E1A'
                        : '#FEF3E2',
                    opacity: pressed ? 0.72 : 1,
                  },
                ]}
              >
                <View
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  style={[
                    home.alertIcon,
                    {
                      backgroundColor: hasOverdue
                        ? color.spend + '22'
                        : color.warning + '22',
                    },
                  ]}
                >
                  <SymbolView
                    name={hasOverdue ? 'exclamationmark.circle' : 'bell.badge'}
                    size={17}
                    weight="semibold"
                    tintColor={hasOverdue ? color.spend : color.warning}
                  />
                </View>
                <View style={home.itemText}>
                  <Text
                    style={[
                      home.alertTitle,
                      { color: hasOverdue ? color.spend : color.warning },
                    ]}
                  >
                    {dueHeadline}
                  </Text>
                  <Text style={[home.caption, { color: color.muted }]}>
                    {dueDetail}
                  </Text>
                </View>
                <SymbolView
                  name="chevron.right"
                  size={13}
                  weight="semibold"
                  tintColor={hasOverdue ? color.spend : color.warning}
                />
              </Pressable>
            )}

            <View
              style={[
                home.shortcuts,
                stackedShortcuts && home.shortcutsStacked,
              ]}
            >
              <Shortcut
                title="Subscriptions"
                subtitle={
                  overdue
                    ? `${overdue} overdue`
                    : dueSoon
                      ? `${dueSoon} due soon`
                      : 'Renewals'
                }
                icon="↻"
                tint={overdue ? color.warning : dark ? color.ink : color.accent}
                href={{
                  pathname: '/planning',
                  params: { section: 'subscriptions' },
                }}
              />
              <Shortcut
                title="Investments"
                subtitle={
                  workbook
                    ? hidden
                      ? '฿••••••'
                      : `฿${compactNumber.format(Number(workbook.value) / 100)}`
                    : 'Holdings'
                }
                icon="↗"
                tint={color.positive}
                href={{
                  pathname: '/planning',
                  params: { section: 'investments' },
                }}
              />
            </View>

            <View>
              <SectionHeader
                title="Recent Activity"
                action="See All"
                href="/activity"
              />
              <Panel style={home.list}>
                {recent.length ? (
                  recent.map((entry, index) => {
                    const linked = entry.postings.flatMap(({ accountId }) => {
                      const account = names.get(accountId);
                      return account ? [account] : [];
                    });
                    const categories = linked.filter(
                      ({ kind }) => kind === 'income' || kind === 'expense',
                    );
                    const wallets = linked.filter(
                      ({ kind }) => kind === 'asset' || kind === 'liability',
                    );
                    const label = transactionLabels[entry.kind];
                    const outgoing = entry.kind === 'expense';
                    const incoming =
                      entry.kind === 'income' || entry.kind === 'refund';
                    const subtitle = [
                      categories.length === 1
                        ? categories[0]?.name
                        : categories.length > 1
                          ? 'Split expense'
                          : label,
                      wallets.map(({ name }) => name).join(' → '),
                    ]
                      .filter(Boolean)
                      .join(' · ');
                    return (
                      <HomeItem
                        key={entry.id}
                        title={entry.merchant || entry.note || label}
                        subtitle={subtitle}
                        minor={
                          outgoing ? -entry.amount_minor : entry.amount_minor
                        }
                        hidden={hidden}
                        separated={index > 0}
                        href={{
                          pathname: '/transaction/[id]',
                          params: { id: entry.id },
                        }}
                        mark={outgoing ? '↗' : incoming ? '↙' : '↔'}
                        tone={
                          outgoing ? 'spend' : incoming ? 'positive' : undefined
                        }
                        showPlus={incoming}
                      />
                    );
                  })
                ) : (
                  <View style={home.empty}>
                    <Notice>Your transactions will appear here.</Notice>
                  </View>
                )}
              </Panel>
            </View>

            <View>
              <SectionHeader
                title="Accounts"
                action="Manage"
                href="/accounts"
              />
              <Panel style={home.list}>
                {preview.length ? (
                  preview.map((account, index) => {
                    const balance =
                      snapshot.summary.balances.get(account.id) ?? 0;
                    const amount =
                      account.kind === 'liability' ? -balance : balance;
                    return (
                      <HomeItem
                        key={account.id}
                        title={account.name}
                        subtitle={accountLabel(account)}
                        minor={amount}
                        hidden={hidden}
                        separated={index > 0}
                        href={{
                          pathname: '/account/[id]',
                          params: { id: account.id },
                        }}
                        tone={amount < 0 ? 'spend' : undefined}
                      />
                    );
                  })
                ) : (
                  <View style={home.empty}>
                    <Notice>No active accounts.</Notice>
                  </View>
                )}
              </Panel>
            </View>
          </>
        )}
      </Screen>
    </>
  );
}

const home = StyleSheet.create({
  screen: { gap: 15, paddingTop: 12 },
  card: { borderRadius: 22, padding: 16, gap: 12 },
  balance: { gap: 3 },
  money: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 14,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  largeMoney: { fontSize: 34, letterSpacing: -1.6 },
  caption: { fontSize: 13, flexShrink: 1 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 11 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metric: { flexBasis: 120, flexGrow: 1, minWidth: 0, gap: 5 },
  metricLabel: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  track: { height: 6, borderRadius: 4 },
  shortcuts: { flexDirection: 'row', gap: 8 },
  shortcutsStacked: { flexDirection: 'column' },
  shortcut: {
    flex: 1,
    minHeight: 80,
    paddingHorizontal: 11,
    paddingVertical: 10,
    borderRadius: 20,
    borderCurve: 'continuous',
    gap: 3,
  },
  shortcutTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 2,
  },
  shortcutIcon: { fontSize: 18, fontWeight: '700' },
  badge: {
    overflow: 'hidden',
    borderRadius: 12,
    paddingHorizontal: 5,
    minWidth: 18,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '600',
  },
  shortcutTitle: { fontSize: 12, fontWeight: '500' },
  sectionHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 8,
  },
  sectionTitle: { fontSize: 16, fontWeight: '600' },
  sectionAction: {
    minHeight: 44,
    minWidth: 44,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  list: { padding: 0, gap: 0, borderRadius: 22 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 15,
    paddingVertical: 10,
    minHeight: 56,
  },
  itemMark: {
    width: 34,
    height: 34,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemContent: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemContentStacked: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 4,
  },
  itemText: { flex: 1, minWidth: 0, gap: 2 },
  itemTitle: { fontSize: 15, fontWeight: '500' },
  empty: { padding: 16 },
  welcome: { marginTop: 12, gap: 14 },
  alertCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 22,
    borderCurve: 'continuous',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  alertIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertTitle: { fontSize: 14, fontWeight: '600' },
});
