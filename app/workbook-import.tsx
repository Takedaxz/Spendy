import { useRef, useState, type ReactElement } from 'react';
import { Alert } from 'react-native';
import {
  applyWorkbookPreview,
  prepareWorkbookPreview,
  type WorkbookPreview,
} from '../src/services/workbook-import';
import { Action, Heading, Notice, Panel, Screen } from '../src/ui/spendy';

export default function WorkbookImportScreen(): ReactElement {
  const [preview, setPreview] = useState<WorkbookPreview>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const running = useRef(false);

  async function run(task: () => Promise<void>): Promise<void> {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setStatus('');
    try {
      await task();
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : 'Could not complete the import.',
      );
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  function confirm(data: WorkbookPreview): void {
    Alert.alert(
      'Import workbook records?',
      'Spendy will add the records shown in this preview and keep existing transactions.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Import records',
          onPress: () =>
            void run(async () => {
              await applyWorkbookPreview(data);
              setPreview(undefined);
              setStatus('Workbook records imported and checked.');
            }),
        },
      ],
    );
  }

  return (
    <Screen>
      <Panel>
        <Heading>Import your prepared workbook</Heading>
        <Notice>
          Review what will be added and which accounts and transactions match
          your ledger.
        </Notice>
        <Action
          label="Preview workbook"
          primary
          disabled={busy}
          onPress={() => {
            setPreview(undefined);
            void run(async () => setPreview(await prepareWorkbookPreview()));
          }}
        />
      </Panel>
      {preview && (
        <Panel>
          <Heading>Import preview</Heading>
          <Notice>
            {preview.accounts} new accounts · {preview.linkedAccounts} linked
            accounts · {preview.categories} categories
          </Notice>
          <Notice>
            {preview.transactions} new transactions · {preview.matched} matching
            transactions kept
          </Notice>
          <Notice>
            {preview.subscriptions} subscriptions · {preview.holdings}{' '}
            investment snapshots · {preview.trades} trades
          </Notice>
          <Notice>{preview.merchantRules} saved merchant rules</Notice>
          {preview.matched > 0 && (
            <Notice>
              Matched transactions use account, date, type, and amount. Existing
              records keep their current details.
            </Notice>
          )}
          <Action
            label="Import these records"
            primary
            disabled={busy}
            onPress={() => confirm(preview)}
          />
        </Panel>
      )}
      {busy || status ? (
        <Notice>{busy ? 'Checking workbook…' : status}</Notice>
      ) : null}
    </Screen>
  );
}
