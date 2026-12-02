import type { OpenAIChatCompletionsInterceptor } from './types.ts';
import {
  generatePromptCacheBustHex,
  prependHexToStringOrParts,
  prependHexToText,
} from '../../shared/prompt-cache-bust.ts';
import type { OpenAIChatCompletionsMessage, OpenAIChatCompletionsPayload } from '@floway-dev/protocols/openai-chat-completions';

const prependHexToFirstEligibleMessage = (
  messages: readonly OpenAIChatCompletionsMessage[],
  hex: string,
): OpenAIChatCompletionsMessage[] => {
  const targetIndex = messages.findIndex(
    message => message.role === 'user' || message.role === 'developer' || message.role === 'system',
  );
  if (targetIndex === -1) return [...messages];
  return messages.map((message, index): OpenAIChatCompletionsMessage => {
    if (index !== targetIndex) return message;
    if (message.role === 'user') {
      return {
        ...message,
        content: prependHexToStringOrParts(
          message.content,
          hex,
          part => (part.type === 'text' ? { ...part, text: prependHexToText(part.text, hex) } : undefined),
          text => ({ type: 'text' as const, text }),
        ),
      };
    }
    if (message.role === 'developer' || message.role === 'system') {
      return {
        ...message,
        content: prependHexToStringOrParts(
          message.content,
          hex,
          part => ({ ...part, text: prependHexToText(part.text, hex) }),
          text => ({ type: 'text' as const, text }),
        ),
      };
    }
    return message;
  });
};

export const withPromptCacheBusted: OpenAIChatCompletionsInterceptor = async (ctx, _gatewayCtx, run) => {
  if (ctx.targetApi !== 'openaiChatCompletions') return await run();
  if (!ctx.candidate.model.enabledFlags.has('bust-prompt-cache')) return await run();

  const hex = generatePromptCacheBustHex();
  const {
    prompt_cache_key: _droppedKey,
    prompt_cache_retention: _droppedRetention,
    ...rest
  } = ctx.payload as OpenAIChatCompletionsPayload & { prompt_cache_retention?: unknown };

  ctx.payload = {
    ...rest,
    messages: prependHexToFirstEligibleMessage(ctx.payload.messages, hex),
  };
  return await run();
};
