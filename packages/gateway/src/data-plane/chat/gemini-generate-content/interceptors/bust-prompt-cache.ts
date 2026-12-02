import type { GeminiGenerateContentInterceptor } from './types.ts';
import {
  generatePromptCacheBustHex,
  prependHexToParts,
  prependHexToText,
} from '../../shared/prompt-cache-bust.ts';
import type {
  GeminiGenerateContentContent,
  GeminiGenerateContentPart,
  GeminiGenerateContentPayload,
} from '@floway-dev/protocols/gemini-generate-content';

const prependToGeminiTextPart = (part: GeminiGenerateContentPart, hex: string): GeminiGenerateContentPart | undefined =>
  typeof part.text === 'string' && !part.thought ? { ...part, text: prependHexToText(part.text, hex) } : undefined;

const prependHexToFirstEligibleContent = (
  contents: readonly GeminiGenerateContentContent[],
  hex: string,
): GeminiGenerateContentContent[] => {
  const targetIndex = contents.findIndex(entry => entry.role !== 'model' && entry.role !== 'assistant');
  if (targetIndex === -1) return [...contents];
  return contents.map((entry, index): GeminiGenerateContentContent =>
    index === targetIndex
      ? { ...entry, parts: prependHexToParts(entry.parts ?? [], hex, prependToGeminiTextPart, text => ({ text })) }
      : entry);
};

export const withPromptCacheBusted: GeminiGenerateContentInterceptor = (ctx, _gatewayCtx, run) => {
  if (ctx.targetApi !== 'geminiGenerateContent') return run();
  if (!ctx.candidate.model.enabledFlags.has('bust-prompt-cache')) return run();

  const hex = generatePromptCacheBustHex();
  const { cachedContent: _droppedCache, ...rest } = ctx.payload as GeminiGenerateContentPayload & {
    cachedContent?: unknown;
  };
  if (ctx.payload.systemInstruction?.parts?.length) {
    ctx.payload = {
      ...rest,
      systemInstruction: {
        ...ctx.payload.systemInstruction,
        parts: prependHexToParts(ctx.payload.systemInstruction.parts, hex, prependToGeminiTextPart, text => ({ text })),
      },
    };
  } else {
    ctx.payload = {
      ...rest,
      contents: prependHexToFirstEligibleContent(ctx.payload.contents, hex),
    };
  }
  return run();
};
