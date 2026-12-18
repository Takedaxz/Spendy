import { useRef, useState, type ReactElement } from 'react';
import {
  Button,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link } from 'expo-router';
import { runSqlCipherProbe } from '../src/db/sqlcipher-probe';
import { phaseZeroNative } from '../src/services/phase-zero/native';

const actions: readonly { title: string; run(): Promise<string> }[] = [
  {
    title: 'Prepare encrypted queue',
    async run(): Promise<string> {
      await phaseZeroNative().prepareQueue();
      return 'Queue ready for the Shortcut.';
    },
  },
  {
    title: 'Schedule synthetic notification',
    async run(): Promise<string> {
      await phaseZeroNative().scheduleNotification();
      return 'Scheduled in 20 seconds. Background or lock the iPhone now.';
    },
  },
  {
    title: 'Inspect encrypted queue',
    run: (): Promise<string> => phaseZeroNative().inspectQueue(),
  },
  { title: 'Run SQLCipher probe', run: runSqlCipherProbe },
];

export default function PhaseZeroScreen(): ReactElement {
  const dark = useColorScheme() === 'dark';
  const textColor: string = dark ? '#F5F5F5' : '#181818';
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(
    'Open the Phase 0 runbook before testing with Shortcuts.',
  );

  async function execute(action: (typeof actions)[number]): Promise<void> {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setStatus(`Running ${action.title.toLowerCase()}…`);
    try {
      setStatus(await action.run());
    } catch (error: unknown) {
      const code: string | undefined =
        error instanceof Error
          ? error.message.match(
              /\b(?:SQLCIPHER|QUEUE|PROBE|NOTIFICATION|UNEXPECTED|INVALID)_[A-Z_]+\b/,
            )?.[0]
          : undefined;
      setStatus(`Probe failed (${code ?? 'NATIVE_OR_STORAGE_ERROR'}).`);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: dark ? '#181818' : '#FAFAF9' }]}
    >
      <ScrollView contentContainerStyle={styles.content}>
        <Text
          accessibilityRole="header"
          style={[styles.heading, { color: textColor }]}
        >
          Spendy Phase 0
        </Text>
        <Text style={[styles.body, { color: textColor }]}>
          Use synthetic data only.
        </Text>
        <Link
          href="/ledger"
          style={[styles.body, styles.link, { color: textColor }]}
        >
          Open Spendy ledger
        </Link>
        <Link
          href="/financial-core"
          style={[styles.body, styles.link, { color: textColor }]}
        >
          Open Phase 1 sample ledger
        </Link>
        <View style={styles.actions}>
          {actions.map((action) => (
            <View key={action.title} style={styles.action}>
              <Button
                title={action.title}
                disabled={busy}
                onPress={() => void execute(action)}
              />
            </View>
          ))}
        </View>
        <Text
          accessibilityLiveRegion="polite"
          selectable
          style={[styles.body, { color: textColor }]}
        >
          {status}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 24, gap: 16 },
  heading: { fontSize: 28, fontWeight: '600' },
  body: { fontSize: 16 },
  link: { textDecorationLine: 'underline', paddingVertical: 12 },
  actions: { gap: 8 },
  action: { minHeight: 44, justifyContent: 'center' },
});
