import { useRouter, type Href } from 'expo-router';
import type { ReactElement, ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useColorScheme,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { transactionLabels, type LedgerEntry } from '../services/ledger-views';
import { formatSatang } from '../domain/money';
import { useLedger } from './use-ledger';

export function usePalette() {
  const dark = useColorScheme() === 'dark';
  return dark
    ? {
        canvas: '#151C19',
        panel: '#232F29',
        ink: '#F3F7F1',
        muted: '#B5CABD',
        accent: '#C0F0A4',
        onAccent: '#132B16',
        hero: '#293E33',
        heroText: '#F0F8EA',
        heroMuted: '#C2DBCD',
        line: '#3D5045',
        spend: '#F6C985',
      }
    : {
        canvas: '#F4F5ED',
        panel: '#FEFFF9',
        ink: '#1A2920',
        muted: '#526559',
        accent: '#275D38',
        onAccent: '#FFFFFF',
        hero: '#193B2C',
        heroText: '#F0F8EA',
        heroMuted: '#C2DBCD',
        line: '#DCE5DB',
        spend: '#9B5928',
      };
}

export function Screen({
  children,
  tab = false,
}: {
  children: ReactNode;
  tab?: boolean;
}): ReactElement {
  const { canvas } = usePalette();
  const content = (
    <ScrollView
      style={{ backgroundColor: canvas }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={styles.page}
    >
      {children}
    </ScrollView>
  );
  return tab ? (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: canvas }}>
      {content}
    </SafeAreaView>
  ) : (
    content
  );
}

export function Heading({
  children,
  page = false,
}: {
  children: ReactNode;
  page?: boolean;
}): ReactElement {
  const { ink } = usePalette();
  return (
    <Text
      accessibilityRole="header"
      style={{
        color: ink,
        fontSize: page ? 36 : 21,
        fontWeight: '700',
        letterSpacing: page ? -1.25 : -0.35,
      }}
    >
      {children}
    </Text>
  );
}

export function Notice({ children }: { children: ReactNode }): ReactElement {
  const { muted } = usePalette();
  return (
    <Text selectable style={{ color: muted, fontSize: 15, lineHeight: 22 }}>
      {children}
    </Text>
  );
}

export function Action({
  label,
  href,
  onPress,
  primary = false,
  disabled = false,
}: {
  label: string;
  href?: Href;
  onPress?: () => void;
  primary?: boolean;
  disabled?: boolean;
}): ReactElement {
  const color = usePalette();
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole={href ? 'link' : 'button'}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={href ? () => router.navigate(href) : onPress}
      style={({ pressed }) => ({
        backgroundColor: primary ? color.accent : color.panel,
        opacity: pressed || disabled ? 0.65 : 1,
        paddingVertical: 11,
        paddingHorizontal: 16,
        borderRadius: 15,
        borderCurve: 'continuous',
        minHeight: 46,
        justifyContent: 'center',
        alignItems: 'center',
      })}
    >
      <Text
        style={{
          color: primary ? color.onAccent : color.accent,
          fontSize: 16,
          fontWeight: '700',
          textAlign: 'center',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Panel({
  children,
  style,
}: {
  children: ReactNode;
  style?: ViewStyle;
}): ReactElement {
  const { panel } = usePalette();
  return (
    <View style={[styles.panel, { backgroundColor: panel }, style]}>
      {children}
    </View>
  );
}

export function SettingsAction({
  gemini = false,
}: {
  gemini?: boolean;
}): ReactElement {
  const color = usePalette();
  const router = useRouter();
  const destination: Href = gemini
    ? { pathname: '/settings', params: { section: 'gemini' } }
    : '/settings';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={gemini ? 'Gemini settings' : 'Settings'}
      onPress={() => router.navigate(destination)}
      style={({ pressed }) => ({
        minWidth: 44,
        minHeight: 44,
        borderRadius: 14,
        borderCurve: 'continuous',
        padding: 8,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: color.panel,
        opacity: pressed ? 0.65 : 1,
      })}
    >
      <Text
        accessible={false}
        style={{ color: color.accent, fontSize: 23, fontWeight: '600' }}
      >
        {'\u2699\uFE0E'}
      </Text>
    </Pressable>
  );
}

export function Money({
  minor,
  hidden = false,
  large = false,
  inverse = false,
}: {
  minor: number;
  hidden?: boolean;
  large?: boolean;
  inverse?: boolean;
}): ReactElement {
  const { ink, heroText } = usePalette();
  return (
    <Text
      selectable={!hidden}
      accessibilityLabel={hidden ? 'Amount hidden' : undefined}
      style={{
        flexShrink: 1,
        color: inverse ? heroText : ink,
        fontSize: large ? 40 : 17,
        fontWeight: '700',
        fontVariant: ['tabular-nums'],
        letterSpacing: large ? -1.7 : 0,
      }}
    >
      {hidden ? '••••••' : formatSatang(minor)}
    </Text>
  );
}

export function Row({
  title,
  subtitle,
  minor,
  hidden,
  href,
  separated = false,
}: {
  title: string;
  subtitle?: string;
  minor?: number;
  hidden?: boolean;
  href?: Href;
  separated?: boolean;
}): ReactElement {
  const color = usePalette();
  const router = useRouter();
  const body = (
    <>
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <Text style={{ color: color.ink, fontSize: 17, fontWeight: '600' }}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={{ color: color.muted, fontSize: 14 }}>{subtitle}</Text>
        ) : null}
      </View>
      {minor === undefined ? null : (
        <Money minor={minor} hidden={hidden ?? false} />
      )}
      {href && (
        <Text
          importantForAccessibility="no"
          accessibilityElementsHidden
          style={{ color: color.muted, fontSize: 22 }}
        >
          ›
        </Text>
      )}
    </>
  );
  const style = [
    styles.row,
    separated && {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: color.line,
    },
  ];
  return href ? (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.navigate(href)}
      style={({ pressed }) => [...style, { opacity: pressed ? 0.58 : 1 }]}
    >
      {body}
    </Pressable>
  ) : (
    <View style={style}>{body}</View>
  );
}

export function ActivityRow({
  entry,
  hidden = false,
  separated = false,
}: {
  entry: LedgerEntry;
  hidden?: boolean;
  separated?: boolean;
}): ReactElement {
  const label = transactionLabels[entry.kind];
  return (
    <Row
      title={entry.merchant || entry.note || label}
      subtitle={entry.local_date + ' · ' + label}
      minor={entry.amount_minor}
      hidden={hidden}
      separated={separated}
      href={{ pathname: '/transaction/[id]', params: { id: entry.id } }}
    />
  );
}

export function LedgerStatus({
  state,
}: {
  state: ReturnType<typeof useLedger>;
}): ReactElement | null {
  if (state.error) {
    return (
      <Panel>
        <Notice>
          Could not open the ledger. Unlock your iPhone and try again.
        </Notice>
        <Action label="Try again" onPress={state.refresh} />
      </Panel>
    );
  }
  if (!state.snapshot)
    return <ActivityIndicator accessibilityLabel="Opening ledger" />;
  return null;
}

export const styles = StyleSheet.create({
  page: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 26, gap: 22 },
  panel: { borderRadius: 21, borderCurve: 'continuous', padding: 17, gap: 12 },
  row: {
    minHeight: 55,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  section: { gap: 10 },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
  },
});
