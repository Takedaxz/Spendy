import { Redirect } from 'expo-router';
import { useIsFocused } from 'expo-router/react-navigation';
import type { ReactElement } from 'react';

export default function QuickEntryTab(): ReactElement | null {
  return useIsFocused() ? <Redirect href="/quick-add" /> : null;
}
