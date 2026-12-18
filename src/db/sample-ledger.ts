import type { SQLiteDatabase } from 'expo-sqlite';
import { phaseZeroNative } from '../services/phase-zero/native';
import { openKeyedDatabase } from './keyed-database';
import {
  appendSampleLedgerV1,
  applySampleEvent,
  createSampleLedgerV1,
  readSampleLedgerV1,
  replaySampleLedger,
  type SampleAction,
  type SampleState,
} from './sample-ledger-v1';

async function withSampleDatabase<T>(
  operation: (database: SQLiteDatabase) => Promise<T>,
): Promise<T> {
  const { directory, key } = await phaseZeroNative().prepareSampleLedger();
  const database = await openKeyedDatabase(
    'spendy-sample-ledger.sqlite',
    directory,
    key,
  );
  try {
    await database.execAsync(createSampleLedgerV1);
    return await operation(database);
  } finally {
    await database.closeAsync();
  }
}

export function readSampleLedger(): Promise<SampleState> {
  return withSampleDatabase(async (database) =>
    replaySampleLedger(
      await database.getAllAsync<{ revision: number; action: string }>(
        readSampleLedgerV1,
      ),
    ),
  );
}

export function saveSampleAction(
  state: SampleState,
  action: SampleAction,
): Promise<SampleState> {
  const next = applySampleEvent(state, {
    revision: state.revision + 1,
    action,
  });
  return withSampleDatabase(async (database) => {
    const result = await database.runAsync(
      appendSampleLedgerV1,
      action,
      state.revision,
    );
    if (result.changes !== 1)
      throw new Error('The sample ledger changed. Reload it to continue.');
    return next;
  });
}
