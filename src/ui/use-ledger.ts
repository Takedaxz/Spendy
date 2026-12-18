import { useIsFocused } from 'expo-router/react-navigation';
import { useEffect, useState } from 'react';
import type { LedgerSnapshot } from '../db/manual-ledger';
import { loadManualLedger } from '../services/manual-ledger';

export function useLedger(): {
  snapshot: LedgerSnapshot | undefined;
  error: boolean;
  refresh: () => void;
  update: (value: LedgerSnapshot) => void;
} {
  const focused = useIsFocused();
  const [snapshot, setSnapshot] = useState<LedgerSnapshot>();
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!focused) return;
    let active = true;
    void loadManualLedger().then(
      (value) => {
        if (!active) return;
        setSnapshot(value);
        setError(false);
      },
      () => {
        if (active) setError(true);
      },
    );
    return () => {
      active = false;
    };
  }, [focused, revision]);

  return {
    snapshot,
    error,
    refresh: () => {
      setError(false);
      setRevision((value) => value + 1);
    },
    update: setSnapshot,
  };
}
