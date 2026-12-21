import { Stack } from 'expo-router';
import type { ReactElement } from 'react';

export default function AccountsLayout(): ReactElement {
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: 'Accounts' }} />
    </Stack>
  );
}
