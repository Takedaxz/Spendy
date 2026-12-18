import { requireNativeModule } from 'expo';

export type AppLockState = Readonly<{
  revision: number;
  unlocked: 0 | 1;
  timeout: number;
}>;

type PhaseZeroModule = {
  getAppLockState(): Promise<AppLockState>;
  authenticateApp(): Promise<
    'success' | 'cancelled' | 'passcodeRequired' | 'unavailable'
  >;
  revealAppContent(revision: number): Promise<void>;
  setAppLockTimeout(seconds: number): Promise<void>;
  lockApp(): Promise<void>;
  addListener(
    event: 'appLockChanged',
    listener: (state: AppLockState) => void,
  ): { remove(): void };
  prepareQueue(): Promise<void>;
  inspectQueue(): Promise<string>;
  scheduleNotification(): Promise<void>;
  prepareDatabase(): Promise<{ directory: string; key: string }>;
  inspectDatabaseFile(): Promise<void>;
  prepareSampleLedger(): Promise<{ directory: string; key: string }>;
  prepareManualLedger(): Promise<{ directory: string; key: string }>;
  newLedgerCommandID(): Promise<string>;
};

export function phaseZeroNative(): PhaseZeroModule {
  return requireNativeModule<PhaseZeroModule>('SpendyPhaseZero');
}
