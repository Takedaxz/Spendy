import { Stack, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState, type ReactElement } from 'react';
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
import {
  filterActivity,
  monthLabel,
  monthSummary,
  reportingMonth,
  sixMonthTrend,
} from '../../../src/services/ledger-views';
import {
  LedgerStatus,
  Notice,
  Panel,
  Screen,
  usePalette,
} from '../../../src/ui/spendy';
import { useLedger } from '../../../src/ui/use-ledger';

type Tone = 'positive' | 'spend';

const shortMonth = new Intl.DateTimeFormat('en', {
  month: 'short',
  timeZone: 'UTC',
});

function InsightMoney({
  minor,
  large = false,
  tone,
  showPlus = false,
}: {
  minor: number | bigint;
  large?: boolean;
  tone?: Tone | undefined;
  showPlus?: boolean;
}): ReactElement {
  const color = usePalette();
  return (
    <Text
      style={[
        styles.money,
        large && styles.largeMoney,
        { color: tone ? color[tone] : color.ink },
      ]}
    >
      {(showPlus && minor > 0 ? '+' : '') + formatSatang(minor)}
    </Text>
  );
}

function daysInMonth(month: string): number {
  const [yearText, monthText] = month.split('-');
  const year = Number(yearText);
  const index = Number(monthText);
  return new Date(Date.UTC(year, index, 0)).getUTCDate();
}

type DailySeries = {
  id: string;
  label: string;
  color: string;
};

type DailyBucket = {
  total: number;
  bySeries: Map<string, number>;
};

const stackPaletteLight = ['#C03C4D', '#3D598E', '#B45309', '#0F766E'];
const stackPaletteDark = ['#F87171', '#60A5FA', '#FBBF24', '#2DD4BF'];

