import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { syntheticCapture } from '../../fixtures/synthetic-capture';
import { phaseZeroNative } from '../services/phase-zero/native';

const databaseName = 'spendy-probe.sqlite';

async function openKeyedDatabase(
  directory: string,
  key: string,
): Promise<SQLiteDatabase> {
  if (!/^[0-9a-f]{64}$/.test(key)) throw new Error('INVALID_PROBE_KEY');
  const database = await openDatabaseAsync(
    databaseName,
    { useNewConnection: true },
    directory,
  );
  try {
    const cipher = await database.getFirstAsync<{ cipher_version: string }>(
      'PRAGMA cipher_version',
    );
    if (!cipher?.cipher_version) throw new Error('SQLCIPHER_UNAVAILABLE');
    await database.execAsync(`PRAGMA key = "x'${key}'";`);
    return database;
  } catch (error: unknown) {
    await database.closeAsync();
    throw error;
  }
}

export async function runSqlCipherProbe(): Promise<string> {
  const native = phaseZeroNative();
  const { directory, key } = await native.prepareDatabase();
  const writer = await openKeyedDatabase(directory, key);
  try {
    await writer.withTransactionAsync(async () => {
      await writer.execAsync(`
        CREATE TABLE IF NOT EXISTS probe (
          id INTEGER PRIMARY KEY CHECK(id = 1),
          marker TEXT NOT NULL,
          amount_minor INTEGER NOT NULL
        );
      `);
      await writer.runAsync(
        'INSERT OR IGNORE INTO probe VALUES (1, ?, ?)',
        syntheticCapture.body,
        syntheticCapture.amountMinor,
      );
    });
  } finally {
    await writer.closeAsync();
  }

  await native.inspectDatabaseFile();
  const wrongKey = (key[0] === '0' ? '1' : '0') + key.slice(1);
  const wrong = await openKeyedDatabase(directory, wrongKey);
  try {
    await wrong.getFirstAsync('SELECT marker FROM probe WHERE id = 1');
    throw new Error('SQLCIPHER_WRONG_KEY_READ');
  } catch (error: unknown) {
    if (
      !(error instanceof Error) ||
      !/file is not a database|SQLITE_NOTADB/i.test(error.message)
    ) {
      throw error;
    }
  } finally {
    await wrong.closeAsync();
  }

  const reader = await openKeyedDatabase(directory, key);
  try {
    const row = await reader.getFirstAsync<{
      marker: string;
      amount_minor: number;
    }>('SELECT marker, amount_minor FROM probe WHERE id = 1');
    if (
      row?.marker !== syntheticCapture.body ||
      row.amount_minor !== syntheticCapture.amountMinor
    ) {
      throw new Error('SQLCIPHER_READBACK_MISMATCH');
    }
    const pageErrors = await reader.getAllAsync<Record<string, string>>(
      'PRAGMA cipher_integrity_check',
    );
    if (pageErrors.length > 0) throw new Error('SQLCIPHER_INTEGRITY_FAILURE');
  } finally {
    await reader.closeAsync();
  }
  return 'SQLCipher readback and integrity passed. Wrong key rejected. File policy verified.';
}
