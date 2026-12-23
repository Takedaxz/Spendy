import { SymbolView } from 'expo-symbols';
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { phaseZeroNative } from '../src/services/phase-zero/native';
import { useAppLock, useRevealAppContent } from '../src/ui/app-lock';
import { usePalette } from '../src/ui/spendy';

export default function UnlockScreen(): ReactElement {
  const { state, unavailable } = useAppLock();
  const color = usePalette();
  const dark = useColorScheme() === 'dark';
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
        setMessage('Authentication cancelled. Tap to try again.');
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

  const statusText = unavailable
    ? 'Could not start app protection. Reopen Spendy to try again.'
    : message;

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: color.canvas }]}
      onLayout={() => setReady(true)}
    >
      <View style={styles.center}>
        <Image
          source={
            dark
              ? require('../assets/icon-dark.png')
              : require('../assets/icon.png')
          }
          style={[styles.logo, { shadowColor: color.ink }]}
          accessibilityIgnoresInvertColors
          accessibilityLabel="Spendy logo"
        />
        <View style={styles.brandText}>
          <Text
            accessibilityRole="header"
            style={[styles.wordmark, { color: color.ink }]}
          >
            Spendy
          </Text>
          <Text style={[styles.tagline, { color: color.muted }]}>
            your spending buddy
          </Text>
        </View>
        {statusText ? (
          <View
            style={[
              styles.statusPill,
              { backgroundColor: color.panel, borderColor: color.line },
            ]}
          >
            <SymbolView
              name="lock.fill"
              size={13}
              weight="semibold"
              tintColor={color.spend}
            />
            <Text
              accessibilityLiveRegion="polite"
              style={[styles.statusText, { color: color.muted }]}
            >
              {statusText}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.footer}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: busy || !state }}
          disabled={busy || !state}
          onPress={() => void unlock(false)}
          style={({ pressed }) => [
            styles.button,
            {
              backgroundColor: color.action,
              opacity: pressed || busy || !state ? 0.7 : 1,
            },
          ]}
        >
          <SymbolView
            name="faceid"
            size={20}
            weight="semibold"
            tintColor="#FFFFFF"
          />
          <Text style={styles.buttonText}>
            {busy ? 'Verifying…' : 'Unlock with Face ID'}
          </Text>
        </Pressable>

        <View style={styles.privacyRow}>
          <SymbolView
            name="lock.shield"
            size={13}
            weight="medium"
            tintColor={color.muted}
          />
          <Text style={[styles.privacyText, { color: color.muted }]}>
            Encrypted locally on this iPhone
          </Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    paddingHorizontal: 24,
    paddingBottom: 20,
    justifyContent: 'space-between',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
    paddingBottom: 32,
  },
  logo: {
    width: 84,
    height: 84,
    borderRadius: 21,
    borderCurve: 'continuous',
    shadowOpacity: 0.16,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  brandText: {
    alignItems: 'center',
    gap: 4,
  },
  wordmark: {
    fontSize: 32,
    fontWeight: '700',
    letterSpacing: -0.9,
  },
  tagline: {
    fontSize: 15,
    fontWeight: '500',
    letterSpacing: 0.1,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: '92%',
    marginTop: 6,
  },
  statusText: {
    fontSize: 13,
    lineHeight: 18,
    flexShrink: 1,
    textAlign: 'center',
  },
  footer: {
    gap: 16,
    paddingBottom: 12,
  },
  button: {
    minHeight: 54,
    borderRadius: 27,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 16.5,
    fontWeight: '600',
  },
  privacyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  privacyText: {
    fontSize: 12.5,
    fontWeight: '500',
  },
});
