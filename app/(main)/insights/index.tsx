import { Stack } from 'expo-router';
import { useState, type ReactElement } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { formatSatang } from '../../../src/domain/money';
import {
  monthLabel,
  monthSummary,
  reportingMonth,
  sixMonthTrend,
} from '../../../src/services/ledger-views';
import {
  Action,
  Heading,
  LedgerStatus,
  Money,
  Notice,
  Panel,
  Row,
  Screen,
  styles,
  usePalette,
} from '../../../src/ui/spendy';
import { useLedger } from '../../../src/ui/use-ledger';

const shortMonth = new Intl.DateTimeFormat('en', {
  month: 'short',
  timeZone: 'UTC',
});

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
    { key: 'spendingMinor', label: 'Net spending', color: color.spend },
  ] as const;
  return (
    <Panel>
      <Heading>Six-month trend</Heading>
      {aboveZero === 0 && belowZero === 0 ? (
        <Notice>No income or net spending in this period.</Notice>
      ) : (
        <>
          {!useTextRows && (
            <View style={dashboard.legend}>
              {series.map((item) => (
                <View key={item.key} style={dashboard.legendItem}>
                  <View
                    accessible={false}
                    style={[dashboard.dot, { backgroundColor: item.color }]}
                  />
                  <Text style={{ color: color.muted }}>{item.label}</Text>
                </View>
              ))}
            </View>
          )}
          <View style={useTextRows ? styles.section : dashboard.months}>
            {months.map((point) => (
              <Pressable
                key={point.month}
                accessibilityRole="button"
                accessibilityState={{ selected: selected === point.offset }}
                accessibilityLabel={`${monthLabel(point.month)}, income ${formatSatang(point.incomeMinor)}, net spending ${formatSatang(point.spendingMinor)}`}
                onPress={() => onSelect(point.offset)}
                style={({ pressed }) => [
                  useTextRows ? dashboard.textMonth : dashboard.month,
                  {
                    backgroundColor:
                      selected === point.offset
                        ? color.accent + '18'
                        : 'transparent',
                    opacity: pressed ? 0.62 : 1,
                  },
                ]}
              >
                {useTextRows ? (
                  <>
                    <Text style={{ color: color.ink, fontWeight: '600' }}>
                      {monthLabel(point.month)}
                    </Text>
                    <Notice>{`Income ${formatSatang(point.incomeMinor)} · Net spending ${formatSatang(point.spendingMinor)}`}</Notice>
                  </>
                ) : (
                  <>
                    <View accessible={false} style={dashboard.series}>
                      {series.map((item) => {
                        const value = point[item.key];
                        return (
                          <View key={item.key} style={dashboard.column}>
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
                                  borderRadius: 3,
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
                                  borderRadius: 3,
                                }}
                              />
                            </View>
                          </View>
                        );
                      })}
                    </View>
                    <Text
                      style={{
                        color:
                          selected === point.offset
                            ? color.accent
                            : color.muted,
                        fontSize: 13,
                      }}
                    >
                      {shortMonth.format(
                        new Date(point.month + '-01T00:00:00Z'),
                      )}
                    </Text>
                  </>
                )}
              </Pressable>
            ))}
          </View>
        </>
      )}
    </Panel>
  );
}

