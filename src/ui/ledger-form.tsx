import { Link, Stack, useRouter } from 'expo-router';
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
  Pressable,
  ScrollView,
  StyleSheet,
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
import { formatSatang } from '../domain/money';
import { bangkokDate } from '../domain/reporting-date';
import { filterActivity } from '../services/ledger-views';
import {
  loadManualLedger,
  newManualCommandID,
  submitManualCommand,
} from '../services/manual-ledger';
import { Action, usePalette } from './spendy';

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
}: {
  options: readonly Option[];
  selected: string;
  onSelect: (id: string) => void;
  colors: Palette;
}): ReactElement {
  return (
    <View style={styles.options}>
      {options.map(({ id, label }) => (
        <Pressable
          key={id}
          accessibilityRole="button"
          accessibilityState={{ selected: id === selected }}
          onPress={() => onSelect(id)}
          style={[
            styles.option,
            {
              backgroundColor: id === selected ? colors.accent : colors.surface,
            },
          ]}
        >
          <Text
            style={{ color: id === selected ? colors.onAccent : colors.ink }}
          >
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function Field({
  label,
  value,
  change,
  colors,
  numeric,
}: {
  label: string;
  value: string;
  change: (value: string) => void;
  colors: Palette;
  numeric?: boolean;
}): ReactElement {
  return (
    <View style={styles.field}>
      <Text style={{ color: colors.muted }}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        keyboardType={numeric ? 'decimal-pad' : 'default'}
        value={value}
        onChangeText={change}
        style={[
          styles.input,
          { backgroundColor: colors.surface, color: colors.ink },
        ]}
      />
    </View>
  );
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
  const [splits, setSplits] = useState<readonly ExpenseSplit[]>([]);
  const [editingId, setEditingId] = useState('');
  const [editUnavailable, setEditUnavailable] = useState(false);
  const [finishedEdit, setFinishedEdit] = useState(false);
  const [receipt, setReceipt] = useState<{ id: string; isEdit: boolean }>();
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
      setSnapshot(saved);
      pending.current = null;
      if (compact) {
        const entry = saved.entries.find((item) => item.id === id);
        setReceipt(
          entry &&
            entry.kind !== 'opening' &&
            entry.kind !== 'reversal' &&
            command.kind !== 'undoEdit'
            ? { id, isEdit: command.kind === 'edit' }
            : undefined,
        );
      }
      if (command.kind === 'account') {
        setName('');
        if (!compact) setMode('expense');
      }
      if (command.kind === 'edit') {
        setEditingId('');
        if (compact) setFinishedEdit(true);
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
      label: `${payee || label || local_date} · ${formatSatang(amount_minor)}`,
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
  const canSave =
    mode === 'account' || mode === 'category' || mode === 'manage'
      ? Boolean(name.trim())
      : Boolean(
          amount.trim() &&
          (mode === 'refund'
            ? original && refundCategory
            : source && (!movingMoney || destination)),
        );
  const amountField = mode !== 'manage' && mode !== 'category' && (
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

  function saveTransaction(transaction: EditableTransaction): void {
    void save(
      editingId
        ? { kind: 'edit', journalId: editingId, replacement: transaction }
        : transaction,
    );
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
        ? categoriesInEntry.map(({ accountId: id, signedMinor }) => ({
            categoryId: id,
            amount: bahtInput(signedMinor),
          }))
        : [],
    );
    setStatus('');
    scroll.current?.scrollTo({ y: recordY.current });
    return true;
  }

  function submit(): void {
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
          ...(splits.length ? { splits } : { categoryId: category }),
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
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <ScrollView
        ref={scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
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
              headerRight: () => (
                <Button
                  title="Done"
                  disabled={busy}
                  onPress={() => {
                    if (router.canDismiss()) router.dismiss();
                    else router.replace('/');
                  }}
                />
              ),
            }}
          />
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
        {!snapshot || editUnavailable || finishedEdit ? (
          !editUnavailable &&
          !finishedEdit && (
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
                <Text accessibilityRole="header" style={[styles.heading, ink]}>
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
                          {formatSatang(snapshot.summary.balances.get(id) ?? 0)}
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
            {(!compact ||
              (!initialEntryId &&
                [
                  'expense',
                  'income',
                  'transfer',
                  'cardPayment',
                  'refund',
                ].includes(mode))) && (
              <Options
                options={
                  compact
                    ? modes.filter(({ id }) =>
                        [
                          'expense',
                          'income',
                          'transfer',
                          'cardPayment',
                          'refund',
                        ].includes(id),
                      )
                    : modes
                }
                selected={mode}
                colors={colors}
                onSelect={(id) => {
                  const selected = modes.find(
                    (candidate) => candidate.id === id,
                  );
                  if (selected) {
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
              <>
                <Text style={{ color: colors.muted }}>Account or category</Text>
                <Options
                  options={accounts.map((account) => ({
                    id: account.id,
                    label:
                      categoryName(account) +
                      (account.archived_at ? ' · Archived' : ''),
                  }))}
                  selected={managedId}
                  colors={colors}
                  onSelect={(id) => {
                    setManagedId(id);
                    setName(
                      accounts.find((account) => account.id === id)?.name ?? '',
                    );
                  }}
                />
                {managed && (
                  <>
                    <Field
                      label="Name"
                      value={name}
                      change={setName}
                      colors={colors}
                    />
                    <Button
                      title={managed.archived_at ? 'Restore' : 'Archive'}
                      disabled={busy}
                      onPress={() =>
                        void save({
                          kind: 'setArchived',
                          accountId: managed.id,
                          archived: !managed.archived_at,
                        })
                      }
                    />
                  </>
                )}
              </>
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
                <Text style={{ color: colors.muted }}>Parent category</Text>
                <Options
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
            {compact && mode !== 'refund' && amountField}
            {(movingMoney || categorized || mode === 'reconcile') && (
              <>
                <Text style={{ color: colors.muted }}>
                  {movingMoney ? 'From account' : 'Account'}
                </Text>
                <Options
                  options={sources}
                  selected={source}
                  onSelect={setAccountId}
                  colors={colors}
                />
              </>
            )}
            {movingMoney && (
              <>
                <Text style={{ color: colors.muted }}>To account</Text>
                <Options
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
            {categorized && splits.length === 0 && (
              <>
                <Text style={{ color: colors.muted }}>Category</Text>
                <Options
                  options={categories}
                  selected={category}
                  onSelect={setCategoryId}
                  colors={colors}
                />
              </>
            )}
            {mode === 'expense' && (
              <>
                {splits.map((split, index) => (
                  <View
                    key={index}
                    style={[styles.panel, { backgroundColor: colors.surface }]}
                  >
                    <Text style={ink}>Split {index + 1}</Text>
                    <Options
                      options={categories}
                      selected={split.categoryId}
                      onSelect={(id) =>
                        setSplits((current) =>
                          current.map((row, i) =>
                            i === index ? { ...row, categoryId: id } : row,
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
                          current.map((row, i) =>
                            i === index ? { ...row, amount: value } : row,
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
                          current.filter((_, i) => i !== index),
                        )
                      }
                    />
                  </View>
                ))}
                <Button
                  title={
                    splits.length
                      ? 'Add another split'
                      : 'Split across categories'
                  }
                  onPress={() =>
                    setSplits((current) =>
                      current.length
                        ? [...current, { categoryId: '', amount: '' }]
                        : [
                            { categoryId: category, amount: '' },
                            { categoryId: '', amount: '' },
                          ],
                    )
                  }
                />
              </>
            )}
            {mode === 'refund' && (
              <>
                <Text style={{ color: colors.muted }}>Original expense</Text>
                <Options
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
                  <>
                    <Text style={{ color: colors.muted }}>
                      Category to refund
                    </Text>
                    <Options
                      options={refundCategories}
                      selected={refundCategory ?? ''}
                      onSelect={setRefundCategoryId}
                      colors={colors}
                    />
                  </>
                )}
              </>
            )}
            {(!compact || mode === 'refund') && amountField}
            {mode === 'transfer' && (
              <Field
                label="Fee in baht (optional)"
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
                  label="Date (YYYY-MM-DD)"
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
                  label="Note (optional)"
                  value={note}
                  change={setNote}
                  colors={colors}
                />
              )}
            {categorized && (
              <Field
                label="Merchant (optional)"
                value={merchant}
                change={setMerchant}
                colors={colors}
              />
            )}
            <Button
              title={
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
                          : 'Save transaction'
              }
              disabled={!canSave || busy || (mode === 'manage' && !managed)}
              onPress={submit}
            />
            <Text accessibilityLiveRegion="polite" style={ink}>
              {busy ? 'Saving…' : status}
            </Text>
            {mode === 'reconcile' && snapshot.observations.length > 0 && (
              <>
                <Text accessibilityRole="header" style={[styles.heading, ink]}>
                  Recent balance checks
                </Text>
                {snapshot.observations.map((observation) => (
                  <Text key={observation.id} style={ink}>
                    {accountNames.get(observation.account_id)} ·{' '}
                    {observation.reporting_date} ·{' '}
                    {formatSatang(observation.observed_minor)}
                    {observation.adjustment_journal_id &&
                    reversed.has(observation.adjustment_journal_id)
                      ? ' · Adjustment undone'
                      : ''}
                  </Text>
                ))}
              </>
            )}
            {!compact && (
              <>
                <Text accessibilityRole="header" style={[styles.heading, ink]}>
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
                    style={[styles.panel, { backgroundColor: colors.surface }]}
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
        {(!snapshot || editUnavailable || finishedEdit) && (
          <Text accessibilityLiveRegion="polite" style={ink}>
            {busy ? 'Saving…' : status}
          </Text>
        )}
        {compact && receipt && (
          <View style={styles.options}>
            <Action
              label="View transaction"
              href={{
                pathname: '/transaction/[id]',
                params: { id: receipt.id },
              }}
              disabled={busy}
            />
            <Action
              label={receipt.isEdit ? 'Undo edit' : 'Undo transaction'}
              disabled={busy}
              onPress={() =>
                void save({
                  kind: receipt.isEdit ? 'undoEdit' : 'undo',
                  journalId: receipt.id,
                })
              }
            />
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: 13, padding: 22, paddingBottom: 36 },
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
  field: { gap: 5 },
  input: {
    minHeight: 46,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
});
