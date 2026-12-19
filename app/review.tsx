import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState, type ReactElement } from 'react';
import { syntheticCapture } from '../fixtures/synthetic-capture';
import { formatSatang } from '../src/domain/money';
import { phaseZeroNative } from '../src/services/phase-zero/native';
import { Action, Heading, Notice, Panel, Screen } from '../src/ui/spendy';

type Capture = {
  id: string;
  capturedAt: string;
  suppliedReceiptTime?: string;
  background: boolean;
  state: 'capture' | 'reviewed';
};
type Inbox = { items: Capture[]; unreadableCount: number };

function formatTime(value: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Bangkok',
  }).format(new Date(value));
}

export default function ReviewScreen(): ReactElement {
  const [inbox, setInbox] = useState<Inbox>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void phaseZeroNative()
        .captureInbox()
        .then(
          (value) => {
            if (!active) return;
            setInbox(JSON.parse(value) as Inbox);
            setMessage('');
          },
          () => {
            if (active) setMessage('Could not open the capture queue.');
          },
        );
      return () => {
        active = false;
      };
    }, []),
  );

  async function refresh(action?: Capture): Promise<void> {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setMessage('');
    try {
      const native = phaseZeroNative();
      const result = action
        ? await native.setCaptureDismissed(
            action.id,
            action.state === 'capture',
          )
        : await native.captureInbox();
      setInbox(JSON.parse(result) as Inbox);
      if (action)
        setMessage(
          action.state === 'capture'
            ? 'Capture dismissed.'
            : 'Capture restored to pending.',
        );
    } catch {
      setMessage('Could not update the capture queue. Refresh to try again.');
    } finally {
      setBusy(false);
      writing.current = false;
    }
  }

  return (
    <Screen>
      <Notice>
        Shortcut test captures appear here for review. They do not post
        transactions.
      </Notice>
      <Action
        label="Refresh captures"
        disabled={busy}
        onPress={() => void refresh()}
      />
      {message ? <Notice>{message}</Notice> : null}
      {inbox ? (
        <>
          {inbox.unreadableCount > 0 && (
            <Notice>
              {inbox.unreadableCount} capture files could not be checked. Their
              files are still in the queue.
            </Notice>
          )}
          {(['capture', 'reviewed'] as const).map((state) => {
            const entries = inbox.items.filter((item) => item.state === state);
            return (
              <Panel key={state}>
                <Heading>
                  {state === 'capture' ? 'Pending' : 'Dismissed'} (
                  {entries.length})
                </Heading>
                {!entries.length && (
                  <Notice>
                    {state === 'capture'
                      ? 'No pending captures.'
                      : 'No dismissed captures.'}
                  </Notice>
                )}
                {entries.map((entry) => (
                  <Panel key={entry.id}>
                    <Heading>
                      Synthetic debit ·{' '}
                      {formatSatang(syntheticCapture.amountMinor)}
                    </Heading>
                    <Notice>
                      {formatTime(entry.capturedAt)} · Bangkok ·{' '}
                      {entry.background ? 'Background' : 'Foreground'}
                    </Notice>
                    {entry.suppliedReceiptTime ? (
                      <Notice>
                        Notification time ·{' '}
                        {formatTime(entry.suppliedReceiptTime)}
                      </Notice>
                    ) : null}
                    <Action
                      label={
                        state === 'capture'
                          ? 'Dismiss capture'
                          : 'Restore to pending'
                      }
                      disabled={busy}
                      onPress={() => void refresh(entry)}
                    />
                  </Panel>
                ))}
              </Panel>
            );
          })}
        </>
      ) : message ? null : (
        <Notice>Opening capture queue…</Notice>
      )}
    </Screen>
  );
}
