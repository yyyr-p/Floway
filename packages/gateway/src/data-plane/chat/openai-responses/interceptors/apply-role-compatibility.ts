import type { OpenAIResponsesInterceptor } from './types.ts';
import type {
  CanonicalOpenAIResponsesInputItem,
  OpenAIResponsesAssistantInputContent,
  OpenAIResponsesInputContent,
} from '@floway-dev/protocols/openai-responses';

const mergeResponsesContent = <TPart>(
  prev: string | TPart[],
  next: string | TPart[],
  toTextPart: (text: string) => TPart,
): string | TPart[] => {
  if (typeof prev === 'string' && typeof next === 'string') {
    if (prev.length === 0) return next;
    if (next.length === 0) return prev;
    return `${prev}\n\n${next}`;
  }
  const prevParts = typeof prev === 'string' ? (prev.length > 0 ? [toTextPart(prev)] : []) : prev;
  const nextParts = typeof next === 'string' ? (next.length > 0 ? [toTextPart(next)] : []) : next;
  return [...prevParts, ...nextParts];
};

const mergeConsecutiveInputMessages = (
  items: readonly CanonicalOpenAIResponsesInputItem[],
): CanonicalOpenAIResponsesInputItem[] => {
  const merged: CanonicalOpenAIResponsesInputItem[] = [];
  for (const item of items) {
    const prev = merged.at(-1);
    if (
      prev?.type === 'message'
      && item.type === 'message'
      && prev.phase === item.phase
      && prev.role === item.role
    ) {
      if (prev.role === 'assistant' && item.role === 'assistant') {
        merged[merged.length - 1] = {
          ...prev,
          content: mergeResponsesContent<OpenAIResponsesAssistantInputContent>(
            prev.content,
            item.content,
            text => ({ type: 'output_text', text }),
          ),
        };
        continue;
      }
      if ((prev.role === 'user' && item.role === 'user') || (prev.role === 'developer' && item.role === 'developer')) {
        merged[merged.length - 1] = {
          ...prev,
          content: mergeResponsesContent<OpenAIResponsesInputContent>(
            prev.content,
            item.content,
            text => ({ type: 'input_text', text }),
          ),
        };
        continue;
      }
    }
    merged.push(item);
  }
  return merged;
};

export const withRoleCompatibilityApplied: OpenAIResponsesInterceptor = (ctx, _gatewayCtx, run) => {
  if (ctx.targetApi !== 'openaiResponses') return run();

  const flags = ctx.candidate.model.enabledFlags;
  const rewriteAllSystemToUser = flags.has('rewrite-all-system-to-user');
  const rewriteSystemToDeveloper = flags.has('rewrite-system-to-developer');
  const rewriteDeveloperToSystem = flags.has('rewrite-developer-to-system');
  const rewriteMidConvSystemToUser = flags.has('rewrite-mid-conv-system-to-user');
  const mergeConsecutiveSameRole = flags.has('merge-consecutive-same-role-messages');
  const hasRoleRewrite = rewriteAllSystemToUser || rewriteSystemToDeveloper || rewriteDeveloperToSystem || rewriteMidConvSystemToUser;
  if (!hasRoleRewrite && !mergeConsecutiveSameRole) return run();

  const { instructions, input } = ctx.payload;
  const first = input[0];
  const needsEmptyInstructions = rewriteAllSystemToUser && (Boolean(instructions) || first?.type !== 'message' || first.role !== 'user');
  let crossedLeadingSystemRun = false;
  const rewritten = hasRoleRewrite
    ? input.map((item): CanonicalOpenAIResponsesInputItem => {
        if (item.type !== 'message') {
          crossedLeadingSystemRun = true;
          return item;
        }
        if (rewriteAllSystemToUser) {
          return item.role === 'system' || item.role === 'developer' ? { ...item, role: 'user' } : item;
        }
        let mapped = item;
        if (rewriteSystemToDeveloper && mapped.role === 'system') mapped = { ...mapped, role: 'developer' };
        if (rewriteDeveloperToSystem && mapped.role === 'developer') mapped = { ...mapped, role: 'system' };
        if (!crossedLeadingSystemRun && mapped.role !== 'system') crossedLeadingSystemRun = true;
        if (rewriteMidConvSystemToUser && crossedLeadingSystemRun && mapped.role === 'system') {
          mapped = { ...mapped, role: 'user' };
        }
        return mapped;
      })
    : [...input];

  if (rewriteAllSystemToUser && instructions) rewritten.unshift({ type: 'message', role: 'user', content: instructions });
  const finalInput = mergeConsecutiveSameRole ? mergeConsecutiveInputMessages(rewritten) : rewritten;
  ctx.payload = {
    ...ctx.payload,
    input: finalInput,
    ...(needsEmptyInstructions ? { instructions: '' } : {}),
  };

  return run();
};
