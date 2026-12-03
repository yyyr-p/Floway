import { test } from 'vitest';

import { withPromptCacheBusted } from '../../../../../src/data-plane/chat/openai-chat-completions/interceptors/bust-prompt-cache.ts';
import type { OpenAIChatCompletionsInvocation } from '../../../../../src/data-plane/chat/openai-chat-completions/interceptors/types.ts';
import { mockChatGatewayCtx } from '../../../../test-utils/gateway-ctx.ts';
import { doneFrame } from '@floway-dev/protocols/common';
import type { OpenAIChatCompletionsPayload } from '@floway-dev/protocols/openai-chat-completions';
import { assertEquals, stubModelCandidate, testTelemetryModelIdentity } from '@floway-dev/test-utils';
import { eventResult, type FlagId } from '@floway-dev/upstream';

const gatewayCtx = mockChatGatewayCtx();
const okEvents = () => Promise.resolve(eventResult((async function* () { yield doneFrame(); })(), testTelemetryModelIdentity));
const bustFlag: FlagId = 'bust-prompt-cache';

test('prepends random hex to the first non-assistant message and strips OpenAI cache fields', async () => {
  const makePayload = (): OpenAIChatCompletionsPayload => ({
    model: 'gpt-5',
    prompt_cache_key: 'sticky-key',
    prompt_cache_retention: '24h',
    messages: [
      { role: 'system', content: 'be helpful' },
      { role: 'user', content: 'hello' },
    ],
  } as OpenAIChatCompletionsPayload);

  const run = async (): Promise<OpenAIChatCompletionsInvocation['payload']> => {
    const invocation: OpenAIChatCompletionsInvocation = {
      payload: makePayload(),
      candidate: stubModelCandidate({ enabledFlags: new Set([bustFlag]) }),
      targetApi: 'openaiChatCompletions',
      headers: new Headers(),
    };
    await withPromptCacheBusted(invocation, gatewayCtx, okEvents);
    return invocation.payload;
  };

  const first = await run();
  const second = await run();

  assertEquals('prompt_cache_key' in first, false);
  assertEquals('prompt_cache_retention' in first, false);
  assertEquals(/^<request-nonce ignore="true">[0-9a-f]{16}<\/request-nonce>\nbe helpful$/.test(first.messages[0]!.content as string), true);
  assertEquals(first.messages[0]!.content === second.messages[0]!.content, false);
  assertEquals(first.messages[1]!.content, 'hello');
});

test('inserts a text part before non-text content when first eligible message starts with an image', async () => {
  const invocation: OpenAIChatCompletionsInvocation = {
    payload: {
      model: 'gpt-5',
      messages: [
        { role: 'user', content: [{ type: 'image_url', image_url: { url: 'https://example.com/a.png' } }] },
      ],
    },
    candidate: stubModelCandidate({ enabledFlags: new Set([bustFlag]) }),
    targetApi: 'openaiChatCompletions',
    headers: new Headers(),
  };
  await withPromptCacheBusted(invocation, gatewayCtx, okEvents);

  const parts = invocation.payload.messages[0]!.content as Array<{ type: string; text?: string }>;
  assertEquals(parts.length, 2);
  assertEquals(parts[0]!.type, 'text');
  assertEquals(/^<request-nonce ignore="true">[0-9a-f]{16}<\/request-nonce>$/.test(parts[0]!.text ?? ''), true);
  assertEquals(parts[1]!.type, 'image_url');
});
