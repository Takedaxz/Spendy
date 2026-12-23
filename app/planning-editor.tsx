import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import {
  ActionSheetIOS,
  Alert,
  Button,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
} from 'react-native';
import { bangkokDate } from '../src/domain/reporting-date';
import {
  cycles,
  type Currency,
  type InvestmentQuote,
  type InvestmentTrade,
  type Subscription,
} from '../src/domain/tracking';
import { newManualCommandID } from '../src/services/manual-ledger';
import {
  loadTracking,
  saveQuote,
  saveSubscription,
  saveTrade,
  type TrackingSnapshot,
} from '../src/services/tracking';
import { Action, Notice, Panel, Screen, usePalette } from '../src/ui/spendy';

type SubscriptionDraft = Omit<Subscription, 'id'>;
type TradeDraft = Omit<InvestmentTrade, 'id' | 'sequence'>;
type Option<T extends string> = { id: T; label: string };

const moneyFont = Platform.OS === 'ios' ? 'Menlo' : 'monospace';

const today = () => bangkokDate(new Date());
const initialSubscription = (): SubscriptionDraft => ({
  name: '',
  keyword: '',
  account_id: null,
  category_id: null,
  cycle: 'monthly',
  currency: 'THB',
  amount: '',
  fx: '',
  first_due: today(),
  status: 'active',
});
const initialTrade = (): TradeDraft => ({
  date: today(),
  symbol: '',
  portfolio: 'Main',
  side: 'buy',
  currency: 'USD',
  quantity: '',
  price: '',
  fee: '',
  fx: '',
});
const initialQuote = (): InvestmentQuote => ({
  symbol: '',
  currency: 'USD',
  date: today(),
  price: '',
  fx: '',
});
const currencies: Option<Currency>[] = [
  { id: 'THB', label: 'Thai baht · THB' },
  { id: 'USD', label: 'US dollar · USD' },
];
const frequencies = (Object.keys(cycles) as Subscription['cycle'][]).map(
  (id) => ({ id, label: cycles[id].label }),
);
const statuses: Option<Subscription['status']>[] = [
  { id: 'active', label: 'Active' },
  { id: 'paused', label: 'Paused' },
  { id: 'cancelled', label: 'Cancelled' },
];
const sides: Option<TradeDraft['side']>[] = [
  { id: 'buy', label: 'Buy' },
  { id: 'sell', label: 'Sell' },
];

const badgeTones: Partial<
  Record<
    SFSymbol,
    { lightBg: string; darkBg: string; lightTint: string; darkTint: string }
  >
> = {
  repeat: {
    lightBg: '#EDF1FD',
    darkBg: '#1A2444',
    lightTint: '#3B5BDB',
    darkTint: '#8CA3FF',
  },
  banknote: {
    lightBg: '#E7F8F2',
    darkBg: '#0F2E26',
    lightTint: '#10B981',
    darkTint: '#34D399',
  },
  'coloncurrencysign.circle': {
    lightBg: '#EDF1FD',
    darkBg: '#1A2444',
    lightTint: '#3B5BDB',
    darkTint: '#8CA3FF',
  },
  'arrow.left.arrow.right': {
    lightBg: '#EDF1FD',
    darkBg: '#1A2444',
    lightTint: '#3B5BDB',
    darkTint: '#8CA3FF',
  },
  'calendar.badge.clock': {
    lightBg: '#FEF3D1',
    darkBg: '#3A2F16',
    lightTint: '#D97706',
    darkTint: '#FBBF24',
  },
  calendar: {
    lightBg: '#FEF3D1',
    darkBg: '#3A2F16',
    lightTint: '#D97706',
    darkTint: '#FBBF24',
  },
  'checkmark.circle': {
    lightBg: '#E7F8F2',
    darkBg: '#0F2E26',
    lightTint: '#10B981',
    darkTint: '#34D399',
  },
  magnifyingglass: {
    lightBg: '#F1F5F9',
    darkBg: '#1E293B',
    lightTint: '#64748B',
    darkTint: '#94A3B8',
  },
  'building.columns': {
    lightBg: '#F1E9FC',
    darkBg: '#2C2040',
    lightTint: '#6D3EB8',
    darkTint: '#C4A0F8',
  },
  tag: {
    lightBg: '#F1E9FC',
    darkBg: '#2C2040',
    lightTint: '#6D3EB8',
    darkTint: '#C4A0F8',
  },
  'chart.line.uptrend.xyaxis': {
    lightBg: '#E7F8F2',
    darkBg: '#0F2E26',
    lightTint: '#10B981',
    darkTint: '#34D399',
  },
  briefcase: {
    lightBg: '#EDF1FD',
    darkBg: '#1A2444',
    lightTint: '#3B5BDB',
    darkTint: '#8CA3FF',
  },
  number: {
    lightBg: '#F1F5F9',
    darkBg: '#1E293B',
    lightTint: '#64748B',
    darkTint: '#94A3B8',
  },
  percent: {
    lightBg: '#FEECEC',
    darkBg: '#3B1D24',
    lightTint: '#EF4444',
    darkTint: '#F87171',
  },
};

