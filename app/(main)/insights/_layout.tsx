import { Stack } from 'expo-router';
import type { ReactElement } from 'react';

export default function InsightsLayout(): ReactElement {
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: 'Insights' }} />
    </Stack>
  );
}
