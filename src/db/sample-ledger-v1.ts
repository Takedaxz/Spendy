import {
  sampleAccounts,
  sampleTransactions,
} from '../../fixtures/financial-core.ts';
import {
  buildJournal,
  reverseJournal,
  type Journal,
} from '../domain/ledger.ts';

export const createSampleLedgerV1 = `
  CREATE TABLE IF NOT EXISTS sample_ledger_v1_events (
    revision INTEGER PRIMARY KEY CHECK (revision > 0),
    action TEXT NOT NULL CHECK (action IN ('post', 'undo'))
  ) STRICT
`;

export const readSampleLedgerV1 =
  'SELECT revision, action FROM sample_ledger_v1_events ORDER BY revision';

export const appendSampleLedgerV1 = `
  INSERT INTO sample_ledger_v1_events (revision, action)
  SELECT COALESCE(MAX(revision), 0) + 1, ?
  FROM sample_ledger_v1_events
  HAVING COALESCE(MAX(revision), 0) = ?
`;

export type SampleAction = 'post' | 'undo';
export type SampleState = Readonly<{
  revision: number;
  nextIndex: number;
  journals: readonly Journal[];
}>;

type SampleEvent = Readonly<{ revision: number; action: string }>;

export function applySampleEvent(
  state: SampleState,
  event: SampleEvent,
): SampleState {
  if (
    !Number.isSafeInteger(event.revision) ||
    event.revision !== state.revision + 1 ||
    (event.action !== 'post' && event.action !== 'undo')
  ) {
    throw new Error('Invalid sample ledger history.');
  }
  // V1 events reference this ordered snapshot. Preserve its order and amounts.
  const posting = event.action === 'post';
  const sample =
    sampleTransactions[posting ? state.nextIndex : state.nextIndex - 1];
  if (!sample)
    throw new Error('The sample ledger has no matching transaction.');
  const journal = buildJournal(sampleAccounts, sample.command);
  return {
    revision: event.revision,
    nextIndex: state.nextIndex + (posting ? 1 : -1),
    journals: [...state.journals, posting ? journal : reverseJournal(journal)],
  };
}

export function replaySampleLedger(
  events: readonly SampleEvent[],
): SampleState {
  return events.reduce<SampleState>(applySampleEvent, {
    revision: 0,
    nextIndex: 0,
    journals: [],
  });
}
