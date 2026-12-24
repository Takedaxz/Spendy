import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentRef,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
  useWindowDimensions,
} from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import {
  questionLimit,
  readGeminiStreamChunk,
  spendingToolRequest,
  type GeminiContent,
} from '../../../src/ai/gemini';
import {
  buildPendingWriteAction,
  executeReadTool,
  isWriteTool,
  spendyToolDeclarations,
  toolLabels,
  type PendingToolAction,
} from '../../../src/ai/tools';
import { bangkokDate } from '../../../src/domain/reporting-date';
import {
  deleteStoredChat,
  listStoredChats,
  maxStoredChats,
  saveStoredChat,
  type StoredChatSession,
} from '../../../src/services/ai-chats';
import { phaseZeroNative } from '../../../src/services/phase-zero/native';
import type { TrackingSnapshot } from '../../../src/services/tracking';
import { activityBadge } from '../../../src/ui/activity-badge';
import { LedgerStatus, Panel, usePalette } from '../../../src/ui/spendy';
import { useLedger } from '../../../src/ui/use-ledger';

type Configuration = { configured: 'yes' | 'no'; model: string };
type ChatImage = Readonly<{ mimeType: string; data: string }>;
type ChatTurn = Readonly<{
  id: string;
  userText: string;
  images?: readonly ChatImage[];
  thoughtText: string;
  thoughtOpen: boolean;
  answerText: string;
  toolsUsed: readonly string[];
  actions: readonly PendingToolAction[];
  totalTokens?: number;
}>;

const maxSessionTurns = 5;

const chatDateFmt = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
});

function trimConversation(contents: GeminiContent[]): GeminiContent[] {
  const userStarts: number[] = [];
  for (let i = 0; i < contents.length; i += 1) {
    const item = contents[i];
    if (
      item &&
      item.role === 'user' &&
      !item.parts.some((part) => 'functionResponse' in part)
    ) {
      userStarts.push(i);
    }
  }
  if (userStarts.length <= maxSessionTurns) return contents;
  const cut = userStarts[userStarts.length - maxSessionTurns] ?? 0;
  return contents.slice(cut);
}

const capabilities: readonly {
  title: string;
  description: string;
  prompt: string;
  symbol: SFSymbol;
  lightBg: string;
  darkBg: string;
  lightTint: string;
  darkTint: string;
}[] = [
  {
    title: 'Track & Overview',
    description:
      'Account balances, monthly summary, daily spend, subscriptions & investments',
    prompt:
      'Give me an overview of my account balances, monthly summary, active subscriptions, and investments.',
    symbol: 'wallet.bifold',
    lightBg: '#EDF1FD',
    darkBg: '#1A2444',
    lightTint: '#3B5BDB',
    darkTint: '#8CA3FF',
  },
  {
    title: 'Search Transactions',
    description: 'Find any past expense, merchant, or category instantly',
    prompt: 'Show my recent transactions and largest expenses this month.',
    symbol: 'magnifyingglass',
    lightBg: '#F3E8FF',
    darkBg: '#2B1F3A',
    lightTint: '#7C3AED',
    darkTint: '#C084FC',
  },
  {
    title: 'Record & Manage',
    description: 'Log expenses, income, transfers, trades, quotes & accounts',
    prompt:
      'What can you record or manage for me? List quick examples I can send.',
    symbol: 'plus.circle',
    lightBg: '#E7F8F2',
    darkBg: '#0F2E26',
    lightTint: '#10B981',
    darkTint: '#34D399',
  },
];

