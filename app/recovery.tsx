import { useRef, useState, type ReactElement } from 'react';
import { Alert, TextInput, View } from 'react-native';
import { validBackupPassword } from '../src/services/backup-format';
import {
  pickLedgerBackup,
  previewLedgerRestore,
  restoreLedger,
  saveLedgerBackup,
  saveLedgerCSV,
  type RestorePreview,
} from '../src/services/ledger-recovery';
import {
  Action,
  Heading,
  Notice,
  Panel,
  Screen,
  styles,
  usePalette,
} from '../src/ui/spendy';

type Mode = 'create' | 'restore';

export default function RecoveryScreen(): ReactElement {
  const [mode, setMode] = useState<Mode>();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [file, setFile] = useState<string>();
  const [preview, setPreview] = useState<RestorePreview>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const operating = useRef(false);
  const color = usePalette();

  function clear(next?: Mode): void {
    setMode(next);
    setPassword('');
    setConfirmation('');
    setFile(undefined);
    setPreview(undefined);
    setStatus('');
  }

  async function run(operation: () => Promise<void>): Promise<void> {
    if (operating.current) return;
    operating.current = true;
    setBusy(true);
    setStatus('');
    try {
      await operation();
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : 'Could not complete this operation.',
      );
    } finally {
      operating.current = false;
      setBusy(false);
    }
  }

  function confirmRestore(backup: RestorePreview): void {
    Alert.alert(
      'Replace this ledger?',
      'The backup will replace the accounts, transactions, subscriptions, and investment records on this device. Save a current backup first if you want to keep them.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Replace ledger',
          style: 'destructive',
          onPress: () => {
            void run(async () => {
              await restoreLedger(backup);
              clear();
              setStatus('Ledger restored and checked.');
            });
          },
        },
      ],
    );
  }

  function confirmCSV(): void {
    Alert.alert(
      'Export readable CSV?',
      'Anyone with this file can read the amounts and notes. Each row is one posting. Transfers and split expenses can span multiple rows.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Export CSV',
          onPress: () => {
            void run(async () => {
              if (await saveLedgerCSV()) setStatus('CSV saved in Files.');
            });
          },
        },
      ],
    );
  }

  const passwordStyle = {
    backgroundColor: color.canvas,
    color: color.ink,
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 17,
  };

  return (
    <Screen>
      <Panel>
        <Heading>Manual ledger backup</Heading>
        <Notice>
          Includes accounts, transactions, subscriptions, trades, and prices.
          Keep the passphrase somewhere safe. You will need it to restore.
        </Notice>
        <Notice>
          Pending captures and app settings are stored separately.
        </Notice>
        <View style={styles.actions}>
          <Action
            label="Create backup"
            onPress={() => clear('create')}
            primary={mode === 'create'}
            disabled={busy}
          />
          <Action
            label="Restore backup"
            onPress={() => clear('restore')}
            primary={mode === 'restore'}
            disabled={busy}
          />
        </View>
      </Panel>
      {mode && (
        <Panel>
          <Heading>
            {mode === 'create' ? 'Protect your backup' : 'Open a backup'}
          </Heading>
          {mode === 'restore' && !preview && (
            <Action
              label={
                file ? 'Choose another backup' : 'Choose backup from Files'
              }
              disabled={busy}
              onPress={() => {
                void run(async () => {
                  const selected = await pickLedgerBackup();
                  if (selected === null) return;
                  setPassword('');
                  setFile(selected);
                });
              }}
            />
          )}
          {(mode === 'create' || (file && !preview)) && (
            <>
              <TextInput
                accessibilityLabel="Backup passphrase"
                placeholder="Backup passphrase"
                placeholderTextColor={color.muted}
                value={password}
                onChangeText={setPassword}
                editable={!busy}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                style={passwordStyle}
              />
              {mode === 'create' && (
                <>
                  <Notice>
                    Use at least 12 characters. Files may offer locations that
                    sync to the cloud.
                  </Notice>
                  <TextInput
                    accessibilityLabel="Confirm passphrase"
                    placeholder="Confirm passphrase"
                    placeholderTextColor={color.muted}
                    value={confirmation}
                    onChangeText={setConfirmation}
                    editable={!busy}
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={passwordStyle}
                  />
                  <Action
                    label="Save encrypted backup"
                    primary
                    disabled={
                      busy ||
                      !validBackupPassword(password) ||
                      password !== confirmation
                    }
                    onPress={() =>
                      void run(async () => {
                        if (await saveLedgerBackup(password)) {
                          clear();
                          setStatus('Encrypted backup saved in Files.');
                        }
                      })
                    }
                  />
                </>
              )}
              {mode === 'restore' && file && (
                <Action
                  label="Check backup"
                  primary
                  disabled={busy || !password}
                  onPress={() => {
                    void run(async () => {
                      setPreview(await previewLedgerRestore(file, password));
                      setPassword('');
                      setFile(undefined);
                    });
                  }}
                />
              )}
            </>
          )}
          {preview && (
            <>
              <Notice>
                {preview.accountCount} accounts and {preview.transactionCount}{' '}
                journal records, including corrections.
              </Notice>
              <Notice>
                {preview.subscriptionCount} subscriptions and{' '}
                {preview.tradeCount} investment trades.
              </Notice>
              <Action
                label="Review replacement"
                primary
                disabled={busy}
                onPress={() => confirmRestore(preview)}
              />
            </>
          )}
          <Action label="Cancel" disabled={busy} onPress={() => clear()} />
        </Panel>
      )}
      <Panel>
        <Heading>CSV export</Heading>
        <Notice>
          For spreadsheets. Includes a row for each posting, with signed amounts
          in satang.
        </Notice>
        <Action label="Export CSV" disabled={busy} onPress={confirmCSV} />
      </Panel>
      {busy || status ? <Notice>{busy ? 'Working…' : status}</Notice> : null}
    </Screen>
  );
}
