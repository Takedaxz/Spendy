import { requireNativeModule } from 'expo';

export type AppLockState = Readonly<{
  revision: number;
  unlocked: 0 | 1;
  timeout: number;
  autoAuthenticate: 0 | 1;
}>;

export type GeminiChunkEvent = Readonly<{ raw: string }>;

export type AppAppearance = 'light' | 'dark';

type PhaseZeroModule = {
  getAppearancePreference(): AppAppearance | null;
  setAppearancePreference(appearance: AppAppearance): void;
  getAppLockState(): Promise<AppLockState>;
  authenticateApp(
    automatically: boolean,
  ): Promise<
    'success' | 'cancelled' | 'passcodeRequired' | 'unavailable' | 'skipped'
  >;
  revealAppContent(revision: number): Promise<void>;
  setAppLockTimeout(seconds: number): Promise<void>;
  lockApp(): Promise<void>;
  backupRandomness(): Promise<string>;
  pickLedgerBackup(): Promise<string | null>;
  preparedWorkbookImport(): Promise<{
    file: string;
    passphrase: string;
  } | null>;
  removePreparedWorkbookImport(): Promise<void>;
  saveLedgerExport(content: string, csv: boolean): Promise<boolean>;
  geminiConfiguration(): Promise<{ configured: 'yes' | 'no'; model: string }>;
  saveGeminiKey(key: string): Promise<void>;
  removeGeminiKey(): Promise<void>;
  chooseGeminiModel(model: string): Promise<void>;
  geminiModels(token: string): Promise<string>;
  askGemini(model: string, body: string): Promise<string>;
  askGeminiStream(model: string, body: string): Promise<string>;
  pickChatImages(limit: number): Promise<{ mimeType: string; data: string }[]>;
  cancelGeminiRequest(): Promise<void>;
  addListener(
    event: 'appLockChanged',
    listener: (state: AppLockState) => void,
  ): { remove(): void };
  addListener(
    event: 'geminiChunk',
    listener: (payload: GeminiChunkEvent) => void,
  ): { remove(): void };
  prepareQueue(): Promise<void>;
  inspectQueue(): Promise<string>;
  captureInbox(): Promise<string>;
  setCaptureDismissed(id: string, dismissed: boolean): Promise<string>;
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
