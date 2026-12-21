import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useState, type ReactElement } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
  useWindowDimensions,
} from 'react-native';
import { formatSatang } from '../src/domain/money';
import { bangkokDate } from '../src/domain/reporting-date';
import {
  filterActivity,
  monthLabel,
  reportingMonth,
  transactionLabels,
  type LedgerEntry,
} from '../src/services/ledger-views';
import { LedgerStatus, Notice, usePalette } from '../src/ui/spendy';
import { useLedger } from '../src/ui/use-ledger';

type Tone = 'positive' | 'spend';

const kinds: readonly LedgerEntry['kind'][] = [
  'expense',
  'income',
  'transfer',
  'cardPayment',
  'refund',
  'adjustment',
];

const shortDateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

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

function ActivityMoney({
  minor,
  tone,
  showPlus = false,
}: {
  minor: number | bigint;
  tone?: Tone | undefined;
  showPlus?: boolean;
}): ReactElement {
  const color = usePalette();
  return (
    <Text style={[styles.money, { color: tone ? color[tone] : color.ink }]}>
      {(showPlus && minor > 0 ? '+' : '') + formatSatang(minor)}
    </Text>
  );
}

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
        size={16}
        weight="medium"
        tintColor={color[badge.tint]}
      />
    </View>
  );
}

