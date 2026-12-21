import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  questionLimit,
  readGeminiStreamChunk,
  spendingRequest,
} from '../../src/ai/gemini';
import { spendingReport } from '../../src/ai/spending-report';
import { phaseZeroNative } from '../../src/services/phase-zero/native';
import { LedgerStatus, Notice, Panel, usePalette } from '../../src/ui/spendy';
import { useLedger } from '../../src/ui/use-ledger';

type Configuration = { configured: 'yes' | 'no'; model: string };

const suggestions: readonly {
  label: string;
  subtitle: string;
  prompt: string;
  symbol: SFSymbol;
}[] = [
  {
    label: 'Where did I spend most?',
    subtitle: 'Top category breakdown',
    prompt: 'Where did I spend the most this month?',
    symbol: 'chart.bar',
  },
  {
    label: 'Compare to last month',
    subtitle: 'Month-over-month changes',
    prompt: 'How does my spending this month compare to last month?',
    symbol: 'arrow.left.arrow.right',
  },
  {
    label: 'เดือนนี้ใช้เงินเท่าไร?',
    subtitle: 'สรุปยอดใช้จ่ายเทียบเดือนก่อน',
    prompt: 'เดือนนี้ใช้เงินเท่าไร เทียบกับเดือนก่อนอย่างไร?',
    symbol: 'bubble.left',
  },
];

