import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useRef, useState, type ReactElement } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import { syntheticCapture } from '../fixtures/synthetic-capture';
import {
  parseBankNotification,
  type CaptureBankSource,
} from '../src/domain/bank-notification';
import { formatSatang } from '../src/domain/money';
import { bangkokDate } from '../src/domain/reporting-date';
import { phaseZeroNative } from '../src/services/phase-zero/native';
import { Notice, Panel, Screen, usePalette } from '../src/ui/spendy';

type Capture = {
  id: string;
  source?: string;
  title?: string | null;
  body?: string;
  capturedAt: string;
  suppliedReceiptTime?: string;
  background: boolean;
  state: 'capture' | 'reviewed';
};
type Inbox = { items: Capture[]; unreadableCount: number };

const bankStyle: Record<
  CaptureBankSource,
  { lightBg: string; darkBg: string; lightInk: string; darkInk: string }
> = {
  kplus: {
    lightBg: '#E6F5EC',
    darkBg: '#163324',
    lightInk: '#138A4B',
    darkInk: '#4ADE80',
  },
  scb: {
    lightBg: '#F1EAF8',
    darkBg: '#2C1F3D',
    lightInk: '#5B2C91',
    darkInk: '#C084FC',
  },
  ktb: {
    lightBg: '#E6F4FA',
    darkBg: '#142F3D',
    lightInk: '#0077B6',
    darkInk: '#38BDF8',
  },
  synthetic: {
    lightBg: '#FEF3E2',
    darkBg: '#3A2E1A',
    lightInk: '#805629',
    darkInk: '#FBBF24',
  },
};

function formatTime(value: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Bangkok',
  }).format(new Date(value));
}

