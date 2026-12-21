import { useLocalSearchParams } from 'expo-router';
import type { ReactElement } from 'react';
import {
  Appearance,
  Pressable,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import {
  phaseZeroNative,
  type AppAppearance,
} from '../src/services/phase-zero/native';
import {
  Heading,
  Notice,
  Panel,
  Row,
  Screen,
  styles,
  usePalette,
} from '../src/ui/spendy';
import { PrivacySettings } from '../src/ui/privacy-settings';
import { GeminiSettings } from '../src/ui/gemini-settings';

const appearances = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const;

function AppearanceSettings(): ReactElement {
  const color = usePalette();
  const appearance = useColorScheme() === 'dark' ? 'dark' : 'light';

  function select(value: AppAppearance): void {
    phaseZeroNative().setAppearancePreference(value);
    Appearance.setColorScheme(value);
  }

  return (
    <View style={styles.section}>
      <Heading>Appearance</Heading>
      <Panel style={{ gap: 0 }}>
        {appearances.map(({ label, value }, index) => (
          <Pressable
            key={value}
            accessibilityRole="radio"
            accessibilityState={{ checked: value === appearance }}
            onPress={() => select(value)}
            style={({ pressed }) => [
              styles.row,
              { opacity: pressed ? 0.65 : 1 },
              index > 0 && {
                borderTopWidth: StyleSheet.hairlineWidth,
                borderTopColor: color.line,
              },
            ]}
          >
            <Text style={{ flex: 1, color: color.ink, fontSize: 17 }}>
              {label}
            </Text>
            {value === appearance && (
              <Text
                accessible={false}
                style={{ color: color.accent, fontSize: 18 }}
              >
                ✓
              </Text>
            )}
          </Pressable>
        ))}
      </Panel>
    </View>
  );
}

export default function SettingsScreen(): ReactElement {
  const { section } = useLocalSearchParams<{ section?: string }>();
  return (
    <Screen>
      {section === 'gemini' && <GeminiSettings />}
      <AppearanceSettings />
      <PrivacySettings />
      <View style={styles.section}>
        <Heading>Ledger</Heading>
        <Panel style={{ gap: 0 }}>
          <Row
            title="Create a category"
            href={{ pathname: '/quick-add', params: { mode: 'category' } }}
          />
          <Row
            title="Manage accounts and categories"
            href={{ pathname: '/quick-add', params: { mode: 'manage' } }}
            separated
          />
        </Panel>
      </View>
      <View style={styles.section}>
        <Heading>Data</Heading>
        <Panel style={{ gap: 0 }}>
          <Row title="Backup and export" href="/recovery" />
          <Row title="Workbook import" href="/workbook-import" separated />
        </Panel>
      </View>
      {section !== 'gemini' && <GeminiSettings />}
      <View style={styles.section}>
        <Heading>Testing</Heading>
        <Panel style={{ gap: 0 }}>
          <Row title="Developer checks" href="/checks" />
          <Row title="Sample ledger" href="/financial-core" separated />
        </Panel>
        <Notice>
          Use test data until backup and restore are verified on your iPhone.
        </Notice>
      </View>
    </Screen>
  );
}