function renderInline(
  text: string,
  ink: string,
  codeBg: string,
  keyPrefix: string,
): ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return tokens.map((part, index) => {
    const key = `${keyPrefix}-${index}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <Text key={key} style={{ fontWeight: '700', color: ink }}>
          {part.slice(2, -2)}
        </Text>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <Text
          key={key}
          style={[ai.inlineCode, { backgroundColor: codeBg, color: ink }]}
        >
          {part.slice(1, -1)}
        </Text>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <Text key={key} style={{ fontStyle: 'italic', color: ink }}>
          {part.slice(1, -1)}
        </Text>
      );
    }
    return part;
  });
}

function MarkdownAnswer({
  text,
  ink,
  muted,
  codeBg,
}: {
  text: string;
  ink: string;
  muted: string;
  codeBg: string;
}): ReactElement {
  const lines = text.split(/\r?\n/);
  const nodes: ReactElement[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i] ?? '';
    const trimmed = raw.trim();
    if (!trimmed) continue;

    const headingMatch = /^(#{1,3})\s+(.*)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1]?.length ?? 1;
      const body = headingMatch[2] ?? '';
      nodes.push(
        <Text
          key={`h-${i}`}
          selectable
          style={[
            ai.mdHeading,
            level === 1 && ai.mdH1,
            level === 2 && ai.mdH2,
            { color: ink },
          ]}
        >
          {renderInline(body, ink, codeBg, `h-${i}`)}
        </Text>,
      );
      continue;
    }

    const bulletMatch = /^[-*•]\s+(.*)$/.exec(trimmed);
    if (bulletMatch) {
      const body = bulletMatch[1] ?? '';
      nodes.push(
        <View key={`b-${i}`} style={ai.mdListRow}>
          <Text style={[ai.mdBullet, { color: muted }]}>•</Text>
          <Text selectable style={[ai.answerText, ai.mdFlex, { color: ink }]}>
            {renderInline(body, ink, codeBg, `b-${i}`)}
          </Text>
        </View>,
      );
      continue;
    }

    const numberedMatch = /^(\d+)\.\s+(.*)$/.exec(trimmed);
    if (numberedMatch) {
      const marker = numberedMatch[1] ?? '';
      const body = numberedMatch[2] ?? '';
      nodes.push(
        <View key={`n-${i}`} style={ai.mdListRow}>
          <Text style={[ai.mdNumber, { color: muted }]}>{marker}.</Text>
          <Text selectable style={[ai.answerText, ai.mdFlex, { color: ink }]}>
            {renderInline(body, ink, codeBg, `n-${i}`)}
          </Text>
        </View>,
      );
      continue;
    }

    nodes.push(
      <Text key={`p-${i}`} selectable style={[ai.answerText, { color: ink }]}>
        {renderInline(trimmed, ink, codeBg, `p-${i}`)}
      </Text>,
    );
  }

  return <View style={ai.mdBody}>{nodes}</View>;
}

export default function AIScreen(): ReactElement {
  const router = useRouter();
  const color = usePalette();
  const dark = useColorScheme() === 'dark';
  const ledger = useLedger();
  const [configuration, setConfiguration] = useState<Configuration>();
  const [question, setQuestion] = useState('');
  const [answerText, setAnswerText] = useState('');
  const [thoughtText, setThoughtText] = useState('');
  const [totalTokens, setTotalTokens] = useState<number>();
  const [thoughtOpen, setThoughtOpen] = useState(false);
  const [answerQuestion, setAnswerQuestion] = useState('');
  const [busy, setBusy] = useState<'question'>();
  const [status, setStatus] = useState('');
  const operation = useRef<AbortController | null>(null);
  const chunkSub = useRef<{ remove(): void } | null>(null);
  const configured = configuration?.configured === 'yes';

  useFocusEffect(
    useCallback(() => {
      let focused = true;
      const module = phaseZeroNative();
      void module.geminiConfiguration().then(
        (value) => {
          if (focused) setConfiguration(value);
        },
        () => {
          if (focused)
            setStatus(
              'Could not open Gemini settings. Try reopening the AI tab.',
            );
        },
      );
      return () => {
        focused = false;
        chunkSub.current?.remove();
        chunkSub.current = null;
        operation.current?.abort();
        if (operation.current)
          void module.cancelGeminiRequest().catch(() => undefined);
      };
    }, []),
  );

  const report = useMemo(() => {
    if (!ledger.snapshot || ledger.error) return undefined;
    try {
      return spendingReport(ledger.snapshot, new Date());
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      return undefined;
    }
  }, [ledger.snapshot, ledger.error]);

  async function run(
    kind: NonNullable<typeof busy>,
    work: (signal: AbortSignal) => Promise<void>,
  ): Promise<void> {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setStatus('');
    setBusy(kind);
    try {
      await work(controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) {
        setStatus(
          error instanceof Error
            ? error.message
            : 'Gemini could not complete the request.',
        );
      }
    } finally {
      operation.current = null;
      setBusy(undefined);
    }
  }

  function ask(overridePrompt?: string): void {
    const prompt = (overridePrompt ?? question).trim();
    const model = configuration?.model;
    if (!report || !prompt || !model) return;
    setAnswerQuestion(prompt);
    setAnswerText('');
    setThoughtText('');
    setTotalTokens(undefined);
    setThoughtOpen(true);
    setQuestion('');
    void run('question', async (signal) => {
      const native = phaseZeroNative();
      let streamError: Error | undefined;
      let finishReason: string | undefined;
      let tokens: number | undefined;
      let receivedText = false;
      let accumulatedText = '';
      let accumulatedThought = '';

      chunkSub.current?.remove();
      chunkSub.current = native.addListener('geminiChunk', ({ raw }) => {
        if (signal.aborted || streamError) return;
        try {
          const chunk = readGeminiStreamChunk(raw);
          if (chunk.thoughtDelta) {
            accumulatedThought += chunk.thoughtDelta;
            setThoughtText(accumulatedThought);
          }
          if (chunk.textDelta) {
            if (!receivedText) {
              receivedText = true;
              setThoughtOpen(false);
            }
            accumulatedText += chunk.textDelta;
            setAnswerText(accumulatedText);
          }
          if (chunk.finishReason) finishReason = chunk.finishReason;
          if (chunk.totalTokens !== undefined) {
            tokens = chunk.totalTokens;
            setTotalTokens(chunk.totalTokens);
          }
        } catch (error) {
          streamError =
            error instanceof Error
              ? error
              : new Error('Gemini returned an unreadable chunk.');
        }
      });

      try {
        await native.askGeminiStream(model, spendingRequest(prompt, report));
      } finally {
        chunkSub.current?.remove();
        chunkSub.current = null;
      }

      if (signal.aborted) return;
      if (streamError) throw streamError;
      if (finishReason && finishReason !== 'STOP') {
        throw new Error(
          finishReason === 'MAX_TOKENS'
            ? 'Gemini reached the response length limit. Try a narrower question.'
            : 'Gemini ended the response early. Try different wording.',
        );
      }
      if (!accumulatedText.trim()) {
        throw new Error('Gemini did not return a usable text answer.');
      }
      if (tokens !== undefined) setTotalTokens(tokens);
      setThoughtOpen(false);
    });
  }

  function stop(): void {
    chunkSub.current?.remove();
    chunkSub.current = null;
    operation.current?.abort();
    void phaseZeroNative()
      .cancelGeminiRequest()
      .catch(() => undefined);
    setStatus('Gemini request stopped.');
  }

  const liveRequest = busy === 'question';
  const canSend = Boolean(
    !busy && configured && configuration?.model && question.trim() && report,
  );

  const bg = dark ? '#141414' : color.canvas;

  return (
    <>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon="gearshape"
          accessibilityLabel="Gemini settings"
          onPress={() =>
            router.navigate({
              pathname: '/settings',
              params: { section: 'gemini' },
            })
          }
        >
          Settings
        </Stack.Toolbar.Button>
      </Stack.Toolbar>

      <SafeAreaView
        edges={['top', 'bottom']}
        style={[ai.root, { backgroundColor: bg }]}
      >
        <KeyboardAvoidingView
          style={ai.root}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            style={ai.root}
            contentInsetAdjustmentBehavior="automatic"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={ai.scrollContent}
          >
            <LedgerStatus state={ledger} />

            {(!configured || !configuration?.model) && (
              <Panel style={ai.card}>
                <Text style={[ai.cardTitle, { color: color.ink }]}>
                  Connect Gemini
                </Text>
                <Text style={[ai.caption, { color: color.muted }]}>
                  Add your API key and choose a model in Settings to ask
                  questions about your spending.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    router.navigate({
                      pathname: '/settings',
                      params: { section: 'gemini' },
                    })
                  }
                  style={({ pressed }) => [
                    ai.setupPill,
                    { backgroundColor: color.ink, opacity: pressed ? 0.65 : 1 },
                  ]}
                >
                  <Text style={[ai.setupPillLabel, { color: color.panel }]}>
                    Open Gemini settings
                  </Text>
                </Pressable>
              </Panel>
            )}

            {ledger.snapshot && !ledger.error && !report && (
              <Notice>
                The totals exceed the supported range for this report.
              </Notice>
            )}

            {configured &&
              !answerQuestion &&
              !answerText &&
              !busy &&
              report && (
                <View style={ai.emptyState}>
                  <Panel style={ai.heroCard}>
                    <View
                      style={[
                        ai.heroIcon,
                        { backgroundColor: dark ? '#2C2C2E' : '#F2F2F7' },
                      ]}
                    >
                      <SymbolView
                        name="sparkles"
                        size={20}
                        weight="semibold"
                        tintColor={color.ink}
                      />
                    </View>
                    <Text style={[ai.heroTitle, { color: color.ink }]}>
                      Spending Assistant
                    </Text>
                    <Text style={[ai.heroBody, { color: color.muted }]}>
                      Ask in Thai or English about your monthly totals and
                      category trends.
                    </Text>
                  </Panel>

                  <Panel style={ai.starterList}>
                    {suggestions.map((item, index) => (
                      <Pressable
                        key={item.label}
                        accessibilityRole="button"
                        onPress={() => ask(item.prompt)}
                        style={({ pressed }) => [
                          ai.starterRow,
                          index > 0 && {
                            borderTopWidth: StyleSheet.hairlineWidth,
                            borderTopColor: color.line,
                          },
                          { opacity: pressed ? 0.6 : 1 },
                        ]}
                      >
                        <View
                          accessibilityElementsHidden
                          importantForAccessibility="no-hide-descendants"
                          style={[
                            ai.starterIcon,
                            { backgroundColor: dark ? '#2C2C2E' : '#F2F2F7' },
                          ]}
                        >
                          <SymbolView
                            name={item.symbol}
                            size={15}
                            weight="medium"
                            tintColor={color.ink}
                          />
                        </View>
                        <View style={ai.starterText}>
                          <Text style={[ai.starterTitle, { color: color.ink }]}>
                            {item.label}
                          </Text>
                          <Text style={[ai.caption, { color: color.muted }]}>
                            {item.subtitle}
                          </Text>
                        </View>
                        <SymbolView
                          name="arrow.up.right"
                          size={13}
                          weight="semibold"
                          tintColor={color.muted}
                        />
                      </Pressable>
                    ))}
                  </Panel>
                </View>
              )}

            {configured && (answerQuestion || answerText || thoughtText) && (
              <View style={ai.thread}>
                {answerQuestion ? (
                  <View style={[ai.userBubble, { backgroundColor: color.ink }]}>
                    <Text style={[ai.userBubbleText, { color: color.panel }]}>
                      {answerQuestion}
                    </Text>
                  </View>
                ) : null}

                {(thoughtText || (liveRequest && !answerText)) && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: thoughtOpen }}
                    onPress={() => setThoughtOpen((open) => !open)}
                    style={({ pressed }) => [
                      ai.thoughtCard,
                      {
                        backgroundColor: color.panel,
                        opacity: pressed ? 0.72 : 1,
                      },
                    ]}
                  >
                    <View style={ai.thoughtHeader}>
                      {liveRequest && !answerText ? (
                        <ActivityIndicator size="small" color={color.muted} />
                      ) : (
                        <SymbolView
                          name="brain"
                          size={14}
                          weight="medium"
                          tintColor={color.muted}
                        />
                      )}
                      <Text style={[ai.thoughtTitle, { color: color.muted }]}>
                        {liveRequest && !answerText
                          ? 'Thinking…'
                          : 'Thought process'}
                      </Text>
                      {thoughtText ? (
                        <SymbolView
                          name={thoughtOpen ? 'chevron.up' : 'chevron.down'}
                          size={12}
                          weight="semibold"
                          tintColor={color.muted}
                        />
                      ) : null}
                    </View>
                    {thoughtOpen && thoughtText ? (
                      <Text
                        selectable
                        style={[ai.thoughtBody, { color: color.muted }]}
                      >
                        {thoughtText}
                      </Text>
                    ) : null}
                  </Pressable>
                )}

                {answerText ? (
                  <Panel style={ai.card}>
                    <View style={ai.answerHeader}>
                      <SymbolView
                        name="sparkles"
                        size={15}
                        weight="semibold"
                        tintColor={color.ink}
                      />
                      <Text style={[ai.caption, { color: color.muted }]}>
                        Gemini
                        {configuration?.model
                          ? ` · ${configuration.model}`
                          : ''}
                        {report ? ` · ${report.asOf} (ICT)` : ''}
                      </Text>
                    </View>
                    <MarkdownAnswer
                      text={answerText}
                      ink={color.ink}
                      muted={color.muted}
                      codeBg={dark ? '#2C2C2E' : '#F2F2F7'}
                    />
                    {totalTokens !== undefined && (
                      <Text style={[ai.smallMoney, { color: color.muted }]}>
                        {totalTokens.toLocaleString()} tokens
                      </Text>
                    )}
                  </Panel>
                ) : null}
              </View>
            )}

            {status ? (
              <Text
                accessibilityLiveRegion="polite"
                style={[ai.status, { color: color.muted }]}
              >
                {status}
              </Text>
            ) : null}
          </ScrollView>

          {report && (
            <View
              style={[
                ai.composerArea,
                { backgroundColor: bg, borderTopColor: color.line },
              ]}
            >
              {answerText && !liveRequest && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={ai.chips}
                  keyboardShouldPersistTaps="handled"
                >
                  {suggestions.map((item) => (
                    <Pressable
                      key={item.label}
                      accessibilityRole="button"
                      disabled={!!busy}
                      onPress={() => ask(item.prompt)}
                      style={({ pressed }) => [
                        ai.chip,
                        {
                          backgroundColor: color.panel,
                          opacity: pressed || busy ? 0.6 : 1,
                        },
                      ]}
                    >
                      <Text style={[ai.chipLabel, { color: color.ink }]}>
                        {item.label}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              )}

              <View style={[ai.composer, { backgroundColor: color.panel }]}>
                <TextInput
                  accessibilityLabel="Spending question"
                  placeholder="Ask about your spending in ฿…"
                  placeholderTextColor={color.muted}
                  multiline
                  value={question}
                  onChangeText={setQuestion}
                  maxLength={questionLimit}
                  editable={!busy}
                  style={[ai.input, { color: color.ink }]}
                />
                {liveRequest ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Stop request"
                    onPress={stop}
                    style={({ pressed }) => [
                      ai.sendButton,
                      {
                        backgroundColor: color.spend,
                        opacity: pressed ? 0.65 : 1,
                      },
                    ]}
                  >
                    <SymbolView
                      name="stop.fill"
                      size={13}
                      weight="semibold"
                      tintColor="#FFFFFF"
                    />
                  </Pressable>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Send to Gemini"
                    accessibilityState={{ disabled: !canSend }}
                    disabled={!canSend}
                    onPress={() => ask()}
                    style={({ pressed }) => [
                      ai.sendButton,
                      {
                        backgroundColor: color.ink,
                        opacity: pressed || !canSend ? 0.35 : 1,
                      },
                    ]}
                  >
                    <SymbolView
                      name="arrow.up"
                      size={15}
                      weight="bold"
                      tintColor={color.panel}
                    />
                  </Pressable>
                )}
              </View>
            </View>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </>
  );
}

const ai = StyleSheet.create({
  root: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
    gap: 14,
  },
  card: { borderRadius: 22, padding: 16, gap: 10 },
  cardTitle: { fontSize: 16, fontWeight: '600' },
  caption: { fontSize: 13, flexShrink: 1 },
  smallMoney: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  setupPill: {
    alignSelf: 'flex-start',
    minHeight: 40,
    borderRadius: 20,
    paddingHorizontal: 15,
    justifyContent: 'center',
  },
  setupPillLabel: { fontSize: 13, fontWeight: '600' },
  thread: { gap: 12 },
  userBubble: {
    alignSelf: 'flex-end',
    maxWidth: '84%',
    borderRadius: 20,
    borderCurve: 'continuous',
    paddingHorizontal: 15,
    paddingVertical: 11,
  },
  userBubbleText: { fontSize: 15, lineHeight: 21 },
  emptyState: { gap: 14 },
  heroCard: {
    borderRadius: 22,
    padding: 20,
    alignItems: 'center',
    gap: 8,
  },
  heroIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: { fontSize: 19, fontWeight: '600' },
  heroBody: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  starterList: { borderRadius: 22, padding: 0, gap: 0 },
  starterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 15,
    paddingVertical: 12,
    minHeight: 58,
  },
  starterIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  starterText: { flex: 1, minWidth: 0, gap: 2 },
  starterTitle: { fontSize: 15, fontWeight: '500' },
  mdBody: { gap: 7 },
  mdHeading: { fontSize: 15, fontWeight: '700', marginTop: 4 },
  mdH1: { fontSize: 18 },
  mdH2: { fontSize: 16 },
  mdListRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  mdBullet: { fontSize: 15, lineHeight: 23, width: 12 },
  mdNumber: {
    fontSize: 14,
    lineHeight: 23,
    fontVariant: ['tabular-nums'],
    minWidth: 18,
  },
  mdFlex: { flex: 1 },
  inlineCode: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 13,
  },
  thoughtCard: {
    borderRadius: 18,
    borderCurve: 'continuous',
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 8,
  },
  thoughtHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  thoughtTitle: { flex: 1, fontSize: 13, fontWeight: '600' },
  thoughtBody: { fontSize: 13, lineHeight: 19 },
  answerHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  answerText: { fontSize: 15, lineHeight: 23 },
  status: { fontSize: 13, paddingHorizontal: 4 },
  composerArea: {
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  chips: { gap: 8 },
  chip: {
    borderRadius: 20,
    borderCurve: 'continuous',
    minHeight: 36,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  chipLabel: { fontSize: 13, fontWeight: '500' },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    borderRadius: 24,
    borderCurve: 'continuous',
    paddingLeft: 16,
    paddingRight: 7,
    paddingVertical: 7,
    minHeight: 50,
  },
  input: {
    flex: 1,
    fontSize: 15,
    lineHeight: 20,
    maxHeight: 110,
    paddingVertical: 8,
  },
  sendButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
