import { requireNativeModule } from 'expo';

type PhaseZeroModule = {
  prepareQueue(): Promise<void>;
  inspectQueue(): Promise<string>;
  scheduleNotification(): Promise<void>;
  prepareDatabase(): Promise<{ directory: string; key: string }>;
  inspectDatabaseFile(): Promise<void>;
};

export function phaseZeroNative(): PhaseZeroModule {
  return requireNativeModule<PhaseZeroModule>('SpendyPhaseZero');
}
