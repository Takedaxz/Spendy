import { Link, Stack, useRouter } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ComponentRef,
  type ReactElement,
} from 'react';
import {
  Alert,
  Button,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  useColorScheme,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  accountSubtypes,
  reconciliationDifference,
  type EditableTransaction,
  type ExpenseSplit,
  type LedgerSnapshot,
  type ManualCommand,
} from '../db/manual-ledger';
import { formatSatang, parseBaht } from '../domain/money';
import { bangkokDate } from '../domain/reporting-date';
import { filterActivity } from '../services/ledger-views';
import {
  loadManualLedger,
  newManualCommandID,
  submitManualCommand,
} from '../services/manual-ledger';
import { activityBadge } from './activity-badge';
import { Action, Heading, Notice, Panel, Row, usePalette } from './spendy';

const modes = [
  { id: 'expense', label: 'Expense' },
  { id: 'income', label: 'Income' },
  { id: 'transfer', label: 'Transfer' },
  { id: 'cardPayment', label: 'Card payment' },
  { id: 'refund', label: 'Refund' },
  { id: 'account', label: 'New account' },
  { id: 'manage', label: 'Manage' },
  { id: 'category', label: 'New category' },
  { id: 'reconcile', label: 'Reconcile' },
] as const;
const transactionModes = modes.slice(0, 5);
const dateDisplay = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

type GroupedField = {
  symbol: SFSymbol;
  line?: string;
  badge?: string;
};

const entryLabels = {
  expense: 'Expense',
  income: 'Income',
  transfer: 'Transfer',
  cardPayment: 'Card payment',
  refund: 'Refund',
  opening: 'Opening balance',
  reversal: 'Undo',
  adjustment: 'Adjustment',
} as const;

type Mode = (typeof modes)[number]['id'];
type Entry = LedgerSnapshot['entries'][number];
type Option = { id: string; label: string };
type SplitDraft = ExpenseSplit & { rowId: number };
type Palette = {
  background: string;
  surface: string;
  ink: string;
  muted: string;
  accent: string;
  onAccent: string;
};

function bahtInput(minor: number): string {
  const amount = BigInt(Math.abs(minor));
  return `${amount / 100n}.${(amount % 100n).toString().padStart(2, '0')}`;
}

function Options({
  options,
  selected,
  onSelect,
  colors,
  segmented = false,
}: {
  options: readonly Option[];
  selected: string;
  onSelect: (id: string) => void;
  colors: Palette;
  segmented?: boolean;
}): ReactElement {
  return (
    <View
      style={[
        styles.options,
        segmented && [styles.segmented, { backgroundColor: colors.surface }],
      ]}
    >
      {options.map(({ id, label }) => (
        <Pressable
          key={id}
          accessibilityRole="button"
          accessibilityState={{ selected: id === selected }}
          onPress={() => onSelect(id)}
          style={[
            styles.option,
            segmented && styles.segment,
            {
              backgroundColor: id === selected ? colors.accent : colors.surface,
            },
          ]}
        >
          <Text
            style={{
              color: id === selected ? colors.onAccent : colors.ink,
              textAlign: 'center',
              fontSize: segmented ? 13 : undefined,
            }}
          >
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const fieldTones: Partial<
  Record<
    SFSymbol,
    { lightBg: string; darkBg: string; lightTint: string; darkTint: string }
  >
> = {
  'building.columns': {
    lightBg: '#E7F8F2',
    darkBg: '#0F2E26',
    lightTint: '#10B981',
    darkTint: '#34D399',
  },
  storefront: {
    lightBg: '#EDF1FD',
    darkBg: '#1A2444',
    lightTint: '#3B5BDB',
    darkTint: '#8CA3FF',
  },
  tag: {
    lightBg: '#F1E9FC',
    darkBg: '#2C2040',
    lightTint: '#6D3EB8',
    darkTint: '#C4A0F8',
  },
  calendar: {
    lightBg: '#FEF3D1',
    darkBg: '#3A2F16',
    lightTint: '#D97706',
    darkTint: '#FBBF24',
  },
  'note.text': {
    lightBg: '#F1F5F9',
    darkBg: '#1E293B',
    lightTint: '#64748B',
    darkTint: '#94A3B8',
  },
  'arrow.right': {
    lightBg: '#EDF1FD',
    darkBg: '#1A2444',
    lightTint: '#3B5BDB',
    darkTint: '#8CA3FF',
  },
  'arrow.uturn.backward': {
    lightBg: '#E7F8F2',
    darkBg: '#0F2E26',
    lightTint: '#10B981',
    darkTint: '#34D399',
  },
  banknote: {
    lightBg: '#FEECEC',
    darkBg: '#3B1D24',
    lightTint: '#EF4444',
    darkTint: '#F87171',
  },
};

function FieldMark({
  symbol,
  colors,
}: {
  symbol: SFSymbol;
  colors: Palette;
}): ReactElement {
  const dark = useColorScheme() === 'dark';
  const tone = fieldTones[symbol];
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.fieldMark,
        {
          backgroundColor: tone
            ? dark
              ? tone.darkBg
              : tone.lightBg
            : colors.ink + '0C',
        },
      ]}
    >
      <SymbolView
        name={symbol}
        size={15}
        weight="medium"
        tintColor={tone ? (dark ? tone.darkTint : tone.lightTint) : colors.ink}
      />
    </View>
  );
}

function Field({
  label,
  value,
  change,
  colors,
  numeric,
  grouped,
  placeholder,
  display,
}: {
  label: string;
  value: string;
  change: (value: string) => void;
  colors: Palette;
  numeric?: boolean;
  grouped?: GroupedField | undefined;
  placeholder?: string | undefined;
  display?: string | undefined;
}): ReactElement {
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={
        grouped
          ? [
              styles.groupRow,
              grouped.line && {
                borderTopWidth: StyleSheet.hairlineWidth,
                borderTopColor: grouped.line,
              },
            ]
          : styles.field
      }
    >
      {grouped && <FieldMark symbol={grouped.symbol} colors={colors} />}
      <View style={grouped ? styles.groupFieldBody : styles.field}>
        <Text
          style={{ color: colors.muted, fontSize: grouped ? 13 : undefined }}
        >
          {label}
        </Text>
        <TextInput
          accessibilityLabel={label}
          keyboardType={numeric ? 'decimal-pad' : 'default'}
          value={!focused && display ? display : value}
          onChangeText={change}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder}
          placeholderTextColor={colors.muted}
          style={[
            grouped ? styles.groupInput : styles.input,
            {
              backgroundColor: grouped ? 'transparent' : colors.surface,
              color: colors.ink,
            },
          ]}
        />
      </View>
      {grouped?.badge && (
        <Text
          style={[
            styles.fieldBadge,
            { backgroundColor: colors.ink + '0C', color: colors.ink },
          ]}
        >
          {grouped.badge}
        </Text>
      )}
    </View>
  );
}

