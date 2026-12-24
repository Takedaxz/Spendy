import { Stack } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import {
  useEffect,
  useRef,
  useState,
  type ComponentRef,
  type ReactElement,
} from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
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
import { activityBadge } from '../../../src/ui/activity-badge';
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

const stackPaletteLight = ['#EF4444', '#3B5BDB', '#C26B22', '#6D3EB8'];
const stackPaletteDark = ['#F87171', '#8CA3FF', '#F6AD6E', '#C4A0F8'];

function stackColorForCategory(
  name: string,
  dark: boolean,
  fallbackIndex: number,
): string {
  const palette = dark ? stackPaletteDark : stackPaletteLight;
  if (/health|wellness|medical|gym|pharmacy/i.test(name)) {
    return dark ? '#34D399' : '#10B981';
  }
  const badge = activityBadge('expense', name, name, dark);
  if (badge.symbol === 'creditcard') {
    return palette[fallbackIndex % palette.length] ?? '#64748B';
  }
  return badge.tint;
}

const coreCategoryPattern =
  /food|dining|restaurant|coffee|cafe|grocery|groceries|convenience|snack|meal|drink|beverage|delivery|7-eleven|transport|bts|mrt|grab|taxi|train|bus|fuel|gas|parking|อาหาร|ข้าว|กาแฟ|ขนม|เดินทาง|รถ|น้ำมัน|ที่จอด/i;

