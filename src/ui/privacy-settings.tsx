import { useRef, useState, type ReactElement } from 'react';
import { Text, View } from 'react-native';
import { phaseZeroNative } from '../services/phase-zero/native';
import { useAppLock } from './app-lock';
import { Action, Heading, Notice, Panel, styles, usePalette } from './spendy';

const intervals = [
  { seconds: 0, label: 'Immediately' },
  { seconds: 60, label: '1 minute' },
  { seconds: 300, label: '5 minutes' },
  { seconds: 900, label: '15 minutes' },
] as const;

export function PrivacySettings(): ReactElement {
  const { state } = useAppLock();
  const { muted } = usePalette();
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const module = phaseZeroNative();

  async function update(timeout?: number): Promise<void> {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setStatus('');
    try {
      if (timeout === undefined) await module.lockApp();
      else await module.setAppLockTimeout(timeout);
    } catch {
      setStatus('Could not change app protection. Try again.');
    } finally {
      setBusy(false);
      pending.current = false;
    }
  }

  return (
    <View style={styles.section}>
      <Heading>Privacy</Heading>
      <Panel>
        <Heading>Auto-lock</Heading>
        <Notice>
          Choose how long Spendy can stay in the background before it asks for
          Face ID or your passcode.
        </Notice>
        <View style={styles.actions}>
          {intervals.map(({ seconds, label }) => (
            <Action
              key={seconds}
              label={label}
              primary={seconds === state?.timeout}
              disabled={busy || !state}
              onPress={() => void update(seconds)}
            />
          ))}
        </View>
        <Action
          label="Lock Spendy now"
          disabled={busy}
          onPress={() => void update()}
        />
        {status ? (
          <Text accessibilityLiveRegion="polite" style={{ color: muted }}>
            {status}
          </Text>
        ) : null}
      </Panel>
    </View>
  );
}
