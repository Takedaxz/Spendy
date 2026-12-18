import { useLocalSearchParams } from 'expo-router';
import { useState, type ReactElement } from 'react';
import { FlatList, Pressable, Text, TextInput, View } from 'react-native';
import {
  filterActivity,
  monthLabel,
  transactionLabels,
  type LedgerEntry,
} from '../src/services/ledger-views';
import {
  Action,
  ActivityRow,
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
  return (
    <FlatList
      accessibilityLabel="Transactions"
      data={entries}
      keyExtractor={(entry) => entry.id}
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      style={{ backgroundColor: color.canvas }}
      contentContainerStyle={[styles.page, { gap: 0 }]}
      renderItem={({ item, index }) => (
        <View
          style={{
            paddingHorizontal: 14,
            backgroundColor: color.panel,
            borderRadius: 12,
            borderCurve: 'continuous',
          }}
        >
          <ActivityRow entry={item} separated={index > 0} />
        </View>
      )}
      ListHeaderComponent={
        <View style={{ gap: 12, paddingBottom: 16 }}>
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
              padding: 13,
              fontSize: 17,
              color: color.ink,
            }}
          />
          <View style={styles.actions}>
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
          </View>
          <Action
            label={
              includeCorrections
                ? 'Hide correction history'
                : 'Show correction history'
            }
            onPress={() => setIncludeCorrections((value) => !value)}
          />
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
