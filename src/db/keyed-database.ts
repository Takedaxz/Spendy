import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

export async function openKeyedDatabase(
  filename: string,
  directory: string,
  key: string,
): Promise<SQLiteDatabase> {
  if (!/^[0-9a-f]{64}$/.test(key)) throw new Error('INVALID_PROBE_KEY');
  const database = await openDatabaseAsync(
    filename,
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
