import { Stack } from 'expo-router';
import {
  DarkTheme,
  DefaultTheme,
  ThemeProvider,
} from 'expo-router/react-navigation';
import type { ReactElement } from 'react';
import { useColorScheme } from 'react-native';
import {
  AppLockProvider,
  useAppLock,
  useRevealAppContent,
} from '../src/ui/app-lock';

export default function Layout(): ReactElement {
  return (
    <AppLockProvider>
      <ProtectedLayout />
    </AppLockProvider>
  );
}

function ProtectedLayout(): ReactElement {
  const dark = useColorScheme() === 'dark';
  const { state } = useAppLock();
  const unlocked = state?.unlocked === 1;
  useRevealAppContent(unlocked ? state.revision : undefined);
  return (
    <ThemeProvider value={dark ? DarkTheme : DefaultTheme}>
      <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
        <Stack.Protected guard={!unlocked}>
          <Stack.Screen
            name="unlock"
            options={{ headerShown: false, animation: 'none' }}
          />
        </Stack.Protected>
        <Stack.Protected guard={unlocked}>
          <Stack.Screen name="(main)" options={{ headerShown: false }} />
          <Stack.Screen
            name="quick-add"
            options={{
              title: 'Quick Add',
              presentation: 'modal',
              gestureEnabled: false,
            }}
          />
          <Stack.Screen name="activity" options={{ title: 'Activity' }} />
          <Stack.Screen name="account/[id]" options={{ title: 'Account' }} />
          <Stack.Screen
            name="transaction/[id]"
            options={{ title: 'Transaction' }}
          />
          <Stack.Screen name="settings" options={{ title: 'Settings' }} />
          <Stack.Screen
            name="recovery"
            options={{ title: 'Backup and export' }}
          />
          <Stack.Screen name="review" options={{ title: 'Review inbox' }} />
          <Stack.Screen
            name="workbook-import"
            options={{ title: 'Workbook import' }}
          />
          <Stack.Screen name="planning" options={{ title: 'Planning' }} />
          <Stack.Screen
            name="planning-editor"
            options={{
              presentation: 'formSheet',
              sheetAllowedDetents: [1],
              sheetGrabberVisible: false,
              gestureEnabled: false,
            }}
          />
          <Stack.Screen name="checks" options={{ title: 'Developer checks' }} />
          <Stack.Screen
            name="financial-core"
            options={{ title: 'Sample ledger' }}
          />
          <Stack.Screen name="ledger" options={{ title: 'Ledger tools' }} />
        </Stack.Protected>
      </Stack>
    </ThemeProvider>
  );
}
