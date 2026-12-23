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
  type ColorValue,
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
        canvas: '#0B1120',
        panel: '#131C31',
        ink: '#F5F7FB',
        muted: '#94A3B8',
        accent: '#6B8AFF',
        action: '#3B5BDB',
        onAccent: '#FFFFFF',
        hero: '#131C31',
        heroText: '#F5F7FB',
        heroMuted: '#94A3B8',
        line: '#24324D',
        positive: '#10B981',
        spend: '#F87171',
        warning: '#FBBF24',
      }
    : {
        canvas: '#F5F7FB',
        panel: '#FFFFFF',
        ink: '#0F172A',
        muted: '#64748B',
        accent: '#3B5BDB',
        action: '#3B5BDB',
        onAccent: '#FFFFFF',
        hero: '#FFFFFF',
        heroText: '#0F172A',
        heroMuted: '#64748B',
        line: '#E2E8F0',
        positive: '#10B981',
        spend: '#EF4444',
        warning: '#D97706',
      };
}

export function Screen({
  children,
  tab = false,
  backgroundColor,
  contentStyle,
}: {
  children: ReactNode;
  tab?: boolean;
  backgroundColor?: ColorValue;
  contentStyle?: ViewStyle;
}): ReactElement {
  const { canvas } = usePalette();
  const content = (
    <ScrollView
      style={{ backgroundColor: backgroundColor ?? canvas }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={[styles.page, contentStyle]}
    >
      {children}
    </ScrollView>
  );
  return tab ? (
    <SafeAreaView
      edges={['top']}
      style={{ flex: 1, backgroundColor: backgroundColor ?? canvas }}
    >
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
        backgroundColor: primary ? color.action : color.panel,
        opacity: pressed || disabled ? 0.65 : 1,
        paddingVertical: 11,
        paddingHorizontal: 16,
        borderRadius: 12,
        borderCurve: 'continuous',
        minHeight: 46,
        justifyContent: 'center',
        alignItems: 'center',
      })}
    >
      <Text
        style={{
          color: primary ? '#FFFFFF' : color.accent,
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
        borderRadius: 12,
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
  tone,
}: {
  minor: number | bigint;
  hidden?: boolean;
  large?: boolean;
  inverse?: boolean;
  tone?: 'positive' | 'spend';
}): ReactElement {
  const color = usePalette();
  return (
    <Text
      selectable={!hidden}
      accessibilityLabel={hidden ? 'Amount hidden' : undefined}
      style={{
        flexShrink: 1,
        color:
          !hidden && tone ? color[tone] : inverse ? color.heroText : color.ink,
        fontSize: large ? 40 : 17,
        fontWeight: '700',
        fontVariant: ['tabular-nums'],
        letterSpacing: large ? -1.7 : 0,
      }}
    >
      {hidden ? '฿••••••' : formatSatang(minor)}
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
  tone,
  mark,
  leading,
}: {
  title: string;
  subtitle?: string;
  minor?: number | bigint;
  hidden?: boolean;
  href?: Href;
  separated?: boolean;
  tone?: 'positive' | 'spend' | undefined;
  mark?: string | undefined;
  leading?: ReactNode;
}): ReactElement {
  const color = usePalette();
  const router = useRouter();
  const body = (
    <>
      {leading ? (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {leading}
        </View>
      ) : (
        mark && (
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[
              styles.rowMark,
              { backgroundColor: (tone ? color[tone] : color.accent) + '16' },
            ]}
          >
            <Text
              style={{
                color: tone ? color[tone] : color.accent,
                fontSize: 17,
                fontWeight: '700',
              }}
            >
              {mark}
            </Text>
          </View>
        )
      )}
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <Text style={{ color: color.ink, fontSize: 17, fontWeight: '600' }}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={{ color: color.muted, fontSize: 14 }}>{subtitle}</Text>
        ) : null}
      </View>
      {minor === undefined ? null : (
        <Money
          minor={minor}
          hidden={hidden ?? false}
          {...(tone ? { tone } : {})}
        />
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
  showDate = true,
  details,
}: {
  entry: LedgerEntry;
  hidden?: boolean;
  separated?: boolean;
  showDate?: boolean;
  details?: string | undefined;
}): ReactElement {
  const label = transactionLabels[entry.kind];
  const marks = {
    expense: '↗',
    income: '↙',
    transfer: '↔',
    cardPayment: '→',
    refund: '↶',
  };
  const tone =
    entry.kind === 'expense'
      ? 'spend'
      : entry.kind === 'income' || entry.kind === 'refund'
        ? 'positive'
        : undefined;
  return (
    <Row
      title={entry.merchant || entry.note || label}
      subtitle={[
        showDate ? entry.local_date : '',
        label,
        details,
        entry.replaces_id ? 'Edited' : '',
      ]
        .filter(Boolean)
        .join(' · ')}
      minor={entry.amount_minor}
      hidden={hidden}
      separated={separated}
      tone={tone}
      mark={
        entry.kind in marks
          ? marks[entry.kind as keyof typeof marks]
          : undefined
      }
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
  page: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 26, gap: 18 },
  panel: { borderRadius: 16, borderCurve: 'continuous', padding: 16, gap: 12 },
  rowMark: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
