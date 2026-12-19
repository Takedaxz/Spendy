import { useLocalSearchParams } from 'expo-router';
import type { ReactElement } from 'react';
import { View } from 'react-native';
import { Heading, Notice, Panel, Row, Screen, styles } from '../src/ui/spendy';
import { PrivacySettings } from '../src/ui/privacy-settings';
import { GeminiSettings } from '../src/ui/gemini-settings';

export default function SettingsScreen(): ReactElement {
  const { section } = useLocalSearchParams<{ section?: string }>();
  return (
    <Screen>
      {section === 'gemini' && <GeminiSettings />}
      <PrivacySettings />
      <View style={styles.section}>
        <Heading>Ledger</Heading>
        <Panel style={{ gap: 0 }}>
          <Row
            title="Create a category"
            href={{ pathname: '/quick-add', params: { mode: 'category' } }}
          />
          <Row
            title="Manage accounts and categories"
            href={{ pathname: '/quick-add', params: { mode: 'manage' } }}
            separated
          />
          <Row title="Backup and export" href="/recovery" separated />
          <Row title="Workbook import" href="/workbook-import" separated />
        </Panel>
      </View>
      {section !== 'gemini' && <GeminiSettings />}
      <View style={styles.section}>
        <Heading>Testing</Heading>
        <Panel style={{ gap: 0 }}>
          <Row title="Developer checks" href="/checks" />
          <Row title="Sample ledger" href="/financial-core" separated />
        </Panel>
        <Notice>
          Use test data until backup and restore are verified on your iPhone.
        </Notice>
      </View>
    </Screen>
  );
}
