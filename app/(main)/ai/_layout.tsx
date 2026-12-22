import { Stack } from 'expo-router';
import type { ReactElement } from 'react';

export default function AILayout(): ReactElement {
  return (
    <Stack>
      <Stack.Screen
        name="index"
        options={{
          title: 'AI',
          headerTransparent: false,
          headerShadowVisible: false,
        }}
      />
    </Stack>
  );
}