export default function InsightsScreen(): ReactElement {
  const [offset, setOffset] = useState(0);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const color = usePalette();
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
              onPress={() => setOffset(option)}
            >
              {monthLabel(reportingMonth(now, option))}
            </Stack.Toolbar.MenuAction>
          ))}
          {canBrowseOlder && (
            <Stack.Toolbar.MenuAction
              onPress={() => setOffset(endingOffset - 6)}
            >
              Earlier months
            </Stack.Toolbar.MenuAction>
          )}
          {endingOffset < 0 && (
            <Stack.Toolbar.MenuAction
              onPress={() => setOffset(endingOffset + 6)}
            >
              More recent months
            </Stack.Toolbar.MenuAction>
          )}
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
      <Screen>
        <LedgerStatus state={state} />
        {snapshot && totals && (
          <>
            <Panel>
              <Heading>{monthLabel(month)}</Heading>
              <View style={[styles.actions, { gap: 16 }]}>
                <View style={{ flexGrow: 1, flexBasis: 132, gap: 4 }}>
                  <Notice>Income</Notice>
                  <Money minor={totals.incomeMinor} tone="positive" />
                </View>
                <View style={{ flexGrow: 1, flexBasis: 132, gap: 4 }}>
                  <Notice>Net spending</Notice>
                  <Money minor={totals.spendingMinor} tone="spend" />
                </View>
              </View>
              <Row
                title="Income minus spending"
                minor={
                  BigInt(totals.incomeMinor) - BigInt(totals.spendingMinor)
                }
                separated
              />
              {spendingChange !== undefined && (
                <Notice>
                  {spendingChange === 0n
                    ? `Net spending unchanged from ${monthLabel(previousMonth)}.`
                    : `Net spending ${formatSatang(
                        spendingChange < 0n ? -spendingChange : spendingChange,
                      )} ${spendingChange > 0n ? 'higher' : 'lower'} than ${monthLabel(previousMonth)}.`}
                </Notice>
              )}
            </Panel>
            <SpendingTrend
              months={months}
              selected={offset}
              onSelect={setOffset}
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
                  <Heading>
                    {kind === 'expense'
                      ? 'Spending by category'
                      : 'Income by category'}
                  </Heading>
                  <Panel>
                    {!groups.length && (
                      <Notice>
                        {kind === 'expense'
                          ? 'No spending in this month.'
                          : 'No income in this month.'}
                      </Notice>
                    )}
                    {groups.map(({ account, amount, children }) => (
                      <View key={account.id}>
                        <Row title={account.name} minor={amount} />
                        <View
                          accessible={false}
                          accessibilityElementsHidden
                          style={{
                            height: 6,
                            borderRadius: 3,
                            backgroundColor: color.line,
                          }}
                        >
                          <View
                            style={{
                              width: (Math.abs(amount) / max) * 100 + '%',
                              height: 6,
                              borderRadius: 3,
                              backgroundColor:
                                kind === 'expense'
                                  ? color.spend
                                  : color.positive,
                            }}
                          />
                        </View>
                        {kind === 'expense' &&
                          totals.spendingMinor > 0 &&
                          amount > 0 &&
                          amount <= totals.spendingMinor && (
                            <Notice>
                              {Math.round(
                                (amount / totals.spendingMinor) * 100,
                              )}
                              % of net spending
                            </Notice>
                          )}
                        {children.length > 0 && (
                          <Action
                            label={
                              expanded.has(account.id)
                                ? `Hide ${account.name} subcategories`
                                : `Show ${account.name} subcategories`
                            }
                            onPress={() =>
                              setExpanded((current) => {
                                const next = new Set(current);
                                if (next.has(account.id))
                                  next.delete(account.id);
                                else next.add(account.id);
                                return next;
                              })
                            }
                          />
                        )}
                        {children.length > 0 && expanded.has(account.id) && (
                          <View style={{ paddingLeft: 12 }}>
                            <Text
                              style={{
                                color: color.muted,
                                fontSize: 13,
                                marginTop: 8,
                              }}
                            >
                              Included subcategories
                            </Text>
                            {children.map(({ id, name }) => (
                              <Row
                                key={id}
                                title={name}
                                minor={totals.categoryTotals.get(id) ?? 0}
                              />
                            ))}
                          </View>
                        )}
                      </View>
                    ))}
                  </Panel>
                </View>
              );
            })}
            <Action
              label="View month’s activity"
              href={{ pathname: '/activity', params: { month } }}
            />
          </>
        )}
      </Screen>
    </>
  );
}

const dashboard = StyleSheet.create({
  legend: { flexDirection: 'row', gap: 14, flexWrap: 'wrap' },
  legendItem: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  months: { flexDirection: 'row', gap: 2 },
  month: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 10,
    gap: 5,
  },
  textMonth: { padding: 10, minHeight: 44, borderRadius: 10, gap: 3 },
  series: { flexDirection: 'row', gap: 3 },
  column: { width: 10 },
});
