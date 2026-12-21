import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { Text, View } from 'react-native';
import { phaseZeroNative } from '../src/services/phase-zero/native';
import { useAppLock, useRevealAppContent } from '../src/ui/app-lock';
import {
  Action,
  Heading,
  Notice,
  Panel,
  Screen,
  usePalette,
} from '../src/ui/spendy';

export default function UnlockScreen(): ReactElement {
  const { state, unavailable } = useAppLock();
  const { muted } = usePalette();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const running = useRef(false);
  const lastAutoAttempt = useRef<number | undefined>(undefined);
  useRevealAppContent(
    ready && state?.unlocked === 0 ? state.revision : undefined,
  );

  async function unlock(automatically: boolean): Promise<void> {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    if (!automatically) setMessage('');
    try {
      const result = await phaseZeroNative().authenticateApp(automatically);
      if (result === 'passcodeRequired') {
        setMessage('Set an iPhone passcode in Settings to unlock Spendy.');
      } else if (result === 'unavailable') {
        setMessage('Could not verify your identity. Try again.');
      } else if (result === 'cancelled') {
        setMessage('Authentication cancelled. Spendy is locked.');
      }
    } catch {
      setMessage('Could not start device authentication. Try again.');
    } finally {
      setBusy(false);
      running.current = false;
    }
  }

  const autoUnlock = useEffectEvent(() => void unlock(true));
  const autoRevision =
    state?.autoAuthenticate === 1 ? state.revision : undefined;
  useEffect(() => {
    if (
      !ready ||
      busy ||
      autoRevision === undefined ||
      lastAutoAttempt.current === autoRevision
    )
      return;
    lastAutoAttempt.current = autoRevision;
    autoUnlock();
  }, [ready, autoRevision, busy]);

  return (
    <Screen tab>
      <View onLayout={() => setReady(true)} style={{ marginTop: 40, gap: 18 }}>
        <Heading page>Spendy</Heading>
        <Panel>
          <Heading>Spendy is locked</Heading>
          <Notice>
            Use Face ID or your iPhone passcode to open your ledger.
          </Notice>
          <Action
            label={busy ? 'Verifying…' : 'Unlock Spendy'}
            primary
            disabled={busy || !state}
            onPress={() => void unlock(false)}
          />
          {unavailable || message ? (
            <Text accessibilityLiveRegion="polite" style={{ color: muted }}>
              {unavailable
                ? 'Could not start app protection. Reopen Spendy to try again.'
                : message}
            </Text>
          ) : null}
        </Panel>
      </View>
    </Screen>
  );
}
