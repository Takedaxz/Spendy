import { Link } from 'expo-router';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import {
  Button,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { sampleAccounts, sampleTransactions } from '../fixtures/financial-core';
import { readSampleLedger, saveSampleAction } from '../src/db/sample-ledger';
import type { SampleAction, SampleState } from '../src/db/sample-ledger-v1';
import { summarizeLedger } from '../src/domain/ledger';
import { formatSatang } from '../src/domain/money';

export default function FinancialCoreScreen(): ReactElement {
  const dark = useColorScheme() === 'dark';
  const text = { color: dark ? '#f4f5f1' : '#17251e' };
  const [state, setState] = useState<SampleState>();
  const [status, setStatus] = useState<
    'loading' | 'ready' | 'saving' | 'error'
  >('loading');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const saving = useRef(false);

  useEffect(() => {
    let active = true;
    void readSampleLedger().then(
      (loaded) => {
        if (!active) return;
        setState(loaded);
        setStatus('ready');
      },
      () => {
        if (active) setStatus('error');
      },
    );
    return () => {
      active = false;
    };
  }, [loadAttempt]);

  const { balances, incomeMinor, spendingMinor, netWorthMinor } =
    summarizeLedger(sampleAccounts, state?.journals ?? []);
  const next = state && sampleTransactions[state.nextIndex];
  const previous = state && sampleTransactions[state.nextIndex - 1];

  async function save(action: SampleAction): Promise<void> {
    if (!state || status !== 'ready' || saving.current) return;
    saving.current = true;
    setStatus('saving');
    try {
      setState(await saveSampleAction(state, action));
      setStatus('ready');
    } catch {
      setStatus('error');
    } finally {
      saving.current = false;
    }
  }

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: dark ? '#14221a' : '#f6f8f3' }]}
    >
      <ScrollView contentContainerStyle={styles.content}>
        <Link href="/checks" dismissTo style={[styles.link, text]}>
          Phase 0 checks
        </Link>
        <Text accessibilityRole="header" style={[styles.heading, text]}>
          Sample ledger
        </Text>
        <Text style={[styles.body, text]}>
          Try eight sample transactions. Spendy saves this sample on your
          iPhone.
        </Text>
        {status === 'error' && (
          <View>
            <Text accessibilityLiveRegion="polite" style={[styles.body, text]}>
              Could not open or save the encrypted sample ledger.
            </Text>
            <Button
              title="Reload sample ledger"
              onPress={() => {
                setStatus('loading');
                setLoadAttempt((attempt) => attempt + 1);
              }}
            />
          </View>
        )}
        {status === 'loading' && (
          <Text accessibilityLiveRegion="polite" style={[styles.body, text]}>
            Loading sample ledger…
          </Text>
        )}
        {state && (
          <>
            <Text style={[styles.body, text]}>Net worth</Text>
            <Text
              accessibilityLiveRegion="polite"
              style={[styles.balance, text]}
            >
              {formatSatang(netWorthMinor)}
            </Text>
            <View
              style={[
                styles.rows,
                { borderColor: dark ? '#4a6454' : '#c0cfc3' },
              ]}
            >
              {[
                { label: 'Income', amount: incomeMinor },
                { label: 'Spending after refunds', amount: spendingMinor },
                ...sampleAccounts.flatMap(({ id, label }) => {
                  const amount = balances.get(id);
                  return amount === undefined ? [] : [{ label, amount }];
                }),
              ].map(({ label, amount }) => (
                <View key={label} style={styles.row}>
                  <Text style={[styles.body, text, styles.rowLabel]}>
                    {label}
                  </Text>
                  <Text style={[styles.body, text]}>
                    {formatSatang(amount)}
                  </Text>
                </View>
              ))}
            </View>
            <View>
              {next ? (
                <Button
                  title={next.label}
                  disabled={status !== 'ready'}
                  onPress={() => void save('post')}
                />
              ) : (
                <Text
                  accessibilityLiveRegion="polite"
                  style={[styles.body, text]}
                >
                  All sample transactions posted.
                </Text>
              )}
              <Button
                title="Undo last sample"
                disabled={!previous || status !== 'ready'}
                onPress={() => void save('undo')}
              />
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: 12, padding: 24 },
  link: { fontSize: 16, textDecorationLine: 'underline', paddingVertical: 12 },
  heading: { fontSize: 32, fontWeight: '700' },
  body: { fontSize: 16 },
  balance: { fontSize: 36, fontWeight: '600', fontVariant: ['tabular-nums'] },
  rows: {
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 12,
    paddingVertical: 14,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  rowLabel: { flexShrink: 1 },
});
