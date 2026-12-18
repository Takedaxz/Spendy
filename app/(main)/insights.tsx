import { useState, type ReactElement } from 'react';
import { Text, View } from 'react-native';
import {
  monthLabel,
  monthSummary,
  reportingMonth,
} from '../../src/services/ledger-views';
import {
  Action,
  Heading,
  LedgerStatus,
  Notice,
  Panel,
  Row,
  Screen,
  styles,
  usePalette,
} from '../../src/ui/spendy';
import { useLedger } from '../../src/ui/use-ledger';

export default function InsightsScreen(): ReactElement {
  const [offset, setOffset] = useState(0);
  const color = usePalette();
  const state = useLedger();
  const snapshot = state.error ? undefined : state.snapshot;
  const now = new Date();
  const month = reportingMonth(now, offset);
  const totals = snapshot && monthSummary(snapshot, month);
  const focusKinds = ['expense', 'income'] as const;
  return (
    <Screen tab>
      <Heading page>Insights</Heading>
      <View style={styles.actions}>
        <Action
          label="Previous"
          onPress={() => setOffset((value) => value - 1)}
        />
        <View style={{ flex: 1, minWidth: 120, alignItems: 'center' }}>
          <Heading>{monthLabel(month)}</Heading>
        </View>
        <Action
          label="Next"
          disabled={offset === 0}
          onPress={() => setOffset((value) => Math.min(0, value + 1))}
        />
      </View>
      <LedgerStatus state={state} />
      {snapshot && totals && (
        <>
          <Panel style={{ gap: 0 }}>
            <Row title="Income" minor={totals.incomeMinor} />
            <Row title="Net spending" minor={totals.spendingMinor} separated />
          </Panel>
          {focusKinds.map((kind) => {
            const groups = snapshot.accounts
              .filter((account) => account.kind === kind && !account.parent_id)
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
                (left, right) => Math.abs(right.amount) - Math.abs(left.amount),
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
                              kind === 'expense' ? color.spend : color.accent,
                          }}
                        />
                      </View>
                      {children.length > 0 && (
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
            label="View this month’s activity"
            href={{ pathname: '/activity', params: { month } }}
          />
        </>
      )}
    </Screen>
  );
}
