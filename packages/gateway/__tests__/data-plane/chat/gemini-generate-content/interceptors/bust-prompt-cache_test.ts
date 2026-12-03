import { test } from 'vitest';

import { withPromptCacheBusted } from '../../../../../src/data-plane/chat/gemini-generate-content/interceptors/bust-prompt-cache.ts';
import { mockChatGatewayCtx } from '../../../../test-utils/gateway-ctx.ts';
import { doneFrame } from '@floway-dev/protocols/common';
import { assertEquals, stubModelCandidate, testTelemetryModelIdentity } from '@floway-dev/test-utils';
import { eventResult, type FlagId, type GeminiGenerateContentInvocation } from '@floway-dev/upstream';

const gatewayCtx = mockChatGatewayCtx();
const okEvents = () => Promise.resolve(eventResult((async function* () { yield doneFrame(); })(), testTelemetryModelIdentity));
const bustFlag: FlagId = 'bust-prompt-cache';

test('prepends random hex into systemInstruction when present and strips cachedContent', async () => {
  const run = async (): Promise<GeminiGenerateContentInvocation['payload']> => {
    const invocation: GeminiGenerateContentInvocation = {
      payload: {
        cachedContent: 'cachedContents/abc',
        systemInstruction: { parts: [{ text: 'top system' }] },
        contents: [
          { role: 'user', parts: [{ text: 'hello' }] },
          { role: 'model', parts: [{ text: 'hi' }] },
        ],
      },
      candidate: stubModelCandidate({ enabledFlags: new Set([bustFlag]) }),
      targetApi: 'geminiGenerateContent',
      headers: new Headers(),
    };
    await withPromptCacheBusted(invocation, gatewayCtx, okEvents);
    return invocation.payload;
  };

  const first = await run();
  const second = await run();

  assertEquals('cachedContent' in first, false);
  assertEquals(first.systemInstruction?.parts?.length, 1);
  assertEquals(/^<request-nonce ignore="true">[0-9a-f]{16}<\/request-nonce>\ntop system$/.test(first.systemInstruction?.parts?.[0]?.text ?? ''), true);
  assertEquals(first.systemInstruction?.parts?.[0]?.text === second.systemInstruction?.parts?.[0]?.text, false);
  assertEquals(first.contents[0]!.parts?.[0]?.text, 'hello');
});

test('falls back to first non-model content when systemInstruction is absent and inserts a text part before non-text parts', async () => {
  const invocation: GeminiGenerateContentInvocation = {
    payload: {
      contents: [
        { role: 'user', parts: [{ inlineData: { mimeType: 'image/png', data: 'abc' } }] },
      ],
    },
    candidate: stubModelCandidate({ enabledFlags: new Set([bustFlag]) }),
    targetApi: 'geminiGenerateContent',
    headers: new Headers(),
  };
  await withPromptCacheBusted(invocation, gatewayCtx, okEvents);

  assertEquals(invocation.payload.contents[0]!.parts?.length, 2);
  assertEquals(/^<request-nonce ignore="true">[0-9a-f]{16}<\/request-nonce>$/.test(invocation.payload.contents[0]!.parts?.[0]?.text ?? ''), true);
  assertEquals(invocation.payload.contents[0]!.parts?.[1]?.inlineData?.mimeType, 'image/png');
});
