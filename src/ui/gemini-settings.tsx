import { useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useRef, useState, type ReactElement } from 'react';
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
} from 'react-native';
import { listGeminiModels, type GeminiModel } from '../ai/gemini';
import { phaseZeroNative } from '../services/phase-zero/native';
import { Panel, usePalette } from './spendy';

type Configuration = Awaited<
  ReturnType<ReturnType<typeof phaseZeroNative>['geminiConfiguration']>
>;

export function GeminiSettings(): ReactElement {
  const color = usePalette();
  const dark = useColorScheme() === 'dark';
  const [configuration, setConfiguration] = useState<Configuration>();
  const [keyDraft, setKeyDraft] = useState('');
  const [revealKey, setRevealKey] = useState(false);
  const [models, setModels] = useState<GeminiModel[]>([]);
  const [busy, setBusy] = useState<'settings' | 'models'>();
  const [status, setStatus] = useState('');
  const operation = useRef<AbortController | null>(null);
  const configured = configuration?.configured === 'yes';
  const secondaryBg = dark ? '#2C2C2E' : '#F2F2F7';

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
        setRevealKey(false);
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
    setRevealKey(false);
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
              setRevealKey(false);
              setStatus('Gemini key removed.');
            });
          },
        },
      ],
    );
  }

  return (
    <View style={gemini.section}>
      <Text
        accessibilityRole="header"
        style={[gemini.sectionLabel, { color: color.muted }]}
      >
        Gemini AI Assistant
      </Text>
      <Panel style={gemini.card}>
        <View style={gemini.header}>
          <View style={gemini.headerLead}>
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={[gemini.iconWrap, { backgroundColor: color.ink + '0C' }]}
            >
              <SymbolView
                name="sparkles"
                size={15}
                weight="medium"
                tintColor={color.ink}
              />
            </View>
            <View style={gemini.headerText}>
              <Text style={[gemini.title, { color: color.ink }]}>
                API Key & Model
              </Text>
              <Text style={[gemini.caption, { color: color.muted }]}>
                {configuration?.model ? configuration.model : 'No model chosen'}
              </Text>
            </View>
          </View>
          <View
            style={[
              gemini.pill,
              {
                backgroundColor: configured
                  ? dark
                    ? '#1A332A'
                    : '#E8F6F0'
                  : secondaryBg,
              },
            ]}
          >
            <Text
              style={[
                gemini.pillText,
                { color: configured ? color.positive : color.muted },
              ]}
            >
              {configured ? 'Connected' : 'Not set'}
            </Text>
          </View>
        </View>

        <View style={[gemini.inputRow, { backgroundColor: secondaryBg }]}>
          <TextInput
            accessibilityLabel="Gemini API key"
            placeholder={configured ? 'Replace API key' : 'Enter API key'}
            placeholderTextColor={color.muted}
            secureTextEntry={!revealKey}
            value={keyDraft}
            onChangeText={setKeyDraft}
            maxLength={256}
            editable={!busy}
            autoCorrect={false}
            autoCapitalize="none"
            style={[gemini.input, { color: color.ink }]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealKey ? 'Hide API key' : 'Show API key'}
            onPress={() => setRevealKey((value) => !value)}
            style={({ pressed }) => [
              gemini.eyeButton,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <SymbolView
              name={revealKey ? 'eye.slash' : 'eye'}
              size={16}
              weight="medium"
              tintColor={color.muted}
            />
          </Pressable>
        </View>

        <View style={gemini.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !!busy || !keyDraft.trim() }}
            disabled={!!busy || !keyDraft.trim()}
            onPress={() => {
              void run('settings', saveKey);
            }}
            style={({ pressed }) => [
              gemini.button,
              {
                backgroundColor: color.ink,
                opacity: pressed || busy || !keyDraft.trim() ? 0.45 : 1,
              },
            ]}
          >
            <Text style={[gemini.buttonLabel, { color: color.panel }]}>
              Save key
            </Text>
          </Pressable>
          {configured && (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !!busy }}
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
              style={({ pressed }) => [
                gemini.button,
                {
                  backgroundColor: secondaryBg,
                  opacity: pressed || busy ? 0.6 : 1,
                },
              ]}
            >
              <Text style={[gemini.buttonLabel, { color: color.ink }]}>
                Load models
              </Text>
            </Pressable>
          )}
          {configured && (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !!busy }}
              disabled={!!busy}
              onPress={removeKey}
              style={({ pressed }) => [
                gemini.button,
                {
                  backgroundColor: dark ? '#3B1E22' : '#FDECEE',
                  opacity: pressed || busy ? 0.6 : 1,
                },
              ]}
            >
              <Text style={[gemini.buttonLabel, { color: color.spend }]}>
                Remove
              </Text>
            </Pressable>
          )}
        </View>

        {busy === 'models' && (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              operation.current?.abort();
              void phaseZeroNative()
                .cancelGeminiRequest()
                .catch(() => undefined);
              setStatus('Model request stopped.');
            }}
            style={({ pressed }) => [
              gemini.stopButton,
              {
                backgroundColor: secondaryBg,
                opacity: pressed ? 0.6 : 1,
              },
            ]}
          >
            <Text style={[gemini.buttonLabel, { color: color.ink }]}>
              Stop request
            </Text>
          </Pressable>
        )}

        {models.length > 0 && (
          <View style={[gemini.modelList, { borderTopColor: color.line }]}>
            {models.map(({ id, label }, index) => {
              const selected = id === configuration?.model;
              return (
                <Pressable
                  key={id}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected, disabled: !!busy }}
                  disabled={!!busy}
                  onPress={() => {
                    void run('settings', async (signal) => {
                      const module = phaseZeroNative();
                      await module.chooseGeminiModel(id);
                      const next = await module.geminiConfiguration();
                      if (!signal.aborted) {
                        setConfiguration(next);
                        setModels([]);
                        setStatus(`Model updated to ${id}.`);
                      }
                    });
                  }}
                  style={({ pressed }) => [
                    gemini.modelRow,
                    index > 0 && {
                      borderTopWidth: StyleSheet.hairlineWidth,
                      borderTopColor: color.line,
                    },
                    { opacity: pressed || busy ? 0.6 : 1 },
                  ]}
                >
                  <View style={gemini.headerText}>
                    <Text style={[gemini.title, { color: color.ink }]}>
                      {label}
                    </Text>
                    {label !== id && (
                      <Text style={[gemini.caption, { color: color.muted }]}>
                        {id}
                      </Text>
                    )}
                  </View>
                  {selected && (
                    <SymbolView
                      name="checkmark"
                      size={14}
                      weight="semibold"
                      tintColor={color.ink}
                    />
                  )}
                </Pressable>
              );
            })}
          </View>
        )}
      </Panel>
      <Text
        accessibilityLiveRegion="polite"
        style={[gemini.footer, { color: color.muted }]}
      >
        {status ||
          (busy
            ? 'Working…'
            : 'Stored in iPhone Keychain. Google may charge for requests under your account.')}
      </Text>
    </View>
  );
}

