import { test } from 'vitest';

import { withPromptCacheBusted } from '../../../../../src/data-plane/chat/openai-responses/interceptors/bust-prompt-cache.ts';
import type { OpenAIResponsesInvocation } from '../../../../../src/data-plane/chat/openai-responses/interceptors/types.ts';
import { mockChatGatewayCtx } from '../../../../test-utils/gateway-ctx.ts';
import { doneFrame } from '@floway-dev/protocols/common';
import { assertEquals, stubModelCandidate, testTelemetryModelIdentity } from '@floway-dev/test-utils';
import { eventResult, type FlagId } from '@floway-dev/upstream';

const gatewayCtx = mockChatGatewayCtx();
const okEvents = () => Promise.resolve(eventResult((async function* () { yield doneFrame(); })(), testTelemetryModelIdentity));
const bustFlag: FlagId = 'bust-prompt-cache';

test('prepends random hex to top-level instructions when present and strips OpenAI cache fields', async () => {
  const run = async (): Promise<OpenAIResponsesInvocation['payload']> => {
    const invocation: OpenAIResponsesInvocation = {
      payload: {
        model: 'gpt-5',
        instructions: 'top instructions',
        prompt_cache_key: 'sticky-key',
        prompt_cache_retention: '24h',
        input: [{ type: 'message', role: 'user', content: 'hello' }],
      } as OpenAIResponsesInvocation['payload'],
      candidate: stubModelCandidate({ enabledFlags: new Set([bustFlag]) }),
      targetApi: 'openaiResponses',
      headers: new Headers(),
      action: 'generate',
    };
    await withPromptCacheBusted(invocation, gatewayCtx, okEvents);
    return invocation.payload;
  };

  const first = await run();
  const second = await run();

  assertEquals('prompt_cache_key' in first, false);
  assertEquals('prompt_cache_retention' in first, false);
  assertEquals(/^<request-nonce ignore="true">[0-9a-f]{16}<\/request-nonce>\ntop instructions$/.test(first.instructions ?? ''), true);
  assertEquals(first.instructions === second.instructions, false);
  assertEquals((first.input[0] as { content: string }).content, 'hello');
});

test('falls back to first non-assistant input message when instructions is absent, inserting text before non-text parts', async () => {
  const invocation: OpenAIResponsesInvocation = {
    payload: {
      model: 'gpt-5',
      input: [
        { type: 'reasoning', id: 'rs_1', summary: [] },
        { type: 'message', role: 'user', content: [{ type: 'input_image', image_url: 'https://example.com/a.png', detail: 'auto' }] },
      ],
    },
    candidate: stubModelCandidate({ enabledFlags: new Set([bustFlag]) }),
    targetApi: 'openaiResponses',
    headers: new Headers(),
    action: 'generate',
  };
  await withPromptCacheBusted(invocation, gatewayCtx, okEvents);

  const parts = (invocation.payload.input[1] as { content: Array<{ type: string; text?: string }> }).content;
  assertEquals(parts.length, 2);
  assertEquals(parts[0]!.type, 'input_text');
  assertEquals(/^<request-nonce ignore="true">[0-9a-f]{16}<\/request-nonce>$/.test(parts[0]!.text ?? ''), true);
  assertEquals(parts[1]!.type, 'input_image');
});
