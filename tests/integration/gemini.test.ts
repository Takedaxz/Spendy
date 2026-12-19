import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listGeminiModels, readGeminiAnswer } from '../../src/ai/gemini.ts';

test('Gemini model listing follows the next page and selects eligible entries', async () => {
  const tokens: string[] = [];
  const models = await listGeminiModels(async (token) => {
    tokens.push(token);
    return JSON.stringify(
      token
        ? {
            models: [
              {
                name: 'models/gemini-first',
                displayName: 'First',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemini-third',
                displayName: 'Third',
                supportedGenerationMethods: ['generateContent'],
              },
            ],
          }
        : {
            nextPageToken: 'next token',
            models: [
              {
                name: 'models/gemini-first',
                displayName: 'First',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemini-embedding',
                supportedGenerationMethods: ['embedContent'],
              },
              {
                name: 'models/gemini-/path',
                supportedGenerationMethods: ['generateContent'],
              },
            ],
          },
    );
  });
  assert.deepEqual(tokens, ['', 'next token']);
  assert.deepEqual(
    models.map(({ id }) => id),
    ['gemini-first', 'gemini-third'],
  );
  await assert.rejects(
    listGeminiModels(async () => '{"nextPageToken":"same"}'),
    /invalid model page/,
  );
});

test('Gemini accepts plain answers and rejects blocked or non-text output', () => {
  const text = 'เดือนนี้ใช้จ่าย 25 บาท';
  const plain = JSON.stringify({
    candidates: [
      {
        finishReason: 'STOP',
        content: { parts: [{ thought: true, text: 'hidden' }, { text }] },
      },
    ],
    usageMetadata: { totalTokenCount: 42 },
  });
  assert.deepEqual(readGeminiAnswer(plain), { text, totalTokens: 42 });
  assert.throws(
    () => readGeminiAnswer('{"promptFeedback":{"blockReason":"SAFETY"}}'),
    /different wording/,
  );
  assert.throws(
    () =>
      readGeminiAnswer(
        '{"candidates":[{"content":{"parts":[{"functionCall":{"name":"write"}}]}}]}',
      ),
    /usable text/,
  );
});