const gemini = StyleSheet.create({
  section: { gap: 8 },
  sectionLabel: { fontSize: 13, fontWeight: '600', paddingHorizontal: 4 },
  card: { borderRadius: 22, padding: 16, gap: 12 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerLead: { flex: 1, minWidth: 0, flexDirection: 'row', gap: 12 },
  headerText: { flex: 1, minWidth: 0, gap: 2 },
  iconWrap: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 15, fontWeight: '500' },
  caption: { fontSize: 13 },
  pill: { borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontSize: 12, fontWeight: '600' },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderCurve: 'continuous',
    minHeight: 44,
    paddingLeft: 13,
    paddingRight: 4,
  },
  input: { flex: 1, fontSize: 15, paddingVertical: 10 },
  eyeButton: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: {
    borderRadius: 20,
    borderCurve: 'continuous',
    minHeight: 38,
    paddingHorizontal: 14,
    paddingVertical: 9,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stopButton: {
    borderRadius: 20,
    borderCurve: 'continuous',
    minHeight: 38,
    paddingHorizontal: 14,
    alignSelf: 'flex-start',
    justifyContent: 'center',
  },
  buttonLabel: { fontSize: 13, fontWeight: '600' },
  modelList: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 4 },
  modelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
    minHeight: 44,
  },
  footer: { fontSize: 13, lineHeight: 18, paddingHorizontal: 4 },
});
