import { SymbolView } from 'expo-symbols';
import { useRef, useState, type ReactElement } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { phaseZeroNative } from '../services/phase-zero/native';
import { useAppLock } from './app-lock';
import { Panel, usePalette } from './spendy';

const disabledTimeout = -1;
const defaultEnabledTimeout = 60;

const intervals = [
  { seconds: 0, label: 'Immediately' },
  { seconds: 60, label: '1 minute' },
  { seconds: 300, label: '5 minutes' },
  { seconds: 900, label: '15 minutes' },
] as const;

export function PrivacySettings(): ReactElement {
  const { state } = useAppLock();
  const color = usePalette();
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const module = phaseZeroNative();
  const enabled = state ? state.timeout !== disabledTimeout : true;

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
    <View style={privacy.section}>
      <Text
        accessibilityRole="header"
        style={[privacy.sectionLabel, { color: color.muted }]}
      >
        Privacy & Security
      </Text>
      <Panel style={privacy.card}>
        <View style={privacy.row}>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[privacy.iconWrap, { backgroundColor: color.ink + '0C' }]}
          >
            <SymbolView
              name="faceid"
              size={15}
              weight="medium"
              tintColor={color.ink}
            />
          </View>
          <View style={privacy.rowText}>
            <Text style={[privacy.rowTitle, { color: color.ink }]}>
              Face ID & Passcode Lock
            </Text>
            <Text style={[privacy.rowSubtitle, { color: color.muted }]}>
              Require authentication on open
            </Text>
          </View>
          <Switch
            accessibilityLabel="Face ID and Passcode Lock"
            value={enabled}
            disabled={busy || !state}
            onValueChange={(next) =>
              void update(next ? defaultEnabledTimeout : disabledTimeout)
            }
            trackColor={{ false: color.line, true: color.ink }}
          />
        </View>
        {enabled &&
          intervals.map(({ seconds, label }) => {
            const selected = seconds === state?.timeout;
            return (
              <Pressable
                key={seconds}
                accessibilityRole="radio"
                accessibilityState={{
                  checked: selected,
                  disabled: busy || !state,
                }}
                disabled={busy || !state}
                onPress={() => void update(seconds)}
                style={({ pressed }) => [
                  privacy.row,
                  {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: color.line,
                    opacity: pressed || busy || !state ? 0.6 : 1,
                  },
                ]}
              >
                <View
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  style={[
                    privacy.iconWrap,
                    { backgroundColor: color.ink + '0C' },
                  ]}
                >
                  <SymbolView
                    name={seconds === 0 ? 'lock' : 'clock'}
                    size={15}
                    weight="medium"
                    tintColor={color.ink}
                  />
                </View>
                <Text style={[privacy.rowTitle, { color: color.ink }]}>
                  {label}
                </Text>
                {selected && (
                  <SymbolView
                    name="checkmark"
                    size={14}
                    weight="semibold"
                    tintColor={color.ink}
                  />
                )}
              </Pressable>
            );
          })}
        {enabled && (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={() => void update()}
            style={({ pressed }) => [
              privacy.row,
              {
                borderTopWidth: StyleSheet.hairlineWidth,
                borderTopColor: color.line,
                opacity: pressed || busy ? 0.6 : 1,
              },
            ]}
          >
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={[
                privacy.iconWrap,
                { backgroundColor: color.spend + '18' },
              ]}
            >
              <SymbolView
                name="lock.fill"
                size={14}
                weight="medium"
                tintColor={color.spend}
              />
            </View>
            <Text style={[privacy.rowTitle, { color: color.spend }]}>
              Lock Spendy now
            </Text>
          </Pressable>
        )}
      </Panel>
      <Text style={[privacy.footer, { color: color.muted }]}>
        {status ||
          (enabled
            ? 'Choose how long Spendy can stay in the background before asking for Face ID or your passcode.'
            : 'App lock is off. Spendy will open without Face ID or your passcode.')}
      </Text>
    </View>
  );
}

const privacy = StyleSheet.create({
  section: { gap: 8 },
  sectionLabel: { fontSize: 13, fontWeight: '600', paddingHorizontal: 4 },
  card: { borderRadius: 22, padding: 0, gap: 0 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 15,
    paddingVertical: 12,
    minHeight: 50,
  },
  iconWrap: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { fontSize: 15, fontWeight: '500' },
  rowSubtitle: { fontSize: 13 },
  footer: { fontSize: 13, lineHeight: 18, paddingHorizontal: 4 },
});
