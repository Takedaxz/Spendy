import { gcm } from '@noble/ciphers/aes.js';
import { scryptAsync } from '@noble/hashes/scrypt.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { parseLedgerBackup, type LedgerBackup } from '../db/ledger-backup.ts';

export const maximumBackupBytes = 8 * 1024 * 1024;
const type = 'SpendyLedgerBackup';
const version = 1;
const saltLength = 32;
const nonceLength = 12;
const encoder = new TextEncoder();

export function validBackupPassword(password: string): boolean {
  return (
    password.trim().length >= 12 && encoder.encode(password).length <= 1024
  );
}

function header(salt: string, nonce: string): Uint8Array {
  return encoder.encode(JSON.stringify([type, version, salt, nonce]));
}

function derive(password: string, salt: Uint8Array): Promise<Uint8Array> {
  return scryptAsync(encoder.encode(password), salt, {
    N: 32_768,
    r: 8,
    p: 3,
    dkLen: 32,
  });
}

export async function sealLedgerBackup(
  archive: LedgerBackup,
  password: string,
  randomBytes: Uint8Array,
): Promise<string> {
  if (!validBackupPassword(password))
    throw new Error('Use a backup passphrase of at least 12 characters.');
  if (randomBytes.length !== saltLength + nonceLength)
    throw new Error('Could not generate backup randomness.');
  const payload = encoder.encode(JSON.stringify(archive));
  if (payload.length > (maximumBackupBytes - 512) / 2)
    throw new Error('The ledger is too large for this backup format.');
  const salt = randomBytes.subarray(0, saltLength);
  const nonce = randomBytes.subarray(saltLength);
  const saltHex = bytesToHex(salt);
  const nonceHex = bytesToHex(nonce);
  const key = await derive(password, salt);
  try {
    const cipher = gcm(key, nonce, header(saltHex, nonceHex));
    return JSON.stringify({
      type,
      version,
      salt: saltHex,
      nonce: nonceHex,
      data: bytesToHex(cipher.encrypt(payload)),
    });
  } finally {
    key.fill(0);
    payload.fill(0);
  }
}

export async function openLedgerBackup(
  file: string,
  password: string,
): Promise<LedgerBackup> {
  if (!password || encoder.encode(password).length > 1024)
    throw new Error('Enter the backup passphrase.');
  if (file.length > maximumBackupBytes)
    throw new Error('The backup file exceeds the supported size.');
  let envelope: unknown;
  try {
    envelope = JSON.parse(file);
  } catch {
    throw new Error('This file is not a Spendy ledger backup.');
  }
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) {
    throw new Error('This file is not a Spendy ledger backup.');
  }
  const {
    type: fileType,
    version: fileVersion,
    salt,
    nonce,
    data,
  } = envelope as Record<string, unknown>;
  if (fileType !== type || fileVersion !== version)
    throw new Error('This backup format or version is unsupported.');
  if (
    typeof salt !== 'string' ||
    !/^[a-f0-9]{64}$/.test(salt) ||
    typeof nonce !== 'string' ||
    !/^[a-f0-9]{24}$/.test(nonce) ||
    typeof data !== 'string' ||
    data.length < 32 ||
    data.length % 2 !== 0 ||
    !/^[a-f0-9]+$/.test(data)
  )
    throw new Error('The backup file is damaged.');
  const key = await derive(password, hexToBytes(salt));
  let plaintext: Uint8Array;
  try {
    plaintext = gcm(key, hexToBytes(nonce), header(salt, nonce)).decrypt(
      hexToBytes(data),
    );
  } catch {
    throw new Error(
      'The passphrase is incorrect or the backup file is damaged.',
    );
  } finally {
    key.fill(0);
  }
  try {
    return parseLedgerBackup(
      JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(plaintext),
      ) as unknown,
    );
  } finally {
    plaintext.fill(0);
  }
}
