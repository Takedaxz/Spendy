import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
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
import { Notice, Panel, Screen, usePalette } from '../src/ui/spendy';
import { PrivacySettings } from '../src/ui/privacy-settings';
import { GeminiSettings } from '../src/ui/gemini-settings';

const appearances = [
  { value: 'light', label: 'Light', symbol: 'sun.max' },
  { value: 'dark', label: 'Dark', symbol: 'moon' },
] as const;

function SectionLabel({ children }: { children: string }): ReactElement {
  const color = usePalette();
  return (
    <Text
      accessibilityRole="header"
      style={[settings.sectionLabel, { color: color.muted }]}
    >
      {children}
    </Text>
  );
}

function SettingsRow({
  title,
  subtitle,
  href,
  symbol,
  separated = false,
  muted = false,
}: {
  title: string;
  subtitle?: string;
  href: Href;
  symbol?: SFSymbol;
  separated?: boolean;
  muted?: boolean;
}): ReactElement {
  const color = usePalette();
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.navigate(href)}
      style={({ pressed }) => [
        settings.row,
        separated && {
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: color.line,
        },
        { opacity: pressed ? 0.6 : 1 },
      ]}
    >
      {symbol && (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[settings.iconWrap, { backgroundColor: color.ink + '0C' }]}
        >
          <SymbolView
            name={symbol}
            size={15}
            weight="medium"
            tintColor={muted ? color.muted : color.ink}
          />
        </View>
      )}
      <View style={settings.rowText}>
        <Text
          style={[
            settings.rowTitle,
            { color: muted ? color.muted : color.ink },
          ]}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text style={[settings.caption, { color: color.muted }]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <SymbolView
        name="chevron.right"
        size={13}
        weight="semibold"
        tintColor={color.muted}
      />
    </Pressable>
  );
}

function AppearanceSettings(): ReactElement {
  const color = usePalette();
  const appearance = useColorScheme() === 'dark' ? 'dark' : 'light';

  function select(value: AppAppearance): void {
    phaseZeroNative().setAppearancePreference(value);
    Appearance.setColorScheme(value);
  }

  return (
    <View style={settings.section}>
      <SectionLabel>Appearance</SectionLabel>
      <Panel style={settings.card}>
        {appearances.map(({ label, value, symbol }, index) => {
          const checked = value === appearance;
          return (
            <Pressable
              key={value}
              accessibilityRole="radio"
              accessibilityState={{ checked }}
              onPress={() => select(value)}
              style={({ pressed }) => [
                settings.row,
                { opacity: pressed ? 0.6 : 1 },
                index > 0 && {
                  borderTopWidth: StyleSheet.hairlineWidth,
                  borderTopColor: color.line,
                },
              ]}
            >
              <View
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={[
                  settings.iconWrap,
                  { backgroundColor: color.ink + '0C' },
                ]}
              >
                <SymbolView
                  name={symbol}
                  size={15}
                  weight="medium"
                  tintColor={color.ink}
                />
              </View>
              <Text
                style={[settings.rowTitle, settings.flex, { color: color.ink }]}
              >
                {label}
              </Text>
              {checked && (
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
      </Panel>
    </View>
  );
}

export default function SettingsScreen(): ReactElement {
  const { section } = useLocalSearchParams<{ section?: string }>();
  const color = usePalette();
  const dark = useColorScheme() === 'dark';

  return (
    <>
      <Stack.Screen options={{ title: 'Settings' }} />
      <Screen
        backgroundColor={dark ? '#141414' : color.canvas}
        contentStyle={settings.screen}
      >
        {section === 'gemini' && <GeminiSettings />}
        <AppearanceSettings />
        <PrivacySettings />
        {section !== 'gemini' && <GeminiSettings />}
        <View style={settings.section}>
          <SectionLabel>Accounts & Categories</SectionLabel>
          <Panel style={settings.card}>
            <SettingsRow
              title="Create a category"
              subtitle="Add expense or income category"
              symbol="tag"
              href={{ pathname: '/quick-add', params: { mode: 'category' } }}
            />
            <SettingsRow
              title="Account Management"
              subtitle="Edit or archive accounts and categories"
              symbol="building.columns"
              href={{ pathname: '/quick-add', params: { mode: 'manage' } }}
              separated
            />
          </Panel>
        </View>
        <View style={settings.section}>
          <SectionLabel>Workbook & Data</SectionLabel>
          <Panel style={settings.card}>
            <SettingsRow
              title="Workbook Import"
              subtitle="Import sheets & merchant rules"
              symbol="tablecells"
              href="/workbook-import"
            />
            <SettingsRow
              title="Backup & Export"
              subtitle="Local encrypted snapshot"
              symbol="externaldrive"
              href="/recovery"
              separated
            />
          </Panel>
        </View>
        <View style={settings.section}>
          <SectionLabel>Testing</SectionLabel>
          <Panel style={settings.card}>
            <SettingsRow
              title="Developer Tools"
              subtitle="Diagnostic checks"
              symbol="wrench.and.screwdriver"
              href="/checks"
              muted
            />
            <SettingsRow
              title="Sample Ledger"
              subtitle="Test core accounting behavior"
              symbol="doc.text"
              href="/financial-core"
              separated
              muted
            />
          </Panel>
          <Notice>
            Use test data until backup and restore are verified on your iPhone.
          </Notice>
        </View>
      </Screen>
    </>
  );
}

const settings = StyleSheet.create({
  screen: { gap: 18, paddingTop: 12 },
  section: { gap: 8 },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '600',
    paddingHorizontal: 4,
  },
  card: { borderRadius: 22, padding: 0, gap: 0 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 15,
    paddingVertical: 12,
    minHeight: 54,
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
  caption: { fontSize: 13 },
  flex: { flex: 1 },
});
