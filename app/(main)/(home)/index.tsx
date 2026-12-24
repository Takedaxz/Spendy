import { Stack, useFocusEffect, useRouter, type Href } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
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
  nextRenewal,
  reviewedExpenses,
  subscriptionSummary,
} from '../../../src/domain/tracking';
import { loadZeroConfirmations } from '../../../src/services/zero-sub-confirmations';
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
import { accountBadge } from '../../../src/ui/account-icon';
import { activityBadge } from '../../../src/ui/activity-badge';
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

const todaySubtitleFmt = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'short',
  day: 'numeric',
  timeZone: 'Asia/Bangkok',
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
  value,
  href,
  symbol,
  iconBg,
  iconTint,
}: {
  title: string;
  value: string;
  href: Href;
  symbol: SFSymbol;
  iconBg: string;
  iconTint: string;
}): ReactElement {
  const color = usePalette();
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.navigate(href)}
      accessibilityLabel={`${title}, ${value}`}
      style={({ pressed }) => [
        home.shortcut,
        { backgroundColor: color.panel, opacity: pressed ? 0.65 : 1 },
      ]}
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[home.shortcutBadge, { backgroundColor: iconBg }]}
      >
        <SymbolView
          name={symbol}
          size={17}
          weight="semibold"
          tintColor={iconTint}
        />
      </View>
      <View style={home.shortcutText}>
        <Text numberOfLines={1} style={[home.caption, { color: color.muted }]}>
          {title}
        </Text>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[home.shortcutValue, { color: color.ink }]}
        >
          {value}
        </Text>
      </View>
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
  symbol,
  badgeBg,
  badgeTint,
  tone,
  showPlus,
}: {
  title: string;
  subtitle: string;
  minor: number;
  hidden: boolean;
  href: Href;
  separated: boolean;
  symbol?: SFSymbol;
  badgeBg?: string;
  badgeTint?: string;
  tone?: Tone | undefined;
  showPlus?: boolean;
}): ReactElement {
  const color = usePalette();
  const router = useRouter();
  const { fontScale } = useWindowDimensions();
  const fallbackTint = tone ? color[tone] : color.accent;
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
      {symbol && (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            home.itemMark,
            { backgroundColor: badgeBg ?? fallbackTint + '22' },
          ]}
        >
          <SymbolView
            name={symbol}
            size={16}
            weight="medium"
            tintColor={badgeTint ?? fallbackTint}
          />
        </View>
      )}
      <View
        style={[home.itemContent, fontScale > 1.3 && home.itemContentStacked]}
      >
        <View style={home.itemText}>
          <Text
            numberOfLines={1}
            style={[home.itemTitle, { color: color.ink }]}
          >
            {title}
          </Text>
          <Text
            numberOfLines={1}
            style={[home.caption, { color: color.muted }]}
          >
            {subtitle}
          </Text>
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
  const [zeroConfirmations, setZeroConfirmations] = useState<
    Record<string, readonly string[]>
  >({});
  useEffect(() => {
    let active = true;
    void loadTracking().then(
      (data) => {
        cachedTracking = data;
        if (active) setTracking(data);
      },
      () => undefined,
    );
    void loadZeroConfirmations().then(
      (data) => {
        if (active) setZeroConfirmations(data);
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
      void loadZeroConfirmations().then(
        (data) => {
          if (focused) setZeroConfirmations(data);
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
      const base = subscriptionSummary(item, expenses, today);
      let { days, next } = base;
      const confirmedDates = zeroConfirmations[item.id];
      if (confirmedDates && confirmedDates.length > 0 && next) {
        const latest = [...confirmedDates].sort().at(-1)!;
        if (latest >= next) {
          next = nextRenewal(latest, item.cycle);
          days = Math.round(
            (new Date(`${next}T00:00:00Z`).getTime() -
              new Date(`${today}T00:00:00Z`).getTime()) /
              86_400_000,
          );
        }
      }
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
  const totalFlow =
    Number(assets) + Number(-liabilities > 0n ? -liabilities : 0n);
  const assetRatio =
    totalFlow > 0 ? Math.max(0, Number(assets)) / totalFlow : 1;
  const debtRatio =
    totalFlow > 0
      ? Math.max(0, Number(-liabilities > 0n ? -liabilities : 0n)) / totalFlow
      : 0;
  const netMonthMinor = totals
    ? BigInt(totals.incomeMinor) - BigInt(totals.spendingMinor)
    : 0n;
  const upcomingCount = dueSoon + overdue;

  return (
    <>
      <Stack.Screen options={{ title: 'Home' }} />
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
      <Screen backgroundColor={color.canvas} contentStyle={home.screen}>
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
            <Text style={[home.dateLine, { color: color.muted }]}>
              {todaySubtitleFmt.format(now)}
            </Text>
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
              <View style={home.metrics}>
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
              {!hidden && (
                <View
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  style={[
                    home.ratioTrack,
                    { backgroundColor: dark ? '#2C2C2E' : '#F2F2F7' },
                  ]}
                >
                  {assetRatio > 0 && (
                    <View
                      style={[
                        home.ratioFill,
                        { flex: assetRatio, backgroundColor: color.positive },
                      ]}
                    />
                  )}
                  {debtRatio > 0 && (
                    <View
                      style={[
                        home.ratioFill,
                        { flex: debtRatio, backgroundColor: color.spend },
                      ]}
                    />
                  )}
                </View>
              )}
            </Panel>

            <Panel style={home.card}>
              <View style={home.sectionHeader}>
                <Text
                  accessibilityRole="header"
                  style={[home.sectionTitle, { color: color.ink }]}
                >
                  {monthLabel(month)}
                </Text>
                {!hidden && (
                  <View
                    style={[
                      home.netPill,
                      {
                        backgroundColor:
                          netMonthMinor >= 0n
                            ? dark
                              ? '#193126'
                              : '#E6F5EE'
                            : dark
                              ? '#3A1F28'
                              : '#FDECEE',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        home.netPillText,
                        {
                          color:
                            netMonthMinor >= 0n ? color.positive : color.spend,
                        },
                      ]}
                    >
                      {netMonthMinor >= 0n ? '+' : ''}
                      {formatSatang(netMonthMinor)} net
                    </Text>
                  </View>
                )}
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
                        ? '#3A2F16'
                        : '#FEF3D1',
                    borderColor: hasOverdue
                      ? dark
                        ? '#6B2B33'
                        : '#F5C2C9'
                      : dark
                        ? '#5A4519'
                        : '#F4DF9B',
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
                        : color.warning + '28',
                    },
                  ]}
                >
                  <SymbolView
                    name={hasOverdue ? 'exclamationmark.circle' : 'bell.badge'}
                    size={17}
                    weight="semibold"
                    tintColor={
                      hasOverdue ? color.spend : dark ? '#FBBF24' : '#925E12'
                    }
                  />
                </View>
                <View style={home.itemText}>
                  <Text
                    style={[
                      home.alertTitle,
                      {
                        color: hasOverdue
                          ? color.spend
                          : dark
                            ? '#FDE68A'
                            : '#3B2809',
                      },
                    ]}
                  >
                    {dueHeadline}
                  </Text>
                  <Text
                    style={[
                      home.caption,
                      { color: dark ? color.muted : '#6B5229' },
                    ]}
                  >
                    {dueDetail}
                  </Text>
                </View>
                <SymbolView
                  name="chevron.right"
                  size={13}
                  weight="semibold"
                  tintColor={
                    hasOverdue ? color.spend : dark ? '#FBBF24' : '#925E12'
                  }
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
                title="Investments"
                value={
                  workbook
                    ? hidden
                      ? '฿••••••'
                      : `฿${compactNumber.format(Number(workbook.value) / 100)}`
                    : 'Holdings'
                }
                symbol="chart.line.uptrend.xyaxis"
                iconBg={dark ? '#193126' : '#E6F5EE'}
                iconTint={dark ? '#4ADE80' : '#007D55'}
                href={{
                  pathname: '/planning',
                  params: { section: 'investments' },
                }}
              />
              <Shortcut
                title="Monthly Bills"
                value={
                  upcomingCount > 0 ? `${upcomingCount} upcoming` : 'All clear'
                }
                symbol="calendar.badge.clock"
                iconBg={dark ? '#1F2A44' : '#E8EEFB'}
                iconTint={dark ? '#8FB0F0' : '#3D598E'}
                href={{
                  pathname: '/planning',
                  params: { section: 'subscriptions' },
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
                    const badge = activityBadge(
                      entry.kind,
                      categories.map(({ name }) => name).join(' '),
                      entry.merchant || entry.note || '',
                      dark,
                    );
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
                        symbol={badge.symbol}
                        badgeBg={badge.bg}
                        badgeTint={badge.tint}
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
                    const badge = accountBadge(account.subtype, dark);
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
                        symbol={badge.symbol}
                        badgeBg={badge.bg}
                        badgeTint={badge.tint}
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
  dateLine: {
    fontSize: 13.5,
    fontWeight: '500',
    paddingHorizontal: 4,
    marginBottom: -6,
  },
  screen: { gap: 15, paddingTop: 6 },
  card: { borderRadius: 22, padding: 16, gap: 12 },
  balance: { gap: 3 },
  money: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 14,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  largeMoney: { fontSize: 36, fontWeight: '700', letterSpacing: -1.4 },
  caption: { fontSize: 13, flexShrink: 1 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metric: { flexBasis: 120, flexGrow: 1, minWidth: 0, gap: 5 },
  metricLabel: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  track: { height: 7, borderRadius: 4 },
  ratioTrack: {
    flexDirection: 'row',
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    gap: 3,
    marginTop: 2,
  },
  ratioFill: { height: '100%', borderRadius: 4 },
  netPill: {
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  netPillText: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  shortcuts: { flexDirection: 'row', gap: 10 },
  shortcutsStacked: { flexDirection: 'column' },
  shortcut: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    minHeight: 72,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 20,
    borderCurve: 'continuous',
  },
  shortcutBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  shortcutText: { flex: 1, minWidth: 0, gap: 2 },
  shortcutValue: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 14.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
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
    borderRadius: 20,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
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
