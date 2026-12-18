import type { ReactElement } from 'react';
import { View } from 'react-native';
import { walletAccounts, accountLabel } from '../../src/services/ledger-views';
import {
  Action,
  Heading,
  LedgerStatus,
  Notice,
  Panel,
  Row,
  Screen,
  styles,
} from '../../src/ui/spendy';
import { useLedger } from '../../src/ui/use-ledger';

export default function AccountsScreen(): ReactElement {
  const state = useLedger();
  const snapshot = state.error ? undefined : state.snapshot;
  const accounts = snapshot ? walletAccounts(snapshot) : [];
  const sections = [
    {
      title: 'Assets',
      items: accounts.filter(
        (account) => !account.archived_at && account.kind === 'asset',
      ),
    },
    {
      title: 'Credit cards',
      items: accounts.filter(
        (account) => !account.archived_at && account.kind === 'liability',
      ),
    },
    {
      title: 'Archived',
      items: accounts.filter((account) => account.archived_at),
    },
  ];
  return (
    <Screen tab>
      <View style={[styles.actions, { justifyContent: 'space-between' }]}>
        <Heading page>Accounts</Heading>
        {snapshot && (
          <Action
            label="Add account"
            href={{ pathname: '/quick-add', params: { mode: 'account' } }}
            primary
          />
        )}
      </View>
      <LedgerStatus state={state} />
      {snapshot && !accounts.length && (
        <Panel>
          <Notice>Add a cash, bank, or card account to begin.</Notice>
        </Panel>
      )}
      {sections
        .filter(({ items }) => items.length)
        .map(({ title, items }) => (
          <View key={title} style={styles.section}>
            <Heading>{title}</Heading>
            <Panel style={{ gap: 0 }}>
              {items.map((account, index) => (
                <Row
                  key={account.id}
                  title={account.name}
                  subtitle={accountLabel(account)}
                  minor={snapshot?.summary.balances.get(account.id) ?? 0}
                  separated={index > 0}
                  href={{
                    pathname: '/account/[id]',
                    params: { id: account.id },
                  }}
                />
              ))}
            </Panel>
          </View>
        ))}
    </Screen>
  );
}