const suggestions: readonly {
  label: string;
  prompt: string;
  symbol: SFSymbol;
}[] = [
  {
    label: 'Where did I spend most?',
    prompt: 'Where did I spend the most this month?',
    symbol: 'chart.bar',
  },
  {
    label: 'Upcoming subscriptions',
    prompt: 'Show my active subscriptions and total monthly cost.',
    symbol: 'calendar',
  },
  {
    label: 'เดือนนี้ใช้เงินเท่าไร?',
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

function parseTableCells(line: string): string[] {
  const cleaned = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return cleaned.split('|').map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const cells = parseTableCells(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{2,}:?$/.test(cell));
}

function tableAlignments(
  separatorLine: string,
): ('left' | 'center' | 'right')[] {
  return parseTableCells(separatorLine).map((cell) => {
    const left = cell.startsWith(':');
    const right = cell.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    return 'left';
  });
}

function MarkdownAnswer({
  text,
  ink,
  muted,
  codeBg,
  lineColor,
  tableBg,
}: {
  text: string;
  ink: string;
  muted: string;
  codeBg: string;
  lineColor: string;
  tableBg?: string;
}): ReactElement {
  const lines = text.split(/\r?\n/);
  const nodes: ReactElement[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i] ?? '';
    const trimmed = raw.trim();
    if (!trimmed) continue;

    const nextLine = (lines[i + 1] ?? '').trim();
    if (
      trimmed.includes('|') &&
      nextLine.includes('|') &&
      isTableSeparator(nextLine)
    ) {
      const headers = parseTableCells(trimmed);
      const alignments = tableAlignments(nextLine);
      const bodyRows: string[][] = [];
      let cursor = i + 2;
      while (cursor < lines.length) {
        const candidate = (lines[cursor] ?? '').trim();
        if (!candidate || !candidate.includes('|')) break;
        bodyRows.push(parseTableCells(candidate));
        cursor += 1;
      }
      nodes.push(
        <View
          key={`t-${i}`}
          style={[
            ai.table,
            { borderColor: lineColor },
            tableBg ? { backgroundColor: tableBg } : undefined,
          ]}
        >
          <View
            style={[
              ai.tableRow,
              ai.tableHeader,
              { backgroundColor: codeBg, borderBottomColor: lineColor },
            ]}
          >
            {headers.map((cell, col) => (
              <Text
                key={`th-${col}`}
                style={[
                  ai.tableCell,
                  ai.tableHeaderText,
                  {
                    color: ink,
                    textAlign: alignments[col] ?? 'left',
                    flex: col === 0 ? 1.8 : 1,
                  },
                ]}
              >
                {renderInline(cell, ink, codeBg, `th-${i}-${col}`)}
              </Text>
            ))}
          </View>
          {bodyRows.map((row, rowIdx) => (
            <View
              key={`tr-${rowIdx}`}
              style={[
                ai.tableRow,
                rowIdx > 0 && {
                  borderTopWidth: StyleSheet.hairlineWidth,
                  borderTopColor: lineColor,
                },
              ]}
            >
              {headers.map((_, col) => (
                <Text
                  key={`td-${col}`}
                  selectable
                  style={[
                    ai.tableCell,
                    {
                      color: ink,
                      textAlign: alignments[col] ?? 'left',
                      flex: col === 0 ? 1.8 : 1,
                    },
                  ]}
                >
                  {renderInline(
                    row[col] ?? '',
                    ink,
                    codeBg,
                    `td-${i}-${rowIdx}-${col}`,
                  )}
                </Text>
              ))}
            </View>
          ))}
        </View>,
      );
      i = cursor - 1;
      continue;
    }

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

    if (/^([-*_]){3,}$/.test(trimmed)) {
      nodes.push(
        <View
          key={`hr-${i}`}
          style={[ai.mdRule, { backgroundColor: lineColor }]}
        />,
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

function detailValue(
  action: PendingToolAction,
  ...labels: string[]
): string | undefined {
  for (const label of labels) {
    const target = label.toLowerCase();
    const match = action.details.find((d) => d.label.toLowerCase() === target);
    if (match?.value) return match.value;
  }
  return undefined;
}

function parseActionBaht(raw?: string): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/[฿$,\s\u2212]/g, '');
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

function formatBahtSimple(value: number): string {
  return `฿${value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function actionIconBadge(
  action: PendingToolAction,
  categoryText: string,
  title: string,
  dark: boolean,
): { symbol: SFSymbol; bg: string; tint: string } {
  switch (action.tool) {
    case 'create_expense':
      return activityBadge('expense', categoryText, title, dark);
    case 'create_income':
      return activityBadge('income', categoryText, title, dark);
    case 'create_transfer':
      return activityBadge('transfer', categoryText, title, dark);
    case 'create_subscription':
      return {
        symbol: 'repeat',
        bg: dark ? '#1A2444' : '#EDF1FD',
        tint: dark ? '#8CA3FF' : '#3B5BDB',
      };
    case 'record_trade':
    case 'update_quote':
      return {
        symbol: 'chart.line.uptrend.xyaxis',
        bg: dark ? '#0F2E26' : '#E7F8F2',
        tint: dark ? '#34D399' : '#10B981',
      };
    case 'create_account':
      return {
        symbol: 'building.columns',
        bg: dark ? '#1A2444' : '#EDF1FD',
        tint: dark ? '#8CA3FF' : '#3B5BDB',
      };
    case 'create_category':
      return {
        symbol: 'tag',
        bg: dark ? '#2C2040' : '#F1E9FC',
        tint: dark ? '#C4A0F8' : '#6D3EB8',
      };
    default:
      return activityBadge('expense', categoryText, title, dark);
  }
}

function SwipeableChatRow({
  session,
  isActive,
  separated,
  rowWidth,
  onOpen,
  onDelete,
}: {
  session: StoredChatSession;
  isActive: boolean;
  separated: boolean;
  rowWidth: number;
  onOpen: () => void;
  onDelete: () => void;
}): ReactElement {
  const color = usePalette();
  const swipeRef = useRef<ComponentRef<typeof ScrollView>>(null);
  return (
    <View
      style={[
        separated && {
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: color.line,
        },
        ai.swipeWrap,
      ]}
    >
      <ScrollView
        ref={swipeRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        bounces={false}
        snapToOffsets={[0, 84]}
        decelerationRate="fast"
        contentContainerStyle={ai.swipeContent}
      >
        <Pressable
          accessibilityRole="button"
          onPress={onOpen}
          style={({ pressed }) => [
            ai.chatRow,
            {
              width: rowWidth,
              backgroundColor: color.panel,
              opacity: pressed ? 0.65 : 1,
            },
          ]}
        >
          <View style={ai.chatRowMain}>
            <Text
              numberOfLines={1}
              style={[
                ai.chatRowTitle,
                { color: color.ink },
                isActive && { fontWeight: '700' },
              ]}
            >
              {session.title}
            </Text>
            <Text style={[ai.caption, { color: color.muted }]}>
              {session.turns.length}{' '}
              {session.turns.length === 1 ? 'turn' : 'turns'} ·{' '}
              {chatDateFmt.format(new Date(session.updatedAt))}
            </Text>
          </View>
          {isActive && (
            <SymbolView
              name="checkmark"
              size={14}
              weight="semibold"
              tintColor={color.accent}
            />
          )}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Delete ${session.title}`}
          onPress={() => {
            swipeRef.current?.scrollTo({ x: 0, animated: false });
            onDelete();
          }}
          style={({ pressed }) => [
            ai.swipeDeleteBtn,
            { backgroundColor: color.spend, opacity: pressed ? 0.75 : 1 },
          ]}
        >
          <SymbolView
            name="trash"
            size={16}
            weight="semibold"
            tintColor="#FFFFFF"
          />
          <Text style={ai.swipeDeleteLabel}>Delete</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

export default function AIScreen(): ReactElement {
  const router = useRouter();
  const color = usePalette();
  const dark = useColorScheme() === 'dark';
  const { width: windowWidth } = useWindowDimensions();
  const drawerRowWidth = Math.max(240, windowWidth - 32);
  const insets = useSafeAreaInsets();
  const [keyboardOffset, setKeyboardOffset] = useState(0);
  const ledger = useLedger();

  useEffect(() => {
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (event) => {
      setKeyboardOffset(
        Math.max(0, event.endCoordinates.height - insets.bottom),
      );
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardOffset(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [insets.bottom]);
  const [configuration, setConfiguration] = useState<Configuration>();
  const [question, setQuestion] = useState('');
  const [selectedImages, setSelectedImages] = useState<ChatImage[]>([]);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [savedChats, setSavedChats] = useState<StoredChatSession[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState('');
  const [toolStatus, setToolStatus] = useState('');
  const [busy, setBusy] = useState<'question'>();
  const [status, setStatus] = useState('');
  const operation = useRef<AbortController | null>(null);
  const chunkSub = useRef<{ remove(): void } | null>(null);
  const historyRef = useRef<GeminiContent[]>([]);
  const sessionIdRef = useRef('');
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const turnCounterRef = useRef(0);
  const configured = configuration?.configured === 'yes';

  const refreshChats = useCallback(async (): Promise<void> => {
    try {
      setSavedChats(await listStoredChats());
    } catch {
      return;
    }
  }, []);

  useEffect(() => {
    return () => {
      chunkSub.current?.remove();
      chunkSub.current = null;
      if (operation.current) {
        operation.current.abort();
        void phaseZeroNative()
          .cancelGeminiRequest()
          .catch(() => undefined);
      }
    };
  }, []);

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
      void refreshChats();
      return () => {
        focused = false;
      };
    }, [refreshChats]),
  );

  const ledgerSnapshot = ledger.error ? undefined : ledger.snapshot;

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
        const message =
          error instanceof Error
            ? error.message
            : 'Gemini could not complete the request.';
        setStatus(
          /CancellationError/i.test(message)
            ? 'Request was interrupted. Try sending again.'
            : message,
        );
      }
    } finally {
      operation.current = null;
      setBusy(undefined);
    }
  }

  async function pickImages(): Promise<void> {
    if (busy) return;
    const remaining = Math.max(0, 5 - selectedImages.length);
    if (remaining === 0) return;
    try {
      const picked = await phaseZeroNative().pickChatImages(remaining);
      if (picked.length > 0) {
        setSelectedImages((prev) => [...prev, ...picked].slice(0, 5));
      }
    } catch {
      setStatus('Could not open Photos. Try again.');
    }
  }

  function startNewChat(): void {
    chunkSub.current?.remove();
    chunkSub.current = null;
    operation.current?.abort();
    void phaseZeroNative()
      .cancelGeminiRequest()
      .catch(() => undefined);
    historyRef.current = [];
    sessionIdRef.current = '';
    setActiveSessionId('');
    setTurns([]);
    setSelectedImages([]);
    setQuestion('');
    setToolStatus('');
    setStatus('');
    setBusy(undefined);
    setDrawerOpen(false);
  }

  function openSession(session: StoredChatSession): void {
    chunkSub.current?.remove();
    chunkSub.current = null;
    operation.current?.abort();
    void phaseZeroNative()
      .cancelGeminiRequest()
      .catch(() => undefined);
    sessionIdRef.current = session.id;
    setActiveSessionId(session.id);
    historyRef.current = trimConversation([...session.contents]);
    setTurns(
      session.turns.map((t) => ({
        id: t.id,
        userText: t.userText,
        thoughtText: t.thoughtText,
        thoughtOpen: false,
        answerText: t.answerText,
        toolsUsed: t.toolsUsed,
        actions: [],
        ...(t.totalTokens !== undefined ? { totalTokens: t.totalTokens } : {}),
      })),
    );
    setSelectedImages([]);
    setQuestion('');
    setToolStatus('');
    setStatus('');
    setBusy(undefined);
    setDrawerOpen(false);
    requestAnimationFrame(() =>
      scrollRef.current?.scrollToEnd({ animated: false }),
    );
  }

  async function removeSession(id: string): Promise<void> {
    try {
      await deleteStoredChat(id);
      if (sessionIdRef.current === id) {
        startNewChat();
      }
      await refreshChats();
    } catch {
      setStatus('Could not delete chat.');
    }
  }

  function updateTurn(
    turnId: string,
    updater: (turn: ChatTurn) => ChatTurn,
  ): void {
    setTurns((prev) =>
      prev.map((item) => (item.id === turnId ? updater(item) : item)),
    );
  }

  function ask(overridePrompt?: string): void {
    const attachments = overridePrompt ? [] : selectedImages;
    const rawPrompt = (overridePrompt ?? question).trim();
    const prompt =
      rawPrompt ||
      (attachments.length > 0
        ? 'Analyze these images. If they are receipts or transfer slips, extract the details and prepare expenses for me to confirm.'
        : '');
    const model = configuration?.model;
    if (!ledgerSnapshot || !prompt || !model) return;

    turnCounterRef.current += 1;
    const turnId = `turn-${turnCounterRef.current}`;
    const newTurn: ChatTurn = {
      id: turnId,
      userText: prompt,
      ...(attachments.length > 0 ? { images: attachments } : {}),
      thoughtText: '',
      thoughtOpen: true,
      answerText: '',
      toolsUsed: [],
      actions: [],
    };
    const nextTurns = [...turns, newTurn].slice(-maxSessionTurns);
    setTurns(nextTurns);
    setSelectedImages([]);
    setToolStatus('');
    setQuestion('');
    if (nextTurns.length > 1) {
      requestAnimationFrame(() =>
        scrollRef.current?.scrollToEnd({ animated: true }),
      );
    }

    void run('question', async (signal) => {
      const native = phaseZeroNative();
      const today = bangkokDate(new Date());
      const userParts: Record<string, unknown>[] = [];
      for (const img of attachments) {
        userParts.push({
          inlineData: {
            mimeType: img.mimeType,
            data: img.data,
          },
        });
      }
      userParts.push({ text: prompt });

      const contents: GeminiContent[] = trimConversation([
        ...historyRef.current,
        { role: 'user', parts: userParts },
      ]);
      const trackingCache: { current?: TrackingSnapshot } = {};
      const queuedActions: PendingToolAction[] = [];
      const toolsUsed: string[] = [];
      let receivedText = false;
      let accumulatedText = '';
      let accumulatedThought = '';
      let lastTokens: number | undefined;

      for (let round = 0; round < 5; round += 1) {
        if (signal.aborted) return;
        let streamError: Error | undefined;
        let finishReason: string | undefined;
        const roundCalls: { name: string; args: Record<string, unknown> }[] =
          [];
        const roundModelParts: Record<string, unknown>[] = [];

        chunkSub.current?.remove();
        chunkSub.current = native.addListener('geminiChunk', ({ raw }) => {
          if (signal.aborted || streamError) return;
          try {
            const chunk = readGeminiStreamChunk(raw);
            if (chunk.thoughtDelta) {
              accumulatedThought += chunk.thoughtDelta;
              updateTurn(turnId, (t) => ({
                ...t,
                thoughtText: accumulatedThought,
              }));
            }
            if (chunk.textDelta) {
              if (!receivedText) {
                receivedText = true;
                updateTurn(turnId, (t) => ({ ...t, thoughtOpen: false }));
              }
              accumulatedText += chunk.textDelta;
              updateTurn(turnId, (t) => ({
                ...t,
                answerText: accumulatedText,
              }));
            }
            if (chunk.functionCalls.length > 0) {
              roundCalls.push(...chunk.functionCalls);
            }
            if (chunk.modelParts.length > 0) {
              roundModelParts.push(...chunk.modelParts);
            }
            if (chunk.finishReason) finishReason = chunk.finishReason;
            if (chunk.totalTokens !== undefined) {
              lastTokens = chunk.totalTokens;
              updateTurn(turnId, (t) => ({
                ...t,
                totalTokens: chunk.totalTokens!,
              }));
            }
          } catch (error) {
            streamError =
              error instanceof Error
                ? error
                : new Error('Gemini returned an unreadable chunk.');
          }
        });

        try {
          await native.askGeminiStream(
            model,
            spendingToolRequest(contents, spendyToolDeclarations, today),
          );
        } finally {
          chunkSub.current?.remove();
          chunkSub.current = null;
        }

        if (signal.aborted) return;
        if (streamError) throw streamError;

        if (roundCalls.length > 0) {
          contents.push({ role: 'model', parts: roundModelParts });
          const responseParts: Record<string, unknown>[] = [];
          for (const call of roundCalls) {
            if (!toolsUsed.includes(call.name)) toolsUsed.push(call.name);
            updateTurn(turnId, (t) => ({ ...t, toolsUsed: [...toolsUsed] }));
            setToolStatus(toolLabels[call.name] ?? `Running ${call.name}…`);
            if (isWriteTool(call.name)) {
              const built = buildPendingWriteAction(
                call,
                ledgerSnapshot,
                ledger.update,
              );
              if (built.action) {
                queuedActions.push(built.action);
                updateTurn(turnId, (t) => ({
                  ...t,
                  actions: [...queuedActions],
                }));
              }
              responseParts.push({
                functionResponse: {
                  name: call.name,
                  response: built.response,
                },
              });
            } else {
              const result = await executeReadTool(
                call,
                ledgerSnapshot,
                trackingCache,
              );
              responseParts.push({
                functionResponse: {
                  name: call.name,
                  response: result,
                },
              });
            }
          }
          setToolStatus('');
          contents.push({ role: 'user', parts: responseParts });
          continue;
        }

        if (accumulatedText.trim()) {
          contents.push({
            role: 'model',
            parts: [{ text: accumulatedText }],
          });
        }

        if (finishReason && finishReason !== 'STOP') {
          throw new Error(
            finishReason === 'MAX_TOKENS'
              ? 'Gemini reached the response length limit. Try a narrower question.'
              : 'Gemini ended the response early. Try different wording.',
          );
        }
        break;
      }

      if (!accumulatedText.trim() && queuedActions.length === 0) {
        throw new Error('Gemini did not return a usable text answer.');
      }
      const trimmedContents = trimConversation(contents);
      historyRef.current = trimmedContents;
      const finishedTurn: ChatTurn = {
        ...newTurn,
        thoughtText: accumulatedThought,
        thoughtOpen: false,
        answerText: accumulatedText,
        toolsUsed: [...toolsUsed],
        actions: [...queuedActions],
        ...(lastTokens !== undefined ? { totalTokens: lastTokens } : {}),
      };
      updateTurn(turnId, () => finishedTurn);
      setToolStatus('');

      const existingId = sessionIdRef.current;
      const sid = existingId || `chat-${Date.now()}-${turnCounterRef.current}`;
      if (!existingId) {
        sessionIdRef.current = sid;
        setActiveSessionId(sid);
      }
      const turnsToPersist = [
        ...nextTurns.filter((item) => item.id !== turnId),
        finishedTurn,
      ].slice(-maxSessionTurns);
      const firstTitle =
        turnsToPersist[0]?.userText.replace(/\s+/g, ' ').trim() || 'New chat';
      void saveStoredChat({
        id: sid,
        title: firstTitle.slice(0, 60),
        updatedAt: Date.now(),
        turns: turnsToPersist.map((item) => ({
          id: item.id,
          userText: item.userText,
          thoughtText: item.thoughtText,
          answerText: item.answerText,
          toolsUsed: item.toolsUsed,
          ...(item.totalTokens !== undefined
            ? { totalTokens: item.totalTokens }
            : {}),
        })),
        contents: trimmedContents,
      }).then(() => refreshChats());
    });
  }

  async function confirmAction(
    turnId: string,
    actionId: string,
  ): Promise<void> {
    const turn = turns.find((item) => item.id === turnId);
    const target = turn?.actions.find((a) => a.id === actionId);
    if (!target || target.status !== 'pending') return;
    updateTurn(turnId, (t) => ({
      ...t,
      actions: t.actions.map((item) =>
        item.id === actionId ? { ...item, status: 'saving' } : item,
      ),
    }));
    try {
      await target.execute();
      updateTurn(turnId, (t) => ({
        ...t,
        actions: t.actions.map((item) =>
          item.id === actionId ? { ...item, status: 'saved' } : item,
        ),
      }));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Could not save this action.';
      updateTurn(turnId, (t) => ({
        ...t,
        actions: t.actions.map((item) =>
          item.id === actionId
            ? { ...item, status: 'failed', error: message }
            : item,
        ),
      }));
    }
  }

  async function confirmAllActions(turnId: string): Promise<void> {
    const turn = turns.find((item) => item.id === turnId);
    if (!turn) return;
    const pending = turn.actions.filter((a) => a.status === 'pending');
    for (const target of pending) {
      updateTurn(turnId, (t) => ({
        ...t,
        actions: t.actions.map((item) =>
          item.id === target.id ? { ...item, status: 'saving' } : item,
        ),
      }));
      try {
        await target.execute();
        updateTurn(turnId, (t) => ({
          ...t,
          actions: t.actions.map((item) =>
            item.id === target.id ? { ...item, status: 'saved' } : item,
          ),
        }));
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Could not save this action.';
        updateTurn(turnId, (t) => ({
          ...t,
          actions: t.actions.map((item) =>
            item.id === target.id
              ? { ...item, status: 'failed', error: message }
              : item,
          ),
        }));
      }
    }
  }

  function cancelAction(turnId: string, actionId: string): void {
    updateTurn(turnId, (t) => ({
      ...t,
      actions: t.actions.map((item) =>
        item.id === actionId ? { ...item, status: 'cancelled' } : item,
      ),
    }));
  }

  function stop(): void {
    chunkSub.current?.remove();
    chunkSub.current = null;
    setToolStatus('');
    operation.current?.abort();
    void phaseZeroNative()
      .cancelGeminiRequest()
      .catch(() => undefined);
    setStatus('Gemini request stopped.');
  }

  const liveRequest = busy === 'question';
  const canSend = Boolean(
    !busy &&
    configured &&
    configuration?.model &&
    (question.trim() || selectedImages.length > 0) &&
    ledgerSnapshot,
  );

  const bg = color.canvas;

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Spendy AI',
          headerTitle: () => (
            <View style={ai.headerTitleWrap}>
              <Text style={[ai.headerTitleText, { color: color.ink }]}>
                Spendy AI
              </Text>
              {configured && configuration?.model ? (
                <View
                  style={[
                    ai.modelPill,
                    { backgroundColor: dark ? '#1A2444' : '#EDF1FD' },
                  ]}
                >
                  <SymbolView
                    name="sparkles"
                    size={9}
                    weight="semibold"
                    tintColor={dark ? '#8CA3FF' : '#3B5BDB'}
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      ai.modelPillText,
                      { color: dark ? '#8CA3FF' : '#3B5BDB' },
                    ]}
                  >
                    {configuration.model}
                  </Text>
                </View>
              ) : null}
            </View>
          ),
        }}
      />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button
          icon="line.3.horizontal"
          accessibilityLabel="Chat history"
          onPress={() => {
            void refreshChats();
            setDrawerOpen(true);
          }}
        >
          Chats
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon="square.and.pencil"
          accessibilityLabel="New chat"
          onPress={startNewChat}
        >
          New chat
        </Stack.Toolbar.Button>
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
        edges={['bottom']}
        style={[ai.root, { backgroundColor: bg }]}
      >
        <View style={[ai.root, { paddingBottom: keyboardOffset }]}>
          <ScrollView
            ref={scrollRef}
            style={ai.root}
            contentInsetAdjustmentBehavior="automatic"
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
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

            {configured && turns.length === 0 && !busy && ledgerSnapshot && (
              <View style={ai.emptyState}>
                <View style={ai.welcomeHero}>
                  <View
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                    style={[
                      ai.welcomeBadge,
                      { backgroundColor: dark ? '#1A2444' : '#EDF1FD' },
                    ]}
                  >
                    <SymbolView
                      name="sparkles"
                      size={24}
                      weight="semibold"
                      tintColor={dark ? '#8CA3FF' : '#3B5BDB'}
                    />
                  </View>
                  <Text style={[ai.welcomeTitle, { color: color.ink }]}>
                    How can I help?
                  </Text>
                  <Text style={[ai.welcomeSubtitle, { color: color.muted }]}>
                    Ask in Thai or English — private on your iPhone
                  </Text>
                </View>

                <View style={ai.capabilityList}>
                  {capabilities.map((item) => (
                    <Pressable
                      key={item.title}
                      accessibilityRole="button"
                      onPress={() => ask(item.prompt)}
                      style={({ pressed }) => [
                        ai.capabilityCard,
                        {
                          backgroundColor: color.panel,
                          borderColor: color.line,
                          opacity: pressed ? 0.7 : 1,
                        },
                      ]}
                    >
                      <View
                        accessibilityElementsHidden
                        importantForAccessibility="no-hide-descendants"
                        style={[
                          ai.capabilityIcon,
                          {
                            backgroundColor: dark ? item.darkBg : item.lightBg,
                          },
                        ]}
                      >
                        <SymbolView
                          name={item.symbol}
                          size={20}
                          weight="medium"
                          tintColor={dark ? item.darkTint : item.lightTint}
                        />
                      </View>
                      <View style={ai.capabilityText}>
                        <Text
                          style={[ai.capabilityTitle, { color: color.ink }]}
                        >
                          {item.title}
                        </Text>
                        <Text
                          style={[ai.capabilityBody, { color: color.muted }]}
                        >
                          {item.description}
                        </Text>
                      </View>
                      <SymbolView
                        name="chevron.right"
                        size={12}
                        weight="semibold"
                        tintColor={color.muted}
                        style={ai.capabilityChevron}
                      />
                    </Pressable>
                  ))}
                </View>
              </View>
            )}

            {configured &&
              turns.map((turn, turnIndex) => {
                const isLatest = turnIndex === turns.length - 1;
                const isStreamingTurn = isLatest && liveRequest;
                return (
                  <View key={turn.id} style={ai.thread}>
                    <View style={ai.userTurn}>
                      {turn.images && turn.images.length > 0 && (
                        <View style={ai.bubbleImages}>
                          {turn.images.map((img, idx) => (
                            <Image
                              key={idx}
                              source={{
                                uri: `data:${img.mimeType};base64,${img.data}`,
                              }}
                              style={[
                                turn.images!.length === 1
                                  ? ai.bubbleImage
                                  : turn.images!.length <= 3
                                    ? ai.bubbleImageRow
                                    : ai.bubbleImageSmall,
                                { borderColor: color.line },
                              ]}
                              resizeMode="cover"
                            />
                          ))}
                        </View>
                      )}
                      {turn.userText ? (
                        <View
                          style={[
                            ai.userBubble,
                            { backgroundColor: color.ink },
                          ]}
                        >
                          <Text
                            selectable
                            style={[ai.userBubbleText, { color: color.panel }]}
                          >
                            {turn.userText}
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    {(turn.thoughtText ||
                      (isStreamingTurn &&
                        (toolStatus || !turn.answerText))) && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ expanded: turn.thoughtOpen }}
                        onPress={() =>
                          updateTurn(turn.id, (t) => ({
                            ...t,
                            thoughtOpen: !t.thoughtOpen,
                          }))
                        }
                        style={({ pressed }) => [
                          ai.thoughtCard,
                          { opacity: pressed ? 0.65 : 1 },
                        ]}
                      >
                        <View style={ai.thoughtHeader}>
                          {isStreamingTurn && !turn.answerText ? (
                            <ActivityIndicator
                              size="small"
                              color={color.muted}
                            />
                          ) : (
                            <SymbolView
                              name="brain"
                              size={13}
                              weight="medium"
                              tintColor={color.muted}
                            />
                          )}
                          <Text
                            style={[ai.thoughtTitle, { color: color.muted }]}
                          >
                            {isStreamingTurn && toolStatus
                              ? toolStatus
                              : isStreamingTurn && !turn.answerText
                                ? 'Thinking…'
                                : 'Thought process'}
                          </Text>
                          {turn.thoughtText ? (
                            <SymbolView
                              name={
                                turn.thoughtOpen ? 'chevron.up' : 'chevron.down'
                              }
                              size={11}
                              weight="semibold"
                              tintColor={color.muted}
                            />
                          ) : null}
                        </View>
                        {turn.thoughtOpen && turn.thoughtText ? (
                          <View style={ai.thoughtBody}>
                            <MarkdownAnswer
                              text={turn.thoughtText}
                              ink={color.muted}
                              muted={color.muted}
                              codeBg={dark ? '#2C2C2E' : '#E5E7EB'}
                              lineColor={color.line}
                            />
                          </View>
                        ) : null}
                      </Pressable>
                    )}

                    {turn.toolsUsed.length > 0 && (
                      <View style={ai.toolsUsedRow}>
                        {turn.toolsUsed.map((name) => (
                          <View
                            key={name}
                            style={[
                              ai.toolChip,
                              { backgroundColor: dark ? '#2C2C2E' : '#E8E9ED' },
                            ]}
                          >
                            <Text
                              style={[ai.toolChipText, { color: color.muted }]}
                            >
                              {name}
                            </Text>
                          </View>
                        ))}
                      </View>
                    )}

                    {turn.answerText ? (
                      <View style={ai.answerBlock}>
                        <MarkdownAnswer
                          text={turn.answerText}
                          ink={color.ink}
                          muted={color.muted}
                          codeBg={dark ? '#242426' : '#E5E7EB'}
                          lineColor={color.line}
                          tableBg={color.panel}
                        />
                        {turn.totalTokens !== undefined && (
                          <Text style={[ai.tokenMeta, { color: color.muted }]}>
                            {turn.totalTokens.toLocaleString()} tokens
                          </Text>
                        )}
                      </View>
                    ) : null}

                    {turn.actions.length > 0 &&
                      (() => {
                        const pendingActions = turn.actions.filter(
                          (a) => a.status === 'pending',
                        );
                        const batchTotal = pendingActions.reduce(
                          (sum, a) =>
                            sum + parseActionBaht(detailValue(a, 'Amount')),
                          0,
                        );
                        const allExpense =
                          pendingActions.length > 0 &&
                          pendingActions.every(
                            (a) => a.tool === 'create_expense',
                          );
                        return (
                          <View style={ai.actionsBatch}>
                            {pendingActions.length > 1 && (
                              <View style={ai.batchHeader}>
                                <View style={ai.batchTitleRow}>
                                  <SymbolView
                                    name="sparkles"
                                    size={14}
                                    weight="semibold"
                                    tintColor={color.accent}
                                  />
                                  <Text
                                    style={[
                                      ai.batchTitle,
                                      { color: color.ink },
                                    ]}
                                  >
                                    Ready to save {pendingActions.length}{' '}
                                    {allExpense ? 'expenses' : 'items'}
                                  </Text>
                                </View>
                                {batchTotal > 0 && (
                                  <View
                                    style={[
                                      ai.batchTotalPill,
                                      {
                                        backgroundColor: dark
                                          ? '#1E293B'
                                          : '#E2E8F0',
                                      },
                                    ]}
                                  >
                                    <Text
                                      style={[
                                        ai.batchTotalText,
                                        { color: color.ink },
                                      ]}
                                    >
                                      Total {formatBahtSimple(batchTotal)}
                                    </Text>
                                  </View>
                                )}
                              </View>
                            )}

                            {turn.actions.map((action) => {
                              const merchant = detailValue(
                                action,
                                'Merchant',
                                'Name',
                                'Symbol',
                              );
                              const category =
                                detailValue(action, 'Category', 'Kind') ?? '';
                              const amount = detailValue(action, 'Amount');
                              const account = detailValue(action, 'Account');
                              const date = detailValue(action, 'Date');
                              const note = detailValue(action, 'Note');
                              const displayTitle = merchant || action.title;
                              const displaySubtitle =
                                category || (merchant ? action.title : '');
                              const badge = actionIconBadge(
                                action,
                                category,
                                displayTitle,
                                dark,
                              );
                              const usedLabels = new Set([
                                'merchant',
                                'name',
                                'symbol',
                                'category',
                                'kind',
                                'amount',
                                'account',
                                'date',
                                'note',
                              ]);
                              const extraDetails = action.details.filter(
                                (d) =>
                                  !usedLabels.has(d.label.toLowerCase()) &&
                                  d.value,
                              );
                              return (
                                <Panel key={action.id} style={ai.actionCard}>
                                  <View style={ai.actionTop}>
                                    <View
                                      accessibilityElementsHidden
                                      importantForAccessibility="no-hide-descendants"
                                      style={[
                                        ai.actionIcon,
                                        { backgroundColor: badge.bg },
                                      ]}
                                    >
                                      <SymbolView
                                        name={badge.symbol}
                                        size={17}
                                        weight="medium"
                                        tintColor={badge.tint}
                                      />
                                    </View>
                                    <View style={ai.actionTitleCol}>
                                      <Text
                                        numberOfLines={1}
                                        style={[
                                          ai.actionTitle,
                                          { color: color.ink },
                                        ]}
                                      >
                                        {displayTitle}
                                      </Text>
                                      {displaySubtitle ? (
                                        <Text
                                          numberOfLines={1}
                                          style={[
                                            ai.caption,
                                            { color: color.muted },
                                          ]}
                                        >
                                          {displaySubtitle}
                                        </Text>
                                      ) : null}
                                    </View>
                                    <View style={ai.actionRight}>
                                      {amount ? (
                                        <Text
                                          style={[
                                            ai.actionAmount,
                                            { color: color.ink },
                                          ]}
                                        >
                                          {amount}
                                        </Text>
                                      ) : null}
                                      {action.status !== 'pending' && (
                                        <View
                                          style={[
                                            ai.actionBadge,
                                            {
                                              backgroundColor:
                                                action.status === 'saved'
                                                  ? dark
                                                    ? '#0F2E26'
                                                    : '#E7F8F2'
                                                  : action.status === 'failed'
                                                    ? dark
                                                      ? '#3B1D24'
                                                      : '#FEECEC'
                                                    : dark
                                                      ? '#1E293B'
                                                      : '#F1F5F9',
                                            },
                                          ]}
                                        >
                                          <Text
                                            style={[
                                              ai.actionBadgeText,
                                              {
                                                color:
                                                  action.status === 'saved'
                                                    ? color.positive
                                                    : action.status === 'failed'
                                                      ? color.spend
                                                      : color.muted,
                                              },
                                            ]}
                                          >
                                            {action.status === 'saving'
                                              ? 'Saving…'
                                              : action.status === 'saved'
                                                ? 'Saved'
                                                : action.status === 'cancelled'
                                                  ? 'Cancelled'
                                                  : 'Failed'}
                                          </Text>
                                        </View>
                                      )}
                                    </View>
                                  </View>

                                  {(account ||
                                    date ||
                                    extraDetails.length > 0) && (
                                    <View style={ai.metaChips}>
                                      {account ? (
                                        <View
                                          style={[
                                            ai.metaChip,
                                            {
                                              borderColor: color.line,
                                              backgroundColor: color.canvas,
                                            },
                                          ]}
                                        >
                                          <View
                                            style={[
                                              ai.metaDot,
                                              {
                                                backgroundColor: color.positive,
                                              },
                                            ]}
                                          />
                                          <Text
                                            style={[
                                              ai.metaChipText,
                                              { color: color.ink },
                                            ]}
                                          >
                                            {account}
                                          </Text>
                                        </View>
                                      ) : null}
                                      {date ? (
                                        <View
                                          style={[
                                            ai.metaChip,
                                            {
                                              borderColor: color.line,
                                              backgroundColor: color.canvas,
                                            },
                                          ]}
                                        >
                                          <SymbolView
                                            name="calendar"
                                            size={11}
                                            weight="medium"
                                            tintColor={color.muted}
                                          />
                                          <Text
                                            style={[
                                              ai.metaChipText,
                                              { color: color.ink },
                                            ]}
                                          >
                                            {date}
                                          </Text>
                                        </View>
                                      ) : null}
                                      {extraDetails.map((d) => (
                                        <View
                                          key={d.label}
                                          style={[
                                            ai.metaChip,
                                            {
                                              borderColor: color.line,
                                              backgroundColor: color.canvas,
                                            },
                                          ]}
                                        >
                                          <Text
                                            style={[
                                              ai.metaChipText,
                                              { color: color.muted },
                                            ]}
                                          >
                                            {d.label}:{' '}
                                            <Text style={{ color: color.ink }}>
                                              {d.value}
                                            </Text>
                                          </Text>
                                        </View>
                                      ))}
                                    </View>
                                  )}

                                  {note ? (
                                    <View style={ai.actionNoteRow}>
                                      <SymbolView
                                        name="doc.text"
                                        size={12}
                                        weight="medium"
                                        tintColor={color.muted}
                                      />
                                      <Text
                                        numberOfLines={2}
                                        style={[
                                          ai.actionNoteText,
                                          { color: color.muted },
                                        ]}
                                      >
                                        {note}
                                      </Text>
                                    </View>
                                  ) : null}

                                  {action.error ? (
                                    <Text
                                      style={[
                                        ai.caption,
                                        { color: color.spend },
                                      ]}
                                    >
                                      {action.error}
                                    </Text>
                                  ) : null}

                                  {action.status === 'pending' && (
                                    <View style={ai.actionButtons}>
                                      <Pressable
                                        accessibilityRole="button"
                                        onPress={() =>
                                          void confirmAction(turn.id, action.id)
                                        }
                                        style={({ pressed }) => [
                                          ai.actionPill,
                                          {
                                            backgroundColor: color.ink,
                                            opacity: pressed ? 0.65 : 1,
                                          },
                                        ]}
                                      >
                                        <Text
                                          style={[
                                            ai.actionPillText,
                                            { color: color.panel },
                                          ]}
                                        >
                                          Save
                                        </Text>
                                      </Pressable>
                                      <Pressable
                                        accessibilityRole="button"
                                        onPress={() =>
                                          cancelAction(turn.id, action.id)
                                        }
                                        style={({ pressed }) => [
                                          ai.actionPill,
                                          {
                                            backgroundColor: color.canvas,
                                            borderWidth:
                                              StyleSheet.hairlineWidth,
                                            borderColor: color.line,
                                            opacity: pressed ? 0.65 : 1,
                                          },
                                        ]}
                                      >
                                        <Text
                                          style={[
                                            ai.actionPillText,
                                            { color: color.muted },
                                          ]}
                                        >
                                          Cancel
                                        </Text>
                                      </Pressable>
                                    </View>
                                  )}
                                </Panel>
                              );
                            })}

                            {pendingActions.length > 1 && (
                              <Pressable
                                accessibilityRole="button"
                                onPress={() => void confirmAllActions(turn.id)}
                                style={({ pressed }) => [
                                  ai.saveAllBtn,
                                  {
                                    backgroundColor: color.action,
                                    opacity: pressed ? 0.72 : 1,
                                  },
                                ]}
                              >
                                <Text style={ai.saveAllText}>
                                  Confirm & Save All
                                  {batchTotal > 0
                                    ? ` (${formatBahtSimple(batchTotal)})`
                                    : ''}
                                </Text>
                                <SymbolView
                                  name="chevron.right"
                                  size={13}
                                  weight="semibold"
                                  tintColor="#FFFFFF"
                                />
                              </Pressable>
                            )}
                          </View>
                        );
                      })()}
                  </View>
                );
              })}

            {status ? (
              <Text
                accessibilityLiveRegion="polite"
                style={[ai.status, { color: color.muted }]}
              >
                {status}
              </Text>
            ) : null}
          </ScrollView>

          {ledgerSnapshot && (
            <View
              style={[
                ai.composerArea,
                { backgroundColor: bg, borderTopColor: color.line },
              ]}
            >
              {!liveRequest && (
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
                          borderColor: color.line,
                          opacity: pressed || busy ? 0.6 : 1,
                        },
                      ]}
                    >
                      <SymbolView
                        name={item.symbol}
                        size={13}
                        weight="medium"
                        tintColor={color.ink}
                      />
                      <Text style={[ai.chipLabel, { color: color.ink }]}>
                        {item.label}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              )}

              {selectedImages.length > 0 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={ai.previewRow}
                  keyboardShouldPersistTaps="handled"
                >
                  {selectedImages.map((img, idx) => (
                    <View key={idx} style={ai.previewWrap}>
                      <Image
                        source={{
                          uri: `data:${img.mimeType};base64,${img.data}`,
                        }}
                        style={ai.previewImage}
                        resizeMode="cover"
                      />
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Remove image ${idx + 1}`}
                        onPress={() =>
                          setSelectedImages((prev) =>
                            prev.filter((_, i) => i !== idx),
                          )
                        }
                        style={[
                          ai.previewClose,
                          { backgroundColor: color.ink },
                        ]}
                      >
                        <SymbolView
                          name="xmark"
                          size={10}
                          weight="bold"
                          tintColor={color.panel}
                        />
                      </Pressable>
                    </View>
                  ))}
                </ScrollView>
              )}

              <View style={[ai.composer, { backgroundColor: color.panel }]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Attach images"
                  disabled={!!busy || selectedImages.length >= 5}
                  onPress={() => void pickImages()}
                  style={({ pressed }) => [
                    ai.attachButton,
                    {
                      opacity:
                        pressed || busy || selectedImages.length >= 5 ? 0.5 : 1,
                    },
                  ]}
                >
                  <SymbolView
                    name="photo.on.rectangle"
                    size={18}
                    weight="medium"
                    tintColor={color.muted}
                  />
                </Pressable>
                <TextInput
                  accessibilityLabel="Spending question"
                  placeholder={
                    selectedImages.length > 0
                      ? 'Ask about these images…'
                      : 'Ask about your spending in ฿…'
                  }
                  placeholderTextColor={color.muted}
                  multiline
                  contextMenuHidden={false}
                  autoCorrect
                  spellCheck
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
        </View>
      </SafeAreaView>

      <Modal
        visible={drawerOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setDrawerOpen(false)}
      >
        <SafeAreaView
          edges={['top', 'bottom']}
          style={[ai.drawerRoot, { backgroundColor: bg }]}
        >
          <View style={[ai.drawerHeader, { borderBottomColor: color.line }]}>
            <View style={ai.drawerTitleRow}>
              <Text style={[ai.drawerTitle, { color: color.ink }]}>Chats</Text>
              <Text style={[ai.caption, { color: color.muted }]}>
                {savedChats.length}/{maxStoredChats}
              </Text>
            </View>
            <View style={ai.drawerActions}>
              <Pressable
                accessibilityRole="button"
                onPress={startNewChat}
                style={({ pressed }) => [
                  ai.drawerNewPill,
                  { backgroundColor: color.ink, opacity: pressed ? 0.65 : 1 },
                ]}
              >
                <SymbolView
                  name="square.and.pencil"
                  size={13}
                  weight="semibold"
                  tintColor={color.panel}
                />
                <Text style={[ai.drawerNewLabel, { color: color.panel }]}>
                  New chat
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setDrawerOpen(false)}
                style={({ pressed }) => [
                  ai.drawerDone,
                  { opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <Text
                  style={[
                    ai.drawerDoneText,
                    { color: dark ? color.ink : color.accent },
                  ]}
                >
                  Done
                </Text>
              </Pressable>
            </View>
          </View>

          <ScrollView contentContainerStyle={ai.drawerList}>
            {savedChats.length === 0 ? (
              <Panel style={ai.card}>
                <Text style={[ai.caption, { color: color.muted }]}>
                  No saved chats yet. Your conversations are stored locally on
                  this iPhone (up to {maxStoredChats} chats).
                </Text>
              </Panel>
            ) : (
              <Panel style={ai.starterList}>
                {savedChats.map((session, index) => (
                  <SwipeableChatRow
                    key={session.id}
                    session={session}
                    isActive={session.id === activeSessionId}
                    separated={index > 0}
                    rowWidth={drawerRowWidth}
                    onOpen={() => openSession(session)}
                    onDelete={() => void removeSession(session.id)}
                  />
                ))}
              </Panel>
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>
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
  setupPill: {
    alignSelf: 'flex-start',
    minHeight: 40,
    borderRadius: 20,
    paddingHorizontal: 15,
    justifyContent: 'center',
  },
  setupPillLabel: { fontSize: 13, fontWeight: '600' },
  thread: { gap: 12 },
  userTurn: {
    alignSelf: 'flex-end',
    alignItems: 'flex-end',
    maxWidth: '88%',
    gap: 6,
  },
  userBubble: {
    alignSelf: 'flex-end',
    borderRadius: 20,
    borderCurve: 'continuous',
    paddingHorizontal: 15,
    paddingVertical: 10,
  },
  bubbleImages: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 6,
  },
  bubbleImage: {
    width: 180,
    height: 180,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  bubbleImageRow: {
    width: 88,
    height: 112,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  bubbleImageSmall: {
    width: 76,
    height: 96,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  previewRow: { gap: 10, paddingTop: 6, paddingRight: 6 },
  previewWrap: {
    position: 'relative',
  },
  previewImage: {
    width: 64,
    height: 64,
    borderRadius: 12,
  },
  previewClose: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachButton: {
    width: 34,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userBubbleText: { fontSize: 15, lineHeight: 21 },
  headerTitleWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  headerTitleText: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  modelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    maxWidth: 190,
  },
  modelPillText: {
    fontSize: 10,
    fontWeight: '600',
  },
  emptyState: { gap: 22, paddingTop: 22 },
  welcomeHero: {
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  welcomeBadge: {
    width: 52,
    height: 52,
    borderRadius: 16,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  welcomeTitle: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.5,
    textAlign: 'center',
  },
  welcomeSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  capabilityList: { gap: 12 },
  capabilityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: 20,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    padding: 15,
  },
  capabilityIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  capabilityText: { flex: 1, minWidth: 0, gap: 3 },
  capabilityTitle: { fontSize: 15.5, fontWeight: '600' },
  capabilityBody: { fontSize: 13, lineHeight: 18 },
  capabilityChevron: { flexShrink: 0, opacity: 0.6 },
  starterList: { borderRadius: 22, padding: 0, gap: 0, overflow: 'hidden' },
  mdBody: { gap: 9 },
  mdHeading: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
    marginTop: 6,
  },
  mdH1: { fontSize: 19, letterSpacing: -0.35 },
  mdH2: { fontSize: 17, letterSpacing: -0.25 },
  mdListRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  mdBullet: { fontSize: 15.5, lineHeight: 24, width: 12 },
  mdNumber: {
    fontSize: 14.5,
    lineHeight: 24,
    fontVariant: ['tabular-nums'],
    minWidth: 18,
  },
  mdFlex: { flex: 1 },
  mdRule: {
    height: StyleSheet.hairlineWidth,
    width: '100%',
    marginVertical: 6,
  },
  answerBlock: {
    paddingHorizontal: 2,
    paddingTop: 2,
    paddingBottom: 6,
    gap: 10,
  },
  tokenMeta: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 11,
    fontVariant: ['tabular-nums'],
    opacity: 0.75,
    paddingTop: 2,
  },
  inlineCode: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 13,
  },
  table: {
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    marginVertical: 4,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 8,
  },
  tableHeader: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tableCell: {
    fontSize: 13.5,
    lineHeight: 19,
    fontVariant: ['tabular-nums'],
  },
  tableHeaderText: {
    fontWeight: '600',
  },
  thoughtCard: {
    backgroundColor: 'transparent',
    paddingHorizontal: 2,
    paddingVertical: 4,
    gap: 8,
  },
  thoughtBody: {
    paddingLeft: 21,
    opacity: 0.9,
  },
  thoughtHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  thoughtTitle: { fontSize: 13, fontWeight: '600' },
  toolsUsedRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  toolChip: {
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  toolChipText: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 11,
  },
  actionsBatch: { gap: 10 },
  batchHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 2,
  },
  batchTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  batchTitle: { fontSize: 14.5, fontWeight: '700' },
  batchTotalPill: {
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  batchTotalText: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  actionCard: { borderRadius: 20, padding: 15, gap: 11 },
  actionTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  actionIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  actionTitleCol: { flex: 1, minWidth: 0, gap: 2 },
  actionTitle: { fontSize: 15, fontWeight: '700' },
  actionRight: { alignItems: 'flex-end', gap: 4, flexShrink: 0 },
  actionAmount: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 15,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  actionBadge: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  actionBadgeText: { fontSize: 11.5, fontWeight: '600' },
  metaChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  metaDot: { width: 6, height: 6, borderRadius: 3 },
  metaChipText: { fontSize: 12, fontWeight: '500' },
  actionNoteRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actionNoteText: { flex: 1, fontSize: 12.5, lineHeight: 17 },
  actionButtons: { flexDirection: 'row', gap: 8, paddingTop: 2 },
  actionPill: {
    flex: 1,
    minHeight: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveAllBtn: {
    minHeight: 48,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 2,
  },
  saveAllText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  actionPillText: { fontSize: 13, fontWeight: '600' },
  answerText: { fontSize: 15.5, lineHeight: 24 },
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 20,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 36,
    paddingHorizontal: 13,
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
  drawerRoot: { flex: 1 },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  drawerTitleRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  drawerTitle: { fontSize: 20, fontWeight: '700' },
  drawerActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  drawerNewPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 17,
  },
  drawerNewLabel: { fontSize: 13, fontWeight: '600' },
  drawerDone: { minHeight: 34, justifyContent: 'center', paddingHorizontal: 4 },
  drawerDoneText: { fontSize: 15, fontWeight: '600' },
  drawerList: { padding: 16, gap: 12 },
  swipeWrap: { overflow: 'hidden' },
  swipeContent: { flexDirection: 'row', alignItems: 'stretch' },
  chatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 15,
    paddingVertical: 11,
    gap: 10,
    minHeight: 58,
  },
  chatRowMain: { flex: 1, minWidth: 0, gap: 2 },
  chatRowTitle: { fontSize: 15, fontWeight: '500' },
  swipeDeleteBtn: {
    width: 84,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  swipeDeleteLabel: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '600',
  },
});