function SectionLabel({ children }: { children: string }): ReactElement {
  const color = usePalette();
  return (
    <Text style={[editorStyles.sectionLabel, { color: color.muted }]}>
      {children.toUpperCase()}
    </Text>
  );
}

function IconBadge({ symbol }: { symbol: SFSymbol }): ReactElement {
  const color = usePalette();
  const dark = useColorScheme() === 'dark';
  const tone = badgeTones[symbol];
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        editorStyles.iconBadge,
        {
          backgroundColor: tone
            ? dark
              ? tone.darkBg
              : tone.lightBg
            : dark
              ? '#24324D'
              : '#F1F5F9',
        },
      ]}
    >
      <SymbolView
        name={symbol}
        size={15}
        tintColor={tone ? (dark ? tone.darkTint : tone.lightTint) : color.ink}
        weight="medium"
      />
    </View>
  );
}

function GroupedField({
  label,
  symbol,
  value,
  update,
  busy,
  numeric = false,
  placeholder,
  separated = false,
}: {
  label: string;
  symbol: SFSymbol;
  value: string;
  update: (value: string) => void;
  busy: boolean;
  numeric?: boolean;
  placeholder?: string;
  separated?: boolean;
}): ReactElement {
  const color = usePalette();
  return (
    <View
      style={[
        editorStyles.row,
        separated && {
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: color.line,
        },
      ]}
    >
      <IconBadge symbol={symbol} />
      <View style={editorStyles.rowContent}>
        <Text style={[editorStyles.rowLabel, { color: color.muted }]}>
          {label}
        </Text>
        <TextInput
          accessibilityLabel={label}
          placeholder={placeholder ?? label}
          placeholderTextColor={color.muted}
          value={value}
          onChangeText={update}
          editable={!busy}
          keyboardType={numeric ? 'decimal-pad' : 'default'}
          autoCorrect={false}
          style={[
            editorStyles.input,
            { color: color.ink },
            numeric && {
              fontFamily: moneyFont,
              fontVariant: ['tabular-nums'],
            },
          ]}
        />
      </View>
    </View>
  );
}

