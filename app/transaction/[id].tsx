import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useRef, useState, type ReactElement } from 'react';
import {
  Alert,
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
  reversedEntries,
  transactionLabels,
  type LedgerEntry,
} from '../../src/services/ledger-views';
import {
  newManualCommandID,
  submitManualCommand,
} from '../../src/services/manual-ledger';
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

type EntryBadge = {
  symbol: SFSymbol;
  lightBg: string;
  darkBg: string;
  tint: 'ink' | 'positive' | 'spend' | 'warning';
};

const entryBadges: Record<string, EntryBadge> = {
  expense: {
    symbol: 'bag',
    lightBg: '#FDECEE',
    darkBg: '#3B1E22',
    tint: 'spend',
  },
  income: {
    symbol: 'banknote',
    lightBg: '#E8F6F0',
    darkBg: '#1A332A',
    tint: 'positive',
  },
  refund: {
    symbol: 'arrow.uturn.backward',
    lightBg: '#E8F6F0',
    darkBg: '#1A332A',
    tint: 'positive',
  },
  transfer: {
    symbol: 'arrow.left.arrow.right',
    lightBg: '#E8E9ED',
    darkBg: '#2C2C2E',
    tint: 'ink',
  },
  cardPayment: {
    symbol: 'creditcard',
    lightBg: '#E8E9ED',
    darkBg: '#2C2C2E',
    tint: 'ink',
  },
  adjustment: {
    symbol: 'slider.horizontal.3',
    lightBg: '#FEF3E2',
    darkBg: '#3A2E1A',
    tint: 'warning',
  },
};

function EntryIcon({
  kind,
  dark,
}: {
  kind: LedgerEntry['kind'];
  dark: boolean;
}): ReactElement {
  const color = usePalette();
  const badge = entryBadges[kind] ?? entryBadges.transfer!;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.iconBadge,
        { backgroundColor: dark ? badge.darkBg : badge.lightBg },
      ]}
    >
      <SymbolView
        name={badge.symbol}
        size={17}
        weight="medium"
        tintColor={color[badge.tint]}
      />
    </View>
  );
}

