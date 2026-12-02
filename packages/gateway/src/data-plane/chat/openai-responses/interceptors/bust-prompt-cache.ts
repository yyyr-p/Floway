import type { OpenAIResponsesInterceptor } from './types.ts';
import {
  generatePromptCacheBustHex,
  prependHexToStringOrParts,
  prependHexToText,
} from '../../shared/prompt-cache-bust.ts';
import type { CanonicalOpenAIResponsesInputItem, CanonicalOpenAIResponsesPayload } from '@floway-dev/protocols/openai-responses';

const prependHexToFirstEligibleInputMessage = (
  input: readonly CanonicalOpenAIResponsesInputItem[],
  hex: string,
): CanonicalOpenAIResponsesInputItem[] => {
  const targetIndex = input.findIndex(item => item.type === 'message' && item.role !== 'assistant');
  if (targetIndex === -1) return [...input];
  return input.map((item, index): CanonicalOpenAIResponsesInputItem => {
    if (index !== targetIndex || item.type !== 'message' || item.role === 'assistant') return item;
    return {
      ...item,
      content: prependHexToStringOrParts(
        item.content,
        hex,
        part => (part.type === 'input_text' ? { ...part, text: prependHexToText(part.text, hex) } : undefined),
        text => ({ type: 'input_text' as const, text }),
      ),
    };
  });
};

export const withPromptCacheBusted: OpenAIResponsesInterceptor = async (ctx, _gatewayCtx, run) => {
  if (ctx.targetApi !== 'openaiResponses') return await run();
  if (!ctx.candidate.model.enabledFlags.has('bust-prompt-cache')) return await run();

  const hex = generatePromptCacheBustHex();
  const {
    prompt_cache_key: _droppedKey,
    prompt_cache_retention: _droppedRetention,
    ...rest
  } = ctx.payload as CanonicalOpenAIResponsesPayload & { prompt_cache_retention?: unknown };

  if (typeof ctx.payload.instructions === 'string' && ctx.payload.instructions.length > 0) {
    ctx.payload = {
      ...rest,
      instructions: prependHexToText(ctx.payload.instructions, hex),
    };
  } else {
    ctx.payload = {
      ...rest,
      input: prependHexToFirstEligibleInputMessage(ctx.payload.input, hex),
    };
  }
  return await run();
};