function GroupedPickerRow<T extends string>({
  label,
  symbol,
  value,
  options,
  update,
  busy,
  separated = false,
}: {
  label: string;
  symbol: SFSymbol;
  value: T;
  options: readonly Option<T>[];
  update: (value: T) => void;
  busy: boolean;
  separated?: boolean;
}): ReactElement {
  const color = usePalette();
  const selected = options.find((item) => item.id === value);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${selected?.label ?? 'Choose'}`}
      accessibilityState={{ disabled: busy }}
      disabled={busy}
      onPress={() =>
        ActionSheetIOS.showActionSheetWithOptions(
          {
            title: label,
            options: [...options.map((item) => item.label), 'Cancel'],
            cancelButtonIndex: options.length,
          },
          (index) => {
            const option = options[index];
            if (option) update(option.id);
          },
        )
      }
      style={({ pressed }) => [
        editorStyles.row,
        separated && {
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: color.line,
        },
        { opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <IconBadge symbol={symbol} />
      <View style={editorStyles.rowContent}>
        <Text style={[editorStyles.rowLabel, { color: color.muted }]}>
          {label}
        </Text>
        <Text
          numberOfLines={1}
          style={[editorStyles.pickerValue, { color: color.ink }]}
        >
          {selected?.label ?? 'Choose'}
        </Text>
      </View>
      <SymbolView
        name="chevron.right"
        size={13}
        tintColor={color.muted}
        weight="semibold"
      />
    </Pressable>
  );
}

export default function PlanningEditor(): ReactElement {
  const { kind, id, symbol, currency } = useLocalSearchParams<{
    kind?: string;
    id?: string;
    symbol?: string;
    currency?: string;
  }>();
  const router = useRouter();
  const color = usePalette();
  const dark = useColorScheme() === 'dark';
  const mode = kind === 'quote' || kind === 'trade' ? kind : 'subscription';
  const [snapshot, setSnapshot] = useState<TrackingSnapshot>();
  const [subscription, setSubscription] = useState(initialSubscription);
  const [trade, setTrade] = useState(initialTrade);
  const [quote, setQuote] = useState(initialQuote);
  const [original, setOriginal] = useState<InvestmentTrade>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const saving = useRef(false);
  const pending = useRef<{ draft: string; id: string } | null>(null);

  useEffect(() => {
    let active = true;
    void loadTracking().then(
      (state) => {
        if (!active) return;
        const sub =
          mode === 'subscription' && id
            ? state.subscriptions.find((item) => item.id === id)
            : undefined;
        const existing =
          mode === 'trade' && id
            ? state.trades.find((item) => item.id === id)
            : undefined;
        if (id && !sub && !existing) {
          setError('This record is no longer available.');
          return;
        }
        if (sub) setSubscription(sub);
        if (existing) {
          setOriginal(existing);
          setTrade(existing);
        } else if (mode === 'trade' && symbol) {
          setTrade({
            ...initialTrade(),
            symbol: symbol.trim().toUpperCase(),
            currency:
              currency === 'THB' || currency === 'USD' ? currency : 'USD',
          });
        }
        if (
          mode === 'quote' &&
          symbol &&
          (currency === 'THB' || currency === 'USD')
        ) {
          setQuote(
            state.quotes.find(
              (item) => item.symbol === symbol && item.currency === currency,
            ) ?? { ...initialQuote(), symbol, currency },
          );
        }
        setSnapshot(state);
        setError('');
      },
      () => {
        if (active) setError('Could not load this form.');
      },
    );
    return () => {
      active = false;
    };
  }, [currency, id, mode, retry, symbol]);

  function close(): void {
    if (router.canGoBack()) router.back();
    else
      router.replace({
        pathname: '/planning',
        params: {
          section: mode === 'subscription' ? 'subscriptions' : 'investments',
        },
      });
  }

  async function save(): Promise<void> {
    if (!snapshot || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      if (mode === 'quote') await saveQuote(quote);
      else {
        const draft = JSON.stringify([
          mode,
          id,
          mode === 'trade' ? trade : subscription,
        ]);
        if (pending.current?.draft !== draft)
          pending.current = { draft, id: await newManualCommandID() };
        const command = pending.current.id;
        if (mode === 'subscription')
          await saveSubscription({ ...subscription, id: id ?? command });
        else
          await saveTrade(
            { ...trade, id: original?.id ?? command },
            original ? { original, receipt: command } : undefined,
          );
      }
      close();
    } catch (failure) {
      const message =
        failure instanceof Error ? failure.message : 'Try saving again.';
      setError(message);
      Alert.alert('Could not save', message);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  const title =
    mode === 'quote'
      ? 'Market price'
      : mode === 'trade'
        ? id
          ? 'Edit trade'
          : 'New trade'
        : id
          ? 'Edit subscription'
          : 'New subscription';
  const accounts =
    snapshot?.ledger.accounts.filter(
      (account) => account.kind === 'asset' || account.kind === 'liability',
    ) ?? [];
  const categories =
    snapshot?.ledger.accounts.filter((account) => account.kind === 'expense') ??
    [];
  const sub = <K extends keyof SubscriptionDraft>(
    key: K,
    value: SubscriptionDraft[K],
  ) => setSubscription((previous) => ({ ...previous, [key]: value }));
  const tx = <K extends keyof TradeDraft>(key: K, value: TradeDraft[K]) =>
    setTrade((previous) => ({ ...previous, [key]: value }));
  const price = <K extends keyof InvestmentQuote>(
    key: K,
    value: InvestmentQuote[K],
  ) => setQuote((previous) => ({ ...previous, [key]: value }));

  const saveLabel =
    mode === 'quote'
      ? 'Save price'
      : mode === 'trade'
        ? id
          ? 'Save trade'
          : 'Record trade'
        : id
          ? 'Save subscription'
          : 'Add subscription';

  return (
    <Screen backgroundColor={color.canvas} contentStyle={editorStyles.page}>
      <Stack.Screen
        options={{
          title,
          headerLeft: () => (
            <Button title="Cancel" disabled={busy} onPress={close} />
          ),
          headerRight: () => (
            <Button
              title={busy ? 'Saving…' : 'Save'}
              disabled={busy || !snapshot}
              onPress={() => void save()}
            />
          ),
        }}
      />
      {error && (
        <Panel style={editorStyles.errorCard}>
          <SymbolView
            name="exclamationmark.circle"
            size={18}
            tintColor={color.spend}
          />
          <Text style={[editorStyles.errorText, { color: color.spend }]}>
            {error}
          </Text>
        </Panel>
      )}
      {!snapshot ? (
        error ? (
          <Action
            label="Try again"
            onPress={() => {
              setError('');
              setRetry((value) => value + 1);
            }}
          />
        ) : (
          <Notice>Loading form…</Notice>
        )
      ) : mode === 'subscription' ? (
        <>
          <Panel style={editorStyles.heroCard}>
            <View style={editorStyles.heroTop}>
              <View style={editorStyles.heroIdentity}>
                <View
                  style={[
                    editorStyles.heroBadge,
                    { backgroundColor: dark ? '#0F2E26' : '#E7F8F2' },
                  ]}
                >
                  <Text
                    style={[
                      editorStyles.heroBadgeText,
                      { color: dark ? '#34D399' : '#10B981' },
                    ]}
                  >
                    {(subscription.name.trim()[0] ?? 'S').toUpperCase()}
                  </Text>
                </View>
                <Text
                  numberOfLines={1}
                  style={[editorStyles.heroName, { color: color.ink }]}
                >
                  {subscription.name.trim() || 'New subscription'}
                </Text>
              </View>
              <View
                style={[
                  editorStyles.statusPill,
                  {
                    backgroundColor:
                      subscription.status === 'active'
                        ? dark
                          ? '#0F2E26'
                          : '#E7F8F2'
                        : subscription.status === 'paused'
                          ? dark
                            ? '#3A2F16'
                            : '#FEF3D1'
                          : dark
                            ? '#1E293B'
                            : '#F1F5F9',
                  },
                ]}
              >
                <View
                  style={[
                    editorStyles.statusDot,
                    {
                      backgroundColor:
                        subscription.status === 'active'
                          ? color.positive
                          : subscription.status === 'paused'
                            ? color.warning
                            : color.muted,
                    },
                  ]}
                />
                <Text
                  style={[
                    editorStyles.statusPillText,
                    {
                      color:
                        subscription.status === 'active'
                          ? color.positive
                          : subscription.status === 'paused'
                            ? color.warning
                            : color.muted,
                    },
                  ]}
                >
                  {subscription.status === 'active'
                    ? 'Active'
                    : subscription.status === 'paused'
                      ? 'Paused'
                      : 'Cancelled'}
                </Text>
              </View>
            </View>
            <Text style={[editorStyles.heroAmount, { color: color.ink }]}>
              {subscription.currency === 'USD' ? '$' : '฿'}
              {subscription.amount.trim() || '0.00'}
            </Text>
            <Text style={[editorStyles.heroMeta, { color: color.muted }]}>
              {cycles[subscription.cycle].label} · {subscription.currency}
            </Text>
          </Panel>
          <View style={editorStyles.section}>
            <SectionLabel>Billing</SectionLabel>
            <Panel style={editorStyles.card}>
              <GroupedField
                label="Service name"
                symbol="repeat"
                value={subscription.name}
                update={(value) => sub('name', value)}
                busy={busy}
                placeholder="Enter a name"
              />
              <GroupedField
                label="Charge amount"
                symbol="banknote"
                value={subscription.amount}
                update={(value) => sub('amount', value)}
                busy={busy}
                numeric
                placeholder="0.00"
                separated
              />
              <GroupedPickerRow
                label="Currency"
                symbol="coloncurrencysign.circle"
                value={subscription.currency}
                options={currencies}
                update={(value) => sub('currency', value)}
                busy={busy}
                separated
              />
              {subscription.currency === 'USD' && (
                <GroupedField
                  label="THB per USD"
                  symbol="arrow.left.arrow.right"
                  value={subscription.fx}
                  update={(value) => sub('fx', value)}
                  busy={busy}
                  numeric
                  placeholder="0.00"
                  separated
                />
              )}
              <GroupedPickerRow
                label="Billing cycle"
                symbol="calendar.badge.clock"
                value={subscription.cycle}
                options={frequencies}
                update={(value) => sub('cycle', value)}
                busy={busy}
                separated
              />
              <GroupedField
                label="First renewal date"
                symbol="calendar"
                value={subscription.first_due}
                update={(value) => sub('first_due', value)}
                busy={busy}
                placeholder="YYYY-MM-DD"
                separated
              />
              <GroupedPickerRow
                label="Status"
                symbol="checkmark.circle"
                value={subscription.status}
                options={statuses}
                update={(value) => sub('status', value)}
                busy={busy}
                separated
              />
            </Panel>
          </View>
          <View style={editorStyles.section}>
            <SectionLabel>Match recorded payments</SectionLabel>
            <Panel style={editorStyles.card}>
              <GroupedField
                label="Merchant keyword (optional)"
                symbol="magnifyingglass"
                value={subscription.keyword}
                update={(value) => sub('keyword', value)}
                busy={busy}
                placeholder="e.g. Netflix"
              />
              <GroupedPickerRow
                label="Account"
                symbol="building.columns"
                value={subscription.account_id ?? ''}
                options={[
                  { id: '', label: 'Any account' },
                  ...accounts.map(({ id: value, name: label }) => ({
                    id: value,
                    label,
                  })),
                ]}
                update={(value) => sub('account_id', value || null)}
                busy={busy}
                separated
              />
              <GroupedPickerRow
                label="Category"
                symbol="tag"
                value={subscription.category_id ?? ''}
                options={[
                  { id: '', label: 'Any category' },
                  ...categories.map(({ id: value, name: label }) => ({
                    id: value,
                    label,
                  })),
                ]}
                update={(value) => sub('category_id', value || null)}
                busy={busy}
                separated
              />
            </Panel>
          </View>
        </>
      ) : mode === 'trade' ? (
        <>
          <View
            style={[
              editorStyles.sideSwitch,
              { backgroundColor: dark ? '#1E293B' : '#E2E8F0' },
            ]}
          >
            {sides.map((option) => {
              const selected = trade.side === option.id;
              return (
                <Pressable
                  key={option.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => tx('side', option.id)}
                  style={({ pressed }) => [
                    editorStyles.sidePill,
                    selected && {
                      backgroundColor:
                        option.id === 'sell' ? color.spend : color.ink,
                    },
                    { opacity: pressed ? 0.7 : 1 },
                  ]}
                >
                  <Text
                    style={[
                      editorStyles.sidePillText,
                      {
                        color: selected
                          ? option.id === 'sell'
                            ? '#FFFFFF'
                            : color.panel
                          : color.muted,
                      },
                    ]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={editorStyles.section}>
            <SectionLabel>Trade details</SectionLabel>
            <Panel style={editorStyles.card}>
              <GroupedField
                label="Asset symbol"
                symbol="chart.line.uptrend.xyaxis"
                value={trade.symbol}
                update={(value) => tx('symbol', value)}
                busy={busy}
                placeholder="e.g. VOO"
              />
              <GroupedField
                label="Portfolio"
                symbol="briefcase"
                value={trade.portfolio}
                update={(value) => tx('portfolio', value)}
                busy={busy}
                placeholder="Main"
                separated
              />
              <GroupedField
                label="Trade date"
                symbol="calendar"
                value={trade.date}
                update={(value) => tx('date', value)}
                busy={busy}
                placeholder="YYYY-MM-DD"
                separated
              />
            </Panel>
          </View>
          <View style={editorStyles.section}>
            <SectionLabel>Amount and fees</SectionLabel>
            <Panel style={editorStyles.card}>
              <GroupedPickerRow
                label="Currency"
                symbol="coloncurrencysign.circle"
                value={trade.currency}
                options={currencies}
                update={(value) => tx('currency', value)}
                busy={busy}
              />
              <GroupedField
                label="Quantity"
                symbol="number"
                value={trade.quantity}
                update={(value) => tx('quantity', value)}
                busy={busy}
                numeric
                placeholder="0"
                separated
              />
              <GroupedField
                label="Unit price"
                symbol="banknote"
                value={trade.price}
                update={(value) => tx('price', value)}
                busy={busy}
                numeric
                placeholder="0.00"
                separated
              />
              <GroupedField
                label="Fee (optional)"
                symbol="percent"
                value={trade.fee}
                update={(value) => tx('fee', value)}
                busy={busy}
                numeric
                placeholder="0.00"
                separated
              />
              {trade.currency === 'USD' && (
                <GroupedField
                  label="Trade rate · THB per USD"
                  symbol="arrow.left.arrow.right"
                  value={trade.fx}
                  update={(value) => tx('fx', value)}
                  busy={busy}
                  numeric
                  placeholder="0.00"
                  separated
                />
              )}
            </Panel>
          </View>
        </>
      ) : (
        <View style={editorStyles.section}>
          <SectionLabel>{symbol || 'Market price'}</SectionLabel>
          <Panel style={editorStyles.card}>
            {!symbol && (
              <GroupedField
                label="Asset symbol"
                symbol="chart.line.uptrend.xyaxis"
                value={quote.symbol}
                update={(value) => price('symbol', value)}
                busy={busy}
                placeholder="e.g. VOO"
              />
            )}
            {!currency && (
              <GroupedPickerRow
                label="Currency"
                symbol="coloncurrencysign.circle"
                value={quote.currency}
                options={currencies}
                update={(value) => price('currency', value)}
                busy={busy}
                separated={!symbol}
              />
            )}
            <GroupedField
              label={`Price per unit · ${quote.currency}`}
              symbol="banknote"
              value={quote.price}
              update={(value) => price('price', value)}
              busy={busy}
              numeric
              placeholder="0.00"
              separated={!symbol || !currency}
            />
            <GroupedField
              label="Price date"
              symbol="calendar"
              value={quote.date}
              update={(value) => price('date', value)}
              busy={busy}
              placeholder="YYYY-MM-DD"
              separated
            />
            {quote.currency === 'USD' && (
              <GroupedField
                label="Current THB per USD"
                symbol="arrow.left.arrow.right"
                value={quote.fx}
                update={(value) => price('fx', value)}
                busy={busy}
                numeric
                placeholder="0.00"
                separated
              />
            )}
          </Panel>
        </View>
      )}
      {snapshot && (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={() => void save()}
          style={({ pressed }) => [
            editorStyles.savePill,
            {
              backgroundColor: color.ink,
              opacity: pressed || busy ? 0.65 : 1,
            },
          ]}
        >
          <Text style={[editorStyles.savePillText, { color: color.panel }]}>
            {busy ? 'Saving…' : saveLabel}
          </Text>
        </Pressable>
      )}
    </Screen>
  );
}

const editorStyles = StyleSheet.create({
  page: {
    gap: 16,
    paddingTop: 12,
    paddingBottom: 32,
  },
  section: {
    gap: 6,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.45,
    paddingHorizontal: 4,
  },
  heroCard: {
    borderRadius: 22,
    padding: 18,
    gap: 8,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  heroIdentity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  heroBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  heroBadgeText: {
    fontSize: 15,
    fontWeight: '700',
  },
  heroName: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 12,
    paddingHorizontal: 9,
    paddingVertical: 4,
    flexShrink: 0,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  heroAmount: {
    fontFamily: moneyFont,
    fontSize: 32,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    letterSpacing: -1,
    paddingTop: 4,
  },
  heroMeta: {
    fontSize: 13,
    fontWeight: '500',
  },
  card: {
    borderRadius: 22,
    padding: 0,
    gap: 0,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 58,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  iconBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rowContent: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rowLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  input: {
    fontSize: 16,
    fontWeight: '500',
    paddingVertical: 2,
    paddingHorizontal: 0,
    minHeight: 24,
  },
  pickerValue: {
    fontSize: 16,
    fontWeight: '500',
    paddingVertical: 2,
  },
  errorCard: {
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  errorText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
  },
  savePill: {
    minHeight: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  savePillText: {
    fontSize: 16,
    fontWeight: '600',
  },
  sideSwitch: {
    flexDirection: 'row',
    borderRadius: 16,
    padding: 4,
    gap: 4,
  },
  sidePill: {
    flex: 1,
    minHeight: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sidePillText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