export default function ActivityScreen(): ReactElement {
  const { accountId, month } = useLocalSearchParams<{
    accountId?: string;
    month?: string;
  }>();
  const router = useRouter();
  const state = useLedger();
  const color = usePalette();
  const dark = useColorScheme() === 'dark';
  const { fontScale } = useWindowDimensions();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<LedgerEntry['kind']>();
  const [includeCorrections, setIncludeCorrections] = useState(false);
  const snapshot = state.error ? undefined : state.snapshot;
  const selectedAccount = snapshot?.accounts.find(({ id }) => id === accountId);
  const validMonth =
    month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : undefined;
  const activeMonth = validMonth ?? reportingMonth(new Date());
  const entries = snapshot
    ? filterActivity(snapshot, {
        query,
        includeCorrections,
        ...(accountId ? { accountId } : {}),
        ...(validMonth ? { month: validMonth } : {}),
        ...(kind ? { kind } : {}),
      })
    : [];
  const grouped = new Map<string, LedgerEntry[]>();
  for (const entry of entries) {
    const day = grouped.get(entry.local_date);
    if (day) day.push(entry);
    else grouped.set(entry.local_date, [entry]);
  }
  const sections = Array.from(grouped, ([key, data]) => {
    let net = 0n;
    for (const entry of data) {
      if (entry.kind === 'expense') net -= BigInt(entry.amount_minor);
      else if (entry.kind === 'income' || entry.kind === 'refund')
        net += BigInt(entry.amount_minor);
    }
    return { key, data, net };
  });
  const today = bangkokDate(new Date());
  const accounts = new Map(
    snapshot?.accounts.map((account) => [account.id, account]),
  );
  const bg = dark ? '#141414' : color.canvas;
  const hasFilters = Boolean(query.trim() || kind || includeCorrections);

  return (
    <>
      <Stack.Screen options={{ title: selectedAccount?.name ?? 'Activity' }} />
      <SectionList
        accessibilityLabel="Transactions"
        sections={sections}
        keyExtractor={(entry) => entry.id}
        stickySectionHeadersEnabled
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        style={{ backgroundColor: bg }}
        contentContainerStyle={styles.page}
        renderSectionHeader={({ section }) => {
          const formatted = shortDateFormatter.format(
            new Date(section.key + 'T00:00:00Z'),
          );
          const heading =
            section.key === today ? `Today · ${formatted}` : formatted;
          return (
            <View style={[styles.sectionHeader, { backgroundColor: bg }]}>
              <Text style={[styles.sectionTitle, { color: color.muted }]}>
                {heading}
              </Text>
              {section.net !== 0n && (
                <Text
                  style={[
                    styles.money,
                    {
                      color: section.net > 0n ? color.positive : color.muted,
                    },
                  ]}
                >
                  {(section.net > 0n ? '+' : '') + formatSatang(section.net)}
                </Text>
              )}
            </View>
          );
        }}
        renderItem={({ item, index, section }) => {
          const wallets: string[] = [];
          const categories: string[] = [];
          for (const { accountId: id } of item.postings) {
            const account = accounts.get(id);
            if (!account) continue;
            if (account.kind === 'asset' || account.kind === 'liability')
              wallets.push(account.name);
            else categories.push(account.name);
          }
          const label = transactionLabels[item.kind];
          const subtitle = [
            item.kind === 'expense' && categories.length > 1
              ? 'Split expense'
              : categories.join(', ') || label,
            wallets.join(' → '),
            item.replaces_id ? 'Edited' : '',
          ]
            .filter(Boolean)
            .join(' · ');
          const outgoing = item.kind === 'expense';
          const incoming = item.kind === 'income' || item.kind === 'refund';
          const displayAmount = outgoing
            ? -item.amount_minor
            : item.amount_minor;
          const isFirst = index === 0;
          const isLast = index === section.data.length - 1;
          return (
            <View
              style={[
                styles.rowWrap,
                {
                  backgroundColor: color.panel,
                  borderTopLeftRadius: isFirst ? 22 : 0,
                  borderTopRightRadius: isFirst ? 22 : 0,
                  borderBottomLeftRadius: isLast ? 22 : 0,
                  borderBottomRightRadius: isLast ? 22 : 0,
                },
              ]}
            >
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={`${item.merchant || item.note || label}, ${subtitle}, ${formatSatang(displayAmount)}`}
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
                    <Text style={[styles.itemTitle, { color: color.ink }]}>
                      {item.merchant || item.note || label}
                    </Text>
                    <Text style={[styles.caption, { color: color.muted }]}>
                      {subtitle}
                    </Text>
                  </View>
                  <ActivityMoney
                    minor={displayAmount}
                    tone={
                      outgoing ? 'spend' : incoming ? 'positive' : undefined
                    }
                    showPlus={incoming}
                  />
                </View>
              </Pressable>
            </View>
          );
        }}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.metaRow}>
              <Text style={[styles.caption, { color: color.muted }]}>
                {monthLabel(activeMonth)} · ICT
              </Text>
              {snapshot && (
                <Text style={[styles.caption, { color: color.muted }]}>
                  {entries.length}{' '}
                  {entries.length === 1 ? 'transaction' : 'transactions'}
                </Text>
              )}
            </View>

            <View style={[styles.searchBox, { backgroundColor: color.panel }]}>
              <SymbolView
                name="magnifyingglass"
                size={16}
                weight="medium"
                tintColor={color.muted}
              />
              <TextInput
                accessibilityLabel="Search activity"
                autoCapitalize="none"
                placeholder="Search merchant, category, or note"
                placeholderTextColor={color.muted}
                returnKeyType="search"
                clearButtonMode="while-editing"
                value={query}
                onChangeText={setQuery}
                style={[styles.searchInput, { color: color.ink }]}
              />
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chips}
              keyboardShouldPersistTaps="handled"
            >
              {[undefined, ...kinds].map((option) => {
                const selected = option === kind;
                return (
                  <Pressable
                    key={option ?? 'all'}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => setKind(option)}
                    style={({ pressed }) => [
                      styles.chip,
                      {
                        backgroundColor: selected ? color.ink : color.panel,
                        opacity: pressed ? 0.65 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipLabel,
                        { color: selected ? color.panel : color.ink },
                      ]}
                    >
                      {option ? transactionLabels[option] : 'All'}
                    </Text>
                  </Pressable>
                );
              })}
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: includeCorrections }}
                onPress={() => setIncludeCorrections((value) => !value)}
                style={({ pressed }) => [
                  styles.chip,
                  {
                    backgroundColor: includeCorrections
                      ? color.ink
                      : color.panel,
                    opacity: pressed ? 0.65 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipLabel,
                    { color: includeCorrections ? color.panel : color.ink },
                  ]}
                >
                  Corrections
                </Text>
              </Pressable>
              {hasFilters && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setQuery('');
                    setKind(undefined);
                    setIncludeCorrections(false);
                  }}
                  style={({ pressed }) => [
                    styles.chip,
                    {
                      backgroundColor: color.panel,
                      opacity: pressed ? 0.65 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.chipLabel, { color: color.spend }]}>
                    Clear
                  </Text>
                </Pressable>
              )}
            </ScrollView>
          </View>
        }
        ListEmptyComponent={
          snapshot ? (
            <View style={styles.empty}>
              <Notice>No transactions match this view.</Notice>
            </View>
          ) : (
            <LedgerStatus state={state} />
          )
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 26 },
  header: { gap: 10, paddingBottom: 6 },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 16,
    borderCurve: 'continuous',
    minHeight: 44,
    paddingHorizontal: 13,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 10,
  },
  chips: { gap: 8, paddingVertical: 2 },
  chip: {
    borderRadius: 20,
    borderCurve: 'continuous',
    minHeight: 36,
    paddingHorizontal: 14,
    paddingVertical: 8,
    justifyContent: 'center',
  },
  chipLabel: { fontSize: 13, fontWeight: '600' },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 14,
    paddingBottom: 8,
    gap: 8,
  },
  sectionTitle: { fontSize: 13, fontWeight: '600' },
  rowWrap: {
    paddingHorizontal: 0,
    borderCurve: 'continuous',
  },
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
  itemText: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: 2 },
  itemTitle: { fontSize: 15, fontWeight: '500' },
  caption: { fontSize: 13, flexShrink: 1 },
  money: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 14,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  empty: { paddingTop: 16 },
});