function DailySpendChart({
  month,
  buckets,
  series,
  selectedDay,
  onSelectDay,
}: {
  month: string;
  buckets: readonly DailyBucket[];
  series: readonly DailySeries[];
  selectedDay: number | null;
  onSelectDay: (day: number | null) => void;
}): ReactElement {
  const color = usePalette();
  const max = Math.max(0, ...buckets.map((bucket) => bucket.total));
  const total = buckets.reduce(
    (sum, bucket) => sum + Math.max(0, bucket.total),
    0,
  );
  const activeDays = buckets.filter((bucket) => bucket.total > 0).length;
  const divisor = activeDays > 0 ? buckets.length : 1;
  const avg = Math.round(total / divisor);
  let peakDay = -1;
  let peakAmount = 0;
  buckets.forEach((bucket, index) => {
    if (bucket.total > peakAmount) {
      peakAmount = bucket.total;
      peakDay = index + 1;
    }
  });
  const chartHeight = 104;
  const selectedIndex =
    selectedDay !== null && selectedDay >= 1 && selectedDay <= buckets.length
      ? selectedDay - 1
      : -1;
  const selectedBucket =
    selectedIndex >= 0 ? (buckets[selectedIndex] ?? null) : null;
  const monthShort = shortMonth.format(new Date(month + '-01T00:00:00Z'));

  return (
    <Panel style={styles.card}>
      <View style={styles.cardHeader}>
        <Text
          accessibilityRole="header"
          style={[styles.sectionTitle, { color: color.ink }]}
        >
          Daily Spend
        </Text>
        <Text style={[styles.caption, { color: color.muted }]}>
          {selectedBucket !== null && selectedDay !== null
            ? `${monthShort} ${selectedDay}: ${formatSatang(Math.max(0, selectedBucket.total))}`
            : 'Tap a bar to inspect'}
        </Text>
      </View>

      {series.length > 0 && max > 0 && (
        <View style={styles.legend}>
          {series.map((item) => (
            <View key={item.id} style={styles.legendItem}>
              <View
                accessible={false}
                style={[styles.dot, { backgroundColor: item.color }]}
              />
              <Text style={[styles.caption, { color: color.muted }]}>
                {item.label}
              </Text>
            </View>
          ))}
        </View>
      )}

      {max === 0 ? (
        <Notice>No daily spending recorded in this month.</Notice>
      ) : (
        <>
          <View style={[styles.dailyBars, { height: chartHeight }]}>
            {buckets.map((bucket, index) => {
              const day = index + 1;
              const isSelected = selectedDay === day;
              const hasSelection = selectedDay !== null;
              const positive = Math.max(0, bucket.total);
              const totalHeight =
                positive > 0
                  ? Math.max(
                      4,
                      Math.round((positive / max) * (chartHeight - 4)),
                    )
                  : 2;
              const segments = series
                .map((item) => ({
                  item,
                  amount: Math.max(0, bucket.bySeries.get(item.id) ?? 0),
                }))
                .filter((segment) => segment.amount > 0);
              const segSum = segments.reduce(
                (sum, segment) => sum + segment.amount,
                0,
              );
              return (
                <Pressable
                  key={day}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={`${monthShort} ${day}, ${formatSatang(positive)}`}
                  onPress={() => onSelectDay(isSelected ? null : day)}
                  style={styles.dailyBarTouch}
                >
                  {positive === 0 || segments.length === 0 || segSum <= 0 ? (
                    <View
                      style={[
                        styles.dailyBar,
                        {
                          height: 2,
                          backgroundColor: color.line,
                        },
                      ]}
                    />
                  ) : (
                    <View
                      style={[
                        styles.stackBar,
                        {
                          height: totalHeight,
                          opacity: hasSelection && !isSelected ? 0.35 : 1,
                        },
                      ]}
                    >
                      {segments.map(({ item, amount }) => (
                        <View
                          key={item.id}
                          style={{
                            flex: amount,
                            backgroundColor: item.color,
                            width: '100%',
                          }}
                        />
                      ))}
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
          <View style={styles.dailyAxis}>
            <Text style={[styles.axisLabel, { color: color.muted }]}>1</Text>
            <Text style={[styles.axisLabel, { color: color.muted }]}>
              {Math.ceil(buckets.length / 2)}
            </Text>
            <Text style={[styles.axisLabel, { color: color.muted }]}>
              {buckets.length}
            </Text>
          </View>
        </>
      )}

      {selectedBucket && selectedDay !== null && selectedBucket.total > 0 && (
        <View style={[styles.dayBreakdown, { borderTopColor: color.line }]}>
          {series
            .map((item) => ({
              item,
              amount: Math.max(0, selectedBucket.bySeries.get(item.id) ?? 0),
            }))
            .filter(({ amount }) => amount > 0)
            .sort((a, b) => b.amount - a.amount)
            .map(({ item, amount }) => (
              <View key={item.id} style={styles.dayBreakdownRow}>
                <View style={styles.legendItem}>
                  <View
                    accessible={false}
                    style={[styles.dot, { backgroundColor: item.color }]}
                  />
                  <Text style={[styles.caption, { color: color.ink }]}>
                    {item.label}
                  </Text>
                </View>
                <InsightMoney minor={amount} />
              </View>
            ))}
        </View>
      )}

      <View style={[styles.statsRow, { borderTopColor: color.line }]}>
        <View style={styles.statCell}>
          <Text style={[styles.caption, { color: color.muted }]}>
            Avg / day
          </Text>
          <InsightMoney minor={avg} />
        </View>
        <View style={styles.statCell}>
          <Text style={[styles.caption, { color: color.muted }]}>
            {peakDay > 0 ? `Peak (${monthShort} ${peakDay})` : 'Peak day'}
          </Text>
          <InsightMoney
            minor={peakAmount}
            tone={peakAmount > 0 ? 'spend' : undefined}
          />
        </View>
        <View style={styles.statCell}>
          <Text style={[styles.caption, { color: color.muted }]}>
            Spend days
          </Text>
          <Text style={[styles.money, { color: color.ink }]}>
            {activeDays}/{buckets.length}
          </Text>
        </View>
      </View>
    </Panel>
  );
}

function SpendingTrend({
  months,
  selected,
  onSelect,
}: {
  months: ReturnType<typeof sixMonthTrend>;
  selected: number;
  onSelect: (offset: number) => void;
}): ReactElement {
  const color = usePalette();
  const { fontScale, width } = useWindowDimensions();
  const values = months.flatMap(({ incomeMinor, spendingMinor }) => [
    incomeMinor,
    spendingMinor,
  ]);
  const aboveZero = Math.max(0, ...values);
  const belowZero = Math.max(0, ...values.map((value) => -value));
  const scale = 92 / (aboveZero + belowZero || 1);
  const useTextRows = width < 350 || fontScale > 1.35;
  const series = [
    { key: 'incomeMinor', label: 'Income', color: color.positive },
    { key: 'spendingMinor', label: 'Spending', color: color.spend },
  ] as const;
  return (
    <Panel style={styles.card}>
      <View style={styles.cardHeader}>
        <Text
          accessibilityRole="header"
          style={[styles.sectionTitle, { color: color.ink }]}
        >
          Six-Month Trend
        </Text>
        {!useTextRows && (
          <View style={styles.legend}>
            {series.map((item) => (
              <View key={item.key} style={styles.legendItem}>
                <View
                  accessible={false}
                  style={[styles.dot, { backgroundColor: item.color }]}
                />
                <Text style={[styles.caption, { color: color.muted }]}>
                  {item.label}
                </Text>
              </View>
            ))}
          </View>
        )}
      </View>
      {aboveZero === 0 && belowZero === 0 ? (
        <Notice>No income or net spending in this period.</Notice>
      ) : (
        <View style={useTextRows ? styles.textList : styles.months}>
          {months.map((point) => {
            const active = selected === point.offset;
            return (
              <Pressable
                key={point.month}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${monthLabel(point.month)}, income ${formatSatang(point.incomeMinor)}, net spending ${formatSatang(point.spendingMinor)}`}
                onPress={() => onSelect(point.offset)}
                style={({ pressed }) => [
                  useTextRows ? styles.textMonth : styles.month,
                  {
                    backgroundColor: active ? color.ink + '0E' : 'transparent',
                    opacity: pressed ? 0.62 : 1,
                  },
                ]}
              >
                {useTextRows ? (
                  <>
                    <Text style={{ color: color.ink, fontWeight: '600' }}>
                      {monthLabel(point.month)}
                    </Text>
                    <Text style={[styles.caption, { color: color.muted }]}>
                      {`Income ${formatSatang(point.incomeMinor)} · Spending ${formatSatang(point.spendingMinor)}`}
                    </Text>
                  </>
                ) : (
                  <>
                    <View accessible={false} style={styles.series}>
                      {series.map((item) => {
                        const value = point[item.key];
                        return (
                          <View key={item.key} style={styles.column}>
                            <View
                              style={{
                                height: aboveZero * scale,
                                justifyContent: 'flex-end',
                              }}
                            >
                              <View
                                style={{
                                  height: Math.max(0, value) * scale,
                                  backgroundColor: item.color,
                                  borderRadius: 4,
                                }}
                              />
                            </View>
                            <View
                              style={{
                                height: StyleSheet.hairlineWidth,
                                backgroundColor: color.line,
                              }}
                            />
                            <View style={{ height: belowZero * scale }}>
                              <View
                                style={{
                                  height: Math.max(0, -value) * scale,
                                  backgroundColor: item.color,
                                  borderRadius: 4,
                                }}
                              />
                            </View>
                          </View>
                        );
                      })}
                    </View>
                    <Text
                      style={{
                        color: active ? color.ink : color.muted,
                        fontSize: 12,
                        fontWeight: active ? '600' : '400',
                      }}
                    >
                      {shortMonth.format(
                        new Date(point.month + '-01T00:00:00Z'),
                      )}
                    </Text>
                  </>
                )}
              </Pressable>
            );
          })}
        </View>
      )}
    </Panel>
  );
}

export default function InsightsScreen(): ReactElement {
  const router = useRouter();
  const [offset, setOffset] = useState(0);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const color = usePalette();
  const dark = useColorScheme() === 'dark';
  const state = useLedger();
  const snapshot = state.error ? undefined : state.snapshot;
  const now = new Date();
  const month = reportingMonth(now, offset);
  const totals = snapshot && monthSummary(snapshot, month);
  const endingOffset = Math.ceil(offset / 6) * 6;
  const months = snapshot ? sixMonthTrend(snapshot, now, endingOffset) : [];
  const monthOptions = Array.from(
    { length: 6 },
    (_, index) => endingOffset - index,
  );
  const firstVisibleMonth = reportingMonth(now, endingOffset - 5);
  const oldestDay = snapshot?.entries.at(-1)?.local_date;
  const canBrowseOlder = Boolean(
    oldestDay && oldestDay.slice(0, 7) < firstVisibleMonth,
  );
  const previousMonth = reportingMonth(now, offset - 1);
  const previous = snapshot && monthSummary(snapshot, previousMonth);
  const spendingChange =
    totals && previous
      ? BigInt(totals.spendingMinor) - BigInt(previous.spendingMinor)
      : undefined;
  const netCashFlow = totals
    ? BigInt(totals.incomeMinor) - BigInt(totals.spendingMinor)
    : 0n;
  const savingsRate =
    totals && totals.incomeMinor > 0
      ? Math.round(
          ((totals.incomeMinor - totals.spendingMinor) / totals.incomeMinor) *
            100,
        )
      : null;
  const barScale =
    totals && totals.incomeMinor >= 0 && totals.spendingMinor >= 0
      ? Math.max(totals.incomeMinor, totals.spendingMinor)
      : 0;

  const totalDays = daysInMonth(month);
  const dailyBuckets: DailyBucket[] = Array.from({ length: totalDays }, () => ({
    total: 0,
    bySeries: new Map<string, number>(),
  }));
  const dailySeries: DailySeries[] = [];
  if (snapshot && totals) {
    const accountMap = new Map(
      snapshot.accounts.map((account) => [account.id, account]),
    );
    const rootExpenseCategories = snapshot.accounts
      .filter((account) => account.kind === 'expense' && !account.parent_id)
      .map((account) => ({
        account,
        amount: totals.categoryTotals.get(account.id) ?? 0,
      }))
      .filter(({ amount }) => amount > 0)
      .sort((a, b) => b.amount - a.amount);

    const palette = dark ? stackPaletteDark : stackPaletteLight;
    const topCategories = rootExpenseCategories.slice(0, palette.length);
    const topIds = new Set(topCategories.map(({ account }) => account.id));
    topCategories.forEach(({ account }, index) => {
      dailySeries.push({
        id: account.id,
        label: account.name,
        color: palette[index] ?? color.spend,
      });
    });
    const hasOther = rootExpenseCategories.length > palette.length;
    if (hasOther) {
      dailySeries.push({
        id: '__other__',
        label: 'Other',
        color: dark ? '#636366' : '#8E8E93',
      });
    }

    const monthEntries = filterActivity(snapshot, { month });
    for (const entry of monthEntries) {
      if (entry.kind !== 'expense' && entry.kind !== 'refund') continue;
      const dayNumber = Number(entry.local_date.slice(8, 10));
      if (dayNumber < 1 || dayNumber > totalDays) continue;
      const bucket = dailyBuckets[dayNumber - 1];
      if (!bucket) continue;
      for (const posting of entry.postings) {
        const account = accountMap.get(posting.accountId);
        if (!account || account.kind !== 'expense') continue;
        const delta = posting.signedMinor;
        bucket.total += delta;
        const rootId =
          account.parent_id && accountMap.has(account.parent_id)
            ? account.parent_id
            : account.id;
        const seriesId = topIds.has(rootId)
          ? rootId
          : hasOther
            ? '__other__'
            : rootId;
        if (seriesId) {
          bucket.bySeries.set(
            seriesId,
            (bucket.bySeries.get(seriesId) ?? 0) + delta,
          );
        }
      }
    }
  }

  function selectMonth(next: number): void {
    setOffset(next);
    setSelectedDay(null);
  }

  const focusKinds = ['expense', 'income'] as const;

  return (
    <>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Menu
          icon="calendar"
          title="Reporting month"
          accessibilityLabel={`Choose reporting month. ${monthLabel(month)} selected`}
        >
          {monthOptions.map((option) => (
            <Stack.Toolbar.MenuAction
              key={option}
              isOn={option === offset}
              onPress={() => selectMonth(option)}
            >
              {monthLabel(reportingMonth(now, option))}
            </Stack.Toolbar.MenuAction>
          ))}
          {canBrowseOlder && (
            <Stack.Toolbar.MenuAction
              onPress={() => selectMonth(endingOffset - 6)}
            >
              Earlier months
            </Stack.Toolbar.MenuAction>
          )}
          {endingOffset < 0 && (
            <Stack.Toolbar.MenuAction
              onPress={() => selectMonth(endingOffset + 6)}
            >
              More recent months
            </Stack.Toolbar.MenuAction>
          )}
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>

      <Screen
        backgroundColor={dark ? '#141414' : color.canvas}
        contentStyle={styles.screen}
      >
        <LedgerStatus state={state} />
        {snapshot && totals && (
          <>
            <Panel style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={[styles.caption, { color: color.heroMuted }]}>
                  {monthLabel(month)} · Net Cash Flow
                </Text>
                {savingsRate !== null && (
                  <View
                    style={[
                      styles.ratePill,
                      {
                        backgroundColor:
                          savingsRate >= 0
                            ? dark
                              ? '#1A332A'
                              : '#E8F6F0'
                            : dark
                              ? '#3B1E22'
                              : '#FDECEE',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.rateLabel,
                        {
                          color:
                            savingsRate >= 0 ? color.positive : color.spend,
                        },
                      ]}
                    >
                      {savingsRate >= 0
                        ? `Saved ${savingsRate}%`
                        : `${savingsRate}%`}
                    </Text>
                  </View>
                )}
              </View>

              <InsightMoney
                minor={netCashFlow}
                large
                tone={
                  netCashFlow > 0n
                    ? 'positive'
                    : netCashFlow < 0n
                      ? 'spend'
                      : undefined
                }
                showPlus
              />

              <View style={[styles.metrics, { borderTopColor: color.line }]}>
                <View style={styles.metric}>
                  <View style={styles.metricLabel}>
                    <View
                      accessible={false}
                      style={[styles.dot, { backgroundColor: color.positive }]}
                    />
                    <Text style={[styles.caption, { color: color.muted }]}>
                      Income
                    </Text>
                  </View>
                  <InsightMoney minor={totals.incomeMinor} tone="positive" />
                  <View
                    accessible={false}
                    style={[styles.track, { backgroundColor: color.line }]}
                  >
                    <View
                      style={[
                        styles.track,
                        {
                          backgroundColor: color.positive,
                          width: `${barScale > 0 ? (Math.max(0, totals.incomeMinor) / barScale) * 100 : 0}%`,
                        },
                      ]}
                    />
                  </View>
                </View>

                <View style={styles.metric}>
                  <View style={styles.metricLabel}>
                    <View
                      accessible={false}
                      style={[styles.dot, { backgroundColor: color.spend }]}
                    />
                    <Text style={[styles.caption, { color: color.muted }]}>
                      Net Spending
                    </Text>
                  </View>
                  <InsightMoney minor={totals.spendingMinor} tone="spend" />
                  <View
                    accessible={false}
                    style={[styles.track, { backgroundColor: color.line }]}
                  >
                    <View
                      style={[
                        styles.track,
                        {
                          backgroundColor: color.spend,
                          width: `${barScale > 0 ? (Math.max(0, totals.spendingMinor) / barScale) * 100 : 0}%`,
                        },
                      ]}
                    />
                  </View>
                </View>
              </View>

              {spendingChange !== undefined && (
                <Text style={[styles.caption, { color: color.muted }]}>
                  {spendingChange === 0n
                    ? `Net spending unchanged from ${monthLabel(previousMonth)}.`
                    : `Net spending ${formatSatang(
                        spendingChange < 0n ? -spendingChange : spendingChange,
                      )} ${spendingChange > 0n ? 'higher' : 'lower'} than ${monthLabel(previousMonth)}.`}
                </Text>
              )}
            </Panel>

            <DailySpendChart
              month={month}
              buckets={dailyBuckets}
              series={dailySeries}
              selectedDay={selectedDay}
              onSelectDay={setSelectedDay}
            />

            <SpendingTrend
              months={months}
              selected={offset}
              onSelect={selectMonth}
            />

            {focusKinds.map((kind) => {
              const groups = snapshot.accounts
                .filter(
                  (account) => account.kind === kind && !account.parent_id,
                )
                .map((account) => ({
                  account,
                  amount: totals.categoryTotals.get(account.id) ?? 0,
                  children: snapshot.accounts.filter(
                    ({ parent_id, id }) =>
                      parent_id === account.id && totals.categoryTotals.get(id),
                  ),
                }))
                .filter(({ amount, children }) => amount || children.length)
                .sort(
                  (left, right) =>
                    Math.abs(right.amount) - Math.abs(left.amount),
                );
              const max = Math.max(
                1,
                ...groups.map(({ amount }) => Math.abs(amount)),
              );
              return (
                <View key={kind} style={styles.section}>
                  <Text
                    accessibilityRole="header"
                    style={[styles.sectionTitle, { color: color.ink }]}
                  >
                    {kind === 'expense'
                      ? 'Spending by Category'
                      : 'Income by Category'}
                  </Text>
                  <Panel style={styles.list}>
                    {!groups.length && (
                      <View style={styles.empty}>
                        <Notice>
                          {kind === 'expense'
                            ? 'No spending in this month.'
                            : 'No income in this month.'}
                        </Notice>
                      </View>
                    )}
                    {groups.map(({ account, amount, children }, index) => {
                      const pct =
                        kind === 'expense' &&
                        totals.spendingMinor > 0 &&
                        amount > 0 &&
                        amount <= totals.spendingMinor
                          ? Math.round((amount / totals.spendingMinor) * 100)
                          : null;
                      const isExpanded = expanded.has(account.id);
                      return (
                        <View
                          key={account.id}
                          style={[
                            styles.categoryItem,
                            index > 0 && {
                              borderTopWidth: StyleSheet.hairlineWidth,
                              borderTopColor: color.line,
                            },
                          ]}
                        >
                          <View style={styles.categoryTop}>
                            <View style={styles.categoryLead}>
                              <Text
                                style={[styles.itemTitle, { color: color.ink }]}
                              >
                                {account.name}
                              </Text>
                              {pct !== null && (
                                <Text
                                  style={[
                                    styles.caption,
                                    { color: color.muted },
                                  ]}
                                >
                                  {pct}%
                                </Text>
                              )}
                            </View>
                            <InsightMoney minor={amount} />
                          </View>

                          <View
                            accessible={false}
                            accessibilityElementsHidden
                            style={[
                              styles.track,
                              { backgroundColor: color.line },
                            ]}
                          >
                            <View
                              style={{
                                width: `${(Math.abs(amount) / max) * 100}%`,
                                height: 6,
                                borderRadius: 4,
                                backgroundColor:
                                  kind === 'expense'
                                    ? color.spend
                                    : color.positive,
                              }}
                            />
                          </View>

                          {children.length > 0 && (
                            <Pressable
                              accessibilityRole="button"
                              accessibilityState={{ expanded: isExpanded }}
                              onPress={() =>
                                setExpanded((current) => {
                                  const next = new Set(current);
                                  if (next.has(account.id))
                                    next.delete(account.id);
                                  else next.add(account.id);
                                  return next;
                                })
                              }
                              style={({ pressed }) => [
                                styles.expandRow,
                                { opacity: pressed ? 0.6 : 1 },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.caption,
                                  { color: dark ? color.ink : color.accent },
                                ]}
                              >
                                {isExpanded
                                  ? 'Hide subcategories'
                                  : `${children.length} ${children.length === 1 ? 'subcategory' : 'subcategories'}`}
                              </Text>
                              <SymbolView
                                name={
                                  isExpanded ? 'chevron.up' : 'chevron.down'
                                }
                                size={12}
                                weight="semibold"
                                tintColor={dark ? color.ink : color.accent}
                              />
                            </Pressable>
                          )}

                          {children.length > 0 && isExpanded && (
                            <View style={styles.subList}>
                              {children.map(({ id, name }) => (
                                <View key={id} style={styles.subRow}>
                                  <Text
                                    style={[
                                      styles.caption,
                                      { color: color.muted },
                                    ]}
                                  >
                                    {name}
                                  </Text>
                                  <InsightMoney
                                    minor={totals.categoryTotals.get(id) ?? 0}
                                  />
                                </View>
                              ))}
                            </View>
                          )}
                        </View>
                      );
                    })}
                  </Panel>
                </View>
              );
            })}

            <Pressable
              accessibilityRole="link"
              accessibilityLabel="View month's activity"
              onPress={() =>
                router.navigate({ pathname: '/activity', params: { month } })
              }
              style={({ pressed }) => [
                styles.cta,
                { backgroundColor: color.ink, opacity: pressed ? 0.65 : 1 },
              ]}
            >
              <Text style={[styles.ctaLabel, { color: color.panel }]}>
                View month’s activity
              </Text>
            </Pressable>
          </>
        )}
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { gap: 15, paddingTop: 12 },
  card: { borderRadius: 22, padding: 16, gap: 12 },
  cardHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  section: { gap: 8 },
  sectionTitle: { fontSize: 16, fontWeight: '600' },
  caption: { fontSize: 13, flexShrink: 1 },
  money: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 14,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  largeMoney: { fontSize: 34, letterSpacing: -1.6 },
  ratePill: { borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  rateLabel: { fontSize: 12, fontWeight: '600' },
  metrics: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 11,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  metric: { flexBasis: 120, flexGrow: 1, minWidth: 0, gap: 5 },
  metricLabel: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  track: { height: 6, borderRadius: 4 },
  dailyBars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
    paddingTop: 4,
  },
  dailyBarTouch: {
    flex: 1,
    height: '100%',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  dailyBar: {
    width: '100%',
    borderRadius: 3,
  },
  stackBar: {
    width: '100%',
    borderRadius: 3,
    overflow: 'hidden',
    flexDirection: 'column-reverse',
  },
  dayBreakdown: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    gap: 6,
  },
  dayBreakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  dailyAxis: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: -6,
  },
  axisLabel: { fontSize: 11, fontVariant: ['tabular-nums'] },
  statsRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 11,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  statCell: { flexGrow: 1, flexBasis: 90, gap: 3 },
  legend: { flexDirection: 'row', gap: 12, flexWrap: 'wrap' },
  legendItem: { flexDirection: 'row', gap: 5, alignItems: 'center' },
  months: { flexDirection: 'row', gap: 2 },
  month: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 12,
    gap: 5,
  },
  textList: { gap: 8 },
  textMonth: { padding: 10, minHeight: 44, borderRadius: 12, gap: 3 },
  series: { flexDirection: 'row', gap: 3 },
  column: { width: 10 },
  list: { borderRadius: 22, padding: 0, gap: 0 },
  categoryItem: { paddingHorizontal: 15, paddingVertical: 12, gap: 8 },
  categoryTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  categoryLead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    flex: 1,
  },
  itemTitle: { fontSize: 15, fontWeight: '500', flexShrink: 1 },
  expandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    paddingVertical: 2,
  },
  subList: { paddingLeft: 10, gap: 6 },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  empty: { padding: 16 },
  cta: {
    minHeight: 48,
    borderRadius: 24,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  ctaLabel: { fontSize: 15, fontWeight: '600' },
});
