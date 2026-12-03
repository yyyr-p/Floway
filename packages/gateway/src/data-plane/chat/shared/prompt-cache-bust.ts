const DEFAULT_NONCE_BYTES = 8;

export const generatePromptCacheBustHex = (byteLength = DEFAULT_NONCE_BYTES): string => {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
};

export const formatPromptCacheBustNonce = (hex: string): string => `<request-nonce ignore="true">${hex}</request-nonce>`;

export const prependHexToText = (text: string, hex: string): string => {
  const marker = formatPromptCacheBustNonce(hex);
  return text.length > 0 ? `${marker}\n${text}` : marker;
};

export const prependHexToParts = <TPart>(
  parts: readonly TPart[],
  hex: string,
  prependToTextPart: (part: TPart, hex: string) => TPart | undefined,
  toTextPart: (text: string) => TPart,
): TPart[] => {
  const first = parts[0];
  if (first !== undefined) {
    const updated = prependToTextPart(first, hex);
    if (updated !== undefined) return [updated, ...parts.slice(1)];
  }
  return [toTextPart(formatPromptCacheBustNonce(hex)), ...parts];
};

export const prependHexToStringOrParts = <TPart>(
  content: string | readonly TPart[],
  hex: string,
  prependToTextPart: (part: TPart, hex: string) => TPart | undefined,
  toTextPart: (text: string) => TPart,
): string | TPart[] => (
  typeof content === 'string'
    ? prependHexToText(content, hex)
    : prependHexToParts(content, hex, prependToTextPart, toTextPart)
);

export const stripCacheControl = <T>(item: T): T => {
  if (typeof item !== 'object' || item === null || !('cache_control' in item)) return item;
  const { cache_control: _dropped, ...rest } = item as T & { cache_control?: unknown };
  return rest as T;
};
