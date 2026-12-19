import {
  readTracking,
  writeInvestmentQuote,
  writeInvestmentTrade,
  writeSubscription,
} from '../db/tracking';
import { bangkokDate } from '../domain/reporting-date';
import type {
  InvestmentQuote,
  InvestmentTrade,
  Subscription,
} from '../domain/tracking';
import { newManualCommandID, withLedger } from './manual-ledger';

export type TrackingSnapshot = Awaited<ReturnType<typeof readTracking>>;

export function loadTracking(): Promise<TrackingSnapshot> {
  return withLedger(readTracking);
}

export async function saveSubscription(
  value: Omit<Subscription, 'id'> & { id?: string },
): Promise<TrackingSnapshot> {
  const id = value.id ?? (await newManualCommandID());
  await withLedger((db) => writeSubscription(db, { ...value, id }));
  return loadTracking();
}

export async function saveTrade(
  value: Omit<InvestmentTrade, 'sequence'>,
  edit?: { original: InvestmentTrade; receipt: string },
): Promise<TrackingSnapshot> {
  const instant = new Date();
  await withLedger((db) =>
    writeInvestmentTrade(
      db,
      value,
      bangkokDate(instant),
      edit ? { ...edit, now: instant.toISOString() } : undefined,
    ),
  );
  return loadTracking();
}

export async function saveQuote(
  value: InvestmentQuote,
): Promise<TrackingSnapshot> {
  await withLedger((db) =>
    writeInvestmentQuote(db, value, bangkokDate(new Date())),
  );
  return loadTracking();
}
