import { Link, Stack, useRouter } from 'expo-router';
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
  walletAccounts,
  accountLabel,
} from '../../../src/services/ledger-views';
import { accountBadge } from '../../../src/ui/account-icon';
import {
  LedgerStatus,
  Notice,
  Panel,
  Screen,
  usePalette,
} from '../../../src/ui/spendy';
import { useLedger } from '../../../src/ui/use-ledger';

type Tone = 'positive' | 'spend';

function AccountMoney({
  minor,
  hidden,
  large = false,
  tone,
}: {
  minor: number | bigint;
  hidden: boolean;
  large?: boolean;
  tone?: Tone | undefined;
}): ReactElement {
  const color = usePalette();
  return (
    <Text
      accessibilityLabel={hidden ? 'Amount hidden' : undefined}
      style={[
        styles.money,
        large && styles.largeMoney,
        { color: !hidden && tone ? color[tone] : color.ink },
      ]}
    >
      {hidden ? '฿••••••' : formatSatang(minor)}
    </Text>
  );
}

function AccountIcon({
  subtype,
  dark,
}: {
  subtype: string;
  dark: boolean;
}): ReactElement {
  const badge = accountBadge(subtype, dark);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.iconBadge, { backgroundColor: badge.bg }]}
    >
      <SymbolView
        name={badge.symbol}
        size={17}
        weight="medium"
        tintColor={badge.tint}
      />
    </View>
  );
}

export default function AccountsScreen(): ReactElement {
  const router = useRouter();
  const state = useLedger();
  const color = usePalette();
  const dark = useColorScheme() === 'dark';
  const { fontScale } = useWindowDimensions();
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
  let assets = 0n;
  let liabilities = 0n;
  for (const account of accounts) {
    if (account.kind === 'asset') assets += BigInt(account.signedBalance);
    else liabilities += BigInt(account.signedBalance);
  }
  const absDebt = liabilities < 0n ? -liabilities : 0n;
  const totalFlow = Number(assets > 0n ? assets : 0n) + Number(absDebt);
  const assetRatio =
    totalFlow > 0 ? Math.max(0, Number(assets)) / totalFlow : 1;
  const debtRatio = totalFlow > 0 ? Number(absDebt) / totalFlow : 0;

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

      <Screen backgroundColor={color.canvas} contentStyle={styles.screen}>
        <LedgerStatus state={state} />
        {snapshot && (
          <Panel style={styles.summary}>
            <View style={styles.summaryTop}>
              <View style={styles.netWorth}>
                <Text
                  accessibilityRole="header"
                  style={[styles.caption, { color: color.heroMuted }]}
                >
                  Net Worth
                </Text>
                <AccountMoney
                  minor={snapshot.summary.netWorthMinor}
                  hidden={hidden}
                  large
                />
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
                    { backgroundColor: color.ink, opacity: pressed ? 0.65 : 1 },
                  ]}
                >
                  <Text style={[styles.addLabel, { color: color.panel }]}>
                    + Add account
                  </Text>
                </Pressable>
              </Link>
            </View>
            <View style={styles.splitRow}>
              <View style={styles.splitCol}>
                <View style={styles.dotLabel}>
                  <View
                    style={[styles.dot, { backgroundColor: color.positive }]}
                  />
                  <Text style={[styles.caption, { color: color.muted }]}>
                    Assets
                  </Text>
                </View>
                <AccountMoney minor={assets} hidden={hidden} />
              </View>
              <View style={styles.splitCol}>
                <View style={styles.dotLabel}>
                  <View
                    style={[styles.dot, { backgroundColor: color.spend }]}
                  />
                  <Text style={[styles.caption, { color: color.muted }]}>
                    Liabilities
                  </Text>
                </View>
                <AccountMoney minor={liabilities} hidden={hidden} />
              </View>
            </View>
            {!hidden && (
              <View
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={[
                  styles.ratioTrack,
                  { backgroundColor: dark ? '#24324D' : '#E2E8F0' },
                ]}
              >
                {assetRatio > 0 && (
                  <View
                    style={[
                      styles.ratioFill,
                      { flex: assetRatio, backgroundColor: color.positive },
                    ]}
                  />
                )}
                {debtRatio > 0 && (
                  <View
                    style={[
                      styles.ratioFill,
                      { flex: debtRatio, backgroundColor: color.spend },
                    ]}
                  />
                )}
              </View>
            )}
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
                      { opacity: pressed ? 0.6 : 1 },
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
                    <AccountMoney
                      minor={total}
                      hidden={hidden}
                      tone={total < 0n ? 'spend' : 'positive'}
                    />
                  </View>
                )}
                {(!archived || showArchived) && (
                  <Panel style={styles.list}>
                    {items.map((account, index) => {
                      const subtitle = archived
                        ? accountLabel(account) + ' · Archived'
                        : accountLabel(account);
                      const tone: Tone | undefined =
                        !archived && account.signedBalance < 0
                          ? 'spend'
                          : undefined;
                      return (
                        <Pressable
                          key={account.id}
                          accessibilityRole="link"
                          accessibilityLabel={`${account.name}, ${subtitle}, ${hidden ? 'Amount hidden' : formatSatang(account.signedBalance)}`}
                          onPress={() =>
                            router.navigate({
                              pathname: '/account/[id]',
                              params: { id: account.id },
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
                          {!archived && (
                            <AccountIcon
                              subtype={account.subtype}
                              dark={dark}
                            />
                          )}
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
                                {account.name}
                              </Text>
                              <Text
                                style={[styles.caption, { color: color.muted }]}
                              >
                                {subtitle}
                              </Text>
                            </View>
                            <AccountMoney
                              minor={account.signedBalance}
                              hidden={hidden}
                              tone={tone}
                            />
                          </View>
                        </Pressable>
                      );
                    })}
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
  screen: { gap: 15, paddingTop: 12 },
  summary: {
    borderRadius: 22,
    padding: 16,
    gap: 12,
  },
  summaryTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  splitRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  splitCol: { flexBasis: 120, flexGrow: 1, minWidth: 0, gap: 4 },
  dotLabel: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  ratioTrack: {
    flexDirection: 'row',
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    gap: 3,
    marginTop: 2,
  },
  ratioFill: { height: '100%', borderRadius: 4 },
  netWorth: { flexGrow: 1, flexShrink: 1, flexBasis: 170, gap: 3 },
  caption: { fontSize: 13, flexShrink: 1 },
  money: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 14,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  largeMoney: { fontSize: 34, letterSpacing: -1.6 },
  add: {
    borderRadius: 22,
    borderCurve: 'continuous',
    minHeight: 40,
    paddingHorizontal: 14,
    paddingVertical: 9,
    justifyContent: 'center',
  },
  addLabel: { fontSize: 13, fontWeight: '600' },
  section: { gap: 8 },
  sectionHeading: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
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
  list: { borderRadius: 22, padding: 0, gap: 0 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 15,
    paddingVertical: 10,
    minHeight: 56,
  },
  iconBadge: {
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
});
