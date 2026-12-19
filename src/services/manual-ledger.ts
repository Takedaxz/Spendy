import type { SQLiteDatabase } from 'expo-sqlite';
import { openKeyedDatabase } from '../db/keyed-database';
import {
  initializeLedger,
  readLedger,
  writeLedger,
  type LedgerSnapshot,
  type ManualCommand,
} from '../db/manual-ledger';
import { phaseZeroNative } from './phase-zero/native';

export async function withLedger<T>(
  operation: (database: SQLiteDatabase) => Promise<T>,
): Promise<T> {
  const { directory, key } = await phaseZeroNative().prepareManualLedger();
  const database = await openKeyedDatabase(
    'spendy-ledger.sqlite',
    directory,
    key,
  );
  try {
    await initializeLedger(database);
    return await operation(database);
  } finally {
    await database.closeAsync();
  }
}

export function loadManualLedger(): Promise<LedgerSnapshot> {
  return withLedger(readLedger);
}

export function newManualCommandID(): Promise<string> {
  return phaseZeroNative().newLedgerCommandID();
}

export function submitManualCommand(
  id: string,
  command: ManualCommand,
): Promise<LedgerSnapshot> {
  const now = new Date().toISOString();
  return withLedger((database) => writeLedger(database, id, command, now));
}
