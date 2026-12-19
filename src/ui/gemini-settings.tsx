import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState, type ReactElement } from 'react';
import { Alert, Text, TextInput, View } from 'react-native';
import { listGeminiModels, type GeminiModel } from '../ai/gemini';
import { phaseZeroNative } from '../services/phase-zero/native';
import { Action, Heading, Notice, Panel, styles, usePalette } from './spendy';

type Configuration = Awaited<
  ReturnType<ReturnType<typeof phaseZeroNative>['geminiConfiguration']>
>;

export function GeminiSettings(): ReactElement {
  const color = usePalette();
  const [configuration, setConfiguration] = useState<Configuration>();
  const [keyDraft, setKeyDraft] = useState('');
  const [models, setModels] = useState<GeminiModel[]>([]);
  const [busy, setBusy] = useState<'settings' | 'models'>();
  const [status, setStatus] = useState('');
  const operation = useRef<AbortController | null>(null);
  const configured = configuration?.configured === 'yes';

  useFocusEffect(
    useCallback(() => {
      let focused = true;
      const module = phaseZeroNative();
      void module.geminiConfiguration().then(
        (value) => {
          if (focused) setConfiguration(value);
        },
        () => {
          if (focused)
            setStatus(
              'Could not open Gemini settings. Try reopening Settings.',
            );
        },
      );
      return () => {
        focused = false;
        operation.current?.abort();
        if (operation.current)
          void module.cancelGeminiRequest().catch(() => undefined);
        setKeyDraft('');
      };
    }, []),
  );

  async function run(
    kind: NonNullable<typeof busy>,
    work: (signal: AbortSignal) => Promise<void>,
  ): Promise<void> {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setStatus('');
    setBusy(kind);
    try {
      await work(controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) {
        setStatus(
          error instanceof Error
            ? error.message
            : 'Gemini could not complete the request.',
        );
      }
    } finally {
      operation.current = null;
      setBusy(undefined);
    }
  }

  async function saveKey(signal: AbortSignal): Promise<void> {
    const module = phaseZeroNative();
    await module.saveGeminiKey(keyDraft);
    const next = await module.geminiConfiguration();
    if (signal.aborted) return;
    setKeyDraft('');
    setModels([]);
    setConfiguration(next);
    setStatus('Gemini key saved. Load models to check the connection.');
  }

  function removeKey(): void {
    Alert.alert(
      'Remove the Gemini key?',
      'You can add a key again from this screen.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove key',
          style: 'destructive',
          onPress: () => {
            void run('settings', async (signal) => {
              const module = phaseZeroNative();
              await module.removeGeminiKey();
              const next = await module.geminiConfiguration();
              if (signal.aborted) return;
              setModels([]);
              setConfiguration(next);
              setKeyDraft('');
              setStatus('Gemini key removed.');
            });
          },
        },
      ],
    );
  }

  const inputStyle = {
    backgroundColor: color.canvas,
    color: color.ink,
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 17,
  } as const;
  return (
    <View style={styles.section}>
      <Heading>Gemini</Heading>
      <Panel>
        {configuration?.model ? (
          <Notice>Model · {configuration.model}</Notice>
        ) : null}
        <Notice>
          Your own Gemini API key is stored in iPhone Keychain. Google may
          charge for requests under your account.
        </Notice>
        <TextInput
          accessibilityLabel="Gemini API key"
          placeholder={configured ? 'Replace API key' : 'Enter API key'}
          placeholderTextColor={color.muted}
          secureTextEntry
          value={keyDraft}
          onChangeText={setKeyDraft}
          maxLength={256}
          editable={!busy}
          autoCorrect={false}
          autoCapitalize="none"
          style={inputStyle}
        />
        <View style={styles.actions}>
          <Action
            label="Save key"
            primary
            disabled={!!busy || !keyDraft.trim()}
            onPress={() => {
              void run('settings', saveKey);
            }}
          />
          {configured && (
            <Action label="Remove key" disabled={!!busy} onPress={removeKey} />
          )}
          {configured && (
            <Action
              label="Load models"
              disabled={!!busy}
              onPress={() => {
                void run('models', async (signal) => {
                  const module = phaseZeroNative();
                  const catalog = await listGeminiModels((token) => {
                    if (signal.aborted) throw new Error('Request stopped.');
                    return module.geminiModels(token);
                  });
                  if (signal.aborted) return;
                  setModels(catalog);
                  setStatus(
                    catalog.length
                      ? 'Connection checked. Choose a model below.'
                      : 'This key returned no compatible Gemini models.',
                  );
                });
              }}
            />
          )}
        </View>
        {models.map(({ id, label }) => (
          <Action
            key={id}
            label={label === id ? id : `${label} · ${id}`}
            primary={id === configuration?.model}
            disabled={!!busy}
            onPress={() => {
              void run('settings', async (signal) => {
                const module = phaseZeroNative();
                await module.chooseGeminiModel(id);
                const next = await module.geminiConfiguration();
                if (!signal.aborted) {
                  setConfiguration(next);
                  setModels([]);
                }
              });
            }}
          />
        ))}
        {busy === 'models' && (
          <Action
            label="Stop request"
            onPress={() => {
              operation.current?.abort();
              void phaseZeroNative()
                .cancelGeminiRequest()
                .catch(() => undefined);
              setStatus('Model request stopped.');
            }}
          />
        )}
        {(busy || status) && (
          <Text accessibilityLiveRegion="polite" style={{ color: color.muted }}>
            {status || 'Working…'}
          </Text>
        )}
      </Panel>
    </View>
  );
}
