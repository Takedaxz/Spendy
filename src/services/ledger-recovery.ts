import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { openDatabaseAsync } from 'expo-sqlite';
import {
  readLedgerBackup,
  replaceLedgerFromBackup,
  type LedgerBackup,
} from '../db/ledger-backup';
import { initializeLedger } from '../db/manual-ledger';
import { openLedgerBackup, sealLedgerBackup } from './backup-format';
import { ledgerCSV } from './ledger-csv';
import { loadManualLedger, withLedger } from './manual-ledger';
import { phaseZeroNative } from './phase-zero/native';

export type RestorePreview = Readonly<{
  archive: LedgerBackup;
  currentDigest: string;
  accountCount: number;
  transactionCount: number;
  subscriptionCount: number;
  tradeCount: number;
}>;

export function pickLedgerBackup(): Promise<string | null> {
  return phaseZeroNative().pickLedgerBackup();
}

export async function saveLedgerBackup(passphrase: string): Promise<boolean> {
  const native = phaseZeroNative();
  const archive = await withLedger(readLedgerBackup);
  const randomness = hexToBytes(await native.backupRandomness());
  return native.saveLedgerExport(
    await sealLedgerBackup(archive, passphrase, randomness),
    false,
  );
}

export function digest(archive: LedgerBackup): string {
  return bytesToHex(sha256(new TextEncoder().encode(JSON.stringify(archive))));
}

export async function previewLedgerRestore(
  file: string,
  passphrase: string,
): Promise<RestorePreview> {
  const contents = await openLedgerBackup(file, passphrase);
  const staging = await openDatabaseAsync(':memory:', {
    useNewConnection: true,
  });
  let archive: LedgerBackup;
  try {
    await initializeLedger(staging);
    await replaceLedgerFromBackup(staging, contents);
    archive = await readLedgerBackup(staging);
  } finally {
    await staging.closeAsync();
  }
  const current = await withLedger(readLedgerBackup);
  return {
    archive,
    currentDigest: digest(current),
    accountCount: archive.rows.accounts.filter(
      (row) => row[2] === 'asset' || row[2] === 'liability',
    ).length,
    transactionCount: archive.rows.journal_entries.length,
    subscriptionCount: archive.rows.subscriptions.length,
    tradeCount: archive.rows.investment_trades.length,
  };
}

export async function restoreLedger(preview: RestorePreview): Promise<void> {
  await withLedger((database) =>
    replaceLedgerFromBackup(database, preview.archive, (current) => {
      if (digest(current) !== preview.currentDigest) {
        throw new Error(
          'The ledger changed after preview. Open the backup again before restoring.',
        );
      }
    }),
  );
  const restored = await withLedger(readLedgerBackup);
  if (digest(restored) !== digest(preview.archive)) {
    throw new Error(
      'The ledger changed during the final check. Review current activity.',
    );
  }
}

export async function saveLedgerCSV(): Promise<boolean> {
  const snapshot = await loadManualLedger();
  return phaseZeroNative().saveLedgerExport(ledgerCSV(snapshot), true);
}
