import { openDatabaseAsync } from 'expo-sqlite';
import { openLedgerBackup } from './backup-format';
import { readLedgerBackup, replaceLedgerFromBackup } from '../db/ledger-backup';
import { mergeWorkbook, type WorkbookMerge } from '../db/workbook-merge';
import { initializeLedger } from '../db/manual-ledger';
import { digest } from './ledger-recovery';
import { withLedger } from './manual-ledger';
import { phaseZeroNative } from './phase-zero/native';

export type WorkbookPreview = WorkbookMerge & { currentDigest: string };

export async function prepareWorkbookPreview(): Promise<WorkbookPreview> {
  const input = await phaseZeroNative().preparedWorkbookImport();
  if (!input)
    throw new Error(
      'The prepared workbook has not been transferred to this Spendy session.',
    );
  const archive = await openLedgerBackup(input.file, input.passphrase);
  const current = await withLedger(readLedgerBackup);
  const preview = mergeWorkbook(current, archive);
  const check = await openDatabaseAsync(':memory:', { useNewConnection: true });
  try {
    await initializeLedger(check);
    await replaceLedgerFromBackup(check, preview.archive);
    return {
      ...preview,
      archive: await readLedgerBackup(check),
      currentDigest: digest(current),
    };
  } finally {
    await check.closeAsync();
  }
}

export async function applyWorkbookPreview(
  preview: WorkbookPreview,
): Promise<void> {
  await withLedger((db) =>
    replaceLedgerFromBackup(db, preview.archive, (current) => {
      if (digest(current) !== preview.currentDigest)
        throw new Error(
          'The ledger changed after preview. Review the import again.',
        );
    }),
  );
  const saved = await withLedger(readLedgerBackup);
  if (digest(saved) !== digest(preview.archive))
    throw new Error(
      'The ledger changed during the final check. Review your activity.',
    );
  try {
    await phaseZeroNative().removePreparedWorkbookImport();
  } catch {
    // The encrypted temporary file can be cleared by iOS. The ledger commit already succeeded.
  }
}
