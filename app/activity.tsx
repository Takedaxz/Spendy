import { useLocalSearchParams } from 'expo-router';
import { useState, type ReactElement } from 'react';
import {
  Pressable,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { bangkokDate } from '../src/domain/reporting-date';
import {
  filterActivity,
  monthLabel,
  transactionLabels,
  type LedgerEntry,
} from '../src/services/ledger-views';
import {
  Action,
  ActivityRow,
  Heading,
  LedgerStatus,
  Notice,
  styles,
  usePalette,
} from '../src/ui/spendy';
import { useLedger } from '../src/ui/use-ledger';

const kinds: readonly LedgerEntry['kind'][] = [
  'expense',
  'income',
  'transfer',
  'cardPayment',
  'refund',
  'adjustment',
];

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

export default function ActivityScreen(): ReactElement {
  const { accountId, month } = useLocalSearchParams<{
    accountId?: string;
    month?: string;
  }>();
  const state = useLedger();
  const color = usePalette();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<LedgerEntry['kind']>();
  const [includeCorrections, setIncludeCorrections] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const snapshot = state.error ? undefined : state.snapshot;
  const selectedAccount = snapshot?.accounts.find(({ id }) => id === accountId);
  const validMonth =
    month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : undefined;
  const scope = [selectedAccount?.name, validMonth && monthLabel(validMonth)]
    .filter(Boolean)
    .join(' · ');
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
  const sections = Array.from(grouped, ([key, data]) => ({ key, data }));
  const today = bangkokDate(new Date());
  const accounts = new Map(
    snapshot?.accounts.map((account) => [account.id, account]),
  );
  const hasFilters = Boolean(query.trim() || kind || includeCorrections);
  return (
    <SectionList
      accessibilityLabel="Transactions"
      sections={sections}
      keyExtractor={(entry) => entry.id}
      stickySectionHeadersEnabled
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      style={{ backgroundColor: color.canvas }}
      contentContainerStyle={[styles.page, { gap: 0 }]}
      renderSectionHeader={({ section }) => (
        <View
          style={{
            paddingTop: 14,
            paddingBottom: 8,
            backgroundColor: color.canvas,
          }}
        >
          <Heading>
            {section.key === today
              ? 'Today'
              : dateFormatter.format(new Date(section.key + 'T00:00:00Z'))}
          </Heading>
        </View>
      )}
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
        const details = [
          item.kind === 'expense' && categories.length > 1
            ? 'Split expense'
            : categories.join(', '),
          wallets.join(' → '),
        ]
          .filter(Boolean)
          .join(' · ');
        return (
          <View
            style={{
              paddingHorizontal: 14,
              backgroundColor: color.panel,
              borderTopLeftRadius: index === 0 ? 16 : 0,
              borderTopRightRadius: index === 0 ? 16 : 0,
              borderBottomLeftRadius:
                index === section.data.length - 1 ? 16 : 0,
              borderBottomRightRadius:
                index === section.data.length - 1 ? 16 : 0,
              borderCurve: 'continuous',
            }}
          >
            <ActivityRow
              entry={item}
              separated={index > 0}
              showDate={false}
              details={details}
            />
          </View>
        );
      }}
      ListHeaderComponent={
        <View style={{ gap: 10, paddingBottom: 10 }}>
          {scope ? <Notice>{scope}</Notice> : null}
          <TextInput
            accessibilityLabel="Search activity"
            autoCapitalize="none"
            placeholder="Search merchant, category, note"
            placeholderTextColor={color.muted}
            returnKeyType="search"
            clearButtonMode="while-editing"
            value={query}
            onChangeText={setQuery}
            style={{
              backgroundColor: color.panel,
              borderRadius: 14,
              minHeight: 48,
              padding: 13,
              fontSize: 17,
              color: color.ink,
            }}
          />
          <View style={[styles.actions, { justifyContent: 'space-between' }]}>
            <Action
              label={filtersOpen ? 'Hide filters' : 'Filters'}
              onPress={() => setFiltersOpen((value) => !value)}
            />
            {hasFilters && (
              <Action
                label="Clear filters"
                onPress={() => {
                  setQuery('');
                  setKind(undefined);
                  setIncludeCorrections(false);
                }}
              />
            )}
          </View>
          {filtersOpen && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8 }}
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
                    style={{
                      backgroundColor: selected ? color.accent : color.panel,
                      paddingVertical: 11,
                      paddingHorizontal: 13,
                      minHeight: 44,
                      borderRadius: 14,
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: selected ? color.accent : color.line,
                      justifyContent: 'center',
                    }}
                  >
                    <Text
                      style={{ color: selected ? color.onAccent : color.ink }}
                    >
                      {option ? transactionLabels[option] : 'All types'}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
          {filtersOpen && (
            <Action
              label={
                includeCorrections
                  ? 'Hide correction history'
                  : 'Show correction history'
              }
              onPress={() => setIncludeCorrections((value) => !value)}
            />
          )}
          {snapshot && (
            <Notice>
              {entries.length}{' '}
              {entries.length === 1 ? 'transaction' : 'transactions'}
              {kind ? ' · ' + transactionLabels[kind] : ''}
              {includeCorrections ? ' · Corrections included' : ''}
            </Notice>
          )}
        </View>
      }
      ListEmptyComponent={
        snapshot ? (
          <Notice>No transactions match this view.</Notice>
        ) : (
          <LedgerStatus state={state} />
        )
      }
    />
  );
}