function TransactionMoney({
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

export default function TransactionScreen(): ReactElement {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const state = useLedger();
  const color = usePalette();
  const dark = useColorScheme() === 'dark';
  const { fontScale } = useWindowDimensions();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const writing = useRef(false);
  const pending = useRef<{
    kind: 'undo' | 'undoEdit';
    commandId: string;
  } | null>(null);
  const snapshot = state.error ? undefined : state.snapshot;
  const entry = snapshot?.entries.find((item) => item.id === id);
  const reversed = snapshot ? reversedEntries(snapshot.entries).has(id) : false;
  const names = new Map(
    snapshot?.accounts.map((account) => [account.id, account.name]),
  );
  const editable =
    entry &&
    ['income', 'expense', 'transfer', 'cardPayment'].includes(entry.kind) &&
    !entry.postings.some(({ accountId }) =>
      snapshot?.accounts.some(
        (account) => account.id === accountId && account.archived_at,
      ),
    );
  const canUndo =
    entry && !reversed && !['opening', 'reversal'].includes(entry.kind);
  const related =
    snapshot?.entries.filter(
      (item) =>
        item.id === entry?.replaces_id ||
        item.id === entry?.reversal_of ||
        item.id === entry?.refund_of ||
        item.replaces_id === id ||
        item.reversal_of === id ||
        item.refund_of === id,
    ) ?? [];
  const secondaryBg = dark ? '#2C2C2E' : '#F2F2F7';

  async function undo(kind: 'undo' | 'undoEdit'): Promise<void> {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setMessage('');
    try {
      if (pending.current?.kind !== kind)
        pending.current = { kind, commandId: await newManualCommandID() };
      state.update(
        await submitManualCommand(pending.current.commandId, {
          kind,
          journalId: id,
        }),
      );
      pending.current = null;
      setMessage(
        kind === 'undoEdit'
          ? 'Previous version restored.'
          : 'Transaction undone.',
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Could not update the transaction.',
      );
    } finally {
      setBusy(false);
      writing.current = false;
    }
  }

  function confirm(kind: 'undo' | 'undoEdit'): void {
    const editing = kind === 'undoEdit';
    Alert.alert(
      editing ? 'Undo this edit?' : 'Undo this transaction?',
      editing
        ? 'Spendy will restore the previous version and keep the history.'
        : 'Spendy will post a reversal and keep the history.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: editing ? 'Restore previous version' : 'Undo',
          onPress: () => {
            void undo(kind);
          },
        },
      ],
    );
  }

  const outgoing = entry?.kind === 'expense';
  const incoming = entry?.kind === 'income' || entry?.kind === 'refund';
  const heroTone: Tone | undefined = outgoing
    ? 'spend'
    : incoming
      ? 'positive'
      : undefined;
  const heroAmount = entry
    ? outgoing
      ? -entry.amount_minor
      : entry.amount_minor
    : 0;

  return (
    <>
      <Stack.Screen
        options={{
          title: entry ? transactionLabels[entry.kind] : 'Transaction',
        }}
      />
      <Screen
        backgroundColor={dark ? '#141414' : color.canvas}
        contentStyle={styles.screen}
      >
        <LedgerStatus state={state} />
        {snapshot && !entry && (
          <Panel style={styles.card}>
            <Notice>This transaction is unavailable.</Notice>
            <Action label="View activity" href="/activity" />
          </Panel>
        )}
        {entry && (
          <>
            <Panel style={styles.card}>
              <View style={styles.heroTop}>
                <View style={styles.heroLead}>
                  <EntryIcon kind={entry.kind} dark={dark} />
                  <View style={styles.heroMeta}>
                    <Text style={[styles.heroTitle, { color: color.ink }]}>
                      {entry.merchant || transactionLabels[entry.kind]}
                    </Text>
                    <Text style={[styles.caption, { color: color.muted }]}>
                      {transactionLabels[entry.kind]} · {entry.local_date}
                    </Text>
                  </View>
                </View>
                {(reversed || entry.replaces_id) && (
                  <View
                    style={[
                      styles.statusPill,
                      {
                        backgroundColor: reversed
                          ? dark
                            ? '#3B1E22'
                            : '#FDECEE'
                          : dark
                            ? '#2C2C2E'
                            : '#F2F2F7',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusLabel,
                        { color: reversed ? color.spend : color.muted },
                      ]}
                    >
                      {reversed ? 'Reversed' : 'Edited'}
                    </Text>
                  </View>
                )}
              </View>

              <TransactionMoney
                minor={heroAmount}
                large
                tone={heroTone}
                showPlus={Boolean(incoming)}
              />

              {entry.note ? (
                <Text style={[styles.note, { color: color.muted }]}>
                  {entry.note}
                </Text>
              ) : null}

              {canUndo && (
                <View
                  style={[styles.heroActions, { borderTopColor: color.line }]}
                >
                  {editable && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Edit transaction"
                      disabled={busy}
                      onPress={() =>
                        router.navigate({
                          pathname: '/quick-add',
                          params: { entryId: id },
                        })
                      }
                      style={({ pressed }) => [
                        styles.pillButton,
                        {
                          backgroundColor: color.ink,
                          opacity: pressed || busy ? 0.65 : 1,
                        },
                      ]}
                    >
                      <SymbolView
                        name="pencil"
                        size={13}
                        weight="semibold"
                        tintColor={color.panel}
                      />
                      <Text style={[styles.pillLabel, { color: color.panel }]}>
                        Edit
                      </Text>
                    </Pressable>
                  )}
                  {entry.replaces_id && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Undo edit"
                      disabled={busy}
                      onPress={() => confirm('undoEdit')}
                      style={({ pressed }) => [
                        styles.pillButton,
                        {
                          backgroundColor: secondaryBg,
                          opacity: pressed || busy ? 0.65 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.pillLabel, { color: color.ink }]}>
                        Undo edit
                      </Text>
                    </Pressable>
                  )}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Undo transaction"
                    disabled={busy}
                    onPress={() => confirm('undo')}
                    style={({ pressed }) => [
                      styles.pillButton,
                      {
                        backgroundColor: secondaryBg,
                        opacity: pressed || busy ? 0.65 : 1,
                      },
                    ]}
                  >
                    <Text style={[styles.pillLabel, { color: color.spend }]}>
                      Undo
                    </Text>
                  </Pressable>
                </View>
              )}
            </Panel>

            {busy || message ? (
              <Text
                accessibilityLiveRegion="polite"
                style={[styles.statusMessage, { color: color.muted }]}
              >
                {busy ? 'Updating transaction…' : message}
              </Text>
            ) : null}

            <View style={styles.section}>
              <Text
                accessibilityRole="header"
                style={[styles.sectionTitle, { color: color.ink }]}
              >
                Accounts and Categories
              </Text>
              <Panel style={styles.list}>
                {entry.postings
                  .filter(({ accountId }) => names.has(accountId))
                  .map(({ accountId, signedMinor }, index) => (
                    <View
                      key={accountId}
                      style={[
                        styles.item,
                        index > 0 && {
                          borderTopWidth: StyleSheet.hairlineWidth,
                          borderTopColor: color.line,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.itemContent,
                          fontScale > 1.3 && styles.itemContentStacked,
                        ]}
                      >
                        <Text style={[styles.itemTitle, { color: color.ink }]}>
                          {names.get(accountId) ?? accountId}
                        </Text>
                        <TransactionMoney
                          minor={signedMinor}
                          tone={
                            signedMinor < 0
                              ? 'spend'
                              : signedMinor > 0
                                ? 'positive'
                                : undefined
                          }
                          showPlus={signedMinor > 0}
                        />
                      </View>
                    </View>
                  ))}
              </Panel>
            </View>

            {related.length > 0 && (
              <View style={styles.section}>
                <Text
                  accessibilityRole="header"
                  style={[styles.sectionTitle, { color: color.ink }]}
                >
                  Related Entries
                </Text>
                <Panel style={styles.list}>
                  {related.map((item, index) => (
                    <Pressable
                      key={item.id}
                      accessibilityRole="link"
                      onPress={() =>
                        router.navigate({
                          pathname: '/transaction/[id]',
                          params: { id: item.id },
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
                      <EntryIcon kind={item.kind} dark={dark} />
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
                            {transactionLabels[item.kind]}
                          </Text>
                          <Text
                            style={[styles.caption, { color: color.muted }]}
                          >
                            {item.local_date}
                          </Text>
                        </View>
                        <TransactionMoney minor={item.amount_minor} />
                      </View>
                    </Pressable>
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
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  heroLead: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  heroMeta: { flex: 1, minWidth: 0, gap: 2 },
  heroTitle: { fontSize: 17, fontWeight: '600' },
  iconBadge: {
    width: 34,
    height: 34,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusPill: {
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusLabel: { fontSize: 12, fontWeight: '600' },
  caption: { fontSize: 13, flexShrink: 1 },
  note: { fontSize: 14, lineHeight: 20 },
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
    flexBasis: 90,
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
  statusMessage: { fontSize: 14, paddingHorizontal: 4 },
  section: { gap: 8 },
  sectionTitle: { fontSize: 16, fontWeight: '600' },
  list: { borderRadius: 22, padding: 0, gap: 0 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 15,
    paddingVertical: 10,
    minHeight: 56,
  },
  itemContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  itemContentStacked: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 4,
  },
  itemText: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: 2 },
  itemTitle: { fontSize: 15, fontWeight: '500', flexShrink: 1 },
});
