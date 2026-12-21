import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import type { ReactElement } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useColorScheme,
  useWindowDimensions,
} from 'react-native';
import { formatSatang } from '../../src/domain/money';
import {
  accountLabel,
  filterActivity,
  transactionLabels,
  walletAccounts,
} from '../../src/services/ledger-views';
import {
  Action,
  LedgerStatus,
  Notice,
  Panel,
  Screen,
  usePalette,
} from '../../src/ui/spendy';
import { useLedger } from '../../src/ui/use-ledger';

type Tone = 'positive' | 'spend';

function DetailMoney({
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

export default function AccountScreen(): ReactElement {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const state = useLedger();
  const color = usePalette();
  const dark = useColorScheme() === 'dark';
  const { fontScale } = useWindowDimensions();
  const snapshot = state.error ? undefined : state.snapshot;
  const account =
    snapshot && walletAccounts(snapshot).find((item) => item.id === id);
  const activity =
    snapshot && account
      ? filterActivity(snapshot, { accountId: account.id }).slice(0, 5)
      : [];
  const checks =
    snapshot?.observations.filter((item) => item.account_id === id) ?? [];
  const latestCheck = checks[0];
  const secondaryBg = dark ? '#2C2C2E' : '#F2F2F7';

  return (
    <>
      <Stack.Screen options={{ title: account?.name ?? 'Account' }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          hidden={!account || Boolean(account.archived_at)}
          onPress={() => {
            if (!account) return;
            router.navigate({
              pathname: '/quick-add',
              params: { mode: 'reconcile', accountId: account.id },
            });
          }}
        >
          Reconcile
        </Stack.Toolbar.Button>
      </Stack.Toolbar>

      <Screen
        backgroundColor={dark ? '#141414' : color.canvas}
        contentStyle={styles.screen}
      >
        <LedgerStatus state={state} />
        {snapshot && !account && (
          <Panel style={styles.card}>
            <Notice>This account is unavailable.</Notice>
            <Action label="All accounts" href="/accounts" />
          </Panel>
        )}
        {snapshot && account && (
          <>
            <Panel style={styles.card}>
              <View style={styles.heroTop}>
                <Text style={[styles.caption, { color: color.heroMuted }]}>
                  {account.kind === 'liability'
                    ? 'Outstanding Balance'
                    : 'Current Balance'}
                  {' · '}
                  {accountLabel(account)}
                  {account.archived_at ? ' · Archived' : ''}
                </Text>
                {latestCheck && (
                  <View
                    style={[
                      styles.statusPill,
                      {
                        backgroundColor: latestCheck.adjustment_journal_id
                          ? dark
                            ? '#3A2E1A'
                            : '#FEF3E2'
                          : dark
                            ? '#1A332A'
                            : '#E8F6F0',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusLabel,
                        {
                          color: latestCheck.adjustment_journal_id
                            ? color.warning
                            : color.positive,
                        },
                      ]}
                    >
                      {latestCheck.adjustment_journal_id
                        ? 'Adjusted'
                        : 'Matched'}
                    </Text>
                  </View>
                )}
              </View>

              <DetailMoney
                minor={snapshot.summary.balances.get(account.id) ?? 0}
                large
              />

              <View
                style={[styles.heroActions, { borderTopColor: color.line }]}
              >
                {!account.archived_at && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Add transaction"
                    onPress={() =>
                      router.navigate({
                        pathname: '/quick-add',
                        params: { mode: 'expense', accountId: account.id },
                      })
                    }
                    style={({ pressed }) => [
                      styles.pillButton,
                      {
                        backgroundColor: color.ink,
                        opacity: pressed ? 0.65 : 1,
                      },
                    ]}
                  >
                    <Text style={[styles.pillLabel, { color: color.panel }]}>
                      + Add transaction
                    </Text>
                  </Pressable>
                )}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    account.archived_at ? 'Manage account' : 'Edit account'
                  }
                  onPress={() =>
                    router.navigate({
                      pathname: '/quick-add',
                      params: { mode: 'manage', accountId: account.id },
                    })
                  }
                  style={({ pressed }) => [
                    styles.pillButton,
                    {
                      backgroundColor: secondaryBg,
                      opacity: pressed ? 0.65 : 1,
                    },
                  ]}
                >
                  <SymbolView
                    name="pencil"
                    size={13}
                    weight="semibold"
                    tintColor={color.ink}
                  />
                  <Text style={[styles.pillLabel, { color: color.ink }]}>
                    {account.archived_at ? 'Manage account' : 'Manage'}
                  </Text>
                </Pressable>
              </View>
            </Panel>

            <Panel style={styles.metaCard}>
              <View style={styles.metaCol}>
                <Text style={[styles.caption, { color: color.muted }]}>
                  Opening Date
                </Text>
                <Text style={[styles.metaValue, { color: color.ink }]}>
                  {account.opening_date}
                </Text>
              </View>
              <View style={styles.metaCol}>
                <Text style={[styles.caption, { color: color.muted }]}>
                  Last Checked
                </Text>
                <Text style={[styles.metaValue, { color: color.ink }]}>
                  {latestCheck ? latestCheck.reporting_date : 'Not checked'}
                </Text>
              </View>
            </Panel>

            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text
                  accessibilityRole="header"
                  style={[styles.sectionTitle, { color: color.ink }]}
                >
                  Transactions
                </Text>
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel="Filter in Activity"
                  onPress={() =>
                    router.navigate({
                      pathname: '/activity',
                      params: { accountId: account.id },
                    })
                  }
                  style={({ pressed }) => [
                    styles.sectionAction,
                    { opacity: pressed ? 0.6 : 1 },
                  ]}
                >
                  <Text
                    style={{
                      color: dark ? color.ink : color.accent,
                      fontSize: 15,
                    }}
                  >
                    Filter in Activity
                  </Text>
                </Pressable>
              </View>

              <Panel style={styles.list}>
                {!activity.length ? (
                  <View style={styles.empty}>
                    <Notice>No transactions for this account yet.</Notice>
                  </View>
                ) : (
                  activity.map((entry, index) => {
                    const label = transactionLabels[entry.kind];
                    const outgoing = entry.kind === 'expense';
                    const incoming =
                      entry.kind === 'income' || entry.kind === 'refund';
                    const subtitle = [
                      entry.local_date,
                      label,
                      entry.replaces_id ? 'Edited' : '',
                    ]
                      .filter(Boolean)
                      .join(' · ');
                    const displayAmount = outgoing
                      ? -entry.amount_minor
                      : entry.amount_minor;
                    return (
                      <Pressable
                        key={entry.id}
                        accessibilityRole="link"
                        onPress={() =>
                          router.navigate({
                            pathname: '/transaction/[id]',
                            params: { id: entry.id },
                          })
                        }
                        style={({ pressed }) => [
                          styles.item,
                          index > 0 && {
                            borderTopWidth: StyleSheet.hairlineWidth,
                            borderTopColor: color.line,
                          },
                          { opacity: pressed ? 0.6 : 1 },
                        ]}
                      >
                        <View
                          style={[
                            styles.itemContent,
                            fontScale > 1.3 && styles.itemContentStacked,
                          ]}
                        >
                          <View style={styles.itemText}>
                            <Text
                              style={[styles.itemTitle, { color: color.ink }]}
                            >
                              {entry.merchant || entry.note || label}
                            </Text>
                            <Text
                              style={[styles.caption, { color: color.muted }]}
                            >
                              {subtitle}
                            </Text>
                          </View>
                          <DetailMoney
                            minor={displayAmount}
                            tone={
                              outgoing
                                ? 'spend'
                                : incoming
                                  ? 'positive'
                                  : undefined
                            }
                            showPlus={incoming}
                          />
                        </View>
                      </Pressable>
                    );
                  })
                )}
              </Panel>
            </View>

            {checks.length > 0 && (
              <View style={styles.section}>
                <Text
                  accessibilityRole="header"
                  style={[styles.sectionTitle, { color: color.ink }]}
                >
                  Recent Balance Checks
                </Text>
                <Panel style={styles.list}>
                  {checks.map((item, index) => {
                    const adjusted = Boolean(item.adjustment_journal_id);
                    const content = (
                      <View
                        style={[
                          styles.itemContent,
                          fontScale > 1.3 && styles.itemContentStacked,
                        ]}
                      >
                        <View style={styles.itemText}>
                          <Text
                            style={[styles.itemTitle, { color: color.ink }]}
                          >
                            {adjusted
                              ? 'Balance adjustment'
                              : 'Balances matched'}
                          </Text>
                          <Text
                            style={[styles.caption, { color: color.muted }]}
                          >
                            {item.reporting_date}
                          </Text>
                        </View>
                        <DetailMoney
                          minor={item.observed_minor}
                          tone={adjusted ? undefined : 'positive'}
                        />
                      </View>
                    );
                    const rowStyle = [
                      styles.item,
                      index > 0 && {
                        borderTopWidth: StyleSheet.hairlineWidth,
                        borderTopColor: color.line,
                      },
                    ];
                    return item.adjustment_journal_id ? (
                      <Pressable
                        key={item.id}
                        accessibilityRole="link"
                        onPress={() =>
                          router.navigate({
                            pathname: '/transaction/[id]',
                            params: { id: item.adjustment_journal_id! },
                          })
                        }
                        style={({ pressed }) => [
                          ...rowStyle,
                          { opacity: pressed ? 0.6 : 1 },
                        ]}
                      >
                        {content}
                      </Pressable>
                    ) : (
                      <View key={item.id} style={rowStyle}>
                        {content}
                      </View>
                    );
                  })}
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
  heroTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statusPill: {
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusLabel: { fontSize: 12, fontWeight: '600' },
  caption: { fontSize: 13, flexShrink: 1 },
  money: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 14,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  largeMoney: { fontSize: 34, letterSpacing: -1.6 },
  heroActions: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pillButton: {
    flexGrow: 1,
    flexBasis: 130,
    minHeight: 42,
    borderRadius: 22,
    borderCurve: 'continuous',
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  pillLabel: { fontSize: 13, fontWeight: '600' },
  metaCard: {
    borderRadius: 22,
    padding: 16,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  metaCol: { flexGrow: 1, flexBasis: 130, gap: 3 },
  metaValue: { fontSize: 15, fontWeight: '500' },
  section: { gap: 4 },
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
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  list: { borderRadius: 22, padding: 0, gap: 0 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 15,
    paddingVertical: 10,
    minHeight: 56,
  },
  itemContent: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemContentStacked: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 4,
  },
  itemText: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: 2 },
  itemTitle: { fontSize: 15, fontWeight: '500' },
  empty: { padding: 16 },
});