function ChoiceField({
  label,
  options,
  selected,
  onSelect,
  colors,
  hint,
  grouped,
}: {
  label: string;
  options: readonly Option[];
  selected: string;
  onSelect: (id: string) => void;
  colors: Palette;
  hint?: string;
  grouped?: GroupedField | undefined;
}): ReactElement {
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState('');
  const dark = useColorScheme() === 'dark';
  const palette = usePalette();
  const chosen = options.find(({ id }) => id === selected);
  const visible = options.filter((option) =>
    option.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  const isCategoryPicker = label.toLowerCase().includes('category');

  function close(): void {
    setExpanded(false);
    setQuery('');
  }

  return (
    <View style={grouped ? undefined : styles.field}>
      {!grouped && <Text style={{ color: colors.muted }}>{label}</Text>}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${chosen?.label ?? 'choose an option'}`}
        accessibilityState={{ expanded, disabled: options.length === 0 }}
        disabled={options.length === 0}
        onPress={() => (expanded ? close() : setExpanded(true))}
        style={({ pressed }) => [
          grouped ? styles.groupRow : styles.choice,
          grouped?.line && {
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: grouped.line,
          },
          {
            backgroundColor: grouped ? 'transparent' : colors.surface,
            opacity: pressed ? 0.65 : 1,
          },
        ]}
      >
        {grouped && <FieldMark symbol={grouped.symbol} colors={colors} />}
        <View style={styles.groupFieldBody}>
          {grouped && (
            <Text style={{ color: colors.muted, fontSize: 13 }}>{label}</Text>
          )}
          <Text
            style={[
              grouped ? styles.groupValue : styles.choiceLabel,
              { color: chosen ? colors.ink : colors.muted },
            ]}
          >
            {chosen?.label ??
              (options.length
                ? `Choose ${label.toLocaleLowerCase()}`
                : 'No options available')}
          </Text>
        </View>
        {(expanded || chosen) && (
          <Text accessible={false} style={{ color: colors.accent }}>
            {grouped ? '›' : 'Change'}
          </Text>
        )}
      </Pressable>
      {hint && <Notice>{hint}</Notice>}
      <Modal
        visible={expanded}
        presentationStyle="pageSheet"
        animationType="fade"
        allowSwipeDismissal
        onRequestClose={close}
      >
        {expanded && (
          <SafeAreaView
            accessibilityViewIsModal
            style={[
              styles.screen,
              styles.picker,
              { backgroundColor: palette.canvas },
            ]}
          >
            <View style={styles.pickerHeader}>
              <Text style={[styles.pickerTitle, { color: palette.ink }]}>
                {label}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={close}
                style={({ pressed }) => [
                  styles.pickerDonePill,
                  {
                    backgroundColor: palette.panel,
                    opacity: pressed ? 0.65 : 1,
                  },
                ]}
              >
                <Text
                  style={[styles.pickerDoneText, { color: palette.accent }]}
                >
                  Done
                </Text>
              </Pressable>
            </View>
            {options.length > 5 && (
              <View
                style={[
                  styles.pickerSearchBox,
                  { backgroundColor: palette.panel },
                ]}
              >
                <SymbolView
                  name="magnifyingglass"
                  size={15}
                  weight="medium"
                  tintColor={palette.muted}
                />
                <TextInput
                  accessibilityLabel={`Search ${label.toLocaleLowerCase()}`}
                  placeholder="Search by name"
                  placeholderTextColor={palette.muted}
                  clearButtonMode="while-editing"
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={query}
                  onChangeText={setQuery}
                  style={[styles.pickerSearchInput, { color: palette.ink }]}
                />
              </View>
            )}
            <FlatList
              data={visible}
              keyExtractor={({ id }) => id}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              automaticallyAdjustKeyboardInsets
              contentContainerStyle={styles.pickerListContent}
              ListEmptyComponent={
                <View style={styles.pickerEmpty}>
                  <Notice>No matches. Try a different name.</Notice>
                </View>
              }
              renderItem={({ item: { id, label: title }, index }) => {
                const isFirst = index === 0;
                const isLast = index === visible.length - 1;
                const isSelected = id === selected;
                const badge = isCategoryPicker
                  ? activityBadge('expense', title, title, dark)
                  : undefined;
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => {
                      onSelect(id);
                      close();
                    }}
                    style={({ pressed }) => [
                      styles.pickerRow,
                      {
                        backgroundColor: palette.panel,
                        borderTopLeftRadius: isFirst ? 22 : 0,
                        borderTopRightRadius: isFirst ? 22 : 0,
                        borderBottomLeftRadius: isLast ? 22 : 0,
                        borderBottomRightRadius: isLast ? 22 : 0,
                        opacity: pressed ? 0.65 : 1,
                      },
                      !isFirst && {
                        borderTopWidth: StyleSheet.hairlineWidth,
                        borderTopColor: palette.line,
                      },
                    ]}
                  >
                    {badge && (
                      <View
                        accessibilityElementsHidden
                        importantForAccessibility="no-hide-descendants"
                        style={[
                          styles.pickerBadge,
                          { backgroundColor: badge.bg },
                        ]}
                      >
                        <SymbolView
                          name={badge.symbol}
                          size={14}
                          weight="medium"
                          tintColor={badge.tint}
                        />
                      </View>
                    )}
                    <Text
                      style={[
                        styles.choiceLabel,
                        {
                          color: palette.ink,
                          fontWeight: isSelected ? '600' : '400',
                        },
                      ]}
                    >
                      {title}
                    </Text>
                    {isSelected && (
                      <SymbolView
                        name="checkmark"
                        size={14}
                        weight="semibold"
                        tintColor={palette.accent}
                      />
                    )}
                  </Pressable>
                );
              }}
            />
          </SafeAreaView>
        )}
      </Modal>
    </View>
  );
}

function PickerSeparator(): ReactElement {
  return <View style={{ height: 6 }} />;
}
export default function ManualLedgerScreen({
  compact = false,
  initialMode,
  initialAccountId,
  initialEntryId,
}: {
  compact?: boolean;
  initialMode?: string | undefined;
  initialAccountId?: string | undefined;
  initialEntryId?: string | undefined;
} = {}): ReactElement {
  const router = useRouter();
  const palette = usePalette();
  const dark = useColorScheme() === 'dark';
  const colors: Palette = compact
    ? {
        background: palette.canvas,
        surface: palette.panel,
        ink: palette.ink,
        muted: palette.muted,
        accent: palette.accent,
        onAccent: palette.onAccent,
      }
    : dark
      ? {
          background: '#111d16',
          surface: '#21352a',
          ink: '#eef8ef',
          muted: '#b4ccbc',
          accent: '#b7ebc7',
          onAccent: '#123520',
        }
      : {
          background: '#f4f7f1',
          surface: '#e7eee5',
          ink: '#17271d',
          muted: '#466353',
          accent: '#21583c',
          onAccent: '#ffffff',
        };
  const ink = { color: colors.ink };
  const [snapshot, setSnapshot] = useState<LedgerSnapshot>();
  const [status, setStatus] = useState('Opening ledger…');
  const [busy, setBusy] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [mode, setMode] = useState<Mode>('account');
  const [name, setName] = useState('');
  const [subtype, setSubtype] =
    useState<(typeof accountSubtypes)[number]>('bank');
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState(initialAccountId ?? '');
  const [destinationId, setDestinationId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [originalId, setOriginalId] = useState('');
  const [refundCategoryId, setRefundCategoryId] = useState('');
  const [date, setDate] = useState(() => bangkokDate(new Date()));
  const [note, setNote] = useState('');
  const [merchant, setMerchant] = useState('');
  const [splits, setSplits] = useState<readonly SplitDraft[]>([]);
  const [editingId, setEditingId] = useState('');
  const [editUnavailable, setEditUnavailable] = useState(false);
  const [search, setSearch] = useState('');
  const [showCorrections, setShowCorrections] = useState(false);
  const [showCategoryTotals, setShowCategoryTotals] = useState(false);
  const [fee, setFee] = useState('');
  const [historyLimit, setHistoryLimit] = useState(20);
  const [managedId, setManagedId] = useState('');
  const [categoryKind, setCategoryKind] = useState<'expense' | 'income'>(
    'expense',
  );
  const [parentId, setParentId] = useState('');
  const writing = useRef(false);
  const splitSequence = useRef(0);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const recordY = useRef(0);
  const pending = useRef<{ id: string; request: string } | null>(null);

  const openDraft = useEffectEvent((value: LedgerSnapshot) => {
    setSnapshot(value);
    setStatus('');
    const account = value.accounts.find(({ id }) => id === initialAccountId);
    const hasActiveAccount = value.accounts.some(
      ({ kind, archived_at }) =>
        (kind === 'asset' || kind === 'liability') && !archived_at,
    );
    const requested = modes.find(({ id }) => id === initialMode)?.id;
    if (compact && !initialAccountId && !initialEntryId) {
      const recentExpense = filterActivity(value, { kind: 'expense' })[0];
      const recentAccount = recentExpense?.postings.find(
        ({ signedMinor }) => signedMinor < 0,
      )?.accountId;
      if (recentAccount) setAccountId(recentAccount);
    }
    setMode(
      requested === 'expense' && !hasActiveAccount
        ? 'account'
        : (requested ?? (hasActiveAccount ? 'expense' : 'account')),
    );
    if (requested === 'manage' && account) {
      setManagedId(account.id);
      setName(account.name);
    }
    if (initialEntryId) {
      const entry = value.entries.find(({ id }) => id === initialEntryId);
      if (
        !entry ||
        value.entries.some(
          ({ reversal_of }) => reversal_of === initialEntryId,
        ) ||
        !beginEdit(entry, value.accounts)
      ) {
        setEditUnavailable(true);
        setStatus('This transaction is unavailable for editing.');
      } else {
        setEditUnavailable(false);
      }
    }
  });

  useEffect(() => {
    let active = true;
    void loadManualLedger().then(
      (value) => {
        if (!active) return;
        openDraft(value);
      },
      () => {
        if (active)
          setStatus(
            'Could not open the encrypted ledger. Unlock the iPhone and retry.',
          );
      },
    );
    return () => {
      active = false;
    };
  }, [loadAttempt]);

  async function save(command: ManualCommand): Promise<void> {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setStatus('');
    try {
      const request = JSON.stringify(command);
      if (pending.current?.request !== request)
        pending.current = { id: await newManualCommandID(), request };
      const id = pending.current.id;
      const saved = await submitManualCommand(id, command);
      pending.current = null;
      if (compact) {
        dismiss();
        return;
      }
      setSnapshot(saved);
      if (command.kind === 'account') {
        setName('');
        setMode('expense');
      }
      if (command.kind === 'edit') {
        setEditingId('');
      }
      if (command.kind !== 'undo' && command.kind !== 'undoEdit') {
        setAmount('');
        setNote('');
        setFee('');
        setMerchant('');
        setSplits([]);
      }
      setStatus(
        command.kind === 'undo'
          ? 'Transaction undone.'
          : command.kind === 'undoEdit'
            ? 'Previous version restored.'
            : command.kind === 'edit'
              ? 'Transaction updated.'
              : 'Saved.',
      );
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : 'Could not save this transaction.',
      );
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  const accounts = snapshot?.accounts ?? [];
  const entries = snapshot?.entries ?? [];
  const reversed = new Set(entries.map((entry) => entry.reversal_of));
  const replaced = new Set(entries.map((entry) => entry.replaces_id));
  const walletAccounts = accounts.filter(
    ({ kind }) => kind === 'asset' || kind === 'liability',
  );
  const accountNames = new Map(accounts.map(({ id, name }) => [id, name]));
  const categoryName = ({
    name: label,
    parent_id,
  }: (typeof accounts)[number]): string =>
    parent_id ? `${accountNames.get(parent_id) ?? ''} / ${label}` : label;
  const managed = accounts.find(({ id }) => id === managedId);
  const topCategories = accounts.filter(
    ({ kind, parent_id, archived_at }) =>
      kind === categoryKind && !parent_id && !archived_at,
  );
  const sources = walletAccounts
    .filter(
      ({ kind, archived_at }) =>
        !archived_at &&
        (mode === 'expense' || mode === 'reconcile' || kind === 'asset'),
    )
    .map(({ id, name: label }) => ({ id, label }));
  const source =
    sources.find(({ id }) => id === accountId)?.id ?? sources[0]?.id ?? '';
  const destinations = walletAccounts
    .filter(
      ({ id, kind, archived_at }) =>
        !archived_at &&
        id !== source &&
        kind === (mode === 'cardPayment' ? 'liability' : 'asset'),
    )
    .map(({ id, name: label }) => ({ id, label }));
  const destination =
    destinations.find(({ id }) => id === destinationId)?.id ??
    destinations[0]?.id ??
    '';
  const categories = accounts
    .filter(({ kind, archived_at }) => kind === mode && !archived_at)
    .map((account) => ({ id: account.id, label: categoryName(account) }));
  const defaultCategory =
    mode === 'expense' ? 'expense:general' : 'income:general';
  const merchantText = merchant.toLowerCase();
  const suggestedCategory = snapshot?.merchantRules.find(
    (rule) =>
      rule.transaction_kind === mode &&
      rule.keyword.trim() &&
      merchantText.includes(rule.keyword.trim().toLowerCase()) &&
      categories.some(({ id }) => id === rule.category_id),
  )?.category_id;
  const category =
    categories.find(({ id }) => id === categoryId)?.id ??
    suggestedCategory ??
    defaultCategory;
  const expenses = entries
    .filter(({ id, kind }) => kind === 'expense' && !reversed.has(id))
    .map(({ id, merchant: payee, note: label, amount_minor, local_date }) => ({
      id,
      label: [payee || label, local_date, formatSatang(amount_minor)]
        .filter(Boolean)
        .join(' · '),
    }));
  const original =
    expenses.find(({ id }) => id === originalId)?.id ?? expenses[0]?.id ?? '';
  const refundCategories =
    entries
      .find(({ id }) => id === original)
      ?.postings.filter(({ signedMinor }) => signedMinor > 0)
      .map(({ accountId: id }) => ({
        id,
        label: accountNames.get(id) ?? id,
      })) ?? [];
  const refundCategory =
    refundCategories.length === 1
      ? refundCategories[0]?.id
      : refundCategories.find(({ id }) => id === refundCategoryId)?.id;
  const query = search.trim().toLocaleLowerCase();
  const activity = entries.filter(
    (entry) =>
      (showCorrections ||
        (entry.kind !== 'reversal' && !reversed.has(entry.id))) &&
      [
        entryLabels[entry.kind],
        entry.merchant,
        entry.note,
        entry.local_date,
        ...entry.postings.map(({ accountId: id }) => accountNames.get(id)),
      ].some((field) => field?.toLocaleLowerCase().includes(query)),
  );
  const movingMoney = mode === 'transfer' || mode === 'cardPayment';
  const categorized = mode === 'expense' || mode === 'income';
  const showAmountHero =
    compact && transactionModes.some(({ id }) => id === mode);
  const entrySurface = dark ? palette.panel : '#F4F4F5';
  const transactionLabel = modes.find(({ id }) => id === mode)?.label;
  const compactChoices = transactionModes.map((choice) =>
    choice.id === 'cardPayment' ? { ...choice, label: 'Pay Card' } : choice,
  );
  const selectedDate = new Date(date + 'T00:00:00Z');
  const prettyDate =
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(selectedDate.getTime()) &&
    selectedDate.toISOString().slice(0, 10) === date
      ? dateDisplay.format(selectedDate)
      : undefined;
  let amountLabel: string | undefined;
  if (showAmountHero && amount.trim()) {
    try {
      const minor = parseBaht(amount);
      if (minor > 0) amountLabel = formatSatang(minor);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
    }
  }
  const matched = Boolean(
    suggestedCategory &&
    category === suggestedCategory &&
    category !== categoryId,
  );
  function groupField(
    symbol: SFSymbol,
    separated = true,
    badge?: string,
  ): GroupedField | undefined {
    return showAmountHero
      ? {
          symbol,
          ...(separated ? { line: palette.line } : {}),
          ...(badge ? { badge } : {}),
        }
      : undefined;
  }

  function toggleSplit(enabled: boolean): void {
    if (enabled) {
      setSplits([splitDraft(category), splitDraft()]);
    } else if (splits.some((split) => split.amount.trim())) {
      Alert.alert(
        'Remove the split?',
        'This will clear the split amounts in this draft.',
        [
          { text: 'Keep split', style: 'cancel' },
          {
            text: 'Remove split',
            style: 'destructive',
            onPress: () => setSplits([]),
          },
        ],
      );
    } else {
      setSplits([]);
    }
  }
  const canSave =
    mode === 'account' || mode === 'category' || mode === 'manage'
      ? Boolean(name.trim())
      : Boolean(
          amount.trim() &&
          (mode === 'refund'
            ? original && refundCategory
            : source && (!movingMoney || destination)),
        );
  const amountField = mode !== 'manage' &&
    mode !== 'category' &&
    !showAmountHero && (
      <Field
        label={
          mode === 'account'
            ? 'Opening amount in baht (optional)'
            : mode === 'reconcile'
              ? 'Observed balance in baht'
              : 'Amount in baht'
        }
        value={amount}
        change={setAmount}
        colors={colors}
        numeric={mode !== 'reconcile'}
      />
    );
  const formVisible = Boolean(snapshot && !editUnavailable);
  const saveDisabled = !canSave || busy || (mode === 'manage' && !managed);
  const saveLabel =
    mode === 'account'
      ? 'Create account'
      : mode === 'category'
        ? 'Create category'
        : mode === 'manage'
          ? 'Save name'
          : mode === 'reconcile'
            ? 'Review difference'
            : editingId
              ? 'Save changes'
              : showAmountHero && transactionLabel
                ? `Save ${transactionLabel}`
                : 'Save transaction';
  const recordedBalance =
    mode === 'reconcile' ? snapshot?.summary.balances.get(source) : undefined;
  let difference: number | undefined;
  if (recordedBalance !== undefined && amount.trim()) {
    try {
      difference = reconciliationDifference(amount, recordedBalance);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
    }
  }

  function dismiss(): void {
    if (router.canDismiss()) router.dismiss();
    else router.replace('/');
  }

  function saveTransaction(transaction: EditableTransaction): void {
    void save(
      editingId
        ? { kind: 'edit', journalId: editingId, replacement: transaction }
        : transaction,
    );
  }

  function splitDraft(categoryId = '', amount = ''): SplitDraft {
    return { rowId: splitSequence.current++, categoryId, amount };
  }

  function beginEdit(
    entry: Entry,
    currentAccounts: LedgerSnapshot['accounts'] = accounts,
  ): boolean {
    if (
      entry.kind !== 'income' &&
      entry.kind !== 'expense' &&
      entry.kind !== 'transfer' &&
      entry.kind !== 'cardPayment'
    )
      return false;
    if (
      entry.postings.some(({ accountId: id }) =>
        currentAccounts.some(
          (account) => account.id === id && account.archived_at,
        ),
      )
    ) {
      if (!compact)
        Alert.alert('Restore the archived account or category before editing.');
      return false;
    }
    const funding = entry.postings.find(({ signedMinor }) =>
      entry.kind === 'income' ? signedMinor > 0 : signedMinor < 0,
    );
    const categoriesInEntry = entry.postings.filter(({ accountId: id }) =>
      currentAccounts.some(
        ({ id: account, kind }) =>
          account === id && (kind === 'income' || kind === 'expense'),
      ),
    );
    const destinationInEntry = entry.postings.find(
      ({ accountId: id, signedMinor }) =>
        signedMinor > 0 &&
        currentAccounts.some(
          (account) =>
            account.id === id &&
            (account.kind === 'asset' || account.kind === 'liability'),
        ),
    );
    setEditingId(entry.id);
    setMode(entry.kind);
    setAccountId(funding?.accountId ?? '');
    setCategoryId(categoriesInEntry[0]?.accountId ?? '');
    setDestinationId(destinationInEntry?.accountId ?? '');
    setAmount(bahtInput(entry.amount_minor));
    setDate(entry.local_date);
    setNote(entry.note);
    setMerchant(entry.merchant);
    setFee(
      entry.kind === 'transfer' && categoriesInEntry[0]
        ? bahtInput(categoriesInEntry[0].signedMinor)
        : '',
    );
    setSplits(
      entry.kind === 'expense' && categoriesInEntry.length > 1
        ? categoriesInEntry.map(({ accountId: id, signedMinor }) =>
            splitDraft(id, bahtInput(signedMinor)),
          )
        : [],
    );
    setStatus('');
    scroll.current?.scrollTo({ y: recordY.current });
    return true;
  }

  function submit(): void {
    Keyboard.dismiss();
    switch (mode) {
      case 'manage':
        if (managed)
          void save({ kind: 'renameAccount', accountId: managed.id, name });
        break;
      case 'category':
        void save({
          kind: 'category',
          name,
          categoryKind,
          ...(parentId ? { parentId } : {}),
        });
        break;
      case 'reconcile': {
        const expectedMinor = snapshot?.summary.balances.get(source);
        if (expectedMinor === undefined) return;
        try {
          const difference = reconciliationDifference(amount, expectedMinor);
          const command: ManualCommand = {
            kind: 'reconcile',
            accountId: source,
            date: bangkokDate(new Date()),
            observed: amount,
            expectedMinor,
          };
          Alert.alert(
            'Confirm observed balance',
            `Ledger ${formatSatang(expectedMinor)} · Observed ${formatSatang(expectedMinor + difference)} · Difference ${formatSatang(difference)}`,
            [
              { text: 'Cancel', style: 'cancel' },
              {
                text: difference ? 'Post adjustment' : 'Record match',
                onPress: () => void save(command),
              },
            ],
          );
        } catch (error) {
          setStatus(
            error instanceof Error
              ? error.message
              : 'Enter a valid observed balance.',
          );
        }
        break;
      }
      case 'account':
        void save({ kind: mode, name, subtype, date, opening: amount });
        break;
      case 'income':
        saveTransaction({
          kind: mode,
          accountId: source,
          categoryId: category,
          date,
          amount,
          note,
          merchant,
        });
        break;
      case 'expense':
        saveTransaction({
          kind: mode,
          accountId: source,
          date,
          amount,
          note,
          merchant,
          ...(splits.length
            ? {
                splits: splits.map(({ categoryId, amount }) => ({
                  categoryId,
                  amount,
                })),
              }
            : { categoryId: category }),
        });
        break;
      case 'transfer':
      case 'cardPayment':
        saveTransaction({
          kind: mode,
          fromId: source,
          toId: destination,
          date,
          amount,
          note,
          ...(mode === 'transfer' ? { fee } : {}),
        });
        break;
      case 'refund':
        if (refundCategory)
          void save({
            kind: mode,
            originalId: original,
            categoryId: refundCategory,
            date,
            amount,
            note,
          });
        break;
    }
  }

  return (
    <SafeAreaView
      edges={['bottom', 'left', 'right']}
      style={[
        styles.screen,
        {
          backgroundColor:
            showAmountHero && !dark ? palette.panel : colors.background,
        },
      ]}
    >
      <KeyboardAvoidingView
        style={styles.screen}
        behavior="padding"
        enabled={compact && Platform.OS === 'ios'}
      >
        <ScrollView
          ref={scroll}
          contentContainerStyle={styles.content}
          contentInsetAdjustmentBehavior={compact ? 'never' : 'automatic'}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets={!compact}
        >
          {compact ? (
            <Stack.Screen
              options={{
                title: initialEntryId
                  ? 'Edit transaction'
                  : mode === 'account'
                    ? 'New account'
                    : mode === 'reconcile'
                      ? 'Reconcile'
                      : mode === 'manage'
                        ? 'Manage'
                        : mode === 'category'
                          ? 'New category'
                          : 'Quick Add',
                headerBackVisible: false,
              }}
            >
              <Stack.Toolbar placement="left">
                <Stack.Toolbar.Button disabled={busy} onPress={dismiss}>
                  Cancel
                </Stack.Toolbar.Button>
              </Stack.Toolbar>
              <Stack.Toolbar placement="right">
                <Stack.Toolbar.Button
                  hidden={!formVisible}
                  disabled={saveDisabled}
                  onPress={submit}
                  variant="prominent"
                  tintColor={showAmountHero ? palette.ink : undefined}
                >
                  Save
                </Stack.Toolbar.Button>
              </Stack.Toolbar>
            </Stack.Screen>
          ) : (
            <>
              <View style={styles.options}>
                <Link href="/checks" dismissTo style={[styles.link, ink]}>
                  Checks
                </Link>
                <Link href="/financial-core" style={[styles.link, ink]}>
                  Sample ledger
                </Link>
              </View>
              <Text accessibilityRole="header" style={[styles.title, ink]}>
                Spendy ledger
              </Text>
              <Text style={{ color: colors.muted }}>
                Use test accounts and amounts while recovery is in development.
              </Text>
            </>
          )}
          {!snapshot || editUnavailable ? (
            !editUnavailable && (
              <Button
                title="Reload ledger"
                onPress={() => setLoadAttempt((attempt) => attempt + 1)}
              />
            )
          ) : (
            <>
              {!compact && (
                <>
                  <View
                    style={[styles.panel, { backgroundColor: colors.surface }]}
                  >
                    <Text style={{ color: colors.muted }}>Net worth</Text>
                    <Text style={[styles.balance, ink]}>
                      {formatSatang(snapshot.summary.netWorthMinor)}
                    </Text>
                    <Text style={ink}>
                      Income {formatSatang(snapshot.summary.incomeMinor)} ·
                      Spending {formatSatang(snapshot.summary.spendingMinor)}
                    </Text>
                  </View>
                  <Button
                    title={
                      showCategoryTotals
                        ? 'Hide category totals'
                        : 'Show category totals'
                    }
                    onPress={() => setShowCategoryTotals((visible) => !visible)}
                  />
                  {showCategoryTotals &&
                    (['income', 'expense'] as const).map((kind) => (
                      <View
                        key={kind}
                        style={[
                          styles.panel,
                          { backgroundColor: colors.surface },
                        ]}
                      >
                        <Text
                          accessibilityRole="header"
                          style={[styles.heading, ink]}
                        >
                          {kind === 'income'
                            ? 'Income by category'
                            : 'Spending by category'}
                        </Text>
                        {accounts
                          .filter(
                            (account) =>
                              account.kind === kind && !account.parent_id,
                          )
                          .flatMap((account) => [
                            account,
                            ...accounts.filter(
                              ({ parent_id }) => parent_id === account.id,
                            ),
                          ])
                          .map((account) => (
                            <View key={account.id} style={styles.row}>
                              <Text
                                style={[
                                  styles.flex,
                                  ink,
                                  account.parent_id && { paddingLeft: 16 },
                                ]}
                              >
                                {account.name}
                                {account.archived_at ? ' · Archived' : ''}
                              </Text>
                              <Text style={ink}>
                                {formatSatang(
                                  snapshot.summary.categoryTotals.get(
                                    account.id,
                                  ) ?? 0,
                                )}
                              </Text>
                            </View>
                          ))}
                      </View>
                    ))}
                  <Text
                    accessibilityRole="header"
                    style={[styles.heading, ink]}
                  >
                    Accounts
                  </Text>
                  {walletAccounts.length ? (
                    walletAccounts.map(
                      ({ id, name: label, kind, archived_at }) => (
                        <View key={id} style={styles.row}>
                          <Text style={[styles.flex, ink]}>
                            {label}
                            {archived_at ? ' · Archived' : ''}
                            {kind === 'liability' ? ' · Outstanding' : ''}
                          </Text>
                          <Text style={ink}>
                            {formatSatang(
                              snapshot.summary.balances.get(id) ?? 0,
                            )}
                          </Text>
                        </View>
                      ),
                    )
                  ) : (
                    <Text style={ink}>Add your first account below.</Text>
                  )}
                  <Text
                    accessibilityRole="header"
                    style={[styles.heading, ink]}
                    onLayout={(event) => {
                      recordY.current = event.nativeEvent.layout.y;
                    }}
                  >
                    {editingId ? 'Edit transaction' : 'Record'}
                  </Text>
                </>
              )}
              {editingId && !compact && (
                <Button
                  title="Cancel edit"
                  disabled={busy}
                  onPress={() => {
                    setEditingId('');
                    setAmount('');
                    setNote('');
                    setMerchant('');
                    setFee('');
                    setSplits([]);
                    setDate(bangkokDate(new Date()));
                  }}
                />
              )}
              {showAmountHero && (
                <Panel
                  style={{
                    backgroundColor: entrySurface,
                    alignItems: 'center',
                    paddingVertical: 17,
                    gap: 4,
                  }}
                >
                  <Text style={{ color: colors.muted, fontSize: 14 }}>
                    Amount (THB)
                  </Text>
                  <View style={styles.amountLine}>
                    <Text
                      accessible={false}
                      style={{
                        color: colors.muted,
                        fontSize: 29,
                        fontWeight: '600',
                      }}
                    >
                      ฿
                    </Text>
                    <TextInput
                      accessibilityLabel="Amount in baht"
                      value={amount}
                      onChangeText={setAmount}
                      keyboardType="decimal-pad"
                      placeholder="0.00"
                      placeholderTextColor={colors.muted}
                      style={[styles.amountHero, ink]}
                    />
                  </View>
                  <Text
                    style={{
                      color: colors.muted,
                      fontSize: 13,
                      textAlign: 'center',
                    }}
                  >
                    {prettyDate
                      ? `Bangkok (ICT) · ${prettyDate}`
                      : 'Bangkok (ICT)'}
                  </Text>
                </Panel>
              )}
              {(!compact || (!initialEntryId && showAmountHero)) && (
                <Options
                  options={compact ? compactChoices : modes}
                  selected={mode}
                  colors={
                    showAmountHero
                      ? {
                          ...colors,
                          surface: entrySurface,
                          accent: palette.ink,
                          onAccent: palette.panel,
                        }
                      : colors
                  }
                  segmented={showAmountHero}
                  onSelect={(id) => {
                    const selected = modes.find(
                      (candidate) => candidate.id === id,
                    );
                    if (selected && selected.id !== mode) {
                      if (editingId) setDate(bangkokDate(new Date()));
                      setEditingId('');
                      setMode(selected.id);
                      setName(
                        selected.id === 'manage' ? (managed?.name ?? '') : '',
                      );
                      setAmount('');
                      setNote('');
                      setFee('');
                      setMerchant('');
                      setSplits([]);
                      setStatus('');
                    }
                  }}
                />
              )}
              {mode === 'manage' && (
                <View style={styles.sectionGap}>
                  <View
                    style={[
                      styles.entryGroup,
                      { backgroundColor: entrySurface },
                    ]}
                  >
                    <ChoiceField
                      label="Account or category"
                      options={accounts.map((account) => ({
                        id: account.id,
                        label:
                          categoryName(account) +
                          (account.archived_at ? ' · Archived' : ''),
                      }))}
                      selected={managedId}
                      colors={colors}
                      grouped={{ symbol: 'building.columns' }}
                      onSelect={(id) => {
                        setManagedId(id);
                        setName(
                          accounts.find((account) => account.id === id)?.name ??
                            '',
                        );
                      }}
                    />
                    {managed && (
                      <Field
                        label="Name"
                        value={name}
                        change={setName}
                        colors={colors}
                        grouped={{ symbol: 'pencil', line: palette.line }}
                      />
                    )}
                  </View>
                  {managed && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ disabled: busy }}
                      disabled={busy}
                      onPress={() =>
                        void save({
                          kind: 'setArchived',
                          accountId: managed.id,
                          archived: !managed.archived_at,
                        })
                      }
                      style={({ pressed }) => [
                        styles.themePill,
                        {
                          backgroundColor: managed.archived_at
                            ? dark
                              ? '#1A332A'
                              : '#E8F6F0'
                            : dark
                              ? '#3B1E22'
                              : '#FDECEE',
                          opacity: pressed || busy ? 0.6 : 1,
                        },
                      ]}
                    >
                      <SymbolView
                        name={
                          managed.archived_at
                            ? 'arrow.uturn.backward'
                            : 'archivebox'
                        }
                        size={15}
                        weight="medium"
                        tintColor={
                          managed.archived_at ? palette.positive : palette.spend
                        }
                      />
                      <Text
                        style={[
                          styles.themePillText,
                          {
                            color: managed.archived_at
                              ? palette.positive
                              : palette.spend,
                          },
                        ]}
                      >
                        {managed.archived_at
                          ? 'Restore account'
                          : 'Archive account'}
                      </Text>
                    </Pressable>
                  )}
                </View>
              )}
              {mode === 'category' && (
                <>
                  <Field
                    label="Category name"
                    value={name}
                    change={setName}
                    colors={colors}
                  />
                  <Options
                    options={[
                      { id: 'expense', label: 'Expense category' },
                      { id: 'income', label: 'Income category' },
                    ]}
                    selected={categoryKind}
                    colors={colors}
                    onSelect={(id) => {
                      if (id === 'expense' || id === 'income') {
                        setCategoryKind(id);
                        setParentId('');
                      }
                    }}
                  />
                  <ChoiceField
                    label="Parent category"
                    options={[
                      { id: '', label: 'None' },
                      ...topCategories.map(({ id, name: label }) => ({
                        id,
                        label,
                      })),
                    ]}
                    selected={parentId}
                    onSelect={setParentId}
                    colors={colors}
                  />
                </>
              )}
              {mode === 'account' && (
                <>
                  <Field
                    label="Account name"
                    value={name}
                    change={setName}
                    colors={colors}
                  />
                  <Options
                    options={accountSubtypes.map((id) => ({ id, label: id }))}
                    selected={subtype}
                    colors={colors}
                    onSelect={(id) => {
                      const selected = accountSubtypes.find(
                        (candidate) => candidate === id,
                      );
                      if (selected) setSubtype(selected);
                    }}
                  />
                </>
              )}
              {compact &&
                mode !== 'refund' &&
                mode !== 'reconcile' &&
                amountField}
              {compact && mode === 'reconcile' && (
                <View
                  style={[styles.entryGroup, { backgroundColor: entrySurface }]}
                >
                  <ChoiceField
                    label="Account"
                    options={sources}
                    selected={source}
                    onSelect={setAccountId}
                    colors={colors}
                    grouped={{ symbol: 'building.columns' }}
                  />
                </View>
              )}
              {compact && mode === 'reconcile' && (
                <Panel
                  style={{
                    ...styles.reconcileCard,
                    backgroundColor: entrySurface,
                  }}
                >
                  {recordedBalance !== undefined && (
                    <View style={styles.reconcileRow}>
                      <Text style={{ color: palette.muted, fontSize: 14 }}>
                        Recorded balance
                      </Text>
                      <Text
                        style={[styles.reconcileMoney, { color: palette.ink }]}
                      >
                        {formatSatang(recordedBalance)}
                      </Text>
                    </View>
                  )}
                  <View
                    style={{
                      borderTopWidth:
                        recordedBalance !== undefined
                          ? StyleSheet.hairlineWidth
                          : 0,
                      borderTopColor: palette.line,
                      paddingTop: recordedBalance !== undefined ? 10 : 0,
                    }}
                  >
                    {amountField}
                  </View>
                  {difference !== undefined && (
                    <View
                      style={[
                        styles.reconcilePill,
                        {
                          backgroundColor: difference
                            ? dark
                              ? '#3A2E1A'
                              : '#FEF3E2'
                            : dark
                              ? '#1A332A'
                              : '#E8F6F0',
                        },
                      ]}
                    >
                      <SymbolView
                        name={
                          difference
                            ? 'exclamationmark.circle'
                            : 'checkmark.circle'
                        }
                        size={14}
                        weight="semibold"
                        tintColor={
                          difference ? palette.warning : palette.positive
                        }
                      />
                      <Text
                        style={{
                          color: difference
                            ? palette.warning
                            : palette.positive,
                          fontSize: 13,
                          fontWeight: '600',
                        }}
                      >
                        {difference
                          ? `Adjustment needed · ${formatSatang(difference)}`
                          : 'Balances match'}
                      </Text>
                    </View>
                  )}
                </Panel>
              )}
              {((!compact && mode === 'reconcile') ||
                showAmountHero ||
                mode === 'expense' ||
                mode === 'income' ||
                mode === 'transfer' ||
                mode === 'cardPayment' ||
                mode === 'refund' ||
                mode === 'account') && (
                <View
                  style={
                    showAmountHero
                      ? [styles.entryGroup, { backgroundColor: entrySurface }]
                      : styles.entryFields
                  }
                >
                  {(movingMoney ||
                    categorized ||
                    (!compact && mode === 'reconcile')) && (
                    <ChoiceField
                      label={movingMoney ? 'From account' : 'Account'}
                      options={sources}
                      selected={source}
                      onSelect={setAccountId}
                      colors={colors}
                      grouped={groupField('building.columns', false)}
                    />
                  )}
                  {movingMoney && (
                    <>
                      <ChoiceField
                        label="To account"
                        grouped={groupField('arrow.right')}
                        options={destinations}
                        selected={destination}
                        onSelect={setDestinationId}
                        colors={colors}
                      />
                      {!destination && (
                        <Text style={ink}>
                          Add another eligible account to continue.
                        </Text>
                      )}
                    </>
                  )}
                  {categorized && (
                    <Field
                      label={
                        showAmountHero ? 'Merchant' : 'Merchant (optional)'
                      }
                      placeholder={showAmountHero ? 'Optional' : undefined}
                      grouped={groupField(
                        'storefront',
                        true,
                        matched ? 'Rule matched' : undefined,
                      )}
                      value={merchant}
                      change={setMerchant}
                      colors={colors}
                    />
                  )}
                  {categorized && splits.length === 0 && (
                    <ChoiceField
                      label="Category"
                      grouped={groupField('tag')}
                      options={categories}
                      selected={category}
                      onSelect={setCategoryId}
                      colors={colors}
                      {...(!showAmountHero && matched
                        ? { hint: 'Suggested from your merchant rules' }
                        : {})}
                    />
                  )}
                  {mode === 'refund' && (
                    <>
                      <ChoiceField
                        label="Original expense"
                        grouped={groupField('arrow.uturn.backward', false)}
                        options={expenses}
                        selected={original}
                        onSelect={(id) => {
                          setOriginalId(id);
                          setRefundCategoryId('');
                        }}
                        colors={colors}
                      />
                      {!original && (
                        <Text style={ink}>
                          Record an expense before adding its refund.
                        </Text>
                      )}
                      {refundCategories.length > 1 && (
                        <ChoiceField
                          label="Category to refund"
                          grouped={groupField('tag')}
                          options={refundCategories}
                          selected={refundCategory ?? ''}
                          onSelect={setRefundCategoryId}
                          colors={colors}
                        />
                      )}
                    </>
                  )}
                  {(!compact || mode === 'refund') && amountField}
                  {mode === 'transfer' && (
                    <Field
                      label="Fee in baht (optional)"
                      grouped={groupField('banknote')}
                      value={fee}
                      change={setFee}
                      colors={colors}
                      numeric
                    />
                  )}
                  {mode !== 'manage' &&
                    mode !== 'category' &&
                    mode !== 'reconcile' && (
                      <Field
                        label={showAmountHero ? 'Date' : 'Date (YYYY-MM-DD)'}
                        display={showAmountHero ? prettyDate : undefined}
                        placeholder={showAmountHero ? 'YYYY-MM-DD' : undefined}
                        grouped={groupField('calendar', true, 'ICT')}
                        value={date}
                        change={setDate}
                        colors={colors}
                      />
                    )}
                  {mode !== 'account' &&
                    mode !== 'manage' &&
                    mode !== 'category' &&
                    mode !== 'reconcile' && (
                      <Field
                        label={showAmountHero ? 'Note' : 'Note (optional)'}
                        placeholder={
                          showAmountHero ? 'Optional memo' : undefined
                        }
                        grouped={groupField('note.text')}
                        value={note}
                        change={setNote}
                        colors={colors}
                      />
                    )}
                </View>
              )}
              {mode === 'expense' && (
                <>
                  {showAmountHero && (
                    <View
                      style={[
                        styles.splitCard,
                        { backgroundColor: entrySurface },
                      ]}
                    >
                      <View style={styles.splitHeaderRow}>
                        <View style={styles.groupFieldBody}>
                          <Text style={[styles.groupValue, ink]}>
                            Split across categories
                          </Text>
                          <Text style={{ color: colors.muted, fontSize: 13 }}>
                            {amountLabel
                              ? `Divide ${amountLabel} across categories`
                              : 'Divide this expense across categories'}
                          </Text>
                        </View>
                        <Switch
                          accessibilityLabel="Split across categories"
                          value={splits.length > 0}
                          onValueChange={toggleSplit}
                          disabled={busy}
                          trackColor={{ true: palette.positive }}
                        />
                      </View>
                      {splits.length > 0 &&
                        (() => {
                          let targetMinor = 0;
                          try {
                            if (amount.trim()) targetMinor = parseBaht(amount);
                          } catch {
                            targetMinor = 0;
                          }
                          let splitSum = 0;
                          for (const s of splits) {
                            try {
                              if (s.amount.trim())
                                splitSum += parseBaht(s.amount);
                            } catch {
                              continue;
                            }
                          }
                          const remaining = targetMinor - splitSum;
                          const exact = targetMinor > 0 && remaining === 0;
                          const over = remaining < 0;
                          return (
                            <View
                              style={[
                                styles.splitItemsWrap,
                                { borderTopColor: palette.line },
                              ]}
                            >
                              <View style={styles.splitMetaRow}>
                                <Text
                                  style={{
                                    color: colors.muted,
                                    fontSize: 13,
                                    fontWeight: '500',
                                  }}
                                >
                                  Split items
                                </Text>
                                <View
                                  style={[
                                    styles.remainingPill,
                                    {
                                      backgroundColor: over
                                        ? palette.spend + '1A'
                                        : exact
                                          ? palette.positive + '1A'
                                          : palette.accent + '14',
                                    },
                                  ]}
                                >
                                  <Text
                                    style={[
                                      styles.remainingText,
                                      {
                                        color: over
                                          ? palette.spend
                                          : exact
                                            ? palette.positive
                                            : palette.ink,
                                      },
                                    ]}
                                  >
                                    {exact
                                      ? 'Matched'
                                      : `Remaining ${formatSatang(remaining)}`}
                                  </Text>
                                </View>
                              </View>
                              {splits.map((split, index) => (
                                <View key={split.rowId} style={styles.splitRow}>
                                  <View
                                    style={[
                                      styles.splitIndex,
                                      { backgroundColor: colors.ink + '0C' },
                                    ]}
                                  >
                                    <Text
                                      style={{
                                        color: colors.muted,
                                        fontSize: 12,
                                        fontWeight: '600',
                                      }}
                                    >
                                      {index + 1}
                                    </Text>
                                  </View>
                                  <View style={styles.splitRowBody}>
                                    <ChoiceField
                                      label={`Split ${index + 1} category`}
                                      options={categories}
                                      selected={split.categoryId}
                                      onSelect={(id) =>
                                        setSplits((current) =>
                                          current.map((row) =>
                                            row.rowId === split.rowId
                                              ? { ...row, categoryId: id }
                                              : row,
                                          ),
                                        )
                                      }
                                      colors={colors}
                                    />
                                    <View style={styles.splitAmountRow}>
                                      <View
                                        style={[
                                          styles.splitAmountBox,
                                          { borderColor: palette.line },
                                        ]}
                                      >
                                        <Text
                                          style={{
                                            color: colors.muted,
                                            fontSize: 14,
                                            fontWeight: '600',
                                          }}
                                        >
                                          ฿
                                        </Text>
                                        <TextInput
                                          accessibilityLabel={`Split ${index + 1} amount in baht`}
                                          keyboardType="decimal-pad"
                                          placeholder="0.00"
                                          placeholderTextColor={colors.muted}
                                          value={split.amount}
                                          onChangeText={(value) =>
                                            setSplits((current) =>
                                              current.map((row) =>
                                                row.rowId === split.rowId
                                                  ? { ...row, amount: value }
                                                  : row,
                                              ),
                                            )
                                          }
                                          style={[styles.splitAmountInput, ink]}
                                        />
                                      </View>
                                      <Pressable
                                        accessibilityRole="button"
                                        accessibilityLabel={`Remove split ${index + 1}`}
                                        onPress={() =>
                                          setSplits((current) =>
                                            current.filter(
                                              (row) =>
                                                row.rowId !== split.rowId,
                                            ),
                                          )
                                        }
                                        style={({ pressed }) => [
                                          styles.splitDelete,
                                          { opacity: pressed ? 0.5 : 1 },
                                        ]}
                                      >
                                        <SymbolView
                                          name="trash"
                                          size={16}
                                          weight="medium"
                                          tintColor={colors.muted}
                                        />
                                      </Pressable>
                                    </View>
                                  </View>
                                </View>
                              ))}
                              <Pressable
                                accessibilityRole="button"
                                onPress={() =>
                                  setSplits([...splits, splitDraft()])
                                }
                                style={({ pressed }) => [
                                  styles.addSplitBtn,
                                  {
                                    borderColor: palette.line,
                                    backgroundColor: palette.canvas,
                                    opacity: pressed ? 0.65 : 1,
                                  },
                                ]}
                              >
                                <SymbolView
                                  name="plus"
                                  size={14}
                                  weight="semibold"
                                  tintColor={palette.accent}
                                />
                                <Text
                                  style={[
                                    styles.addSplitLabel,
                                    { color: palette.accent },
                                  ]}
                                >
                                  Add another split
                                </Text>
                              </Pressable>
                            </View>
                          );
                        })()}
                    </View>
                  )}
                  {!showAmountHero &&
                    splits.map((split, index) => (
                      <View
                        key={split.rowId}
                        style={[
                          styles.panel,
                          { backgroundColor: colors.surface },
                        ]}
                      >
                        <Text style={ink}>Split {index + 1}</Text>
                        <ChoiceField
                          label={`Split ${index + 1} category`}
                          options={categories}
                          selected={split.categoryId}
                          onSelect={(id) =>
                            setSplits((current) =>
                              current.map((row) =>
                                row.rowId === split.rowId
                                  ? { ...row, categoryId: id }
                                  : row,
                              ),
                            )
                          }
                          colors={colors}
                        />
                        <Field
                          label={`Split ${index + 1} amount in baht`}
                          value={split.amount}
                          change={(value) =>
                            setSplits((current) =>
                              current.map((row) =>
                                row.rowId === split.rowId
                                  ? { ...row, amount: value }
                                  : row,
                              ),
                            )
                          }
                          colors={colors}
                          numeric
                        />
                        <Button
                          title={`Remove split ${index + 1}`}
                          onPress={() =>
                            setSplits((current) =>
                              current.filter(
                                (row) => row.rowId !== split.rowId,
                              ),
                            )
                          }
                        />
                      </View>
                    ))}
                  {!showAmountHero && (
                    <Button
                      title={
                        splits.length
                          ? 'Add another split'
                          : 'Split across categories'
                      }
                      onPress={() =>
                        setSplits(
                          splits.length
                            ? [...splits, splitDraft()]
                            : [splitDraft(category), splitDraft()],
                        )
                      }
                    />
                  )}
                </>
              )}
              {!compact && (
                <Action
                  primary
                  label={saveLabel}
                  disabled={saveDisabled}
                  onPress={submit}
                />
              )}
              {!compact && (busy || status) && (
                <Text accessibilityLiveRegion="polite" style={ink}>
                  {busy ? 'Saving…' : status}
                </Text>
              )}
              {mode === 'reconcile' && snapshot.observations.length > 0 && (
                <View style={styles.sectionGap}>
                  <Text
                    accessibilityRole="header"
                    style={[styles.sectionCaption, { color: palette.muted }]}
                  >
                    Recent balance checks
                  </Text>
                  <View
                    style={[
                      styles.entryGroup,
                      { backgroundColor: entrySurface },
                    ]}
                  >
                    {snapshot.observations.map((observation, index) => (
                      <View
                        key={observation.id}
                        style={[
                          styles.checkRow,
                          index > 0 && {
                            borderTopWidth: StyleSheet.hairlineWidth,
                            borderTopColor: palette.line,
                          },
                        ]}
                      >
                        <View style={styles.checkText}>
                          <Text
                            style={{
                              color: palette.ink,
                              fontSize: 15,
                              fontWeight: '500',
                            }}
                          >
                            {accountNames.get(observation.account_id)}
                          </Text>
                          <Text style={{ color: palette.muted, fontSize: 13 }}>
                            {observation.reporting_date}
                            {observation.adjustment_journal_id &&
                            reversed.has(observation.adjustment_journal_id)
                              ? ' · Adjustment undone'
                              : ''}
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.reconcileMoney,
                            { color: palette.ink },
                          ]}
                        >
                          {formatSatang(observation.observed_minor)}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}
              {!compact && (
                <>
                  <Text
                    accessibilityRole="header"
                    style={[styles.heading, ink]}
                  >
                    Activity
                  </Text>
                  <Field
                    label="Search activity"
                    value={search}
                    change={(value) => {
                      setSearch(value);
                      setHistoryLimit(20);
                    }}
                    colors={colors}
                  />
                  <Button
                    title={
                      showCorrections
                        ? 'Hide correction history'
                        : 'Show correction history'
                    }
                    onPress={() => setShowCorrections((visible) => !visible)}
                  />
                  {!activity.length && (
                    <Text style={ink}>
                      {query
                        ? 'No matching activity.'
                        : 'Transactions will appear here.'}
                    </Text>
                  )}
                  {activity.slice(0, historyLimit).map((entry) => (
                    <View
                      key={entry.id}
                      style={[
                        styles.panel,
                        { backgroundColor: colors.surface },
                      ]}
                    >
                      <View style={styles.row}>
                        <Text style={[styles.flex, ink]}>
                          {entryLabels[entry.kind]}
                          {reversed.has(entry.id)
                            ? replaced.has(entry.id)
                              ? ' · Replaced'
                              : ' · Undone'
                            : ''}
                          {entry.replaces_id && !reversed.has(entry.id)
                            ? ' · Edited'
                            : ''}
                        </Text>
                        <Text style={ink}>
                          {formatSatang(entry.amount_minor)}
                        </Text>
                      </View>
                      <Text style={{ color: colors.muted }}>
                        {entry.local_date}
                        {entry.merchant ? ` · ${entry.merchant}` : ''}
                        {entry.note ? ` · ${entry.note}` : ''}
                      </Text>
                      {entry.postings.map(
                        ({ accountId: id, signedMinor }) =>
                          accountNames.has(id) && (
                            <View key={id} style={styles.row}>
                              <Text
                                style={[styles.flex, { color: colors.muted }]}
                              >
                                {accountNames.get(id)}
                              </Text>
                              <Text style={{ color: colors.muted }}>
                                {formatSatang(signedMinor)}
                              </Text>
                            </View>
                          ),
                      )}
                      {!reversed.has(entry.id) &&
                        (entry.kind === 'expense' ||
                          entry.kind === 'income' ||
                          entry.kind === 'transfer' ||
                          entry.kind === 'cardPayment') && (
                          <Button
                            title="Edit transaction"
                            disabled={busy}
                            onPress={() => beginEdit(entry)}
                          />
                        )}
                      {entry.replaces_id && !reversed.has(entry.id) && (
                        <Button
                          title="Undo edit"
                          disabled={busy}
                          onPress={() => {
                            Alert.alert(
                              'Undo this edit?',
                              'Spendy will restore the previous version.',
                              [
                                { text: 'Cancel', style: 'cancel' },
                                {
                                  text: 'Restore previous version',
                                  onPress: () =>
                                    void save({
                                      kind: 'undoEdit',
                                      journalId: entry.id,
                                    }),
                                },
                              ],
                            );
                          }}
                        />
                      )}
                      {entry.kind !== 'opening' &&
                        entry.kind !== 'reversal' &&
                        !reversed.has(entry.id) && (
                          <Button
                            title="Undo transaction"
                            disabled={busy}
                            onPress={() => {
                              Alert.alert(
                                'Undo this transaction?',
                                'Spendy will post a reversal and keep both entries in the history.',
                                [
                                  { text: 'Cancel', style: 'cancel' },
                                  {
                                    text: 'Undo',
                                    onPress: () =>
                                      void save({
                                        kind: 'undo',
                                        journalId: entry.id,
                                      }),
                                  },
                                ],
                              );
                            }}
                          />
                        )}
                    </View>
                  ))}
                  {historyLimit < activity.length && (
                    <Button
                      title="Show more activity"
                      onPress={() => setHistoryLimit((limit) => limit + 20)}
                    />
                  )}
                </>
              )}
            </>
          )}
          {!formVisible && (
            <Text accessibilityLiveRegion="polite" style={ink}>
              {busy ? 'Saving…' : status}
            </Text>
          )}
        </ScrollView>
        {compact && formVisible && (
          <View
            style={[
              styles.footer,
              { backgroundColor: palette.panel, borderTopColor: palette.line },
            ]}
          >
            {(busy || status) && (
              <Text accessibilityLiveRegion="polite" style={ink}>
                {busy ? 'Saving…' : status}
              </Text>
            )}
            {showAmountHero ? (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: saveDisabled }}
                disabled={saveDisabled}
                onPress={submit}
                style={({ pressed }) => [
                  styles.entrySave,
                  {
                    backgroundColor: palette.ink,
                    opacity: pressed || saveDisabled ? 0.55 : 1,
                  },
                ]}
              >
                <Text
                  style={{
                    color: palette.panel,
                    fontSize: 16,
                    fontWeight: '600',
                    textAlign: 'center',
                  }}
                >
                  {saveLabel}
                  {amountLabel ? ` · ${amountLabel}` : ''}
                </Text>
              </Pressable>
            ) : (
              <Action
                primary
                label={saveLabel}
                disabled={saveDisabled}
                onPress={submit}
              />
            )}
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: 13, padding: 16, paddingBottom: 24 },
  amountLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
    gap: 9,
  },
  amountHero: {
    minWidth: 100,
    maxWidth: '84%',
    flexShrink: 1,
    fontSize: 38,
    minHeight: 52,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
  },
  link: { textDecorationLine: 'underline', fontSize: 16, paddingVertical: 12 },
  title: { fontSize: 34, fontWeight: '700' },
  heading: { fontSize: 22, fontWeight: '700', marginTop: 9 },
  balance: { fontSize: 34, fontWeight: '600', fontVariant: ['tabular-nums'] },
  panel: { borderRadius: 14, padding: 14, gap: 7 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  flex: { flexShrink: 1 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    minHeight: 44,
    justifyContent: 'center',
  },
  segmented: { gap: 2, borderRadius: 16, padding: 4 },
  segment: { flexGrow: 1, flexBasis: 56, paddingHorizontal: 5 },
  entryFields: { gap: 13 },
  entryGroup: {
    borderRadius: 22,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  groupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
    minHeight: 56,
  },
  groupFieldBody: { flex: 1, minWidth: 0, gap: 2 },
  groupValue: { fontSize: 16, fontWeight: '500' },
  groupInput: { minHeight: 44, fontSize: 16, padding: 0 },
  fieldMark: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldBadge: {
    flexShrink: 1,
    fontSize: 12,
    paddingVertical: 3,
    paddingHorizontal: 7,
    borderRadius: 8,
    overflow: 'hidden',
  },
  splitCard: {
    borderRadius: 22,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  splitHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 15,
  },
  splitItemsWrap: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 14,
    gap: 12,
  },
  splitMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  remainingPill: {
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  remainingText: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  splitRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  splitIndex: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    flexShrink: 0,
  },
  splitRowBody: {
    flex: 1,
    minWidth: 0,
    gap: 8,
  },
  splitAmountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  splitAmountBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 42,
  },
  splitAmountInput: {
    flex: 1,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 15,
    fontVariant: ['tabular-nums'],
    paddingVertical: 6,
  },
  splitDelete: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addSplitBtn: {
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  addSplitLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  entrySave: {
    minHeight: 48,
    borderRadius: 28,
    paddingHorizontal: 16,
    paddingVertical: 12,
    justifyContent: 'center',
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  pickerTitle: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  pickerDonePill: {
    borderRadius: 18,
    minHeight: 36,
    paddingHorizontal: 15,
    justifyContent: 'center',
  },
  pickerDoneText: {
    fontSize: 15,
    fontWeight: '600',
  },
  pickerSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 16,
    paddingHorizontal: 13,
    minHeight: 44,
  },
  pickerSearchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 8,
  },
  pickerListContent: {
    paddingBottom: 24,
  },
  pickerEmpty: {
    paddingVertical: 16,
    paddingHorizontal: 4,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 54,
    paddingHorizontal: 15,
    paddingVertical: 10,
  },
  pickerBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  field: { gap: 5 },
  choice: {
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  choiceLabel: { flex: 1, fontSize: 16, fontWeight: '600' },
  picker: { padding: 16, gap: 12 },
  input: {
    minHeight: 46,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
  sectionGap: { gap: 10 },
  sectionCaption: { fontSize: 13, fontWeight: '600', paddingHorizontal: 4 },
  themePill: {
    minHeight: 46,
    borderRadius: 22,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  themePillText: { fontSize: 15, fontWeight: '600' },
  reconcileCard: {
    borderRadius: 22,
    padding: 16,
    gap: 12,
  },
  reconcileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  reconcileMoney: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 14,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  reconcilePill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 14,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 15,
    paddingVertical: 11,
  },
  checkText: { flex: 1, minWidth: 0, gap: 2 },
});
