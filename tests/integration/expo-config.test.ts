import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { syntheticCapture } from '../../fixtures/synthetic-capture.ts';

test('Expo resolves the iOS deployment target, SQLCipher plugin and inline Swift source', () => {
  const output = execFileSync(
    process.execPath,
    ['node_modules/expo/bin/cli', 'config', '--type', 'introspect', '--json'],
    {
      encoding: 'utf8',
      env: { ...process.env, CI: '1' },
    },
  );
  const config: {
    platforms: string[];
    ios: { deploymentTarget: string };
    plugins: (string | [string, { useSQLCipher?: boolean }])[];
    experiments: { inlineModules: { watchedDirectories: string[] } };
    _internal: {
      modResults: {
        ios: {
          podfileProperties: Record<string, string>;
          infoPlist: {
            NSFaceIDUsageDescription: string;
            NSAppTransportSecurity: { NSAllowsArbitraryLoads: boolean };
          };
        };
      };
    };
  } = JSON.parse(output);

  assert.deepEqual(config.platforms, ['ios']);
  assert.equal(config.ios.deploymentTarget, '27.0');
  assert.ok(
    config.plugins.some(
      (plugin) =>
        Array.isArray(plugin) &&
        plugin[0] === 'expo-sqlite' &&
        plugin[1].useSQLCipher,
    ),
  );
  assert.ok(
    config.experiments.inlineModules.watchedDirectories.includes(
      'modules/finance-intents',
    ),
  );
  const ios = config._internal.modResults.ios;
  assert.ok(ios.infoPlist.NSFaceIDUsageDescription.includes('Unlock Spendy'));
  assert.equal(ios.podfileProperties['ios.deploymentTarget'], '27.0');
  assert.equal(ios.podfileProperties['expo.sqlite.useSQLCipher'], 'true');
  assert.equal(
    ios.infoPlist.NSAppTransportSecurity.NSAllowsArbitraryLoads,
    false,
  );
  const nativeFixture: string = readFileSync(
    'modules/finance-intents/FinanceIntent.swift',
    'utf8',
  );
  for (const value of [
    syntheticCapture.source,
    syntheticCapture.title,
    syntheticCapture.body,
  ]) {
    assert.ok(
      nativeFixture.includes(`"${value}"`),
      'Swift and TypeScript must use the same synthetic fixture',
    );
  }
});
