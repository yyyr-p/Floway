import { test } from 'vitest';

import { withPromptCacheBusted } from '../../../../../src/data-plane/chat/anthropic-messages/interceptors/bust-prompt-cache.ts';
import type { AnthropicMessagesInvocation } from '../../../../../src/data-plane/chat/anthropic-messages/interceptors/types.ts';
import { mockChatGatewayCtx } from '../../../../test-utils/gateway-ctx.ts';
import type { AnthropicMessagesPayload, AnthropicMessagesStreamEventEx } from '@floway-dev/protocols/anthropic-messages';
import type { ProtocolFrame } from '@floway-dev/protocols/common';
import { assertEquals, stubModelCandidate, testTelemetryModelIdentity } from '@floway-dev/test-utils';
import { type ExecuteResult, eventResult, type FlagId } from '@floway-dev/upstream';

const gatewayCtx = mockChatGatewayCtx();
const okEvents = (): Promise<ExecuteResult<ProtocolFrame<AnthropicMessagesStreamEventEx>>> =>
  Promise.resolve(eventResult((async function* (): AsyncGenerator<ProtocolFrame<AnthropicMessagesStreamEventEx>> {})(), testTelemetryModelIdentity));
const bustFlag: FlagId = 'bust-prompt-cache';

const runBust = async (
  payload: AnthropicMessagesPayload,
  enabledFlags: ReadonlySet<FlagId> = new Set([bustFlag]),
): Promise<AnthropicMessagesPayload> => {
  const invocation: AnthropicMessagesInvocation = {
    payload,
    candidate: stubModelCandidate({ enabledFlags }),
    targetApi: 'anthropicMessages',
    headers: new Headers(),
    anthropicBeta: [],
  };
  await withPromptCacheBusted(invocation, gatewayCtx, okEvents);
  return invocation.payload;
};

test('prepends random hex to top-level system and strips all cache_control markers', async () => {
  const basePayload = (): AnthropicMessagesPayload => ({
    model: 'claude-sonnet-4-5',
    max_tokens: 16,
    cache_control: { type: 'ephemeral' },
    system: [{ type: 'text', text: 'sys rules', cache_control: { type: 'ephemeral' } }],
    tools: [{ name: 't1', input_schema: { type: 'object' }, cache_control: { type: 'ephemeral' } }],
    messages: [
      { role: 'user', content: [{ type: 'text', text: 'hello', cache_control: { type: 'ephemeral' } }] },
      { role: 'assistant', content: [{ type: 'text', text: 'hi', cache_control: { type: 'ephemeral' } }] },
    ],
  } as AnthropicMessagesPayload);

  const first = await runBust(basePayload());
  const second = await runBust(basePayload());

  assertEquals('cache_control' in first, false);
  const firstSys = (first.system as Array<{ text: string; cache_control?: unknown }>)[0]!;
  const secondSys = (second.system as Array<{ text: string; cache_control?: unknown }>)[0]!;
  assertEquals(/^<request-nonce ignore="true">[0-9a-f]{16}<\/request-nonce>\nsys rules$/.test(firstSys.text), true);
  assertEquals(firstSys.text === secondSys.text, false);
  assertEquals(firstSys.cache_control, undefined);
  assertEquals((first.tools?.[0] as { cache_control?: unknown })?.cache_control, undefined);

  const firstUserBlocks = first.messages[0]!.content as Array<{ type: string; text?: string; cache_control?: unknown }>;
  assertEquals(firstUserBlocks.length, 1);
  assertEquals(firstUserBlocks[0]!.text, 'hello');
  assertEquals(firstUserBlocks[0]!.cache_control, undefined);
  assertEquals((first.messages[1]!.content as Array<{ cache_control?: unknown }>)[0]!.cache_control, undefined);
});

test('falls back to first non-assistant message when system is absent and prepends a text block before non-text content', async () => {
  const result = await runBust({
    model: 'claude-sonnet-4-5',
    max_tokens: 16,
    messages: [
      {
        role: 'user',
        content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'abc' } }],
      },
    ],
  });

  const blocks = result.messages[0]!.content as Array<{ type: string; text?: string }>;
  assertEquals(blocks.length, 2);
  assertEquals(blocks[0]!.type, 'text');
  assertEquals(/^<request-nonce ignore="true">[0-9a-f]{16}<\/request-nonce>$/.test(blocks[0]!.text ?? ''), true);
  assertEquals(blocks[1]!.type, 'image');
});