function DailySpendChart({
  month,
  buckets,
  series,
  selectedDay,
  onSelectDay,
  coreOnly,
  onToggleCore,
  excludedTotal,
  excludedNames,
  initialFocusDay,
}: {
  month: string;
  buckets: readonly DailyBucket[];
  series: readonly DailySeries[];
  selectedDay: number | null;
  onSelectDay: (day: number | null) => void;
  coreOnly: boolean;
  onToggleCore: (next: boolean) => void;
  excludedTotal: number;
  excludedNames: readonly string[];
  initialFocusDay: number | null;
}): ReactElement {
  const color = usePalette();
  const dark = useColorScheme() === 'dark';
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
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
  const chartHeight = 128;
  const colWidth = 24;
  const colGap = 4;
  const stepWidth = colWidth + colGap;
  const smaValues = buckets.map((_, index) => {
    let sum = 0;
    let count = 0;
    for (let i = index; i >= 0 && count < 7; i -= 1) {
      const value = buckets[i]?.total ?? 0;
      if (value > 0) {
        sum += value;
        count += 1;
      }
    }
    return count > 0 ? sum / count : 0;
  });

  useEffect(() => {
    if (initialFocusDay === null) {
      scrollRef.current?.scrollTo({ x: 0, animated: false });
      return;
    }
    const targetX = Math.max(0, (initialFocusDay - 8) * stepWidth);
    const frame = requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ x: targetX, animated: false });
    });
    return () => cancelAnimationFrame(frame);
  }, [month, initialFocusDay, stepWidth]);
  const avgBottom =
    max > 0
      ? Math.min(chartHeight - 2, Math.round((avg / max) * (chartHeight - 4)))
      : 0;
  const effectiveSelectedDay =
    selectedDay !== null && selectedDay >= 1 && selectedDay <= buckets.length
      ? selectedDay
      : null;
  const selectedBucket =
    effectiveSelectedDay !== null
      ? (buckets[effectiveSelectedDay - 1] ?? null)
      : null;
  const monthShort = shortMonth.format(new Date(month + '-01T00:00:00Z'));

  function stepDay(delta: number): void {
    if (buckets.length === 0) return;
    if (effectiveSelectedDay === null) {
      onSelectDay(peakDay > 0 ? peakDay : 1);
      return;
    }
    const next = Math.max(
      1,
      Math.min(buckets.length, effectiveSelectedDay + delta),
    );
    onSelectDay(next);
  }

  return (
    <Panel style={styles.card}>
      <View style={styles.cardHeader}>
        <Text
          accessibilityRole="header"
          style={[styles.sectionTitle, { color: color.ink }]}
        >
          {coreOnly ? 'Core Daily Spend' : 'Daily Spend'}
        </Text>
        <View
          style={[
            styles.modeToggle,
            { backgroundColor: dark ? '#2C2C2E' : '#F2F2F7' },
          ]}
        >
          {(
            [
              { label: 'All', value: false },
              { label: 'Core', value: true },
            ] as const
          ).map((option) => {
            const active = coreOnly === option.value;
            return (
              <Pressable
                key={option.label}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => onToggleCore(option.value)}
                style={[
                  styles.modePill,
                  active && { backgroundColor: color.ink },
                ]}
              >
                <Text
                  style={[
                    styles.modeLabel,
                    { color: active ? color.panel : color.muted },
                  ]}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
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
          <View style={styles.legendItem}>
            <View
              accessible={false}
              style={[
                styles.smaLegendDot,
                { backgroundColor: color.ink, borderColor: color.panel },
              ]}
            />
            <Text style={[styles.caption, { color: color.muted }]}>7d SMA</Text>
          </View>
        </View>
      )}

      {max === 0 ? (
        <Notice>No daily spending recorded in this view.</Notice>
      ) : (
        <ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.dailyScroll}
        >
          <View style={styles.dailyInner}>
            <View
              pointerEvents="none"
              style={[
                styles.avgLine,
                {
                  bottom: 24 + avgBottom,
                  borderTopColor: dark ? '#9CA3AF88' : '#646D7B66',
                },
              ]}
            />
            {buckets.map((bucket, index) => {
              const day = index + 1;
              const isSelected = effectiveSelectedDay === day;
              const hasSelection = effectiveSelectedDay !== null;
              const positive = Math.max(0, bucket.total);
              const totalHeight =
                positive > 0
                  ? Math.max(
                      6,
                      Math.round((positive / max) * (chartHeight - 4)),
                    )
                  : 3;
              const smaValue = smaValues[index] ?? 0;
              const smaBottom = Math.min(
                chartHeight - 4,
                Math.max(0, Math.round((smaValue / max) * (chartHeight - 4))),
              );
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
                  accessibilityLabel={`${monthShort} ${day}, ${formatSatang(positive)}, 7-day average ${formatSatang(Math.round(smaValue))}`}
                  onPress={() => onSelectDay(isSelected ? null : day)}
                  style={styles.dailyCol}
                >
                  <View style={[styles.dailyBarArea, { height: chartHeight }]}>
                    {positive === 0 || segments.length === 0 || segSum <= 0 ? (
                      <View
                        style={[
                          styles.dailyBarWide,
                          { height: 3, backgroundColor: color.line },
                        ]}
                      />
                    ) : (
                      <View
                        style={[
                          styles.stackBarWide,
                          {
                            height: totalHeight,
                            opacity: hasSelection && !isSelected ? 0.32 : 1,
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
                    {smaValue > 0 && (
                      <View
                        pointerEvents="none"
                        style={[
                          styles.smaDot,
                          {
                            bottom: smaBottom - 3,
                            backgroundColor: color.ink,
                            borderColor: color.panel,
                            opacity: hasSelection && !isSelected ? 0.45 : 1,
                          },
                        ]}
                      />
                    )}
                  </View>
                  <View
                    style={[
                      styles.dayLabelWrap,
                      isSelected && { backgroundColor: color.ink },
                    ]}
                  >
                    <Text
                      style={[
                        styles.axisLabel,
                        {
                          color: isSelected ? color.panel : color.muted,
                          fontWeight: isSelected ? '700' : '400',
                        },
                      ]}
                    >
                      {day}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
            {buckets.slice(0, -1).map((_, index) => {
              const y1 = Math.min(
                chartHeight - 4,
                Math.max(
                  0,
                  Math.round(
                    ((smaValues[index] ?? 0) / max) * (chartHeight - 4),
                  ),
                ),
              );
              const y2 = Math.min(
                chartHeight - 4,
                Math.max(
                  0,
                  Math.round(
                    ((smaValues[index + 1] ?? 0) / max) * (chartHeight - 4),
                  ),
                ),
              );
              if (y1 === 0 && y2 === 0) return null;
              const dx = stepWidth;
              const dy = y1 - y2;
              const length = Math.hypot(dx, dy);
              const angle = Math.atan2(dy, dx);
              const midX = colWidth / 2 + index * stepWidth + dx / 2;
              const midBottom = 24 + (y1 + y2) / 2;
              return (
                <View
                  key={`sma-seg-${index}`}
                  pointerEvents="none"
                  style={[
                    styles.smaSegment,
                    {
                      width: length,
                      left: midX - length / 2,
                      bottom: midBottom - 1,
                      backgroundColor: color.ink,
                      opacity: 0.72,
                      transform: [{ rotate: `${angle}rad` }],
                    },
                  ]}
                />
              );
            })}
          </View>
        </ScrollView>
      )}

      {max > 0 && (
        <View style={[styles.stepperRow, { borderTopColor: color.line }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Previous day"
            onPress={() => stepDay(-1)}
            style={({ pressed }) => [
              styles.stepBtn,
              {
                backgroundColor: dark ? '#2C2C2E' : '#F2F2F7',
                opacity: pressed ? 0.6 : 1,
              },
            ]}
          >
            <SymbolView
              name="chevron.left"
              size={13}
              weight="semibold"
              tintColor={color.ink}
            />
          </Pressable>
          <View style={styles.stepCenter}>
            <Text style={[styles.stepTitle, { color: color.ink }]}>
              {effectiveSelectedDay !== null
                ? `${monthShort} ${effectiveSelectedDay}`
                : 'Swipe & tap a day'}
            </Text>
            {selectedBucket && (
              <InsightMoney minor={Math.max(0, selectedBucket.total)} />
            )}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next day"
            onPress={() => stepDay(1)}
            style={({ pressed }) => [
              styles.stepBtn,
              {
                backgroundColor: dark ? '#2C2C2E' : '#F2F2F7',
                opacity: pressed ? 0.6 : 1,
              },
            ]}
          >
            <SymbolView
              name="chevron.right"
              size={13}
              weight="semibold"
              tintColor={color.ink}
            />
          </Pressable>
        </View>
      )}

      {selectedBucket &&
        effectiveSelectedDay !== null &&
        selectedBucket.total > 0 && (
          <View style={styles.dayBreakdown}>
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
  const [offset, setOffset] = useState(0);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [coreOnly, setCoreOnly] = useState(true);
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
  const coreBuckets: DailyBucket[] = Array.from({ length: totalDays }, () => ({
    total: 0,
    bySeries: new Map<string, number>(),
  }));
  const dailySeries: DailySeries[] = [];
  const coreSeries: DailySeries[] = [];
  let excludedTotal = 0;
  const excludedNameSet = new Set<string>();
  const merchantTotals = new Map<
    string,
    { label: string; amount: number; count: number }
  >();
  const walletTotals = new Map<string, { name: string; amount: number }>();
  let weekdaySpend = 0;
  let weekendSpend = 0;
  const weekdayDays = new Set<number>();
  const weekendDays = new Set<number>();
  let expenseCount = 0;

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
        color: stackColorForCategory(account.name, dark, index),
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

    const coreRootCategories = rootExpenseCategories.filter(({ account }) =>
      coreCategoryPattern.test(account.name),
    );
    const coreTopCategories = coreRootCategories.slice(0, palette.length);
    const coreTopIds = new Set(
      coreTopCategories.map(({ account }) => account.id),
    );
    coreTopCategories.forEach(({ account }, index) => {
      coreSeries.push({
        id: account.id,
        label: account.name,
        color: stackColorForCategory(account.name, dark, index),
      });
    });
    const coreHasOther = coreRootCategories.length > palette.length;
    if (coreHasOther) {
      coreSeries.push({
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
      const dow = new Date(entry.local_date + 'T00:00:00Z').getUTCDay();
      const isWeekend = dow === 0 || dow === 6;
      if (entry.kind === 'expense') expenseCount += 1;
      let entryExpenseDelta = 0;

      for (const posting of entry.postings) {
        const account = accountMap.get(posting.accountId);
        if (!account) continue;
        if (account.kind === 'expense') {
          const delta = posting.signedMinor;
          entryExpenseDelta += delta;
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

          const rootAccount = accountMap.get(rootId) ?? account;
          const isCore =
            coreCategoryPattern.test(rootAccount.name) ||
            coreCategoryPattern.test(account.name);
          if (!isCore) {
            if (delta > 0) {
              excludedTotal += delta;
              excludedNameSet.add(rootAccount.name);
            }
          } else {
            const cBucket = coreBuckets[dayNumber - 1];
            if (cBucket) {
              cBucket.total += delta;
              const cSeriesId = coreTopIds.has(rootId)
                ? rootId
                : coreHasOther
                  ? '__other__'
                  : rootId;
              if (cSeriesId) {
                cBucket.bySeries.set(
                  cSeriesId,
                  (cBucket.bySeries.get(cSeriesId) ?? 0) + delta,
                );
              }
            }
          }
        } else if (account.kind === 'asset' || account.kind === 'liability') {
          const outflow = -posting.signedMinor;
          if (outflow !== 0) {
            const existing = walletTotals.get(account.id);
            walletTotals.set(account.id, {
              name: account.name,
              amount: (existing?.amount ?? 0) + outflow,
            });
          }
        }
      }

      if (entryExpenseDelta !== 0) {
        if (isWeekend) {
          weekendSpend += entryExpenseDelta;
          if (entryExpenseDelta > 0) weekendDays.add(dayNumber);
        } else {
          weekdaySpend += entryExpenseDelta;
          if (entryExpenseDelta > 0) weekdayDays.add(dayNumber);
        }
        const rawMerchant = entry.merchant.trim();
        if (rawMerchant) {
          const key = rawMerchant.toLocaleLowerCase();
          const current = merchantTotals.get(key);
          merchantTotals.set(key, {
            label: current?.label ?? rawMerchant,
            amount: (current?.amount ?? 0) + entryExpenseDelta,
            count: (current?.count ?? 0) + (entry.kind === 'expense' ? 1 : 0),
          });
        }
      }
    }
  }

  const topMerchants = Array.from(merchantTotals.values())
    .filter((item) => item.amount > 0)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);
  const topMerchantMax = Math.max(
    1,
    ...topMerchants.map((item) => item.amount),
  );
  const byWallet = Array.from(walletTotals.values())
    .filter((item) => item.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  const walletMax = Math.max(1, ...byWallet.map((item) => item.amount));
  const weekdayAvg =
    weekdayDays.size > 0 ? Math.round(weekdaySpend / weekdayDays.size) : 0;
  const weekendAvg =
    weekendDays.size > 0 ? Math.round(weekendSpend / weekendDays.size) : 0;
  const patternMax = Math.max(1, weekdayAvg, weekendAvg);
  const elapsedDays =
    offset === 0 ? Math.max(1, Math.min(totalDays, now.getDate())) : totalDays;
  const projectedSpend =
    offset === 0 && totals && totals.spendingMinor > 0
      ? Math.round((totals.spendingMinor / elapsedDays) * totalDays)
      : null;
  const avgPerTx =
    totals && expenseCount > 0 && totals.spendingMinor > 0
      ? Math.round(totals.spendingMinor / expenseCount)
      : null;
  const momPercent =
    totals && previous && previous.spendingMinor > 0
      ? Math.round(
          ((totals.spendingMinor - previous.spendingMinor) /
            previous.spendingMinor) *
            100,
        )
      : null;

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

      <Screen backgroundColor={color.canvas} contentStyle={styles.screen}>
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
                <View style={styles.momRow}>
                  <Text style={[styles.caption, { color: color.muted }]}>
                    {spendingChange === 0n
                      ? `Unchanged from ${monthLabel(previousMonth)}`
                      : `${formatSatang(
                          spendingChange < 0n
                            ? -spendingChange
                            : spendingChange,
                        )} ${spendingChange > 0n ? 'higher' : 'lower'} than ${monthLabel(previousMonth)}`}
                  </Text>
                  {momPercent !== null && momPercent !== 0 && (
                    <View
                      style={[
                        styles.momPill,
                        {
                          backgroundColor:
                            momPercent > 0
                              ? dark
                                ? '#3B1E22'
                                : '#FDECEE'
                              : dark
                                ? '#1A332A'
                                : '#E8F6F0',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.momText,
                          {
                            color:
                              momPercent > 0 ? color.spend : color.positive,
                          },
                        ]}
                      >
                        {momPercent > 0
                          ? `↑ ${momPercent}%`
                          : `↓ ${-momPercent}%`}
                      </Text>
                    </View>
                  )}
                </View>
              )}

              {(projectedSpend !== null || avgPerTx !== null) && (
                <View style={[styles.statsRow, { borderTopColor: color.line }]}>
                  {projectedSpend !== null && (
                    <View style={styles.statCell}>
                      <Text style={[styles.caption, { color: color.muted }]}>
                        Projected month-end
                      </Text>
                      <InsightMoney minor={projectedSpend} />
                    </View>
                  )}
                  {avgPerTx !== null && (
                    <View style={styles.statCell}>
                      <Text style={[styles.caption, { color: color.muted }]}>
                        Avg / transaction ({expenseCount})
                      </Text>
                      <InsightMoney minor={avgPerTx} />
                    </View>
                  )}
                </View>
              )}
            </Panel>

            <DailySpendChart
              month={month}
              buckets={coreOnly ? coreBuckets : dailyBuckets}
              series={coreOnly ? coreSeries : dailySeries}
              selectedDay={selectedDay}
              onSelectDay={setSelectedDay}
              coreOnly={coreOnly}
              onToggleCore={setCoreOnly}
              excludedTotal={excludedTotal}
              excludedNames={Array.from(excludedNameSet)}
              initialFocusDay={offset === 0 ? now.getDate() : null}
            />

            {(weekdayAvg > 0 || weekendAvg > 0) && (
              <Panel style={styles.card}>
                <View style={styles.cardHeader}>
                  <Text
                    accessibilityRole="header"
                    style={[styles.sectionTitle, { color: color.ink }]}
                  >
                    Weekday vs Weekend
                  </Text>
                  <Text style={[styles.caption, { color: color.muted }]}>
                    Avg per active day
                  </Text>
                </View>
                <View style={styles.patternBlock}>
                  <View style={styles.patternRow}>
                    <Text style={[styles.caption, { color: color.ink }]}>
                      Weekdays ({weekdayDays.size}d)
                    </Text>
                    <InsightMoney minor={weekdayAvg} />
                  </View>
                  <View style={[styles.track, { backgroundColor: color.line }]}>
                    <View
                      style={[
                        styles.track,
                        {
                          backgroundColor: dark ? '#60A5FA' : '#3D598E',
                          width: `${(weekdayAvg / patternMax) * 100}%`,
                        },
                      ]}
                    />
                  </View>
                </View>
                <View style={styles.patternBlock}>
                  <View style={styles.patternRow}>
                    <Text style={[styles.caption, { color: color.ink }]}>
                      Weekends ({weekendDays.size}d)
                    </Text>
                    <InsightMoney minor={weekendAvg} />
                  </View>
                  <View style={[styles.track, { backgroundColor: color.line }]}>
                    <View
                      style={[
                        styles.track,
                        {
                          backgroundColor: color.spend,
                          width: `${(weekendAvg / patternMax) * 100}%`,
                        },
                      ]}
                    />
                  </View>
                </View>
                {weekdayAvg > 0 && weekendAvg > 0 && (
                  <Text style={[styles.caption, { color: color.muted }]}>
                    {weekendAvg > weekdayAvg
                      ? `Weekend spending is ${(weekendAvg / weekdayAvg).toFixed(1)}× higher per active day.`
                      : `Weekday spending is ${(weekdayAvg / weekendAvg).toFixed(1)}× higher per active day.`}
                  </Text>
                )}
              </Panel>
            )}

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

            {topMerchants.length > 0 && (
              <View style={styles.section}>
                <Text
                  accessibilityRole="header"
                  style={[styles.sectionTitle, { color: color.ink }]}
                >
                  Top Merchants
                </Text>
                <Panel style={styles.list}>
                  {topMerchants.map((item, index) => (
                    <View
                      key={item.label}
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
                            numberOfLines={1}
                            style={[styles.itemTitle, { color: color.ink }]}
                          >
                            {item.label}
                          </Text>
                          <Text
                            style={[styles.caption, { color: color.muted }]}
                          >
                            {item.count} {item.count === 1 ? 'visit' : 'visits'}
                          </Text>
                        </View>
                        <InsightMoney minor={item.amount} />
                      </View>
                      <View
                        accessible={false}
                        style={[styles.track, { backgroundColor: color.line }]}
                      >
                        <View
                          style={{
                            width: `${(item.amount / topMerchantMax) * 100}%`,
                            height: 6,
                            borderRadius: 4,
                            backgroundColor: dark ? '#F87171' : '#C03C4D',
                          }}
                        />
                      </View>
                    </View>
                  ))}
                </Panel>
              </View>
            )}

            {byWallet.length > 0 && (
              <View style={styles.section}>
                <Text
                  accessibilityRole="header"
                  style={[styles.sectionTitle, { color: color.ink }]}
                >
                  By Account
                </Text>
                <Panel style={styles.list}>
                  {byWallet.map((item, index) => (
                    <View
                      key={item.name}
                      style={[
                        styles.categoryItem,
                        index > 0 && {
                          borderTopWidth: StyleSheet.hairlineWidth,
                          borderTopColor: color.line,
                        },
                      ]}
                    >
                      <View style={styles.categoryTop}>
                        <Text
                          numberOfLines={1}
                          style={[styles.itemTitle, { color: color.ink }]}
                        >
                          {item.name}
                        </Text>
                        <InsightMoney minor={item.amount} />
                      </View>
                      <View
                        accessible={false}
                        style={[styles.track, { backgroundColor: color.line }]}
                      >
                        <View
                          style={{
                            width: `${(item.amount / walletMax) * 100}%`,
                            height: 6,
                            borderRadius: 4,
                            backgroundColor: dark ? '#60A5FA' : '#3D598E',
                          }}
                        />
                      </View>
                    </View>
                  ))}
                </Panel>
              </View>
            )}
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
    flexShrink: 0,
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
  modeToggle: {
    flexDirection: 'row',
    borderRadius: 16,
    padding: 3,
    gap: 2,
  },
  modePill: {
    borderRadius: 13,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  modeLabel: { fontSize: 12, fontWeight: '600' },
  dailyScroll: { paddingVertical: 4, paddingHorizontal: 2 },
  dailyInner: {
    flexDirection: 'row',
    gap: 4,
    position: 'relative',
  },
  avgLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopWidth: 1,
    borderStyle: 'dashed',
  },
  smaDot: {
    position: 'absolute',
    width: 6,
    height: 6,
    borderRadius: 3,
    borderWidth: 1.5,
  },
  smaLegendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
  },
  smaSegment: {
    position: 'absolute',
    height: 2,
    borderRadius: 1,
  },
  dailyCol: {
    width: 24,
    alignItems: 'center',
    gap: 5,
  },
  dailyBarArea: {
    width: 24,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  dailyBarWide: {
    width: 14,
    borderRadius: 4,
  },
  stackBarWide: {
    width: 14,
    borderRadius: 4,
    overflow: 'hidden',
    flexDirection: 'column-reverse',
  },
  dayLabelWrap: {
    minWidth: 22,
    paddingHorizontal: 3,
    paddingVertical: 2,
    borderRadius: 8,
    alignItems: 'center',
  },
  stepperRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  stepBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepCenter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  stepTitle: { fontSize: 14, fontWeight: '600' },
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
  momRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  momPill: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  momText: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 12,
    fontWeight: '600',
  },
  patternBlock: { gap: 5 },
  patternRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
});
