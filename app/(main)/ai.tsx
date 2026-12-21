import { useFocusEffect } from 'expo-router';
import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { Text, TextInput, View } from 'react-native';
import {
  questionLimit,
  readGeminiAnswer,
  spendingRequest,
  type GeminiAnswer,
} from '../../src/ai/gemini';
import { spendingReport } from '../../src/ai/spending-report';
import { monthLabel } from '../../src/services/ledger-views';
import { phaseZeroNative } from '../../src/services/phase-zero/native';
import {
  Action,
  Heading,
  LedgerStatus,
  Notice,
  Panel,
  Row,
  Screen,
  SettingsAction,
  styles,
  usePalette,
} from '../../src/ui/spendy';
import { useLedger } from '../../src/ui/use-ledger';

type Configuration = { configured: 'yes' | 'no'; model: string };

export default function AIScreen(): ReactElement {
  const color = usePalette();
  const ledger = useLedger();
  const [configuration, setConfiguration] = useState<Configuration>();
  const [question, setQuestion] = useState('');
  const [showSharedData, setShowSharedData] = useState(false);
  const [answer, setAnswer] = useState<GeminiAnswer>();
  const [answerQuestion, setAnswerQuestion] = useState('');
  const [busy, setBusy] = useState<'question'>();
  const [status, setStatus] = useState('');
  const operation = useRef<AbortController | null>(null);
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

  function ask(): void {
    const prompt = question.trim();
    const model = configuration?.model;
    if (!report || !prompt || !model) return;
    void run('question', async (signal) => {
      const raw = await phaseZeroNative().askGemini(
        model,
        spendingRequest(prompt, report),
      );
      if (!signal.aborted) {
        setAnswer(readGeminiAnswer(raw));
        setAnswerQuestion(prompt);
      }
    });
  }

  function stop(): void {
    operation.current?.abort();
    void phaseZeroNative()
      .cancelGeminiRequest()
      .catch(() => undefined);
    setStatus('Gemini request stopped.');
  }

  const inputStyle = {
    backgroundColor: color.canvas,
    color: color.ink,
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 17,
  } as const;
  const liveRequest = busy === 'question';

  return (
    <Screen tab>
      <View style={[styles.actions, { justifyContent: 'space-between' }]}>
        <Heading page>AI</Heading>
        <SettingsAction gemini />
      </View>
      <Panel>
        <Heading>Gemini spending insights</Heading>
        <Notice>
          Ask in Thai or English about the two months shown below. Your question
          and these totals are sent to Google when you tap Send to Gemini.
        </Notice>
        {configuration?.model ? (
          <Notice>Model · {configuration.model}</Notice>
        ) : null}
        {(!configured || !configuration?.model) && (
          <Notice>
            Add your API key and choose a model in Settings → Gemini.
          </Notice>
        )}
      </Panel>
      <LedgerStatus state={ledger} />
      {report && (
        <>
          <View style={styles.section}>
            <View style={[styles.actions, { justifyContent: 'space-between' }]}>
              <Heading>Data sent to Gemini</Heading>
              <Action
                label={showSharedData ? 'Hide totals' : 'Show totals'}
                onPress={() => setShowSharedData((visible) => !visible)}
              />
            </View>
            <Notice>
              The report contains monthly totals. Individual transactions,
              merchant names, and account IDs stay in Spendy.
            </Notice>
            {showSharedData && (
              <Notice>
                Bangkok dates through {report.asOf}. The latest month may be
                incomplete.
              </Notice>
            )}
            {showSharedData &&
              report.periods.map((period) => {
                const max = period.categories.reduce(
                  (largest, row) =>
                    Math.max(largest, Math.abs(row.netSpendingSatang)),
                  1,
                );
                return (
                  <Panel key={period.month} style={{ gap: 5 }}>
                    <Heading>{monthLabel(period.month)}</Heading>
                    <Row title="Income" minor={period.incomeSatang} />
                    <Row
                      title="Net spending"
                      minor={period.netSpendingSatang}
                    />
                    {period.categories.map((category) => (
                      <View key={category.label}>
                        <Row
                          title={category.label}
                          minor={category.netSpendingSatang}
                        />
                        <View
                          accessible={false}
                          style={{
                            height: 4,
                            backgroundColor: color.line,
                            borderRadius: 2,
                          }}
                        >
                          <View
                            style={{
                              backgroundColor: color.spend,
                              borderRadius: 2,
                              height: 4,
                              width: `${(Math.abs(category.netSpendingSatang) / max) * 100}%`,
                            }}
                          />
                        </View>
                      </View>
                    ))}
                  </Panel>
                );
              })}
          </View>
          <Panel>
            <Heading>Ask a question</Heading>
            <View style={styles.actions}>
              <Action
                label="Where did I spend most?"
                onPress={() =>
                  setQuestion('Where did I spend the most this month?')
                }
                disabled={!!busy}
              />
              <Action
                label="เดือนนี้ใช้เงินเท่าไร?"
                onPress={() =>
                  setQuestion('เดือนนี้ใช้เงินเท่าไร เทียบกับเดือนก่อนอย่างไร?')
                }
                disabled={!!busy}
              />
            </View>
            <TextInput
              accessibilityLabel="Spending question"
              placeholder="Ask about these totals"
              placeholderTextColor={color.muted}
              multiline
              value={question}
              onChangeText={setQuestion}
              maxLength={questionLimit}
              editable={!busy}
              style={[
                inputStyle,
                { minHeight: 80, paddingTop: 12, textAlignVertical: 'top' },
              ]}
            />
            {liveRequest ? (
              <Action label="Stop request" onPress={stop} />
            ) : (
              <Action
                label="Send to Gemini"
                primary
                disabled={
                  !!busy ||
                  !configured ||
                  !configuration?.model ||
                  !question.trim()
                }
                onPress={ask}
              />
            )}
          </Panel>
        </>
      )}
      {ledger.snapshot && !ledger.error && !report && (
        <Notice>The totals exceed the supported range for this report.</Notice>
      )}
      {busy || status ? (
        <Text accessibilityLiveRegion="polite" style={{ color: color.muted }}>
          {status || 'Working…'}
        </Text>
      ) : null}
      {configured && answer && (
        <Panel>
          <Heading>Gemini answer</Heading>
          <Notice>{answerQuestion}</Notice>
          <Text
            selectable
            style={{ color: color.ink, fontSize: 16, lineHeight: 24 }}
          >
            {answer.text}
          </Text>
          {answer.totalTokens !== undefined && (
            <Notice>
              Usage · {answer.totalTokens.toLocaleString()} tokens
            </Notice>
          )}
        </Panel>
      )}
    </Screen>
  );
}
