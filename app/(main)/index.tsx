import { useState, type ReactElement } from 'react';
import { Text, View } from 'react-native';
import {
  filterActivity,
  monthLabel,
  monthSummary,
  reportingMonth,
  walletAccounts,
} from '../../src/services/ledger-views';
import { bangkokDate } from '../../src/domain/reporting-date';
import {
  Action,
  ActivityRow,
  Heading,
  LedgerStatus,
  Money,
  Notice,
  Panel,
  Row,
  Screen,
  SettingsAction,
  styles,
  usePalette,
} from '../../src/ui/spendy';
import { useLedger } from '../../src/ui/use-ledger';

export default function HomeScreen(): ReactElement {
  const state = useLedger();
  const color = usePalette();
  const [hidden, setHidden] = useState(false);
  const snapshot = state.error ? undefined : state.snapshot;
  const accounts = snapshot ? walletAccounts(snapshot) : [];
  const recent = snapshot ? filterActivity(snapshot).slice(0, 4) : [];
  const now = new Date();
  const month = reportingMonth(now);
  const totals = snapshot && monthSummary(snapshot, month);
  return (
    <Screen tab>
      <View style={[styles.actions, { justifyContent: 'space-between' }]}>
        <Heading page>Spendy</Heading>
        <SettingsAction />
      </View>
      <LedgerStatus state={state} />
      {snapshot && totals && (
        <>
          <Panel style={{ backgroundColor: color.hero, padding: 22, gap: 8 }}>
            <Text
              style={{
                color: color.heroMuted,
                fontSize: 16,
                fontWeight: '600',
              }}
            >
              Net worth
            </Text>
            <Money
              minor={snapshot.summary.netWorthMinor}
              hidden={hidden}
              large
              inverse
            />
            <Text style={{ color: color.heroMuted, fontSize: 14 }}>
              As of {bangkokDate(now)} · Bangkok
            </Text>
          </Panel>
          <View style={styles.actions}>
            <Action
              label={
                accounts.length ? '+ Quick Add' : 'Create your first account'
              }
              href={{
                pathname: '/quick-add',
                params: { mode: accounts.length ? 'expense' : 'account' },
              }}
              primary
            />
            <Action
              label={hidden ? 'Show balances' : 'Hide balances'}
              onPress={() => setHidden((value) => !value)}
            />
          </View>
          <View style={styles.section}>
            <Heading>{monthLabel(month)}</Heading>
            <Panel style={{ gap: 0 }}>
              <Row title="Income" minor={totals.incomeMinor} hidden={hidden} />
              <Row
                title="Net spending"
                minor={totals.spendingMinor}
                hidden={hidden}
                separated
              />
            </Panel>
          </View>
          <View style={styles.section}>
            <Heading>Planning</Heading>
            <Panel style={{ gap: 0 }}>
              <Row
                title="Subscriptions"
                subtitle="Renewals and monthly cost"
                href={{
                  pathname: '/planning',
                  params: { section: 'subscriptions' },
                }}
              />
              <Row
                title="Investments"
                subtitle="Holdings and trades"
                separated
                href={{
                  pathname: '/planning',
                  params: { section: 'investments' },
                }}
              />
              <Row
                title="Review inbox"
                subtitle="Notification captures"
                separated
                href="/review"
              />
            </Panel>
          </View>
          <View style={styles.section}>
            <Heading>Accounts</Heading>
            <Panel style={{ gap: 0 }}>
              {accounts.length === 0 && (
                <Notice>
                  Create an account to start recording transactions.
                </Notice>
              )}
              {accounts
                .filter(({ archived_at }) => !archived_at)
                .slice(0, 3)
                .map((account, index) => (
                  <Row
                    key={account.id}
                    title={account.name}
                    minor={snapshot.summary.balances.get(account.id) ?? 0}
                    hidden={hidden}
                    separated={index > 0}
                    href={{
                      pathname: '/account/[id]',
                      params: { id: account.id },
                    }}
                  />
                ))}
              <Row
                title="All accounts"
                separated={accounts.length > 0}
                href="/accounts"
              />
            </Panel>
          </View>
          <View style={styles.section}>
            <Heading>Recent activity</Heading>
            <Panel style={{ gap: 0 }}>
              {recent.length === 0 && (
                <Notice>New transactions will appear here.</Notice>
              )}
              {recent.map((entry, index) => (
                <ActivityRow
                  key={entry.id}
                  entry={entry}
                  hidden={hidden}
                  separated={index > 0}
                />
              ))}
              <Row
                title="All activity"
                separated={recent.length > 0}
                href="/activity"
              />
            </Panel>
          </View>
        </>
      )}
    </Screen>
  );
}
