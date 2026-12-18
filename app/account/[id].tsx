import { Stack, useLocalSearchParams } from 'expo-router';
import type { ReactElement } from 'react';
import { Text, View } from 'react-native';
import {
  accountLabel,
  filterActivity,
  walletAccounts,
} from '../../src/services/ledger-views';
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
  styles,
  usePalette,
} from '../../src/ui/spendy';
import { useLedger } from '../../src/ui/use-ledger';

export default function AccountScreen(): ReactElement {
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useLedger();
  const color = usePalette();
  const snapshot = state.error ? undefined : state.snapshot;
  const account =
    snapshot && walletAccounts(snapshot).find((item) => item.id === id);
  const activity =
    snapshot && account
      ? filterActivity(snapshot, { accountId: account.id }).slice(0, 5)
      : [];
  return (
    <Screen>
      <Stack.Screen options={{ title: account?.name ?? 'Account' }} />
      <LedgerStatus state={state} />
      {snapshot && !account && (
        <Panel>
          <Notice>This account is unavailable.</Notice>
          <Action label="All accounts" href="/accounts" />
        </Panel>
      )}
      {snapshot && account && (
        <>
          <Panel style={{ backgroundColor: color.hero, padding: 22 }}>
            <Text style={{ color: color.heroMuted, fontSize: 16 }}>
              {account.kind === 'liability' ? 'Outstanding balance' : 'Balance'}
            </Text>
            <Money
              minor={snapshot.summary.balances.get(account.id) ?? 0}
              large
              inverse
            />
            <Text style={{ color: color.heroMuted, fontSize: 14 }}>
              {accountLabel(account)} · Opened {account.opening_date}
              {account.archived_at ? ' · Archived' : ''}
            </Text>
          </Panel>
          <View style={styles.actions}>
            {!account.archived_at && (
              <>
                <Action
                  label="+ Add transaction"
                  href={{
                    pathname: '/quick-add',
                    params: { mode: 'expense', accountId: account.id },
                  }}
                  primary
                />
                <Action
                  label="Reconcile"
                  href={{
                    pathname: '/quick-add',
                    params: { mode: 'reconcile', accountId: account.id },
                  }}
                />
              </>
            )}
            <Action
              label="Manage account"
              href={{
                pathname: '/quick-add',
                params: { mode: 'manage', accountId: account.id },
              }}
            />
          </View>
          <View style={styles.section}>
            <Heading>Recent activity</Heading>
            <Panel style={{ gap: 0 }}>
              {!activity.length && (
                <Notice>No transactions for this account yet.</Notice>
              )}
              {activity.map((entry, index) => (
                <ActivityRow
                  key={entry.id}
                  entry={entry}
                  separated={index > 0}
                />
              ))}
              <Row
                title="Account history"
                href={{
                  pathname: '/activity',
                  params: { accountId: account.id },
                }}
                separated={activity.length > 0}
              />
            </Panel>
          </View>
        </>
      )}
    </Screen>
  );
}
