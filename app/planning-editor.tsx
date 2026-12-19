import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import {
  ActionSheetIOS,
  Alert,
  Button,
  Pressable,
  Text,
  TextInput,
  View,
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
import {
  Action,
  Heading,
  Notice,
  Panel,
  Screen,
  usePalette,
} from '../src/ui/spendy';

type SubscriptionDraft = Omit<Subscription, 'id'>;
type TradeDraft = Omit<InvestmentTrade, 'id' | 'sequence'>;
type Option<T extends string> = { id: T; label: string };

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

function Field({
  label,
  value,
  update,
  busy,
  numeric = false,
  placeholder,
}: {
  label: string;
  value: string;
  update: (value: string) => void;
  busy: boolean;
  numeric?: boolean;
  placeholder?: string;
}): ReactElement {
  const color = usePalette();
  return (
    <View style={{ gap: 5 }}>
      <Text style={{ color: color.ink, fontWeight: '600', fontSize: 15 }}>
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        placeholder={placeholder}
        placeholderTextColor={color.muted}
        value={value}
        onChangeText={update}
        editable={!busy}
        keyboardType={numeric ? 'decimal-pad' : 'default'}
        autoCorrect={false}
        style={{
          color: color.ink,
          backgroundColor: color.canvas,
          minHeight: 48,
          paddingHorizontal: 13,
          paddingVertical: 9,
          fontSize: 17,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: color.line,
        }}
      />
    </View>
  );
}

function PickerRow<T extends string>({
  label,
  value,
  options,
  update,
  busy,
}: {
  label: string;
  value: T;
  options: readonly Option<T>[];
  update: (value: T) => void;
  busy: boolean;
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
      style={({ pressed }) => ({
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 12,
        minHeight: 48,
        paddingVertical: 9,
        opacity: pressed ? 0.65 : 1,
      })}
    >
      <Text
        style={{ color: color.ink, fontWeight: '600', fontSize: 15, flex: 1 }}
      >
        {label}
      </Text>
      <Text
        style={{
          color: color.accent,
          fontSize: 15,
          flexShrink: 1,
          textAlign: 'right',
        }}
      >
        {selected?.label ?? 'Choose'} ›
      </Text>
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

  return (
    <Screen>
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
      {error && <Notice>{error}</Notice>}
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
          <Panel>
            <Heading>Billing</Heading>
            <Field
              label="Service name"
              value={subscription.name}
              update={(value) => sub('name', value)}
              busy={busy}
              placeholder="Enter a name"
            />
            <Field
              label="Charge amount"
              value={subscription.amount}
              update={(value) => sub('amount', value)}
              busy={busy}
              numeric
              placeholder="0.00"
            />
            <PickerRow
              label="Currency"
              value={subscription.currency}
              options={currencies}
              update={(value) => sub('currency', value)}
              busy={busy}
            />
            {subscription.currency === 'USD' && (
              <Field
                label="THB per USD"
                value={subscription.fx}
                update={(value) => sub('fx', value)}
                busy={busy}
                numeric
              />
            )}
            <PickerRow
              label="Billing cycle"
              value={subscription.cycle}
              options={frequencies}
              update={(value) => sub('cycle', value)}
              busy={busy}
            />
            <Field
              label="First renewal date"
              value={subscription.first_due}
              update={(value) => sub('first_due', value)}
              busy={busy}
              placeholder="YYYY-MM-DD"
            />
            <PickerRow
              label="Status"
              value={subscription.status}
              options={statuses}
              update={(value) => sub('status', value)}
              busy={busy}
            />
          </Panel>
          <Panel>
            <Heading>Match recorded payments</Heading>
            <Field
              label="Merchant keyword (optional)"
              value={subscription.keyword}
              update={(value) => sub('keyword', value)}
              busy={busy}
            />
            <PickerRow
              label="Account"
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
            />
            <PickerRow
              label="Category"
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
            />
          </Panel>
        </>
      ) : mode === 'trade' ? (
        <>
          <Panel>
            <Heading>Trade details</Heading>
            <PickerRow
              label="Transaction"
              value={trade.side}
              options={sides}
              update={(value) => tx('side', value)}
              busy={busy}
            />
            <Field
              label="Asset symbol"
              value={trade.symbol}
              update={(value) => tx('symbol', value)}
              busy={busy}
            />
            <Field
              label="Portfolio"
              value={trade.portfolio}
              update={(value) => tx('portfolio', value)}
              busy={busy}
            />
            <Field
              label="Trade date"
              value={trade.date}
              update={(value) => tx('date', value)}
              busy={busy}
              placeholder="YYYY-MM-DD"
            />
          </Panel>
          <Panel>
            <Heading>Amount and fees</Heading>
            <PickerRow
              label="Currency"
              value={trade.currency}
              options={currencies}
              update={(value) => tx('currency', value)}
              busy={busy}
            />
            <Field
              label="Quantity"
              value={trade.quantity}
              update={(value) => tx('quantity', value)}
              busy={busy}
              numeric
            />
            <Field
              label="Unit price"
              value={trade.price}
              update={(value) => tx('price', value)}
              busy={busy}
              numeric
            />
            <Field
              label="Fee (optional)"
              value={trade.fee}
              update={(value) => tx('fee', value)}
              busy={busy}
              numeric
            />
            {trade.currency === 'USD' && (
              <Field
                label="Trade rate · THB per USD"
                value={trade.fx}
                update={(value) => tx('fx', value)}
                busy={busy}
                numeric
              />
            )}
          </Panel>
        </>
      ) : (
        <Panel>
          <Heading>{symbol || 'Market price'}</Heading>
          {!symbol && (
            <Field
              label="Asset symbol"
              value={quote.symbol}
              update={(value) => price('symbol', value)}
              busy={busy}
            />
          )}
          {!currency && (
            <PickerRow
              label="Currency"
              value={quote.currency}
              options={currencies}
              update={(value) => price('currency', value)}
              busy={busy}
            />
          )}
          <Field
            label={`Price per unit · ${quote.currency}`}
            value={quote.price}
            update={(value) => price('price', value)}
            busy={busy}
            numeric
          />
          <Field
            label="Price date"
            value={quote.date}
            update={(value) => price('date', value)}
            busy={busy}
            placeholder="YYYY-MM-DD"
          />
          {quote.currency === 'USD' && (
            <Field
              label="Current THB per USD"
              value={quote.fx}
              update={(value) => price('fx', value)}
              busy={busy}
              numeric
            />
          )}
        </Panel>
      )}
    </Screen>
  );
}
