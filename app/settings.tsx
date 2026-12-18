import type { ReactElement } from 'react';
import { View } from 'react-native';
import { Heading, Notice, Panel, Row, Screen, styles } from '../src/ui/spendy';
import { PrivacySettings } from '../src/ui/privacy-settings';

export default function SettingsScreen(): ReactElement {
  return (
    <Screen>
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
        </Panel>
      </View>
      <View style={styles.section}>
        <Heading>Testing</Heading>
        <Panel style={{ gap: 0 }}>
          <Row title="Developer checks" href="/checks" />
          <Row title="Sample ledger" href="/financial-core" separated />
        </Panel>
        <Notice>Use test data until backup and restore are available.</Notice>
      </View>
    </Screen>
  );
}
