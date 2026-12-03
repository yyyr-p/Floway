import { expect, test } from 'vitest';

import type { UpstreamRecord } from '../../../src/api/types';
import { canFetchModelCatalog, createBody, effectiveFlagDefaults, manualModelsSupported, parseUpstreamTimeoutInput, previewRecord, updateBody, valuesFromRecord } from '../../../src/components/upstream-editor/data';
import { upstreamRecord } from '../../api/upstream-fixture';

type CustomRecord = Extract<UpstreamRecord, { kind: 'custom' }>;

const record = upstreamRecord('up_custom', {
  kind: 'custom',
  config: {
    baseUrl: 'https://api.example.com',
    apiKey: '',
    endpoints: { openaiResponses: {} },
    ingressHeadersRules: [
      { key: 'x-pass', value: null },
      { key: 'x-empty', value: '' },
      { key: 'x-route', value: 'fast' },
    ],
    modelsFetch: { enabled: false, authStyle: 'bearer' },
  },
  manual_models: [],
  state: null,
}) as CustomRecord;

test('Custom editor values add one blank ingress row and never serialize it', () => {
  const values = valuesFromRecord(record);
  const config = values.config as CustomRecord['config'];
  expect(config.ingressHeadersRules).toEqual([
    { key: 'x-pass', value: null },
    { key: 'x-empty', value: '' },
    { key: 'x-route', value: 'fast' },
    { key: '', value: null },
  ]);

  config.ingressHeadersRules[0]!.key = ' X-PASS ';
  const expected = [
    { key: 'x-pass', value: null },
    { key: 'x-empty', value: '' },
    { key: 'x-route', value: 'fast' },
  ];
  expect((createBody(record, values).config as CustomRecord['config']).ingressHeadersRules).toEqual(expected);
  expect((updateBody(record, values, 'full').config as CustomRecord['config']).ingressHeadersRules).toEqual(expected);
  expect(updateBody(record, values, 'models')).toEqual({
    disabled_public_model_ids: values.disabledPublicModelIds,
    manual_models: values.manualModels,
  });
  expect((previewRecord(record, values).config as CustomRecord['config']).ingressHeadersRules).toEqual(expected);
});

test('Kimi Code only allows catalog fetch once persisted and preserves connection settings on save', () => {
  const record = upstreamRecord('', { kind: 'kimi-code', config: { region: 'china', apiKey: '' }, state: null });
  const values = valuesFromRecord(record);
  expect(canFetchModelCatalog(record, values.config)).toBe(false);
  values.config = { region: 'overseas', apiKey: ' sk-kimi-fake-test-key ' };
  expect(canFetchModelCatalog(record, values.config)).toBe(false);
  expect(manualModelsSupported(record)).toBe(false);
  const expected = { region: 'overseas', apiKey: 'sk-kimi-fake-test-key' };
  expect(createBody(record, values).config).toEqual(expected);
  expect(previewRecord(record, values).config).toEqual(expected);
  expect(updateBody(record, values, 'full').config).toEqual(expected);
  expect(canFetchModelCatalog({ ...record, id: 'up_kimi' }, { region: 'china', apiKeySet: true })).toBe(true);
});

test('Custom clientProfile serializes on create/update and layers profile flag defaults', () => {
  const draft = { ...record, id: '' };
  const draftValues = valuesFromRecord(draft);
  expect('clientProfile' in draftValues.config).toBe(true);
  expect((createBody(draft, draftValues).config as CustomRecord['config']).clientProfile).toBeUndefined();

  (draftValues.config as CustomRecord['config']).clientProfile = 'claude-code';
  expect((createBody(draft, draftValues).config as CustomRecord['config']).clientProfile).toBe('claude-code');
  const defaults = effectiveFlagDefaults(draft, draftValues.config);
  expect(defaults['strip-billing-attribution']).toBe(false);
  expect(defaults['rewrite-disallowed-mid-conv-system-to-user']).toBe(true);

  const persistedValues = valuesFromRecord({
    ...record,
    config: { ...record.config, clientProfile: 'claude-code' },
  });
  delete (persistedValues.config as CustomRecord['config']).clientProfile;
  expect((updateBody(record, persistedValues, 'full').config as Record<string, unknown>).clientProfile).toBeNull();
});

test('Upstream editor parses and serializes timeout_seconds', () => {
  expect(parseUpstreamTimeoutInput('')).toEqual({ value: null });
  expect(parseUpstreamTimeoutInput('  ')).toEqual({ value: null });
  expect(parseUpstreamTimeoutInput('90')).toEqual({ value: 90 });
  expect(parseUpstreamTimeoutInput('0')).toEqual({ error: 'positive' });
  expect(parseUpstreamTimeoutInput('-5')).toEqual({ error: 'positive' });
  expect(parseUpstreamTimeoutInput('1.5')).toEqual({ error: 'positive' });
  expect(parseUpstreamTimeoutInput('3601')).toEqual({ error: 'maximum' });

  const withTimeout = { ...record, timeout_seconds: 120 };
  const values = valuesFromRecord(withTimeout);
  expect(values.timeoutSeconds).toBe('120');
  expect(createBody(withTimeout, values).timeout_seconds).toBe(120);
  expect(updateBody(withTimeout, values, 'full').timeout_seconds).toBe(120);
  expect(previewRecord(withTimeout, values).timeout_seconds).toBe(120);

  const cleared = { ...values, timeoutSeconds: '' };
  expect(createBody(withTimeout, cleared).timeout_seconds).toBeNull();
  expect(updateBody(withTimeout, cleared, 'full').timeout_seconds).toBeNull();
  expect(previewRecord(withTimeout, cleared).timeout_seconds).toBeNull();
});
