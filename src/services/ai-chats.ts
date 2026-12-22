import type { GeminiContent } from '../ai/gemini';
import { withLedger } from './manual-ledger';

export const maxStoredChats = 30;

export type StoredChatTurn = Readonly<{
  id: string;
  userText: string;
  thoughtText: string;
  answerText: string;
  toolsUsed: readonly string[];
  totalTokens?: number;
}>;

export type StoredChatSession = Readonly<{
  id: string;
  title: string;
  updatedAt: number;
  turns: readonly StoredChatTurn[];
  contents: readonly GeminiContent[];
}>;

type ChatRow = {
  id: string;
  title: string;
  updated_at: number;
  payload_json: string;
};

const ensureTableSql = `
CREATE TABLE IF NOT EXISTS ai_chats (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  payload_json TEXT NOT NULL
);`;

function stripInlineData(contents: readonly GeminiContent[]): GeminiContent[] {
  return contents.map((item) => ({
    role: item.role,
    parts: item.parts.map((part) => {
      if ('inlineData' in part) {
        return { text: '[Image attached earlier]' };
      }
      return part;
    }),
  }));
}

export async function listStoredChats(): Promise<StoredChatSession[]> {
  return withLedger(async (db) => {
    await db.execAsync(ensureTableSql);
    const rows = await db.getAllAsync<ChatRow>(
      `SELECT id, title, updated_at, payload_json FROM ai_chats ORDER BY updated_at DESC LIMIT ?`,
      maxStoredChats,
    );
    const sessions: StoredChatSession[] = [];
    for (const row of rows) {
      try {
        const parsed = JSON.parse(row.payload_json) as {
          turns?: StoredChatTurn[];
          contents?: GeminiContent[];
        };
        sessions.push({
          id: row.id,
          title: row.title,
          updatedAt: row.updated_at,
          turns: Array.isArray(parsed.turns) ? parsed.turns : [],
          contents: Array.isArray(parsed.contents) ? parsed.contents : [],
        });
      } catch {
        continue;
      }
    }
    return sessions;
  });
}

export async function saveStoredChat(
  session: StoredChatSession,
): Promise<void> {
  const payload = JSON.stringify({
    turns: session.turns.map((turn) => ({
      id: turn.id,
      userText: turn.userText,
      thoughtText: turn.thoughtText,
      answerText: turn.answerText,
      toolsUsed: [...turn.toolsUsed],
      ...(turn.totalTokens !== undefined
        ? { totalTokens: turn.totalTokens }
        : {}),
    })),
    contents: stripInlineData(session.contents),
  });
  await withLedger(async (db) => {
    await db.execAsync(ensureTableSql);
    await db.runAsync(
      `INSERT INTO ai_chats (id, title, updated_at, payload_json)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         title = excluded.title,
         updated_at = excluded.updated_at,
         payload_json = excluded.payload_json`,
      session.id,
      session.title.slice(0, 80),
      session.updatedAt,
      payload,
    );
    await db.runAsync(
      `DELETE FROM ai_chats
       WHERE id NOT IN (
         SELECT id FROM ai_chats ORDER BY updated_at DESC LIMIT ?
       )`,
      maxStoredChats,
    );
  });
}

export async function deleteStoredChat(id: string): Promise<void> {
  await withLedger(async (db) => {
    await db.execAsync(ensureTableSql);
    await db.runAsync(`DELETE FROM ai_chats WHERE id = ?`, id);
  });
}