export default function ReviewScreen(): ReactElement {
  const router = useRouter();
  const color = usePalette();
  const dark = useColorScheme() === 'dark';
  const [inbox, setInbox] = useState<Inbox>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void phaseZeroNative()
        .captureInbox()
        .then(
          (value) => {
            if (!active) return;
            setInbox(JSON.parse(value) as Inbox);
            setMessage('');
          },
          () => {
            if (active) setMessage('Could not open the capture queue.');
          },
        );
      return () => {
        active = false;
      };
    }, []),
  );

  async function refresh(action?: Capture): Promise<void> {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setMessage('');
    try {
      const native = phaseZeroNative();
      const result = action
        ? await native.setCaptureDismissed(
            action.id,
            action.state === 'capture',
          )
        : await native.captureInbox();
      setInbox(JSON.parse(result) as Inbox);
      if (action)
        setMessage(
          action.state === 'capture'
            ? 'Capture dismissed.'
            : 'Capture restored to pending.',
        );
    } catch {
      setMessage('Could not update the capture queue. Refresh to try again.');
    } finally {
      setBusy(false);
      writing.current = false;
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Review Inbox' }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon="arrow.clockwise"
          accessibilityLabel="Refresh captures"
          disabled={busy}
          onPress={() => void refresh()}
        >
          Refresh
        </Stack.Toolbar.Button>
      </Stack.Toolbar>

      <Screen
        backgroundColor={dark ? '#141414' : color.canvas}
        contentStyle={review.screen}
      >
        <Panel style={review.infoCard}>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[
              review.iconWrap,
              { backgroundColor: dark ? '#2C2C2E' : '#F2F2F7' },
            ]}
          >
            <SymbolView
              name="tray.and.arrow.down"
              size={16}
              weight="medium"
              tintColor={color.ink}
            />
          </View>
          <Text style={[review.infoText, { color: color.muted }]}>
            Captures from iOS Shortcuts (K PLUS, SCB, KTB, or synthetic test)
            appear here for review before posting to your ledger.
          </Text>
        </Panel>

        {message ? (
          <Text
            accessibilityLiveRegion="polite"
            style={[review.statusText, { color: color.muted }]}
          >
            {message}
          </Text>
        ) : null}

        {inbox ? (
          <>
            {inbox.unreadableCount > 0 && (
              <Panel style={review.warningCard}>
                <SymbolView
                  name="exclamationmark.triangle"
                  size={15}
                  weight="semibold"
                  tintColor={color.warning}
                />
                <Text style={[review.infoText, { color: color.warning }]}>
                  {inbox.unreadableCount} capture files could not be checked.
                  Their files remain in the queue.
                </Text>
              </Panel>
            )}

            {(['capture', 'reviewed'] as const).map((state) => {
              const isPending = state === 'capture';
              const entries = inbox.items.filter(
                (item) => item.state === state,
              );
              return (
                <View key={state} style={review.section}>
                  <Text
                    accessibilityRole="header"
                    style={[review.sectionLabel, { color: color.muted }]}
                  >
                    {isPending ? 'Pending' : 'Dismissed'} ({entries.length})
                  </Text>
                  <Panel style={review.list}>
                    {!entries.length ? (
                      <View style={review.empty}>
                        <Notice>
                          {isPending
                            ? 'No pending captures.'
                            : 'No dismissed captures.'}
                        </Notice>
                      </View>
                    ) : (
                      entries.map((entry, index) => {
                        const parsed = parseBankNotification(
                          entry.source ?? 'synthetic',
                          entry.title,
                          entry.body ?? syntheticCapture.body,
                        );
                        const isBank = parsed.source !== 'synthetic';
                        const toneStyle = bankStyle[parsed.source];
                        const displayMinor = isBank
                          ? parsed.amountMinor
                          : syntheticCapture.amountMinor;
                        const amountColor =
                          parsed.direction === 'income'
                            ? color.positive
                            : parsed.direction === 'expense'
                              ? color.spend
                              : color.ink;
                        const captureDate = bangkokDate(
                          new Date(
                            entry.suppliedReceiptTime ?? entry.capturedAt,
                          ),
                        );

                        return (
                          <View
                            key={entry.id}
                            style={[
                              review.row,
                              index > 0 && {
                                borderTopWidth: StyleSheet.hairlineWidth,
                                borderTopColor: color.line,
                              },
                            ]}
                          >
                            <View style={review.rowTop}>
                              <View
                                style={[
                                  review.bankTag,
                                  {
                                    backgroundColor: dark
                                      ? toneStyle.darkBg
                                      : toneStyle.lightBg,
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    review.bankTagText,
                                    {
                                      color: dark
                                        ? toneStyle.darkInk
                                        : toneStyle.lightInk,
                                    },
                                  ]}
                                >
                                  {parsed.bankLabel}
                                </Text>
                              </View>
                              <View style={review.rowText}>
                                <Text
                                  numberOfLines={1}
                                  style={[
                                    review.rowTitle,
                                    { color: color.ink },
                                  ]}
                                >
                                  {isBank
                                    ? entry.title ||
                                      `${parsed.bankLabel} notification`
                                    : 'Synthetic debit'}
                                </Text>
                                <Text
                                  style={[
                                    review.caption,
                                    { color: color.muted },
                                  ]}
                                >
                                  {formatTime(entry.capturedAt)} ·{' '}
                                  {entry.background
                                    ? 'Background'
                                    : 'Foreground'}
                                </Text>
                              </View>
                              {displayMinor !== null && (
                                <Text
                                  style={[review.money, { color: amountColor }]}
                                >
                                  {(parsed.direction === 'income'
                                    ? '+'
                                    : parsed.direction === 'expense'
                                      ? '-'
                                      : '') + formatSatang(displayMinor)}
                                </Text>
                              )}
                            </View>

                            {isBank && (
                              <Text
                                numberOfLines={3}
                                style={[
                                  review.bodyText,
                                  { color: color.muted },
                                ]}
                              >
                                {parsed.summary}
                              </Text>
                            )}

                            <View style={review.actionsRow}>
                              {isBank && isPending && (
                                <Pressable
                                  accessibilityRole="button"
                                  onPress={() =>
                                    router.navigate({
                                      pathname: '/quick-add',
                                      params: {
                                        mode:
                                          parsed.direction === 'income'
                                            ? 'income'
                                            : 'expense',
                                        ...(parsed.amountDecimal
                                          ? { amount: parsed.amountDecimal }
                                          : {}),
                                        date: captureDate,
                                        note: `[${parsed.bankLabel}] ${parsed.summary.slice(0, 120)}`,
                                      },
                                    })
                                  }
                                  style={({ pressed }) => [
                                    review.actionPill,
                                    {
                                      backgroundColor: color.ink,
                                      opacity: pressed ? 0.65 : 1,
                                    },
                                  ]}
                                >
                                  <Text
                                    style={[
                                      review.actionLabel,
                                      { color: color.panel },
                                    ]}
                                  >
                                    Add to ledger
                                  </Text>
                                </Pressable>
                              )}
                              <Pressable
                                accessibilityRole="button"
                                accessibilityState={{ disabled: busy }}
                                disabled={busy}
                                onPress={() => void refresh(entry)}
                                style={({ pressed }) => [
                                  review.actionPill,
                                  {
                                    backgroundColor:
                                      isPending && !isBank
                                        ? dark
                                          ? '#2C2C2E'
                                          : '#F2F2F7'
                                        : dark
                                          ? '#2C2C2E'
                                          : '#F2F2F7',
                                    opacity: pressed || busy ? 0.6 : 1,
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    review.actionLabel,
                                    { color: color.ink },
                                  ]}
                                >
                                  {isPending ? 'Dismiss' : 'Restore to pending'}
                                </Text>
                              </Pressable>
                            </View>
                          </View>
                        );
                      })
                    )}
                  </Panel>
                </View>
              );
            })}
          </>
        ) : message ? null : (
          <ActivityIndicator accessibilityLabel="Opening capture queue" />
        )}
      </Screen>
    </>
  );
}

const review = StyleSheet.create({
  screen: { gap: 15, paddingTop: 12 },
  infoCard: {
    borderRadius: 22,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  warningCard: {
    borderRadius: 22,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoText: { flex: 1, fontSize: 13, lineHeight: 19 },
  statusText: { fontSize: 13, paddingHorizontal: 4 },
  section: { gap: 8 },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '600',
    paddingHorizontal: 4,
  },
  list: { borderRadius: 22, padding: 0, gap: 0 },
  row: { padding: 15, gap: 10 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bankTag: {
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 5,
    flexShrink: 0,
  },
  bankTagText: { fontSize: 11, fontWeight: '700' },
  bodyText: { fontSize: 13, lineHeight: 18 },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { fontSize: 15, fontWeight: '500' },
  caption: { fontSize: 13 },
  money: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 14,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  actionPill: {
    alignSelf: 'flex-start',
    borderRadius: 18,
    minHeight: 34,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  actionLabel: { fontSize: 13, fontWeight: '600' },
  empty: { padding: 16 },
});
