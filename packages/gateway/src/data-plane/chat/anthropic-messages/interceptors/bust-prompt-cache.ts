import type { AnthropicMessagesInterceptor } from './types.ts';
import {
  generatePromptCacheBustHex,
  prependHexToParts,
  prependHexToStringOrParts,
  prependHexToText,
  stripCacheControl,
} from '../../shared/prompt-cache-bust.ts';
import type {
  AnthropicMessagesInputContentBlock,
  AnthropicMessagesMessage,
  AnthropicMessagesPayload,
  AnthropicMessagesSystemMessage,
} from '@floway-dev/protocols/anthropic-messages';

const isDirectiveOnlySystemMessage = (message: AnthropicMessagesSystemMessage): boolean =>
  Array.isArray(message.content) && message.content.length === 0 && message.output_config != null;

const prependToAnthropicTextBlock = <TBlock extends AnthropicMessagesInputContentBlock>(
  block: TBlock,
  hex: string,
): TBlock | undefined =>
  block.type === 'text' ? { ...block, text: prependHexToText(block.text, hex) } : undefined;

const stripMessageCacheControls = (message: AnthropicMessagesMessage): AnthropicMessagesMessage => {
  if (!Array.isArray(message.content)) return message;
  if (message.role === 'user') return { ...message, content: message.content.map(stripCacheControl) };
  if (message.role === 'assistant') return { ...message, content: message.content.map(stripCacheControl) };
  return { ...message, content: message.content.map(stripCacheControl) };
};

const prependHexToFirstEligibleMessage = (
  messages: readonly AnthropicMessagesMessage[],
  hex: string,
): AnthropicMessagesMessage[] => {
  const targetIndex = messages.findIndex(
    message => message.role !== 'assistant' && !(message.role === 'system' && isDirectiveOnlySystemMessage(message)),
  );
  if (targetIndex === -1) return [...messages];
  return messages.map((message, index): AnthropicMessagesMessage => {
    if (index !== targetIndex) return message;
    if (message.role === 'user') {
      return {
        ...message,
        content: prependHexToStringOrParts(
          message.content,
          hex,
          prependToAnthropicTextBlock,
          text => ({ type: 'text' as const, text }),
        ),
      };
    }
    if (message.role === 'system') {
      return {
        ...message,
        content: prependHexToStringOrParts(
          message.content,
          hex,
          prependToAnthropicTextBlock,
          text => ({ type: 'text' as const, text }),
        ),
      };
    }
    return message;
  });
};

export const withPromptCacheBusted: AnthropicMessagesInterceptor = (ctx, _gatewayCtx, run) => {
  if (ctx.targetApi !== 'anthropicMessages') return run();
  if (!ctx.candidate.model.enabledFlags.has('bust-prompt-cache')) return run();

  const hex = generatePromptCacheBustHex();
  const { cache_control: _topLevelCacheControl, ...withoutTopLevelCache } = ctx.payload as AnthropicMessagesPayload & {
    cache_control?: unknown;
  };
  const strippedMessages = ctx.payload.messages.map(stripMessageCacheControls);
  const nextPayload: AnthropicMessagesPayload = {
    ...withoutTopLevelCache,
    messages: strippedMessages,
  };

  let injectedInSystem = false;
  if (typeof ctx.payload.system === 'string' && ctx.payload.system.length > 0) {
    nextPayload.system = prependHexToText(ctx.payload.system, hex);
    injectedInSystem = true;
  } else if (Array.isArray(ctx.payload.system) && ctx.payload.system.length > 0) {
    const strippedSystem = ctx.payload.system.map(stripCacheControl);
    nextPayload.system = prependHexToParts(
      strippedSystem,
      hex,
      block => ({ ...block, text: prependHexToText(block.text, hex) }),
      text => ({ type: 'text' as const, text }),
    );
    injectedInSystem = true;
  }

  if (!injectedInSystem) {
    nextPayload.messages = prependHexToFirstEligibleMessage(strippedMessages, hex);
  }
  if (ctx.payload.tools !== undefined) {
    nextPayload.tools = ctx.payload.tools.map(stripCacheControl);
  }

  ctx.payload = nextPayload;
  return run();
};
