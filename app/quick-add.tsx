import { useLocalSearchParams } from 'expo-router';
import type { ReactElement } from 'react';
import LedgerForm from '../src/ui/ledger-form';

export default function QuickAddScreen(): ReactElement {
  const { mode, accountId, entryId } = useLocalSearchParams<{
    mode?: string;
    accountId?: string;
    entryId?: string;
  }>();
  return (
    <LedgerForm
      compact
      initialMode={mode}
      initialAccountId={accountId}
      initialEntryId={entryId}
    />
  );
}
