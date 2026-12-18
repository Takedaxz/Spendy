import { useLocalSearchParams } from 'expo-router';
import { useRef, useState, type ReactElement } from 'react';
import { Alert, Text, View } from 'react-native';
import {
  reversedEntries,
  transactionLabels,
} from '../../src/services/ledger-views';
import {
  newManualCommandID,
  submitManualCommand,
} from '../../src/services/manual-ledger';
import {
  Action,
  Heading,
  LedgerStatus,
  Money,
  Notice,
  Panel,
  Row,
  Screen,
  styles,
} from '../../src/ui/spendy';
import { useLedger } from '../../src/ui/use-ledger';

export default function TransactionScreen(): ReactElement {
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useLedger();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const writing = useRef(false);
  const pending = useRef<{
    kind: 'undo' | 'undoEdit';
    commandId: string;
  } | null>(null);
  const snapshot = state.error ? undefined : state.snapshot;
  const entry = snapshot?.entries.find((item) => item.id === id);
  const reversed = snapshot ? reversedEntries(snapshot.entries).has(id) : false;
  const names = new Map(
    snapshot?.accounts.map((account) => [account.id, account.name]),
  );
  const editable =
    entry &&
    ['income', 'expense', 'transfer', 'cardPayment'].includes(entry.kind) &&
    !entry.postings.some(({ accountId }) =>
      snapshot?.accounts.some(
        (account) => account.id === accountId && account.archived_at,
      ),
    );
  const canUndo =
    entry && !reversed && !['opening', 'reversal'].includes(entry.kind);
  const related =
    snapshot?.entries.filter(
      (item) =>
        item.id === entry?.replaces_id ||
        item.id === entry?.reversal_of ||
        item.id === entry?.refund_of ||
        item.replaces_id === id ||
        item.reversal_of === id ||
        item.refund_of === id,
    ) ?? [];

  async function undo(kind: 'undo' | 'undoEdit'): Promise<void> {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setMessage('');
    try {
      if (pending.current?.kind !== kind)
        pending.current = { kind, commandId: await newManualCommandID() };
      state.update(
        await submitManualCommand(pending.current.commandId, {
          kind,
          journalId: id,
        }),
      );
      pending.current = null;
      setMessage(
        kind === 'undoEdit'
          ? 'Previous version restored.'
          : 'Transaction undone.',
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Could not update the transaction.',
      );
    } finally {
      setBusy(false);
      writing.current = false;
    }
  }

  function confirm(kind: 'undo' | 'undoEdit'): void {
    const editing = kind === 'undoEdit';
    Alert.alert(
      editing ? 'Undo this edit?' : 'Undo this transaction?',
      editing
        ? 'Spendy will restore the previous version and keep the history.'
        : 'Spendy will post a reversal and keep the history.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: editing ? 'Restore previous version' : 'Undo',
          onPress: () => {
            void undo(kind);
          },
        },
      ],
    );
  }

  return (
    <Screen>
      <LedgerStatus state={state} />
      {snapshot && !entry && (
        <Panel>
          <Notice>This transaction is unavailable.</Notice>
          <Action label="View activity" href="/activity" />
        </Panel>
      )}
      {entry && (
        <>
          <Panel>
            <Heading>{entry.merchant || transactionLabels[entry.kind]}</Heading>
            <Money minor={entry.amount_minor} large />
            <Notice>
              {transactionLabels[entry.kind]} · {entry.local_date}
              {reversed ? ' · Reversed' : entry.replaces_id ? ' · Edited' : ''}
            </Notice>
            {entry.note ? <Notice>{entry.note}</Notice> : null}
          </Panel>
          {canUndo && (
            <View style={styles.actions}>
              {editable && (
                <Action
                  label="Edit transaction"
                  href={{ pathname: '/quick-add', params: { entryId: id } }}
                  primary
                  disabled={busy}
                />
              )}
              {entry.replaces_id && (
                <Action
                  label="Undo edit"
                  onPress={() => confirm('undoEdit')}
                  disabled={busy}
                />
              )}
              <Action
                label="Undo transaction"
                onPress={() => confirm('undo')}
                disabled={busy}
              />
            </View>
          )}
          {busy || message ? (
            <Text accessibilityLiveRegion="polite">
              <Notice>{busy ? 'Updating transaction…' : message}</Notice>
            </Text>
          ) : null}
          <View style={styles.section}>
            <Heading>Accounts and categories</Heading>
            <Panel style={{ gap: 0 }}>
              {entry.postings
                .filter(({ accountId }) => names.has(accountId))
                .map(({ accountId, signedMinor }, index) => (
                  <Row
                    key={accountId}
                    title={names.get(accountId) ?? accountId}
                    minor={signedMinor}
                    separated={index > 0}
                  />
                ))}
            </Panel>
          </View>
          {related.length > 0 && (
            <View style={styles.section}>
              <Heading>Related entries</Heading>
              <Panel style={{ gap: 0 }}>
                {related.map((item, index) => (
                  <Row
                    key={item.id}
                    title={transactionLabels[item.kind]}
                    subtitle={item.local_date}
                    minor={item.amount_minor}
                    separated={index > 0}
                    href={{
                      pathname: '/transaction/[id]',
                      params: { id: item.id },
                    }}
                  />
                ))}
              </Panel>
            </View>
          )}
        </>
      )}
    </Screen>
  );
}
