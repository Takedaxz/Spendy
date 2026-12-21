import { Link, Stack, useRouter } from 'expo-router';
import { useState, type ReactElement } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import { formatSatang } from '../../../src/domain/money';
import {
  walletAccounts,
  accountLabel,
} from '../../../src/services/ledger-views';
import {
  LedgerStatus,
  Money,
  Notice,
  Panel,
  Row,
  Screen,
  usePalette,
} from '../../../src/ui/spendy';
import { useLedger } from '../../../src/ui/use-ledger';

export default function AccountsScreen(): ReactElement {
  const router = useRouter();
  const state = useLedger();
  const color = usePalette();
  const dark = useColorScheme() === 'dark';
  const [showArchived, setShowArchived] = useState(true);
  const [hidden, setHidden] = useState(false);
  const snapshot = state.error ? undefined : state.snapshot;
  const accounts = snapshot
    ? walletAccounts(snapshot).map((account) => {
        const balance = snapshot.summary.balances.get(account.id) ?? 0;
        return {
          ...account,
          signedBalance: account.kind === 'liability' ? -balance : balance,
        };
      })
    : [];
  const sections = [
    {
      title: 'Active assets',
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
  const inset = dark ? color.panel : '#F3F3F5';

  return (
    <>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={hidden ? 'eye.slash' : 'eye'}
          accessibilityLabel={hidden ? 'Show amounts' : 'Hide amounts'}
          hidden={!snapshot}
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
        backgroundColor={dark ? color.canvas : color.panel}
        contentStyle={styles.screen}
      >
        <LedgerStatus state={state} />
        {snapshot && (
          <Panel style={{ ...styles.summary, backgroundColor: inset }}>
            <View style={styles.netWorth}>
              <Text style={[styles.caption, { color: color.muted }]}>
                Net worth
              </Text>
              <Text
                accessibilityLabel={hidden ? 'Amount hidden' : undefined}
                style={[styles.netAmount, { color: color.ink }]}
              >
                {hidden
                  ? '฿••••••'
                  : formatSatang(snapshot.summary.netWorthMinor)}
              </Text>
            </View>
            <Link
              href={{ pathname: '/quick-add', params: { mode: 'account' } }}
              asChild
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Add account"
                style={({ pressed }) => [
                  styles.add,
                  { backgroundColor: color.ink, opacity: pressed ? 0.68 : 1 },
                ]}
              >
                <Text style={[styles.addLabel, { color: color.panel }]}>
                  + Add account
                </Text>
              </Pressable>
            </Link>
          </Panel>
        )}
        {snapshot && !accounts.length && (
          <Notice>Add a cash, bank, or card account to begin.</Notice>
        )}
        {sections
          .filter(({ items }) => items.length > 0)
          .map(({ title, items }) => {
            const archived = title === 'Archived';
            const total = items.reduce(
              (sum, account) => sum + BigInt(account.signedBalance),
              0n,
            );
            return (
              <View key={title} style={styles.section}>
                {archived ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: showArchived }}
                    onPress={() => setShowArchived((value) => !value)}
                    style={({ pressed }) => [
                      styles.archiveHeading,
                      { opacity: pressed ? 0.65 : 1 },
                    ]}
                  >
                    <Text style={[styles.title, { color: color.muted }]}>
                      {title} ({items.length})
                    </Text>
                    <Text accessible={false} style={{ color: color.muted }}>
                      {showArchived ? '⌃' : '⌄'}
                    </Text>
                  </Pressable>
                ) : (
                  <View style={styles.sectionHeading}>
                    <Text
                      accessibilityRole="header"
                      style={[styles.title, { color: color.ink }]}
                    >
                      {title}
                    </Text>
                    <Money
                      minor={total}
                      hidden={hidden}
                      tone={total < 0n ? 'spend' : 'positive'}
                    />
                  </View>
                )}
                {(!archived || showArchived) && (
                  <Panel style={{ ...styles.list, backgroundColor: inset }}>
                    {items.map((account, index) => (
                      <Row
                        key={account.id}
                        title={account.name}
                        subtitle={
                          archived
                            ? accountLabel(account) + ' · Archived'
                            : accountLabel(account)
                        }
                        tone={
                          !archived && account.signedBalance < 0
                            ? 'spend'
                            : undefined
                        }
                        minor={account.signedBalance}
                        hidden={hidden}
                        separated={index > 0}
                        href={{
                          pathname: '/account/[id]',
                          params: { id: account.id },
                        }}
                      />
                    ))}
                  </Panel>
                )}
              </View>
            );
          })}
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { gap: 17, paddingTop: 12 },
  summary: {
    borderRadius: 24,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  netWorth: { flexGrow: 1, flexShrink: 1, flexBasis: 170, gap: 3 },
  caption: { fontSize: 14 },
  netAmount: {
    fontSize: 29,
    fontVariant: ['tabular-nums'],
    fontWeight: '600',
    letterSpacing: -0.7,
  },
  add: {
    borderRadius: 24,
    borderCurve: 'continuous',
    minHeight: 44,
    paddingHorizontal: 15,
    paddingVertical: 10,
    justifyContent: 'center',
  },
  addLabel: { fontSize: 14, fontWeight: '600' },
  section: { gap: 8 },
  sectionHeading: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: { fontSize: 16, fontWeight: '600' },
  archiveHeading: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  list: { borderRadius: 23, paddingHorizontal: 14, paddingVertical: 0, gap: 0 },
});
