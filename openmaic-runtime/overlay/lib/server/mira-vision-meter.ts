import { createHash } from 'node:crypto';
import { getMiraSelectedModelPolicyId, MIRA_FLASH_CANDIDATE_MODEL_POLICY_ID, MIRA_PRO_CURRENT_FLASH_MODEL_POLICY_ID, MIRA_DEEPSEEK_CURRENT_FLASH_MODEL_ID } from './model-routes';

export const FORMAL_VISION_MODEL = 'deepseek-v4-flash-vision-exp';
// Official documentation: every image is resized by the provider and costs at
// most 384 tokens. Reserve that upper bound; settle from provider usage later.
// https://api-docs.deepseek.com/zh-cn/guides/vision/#token-用量
export const DEEPSEEK_IMAGE_TOKEN_CEILING = 384;
// Frozen legacy accounting above is unchanged. The current Flash vision guide
// (verified 2026-10-08) specifies 1024 tokens per image, irrespective of size.
// https://api-docs.deepseek.com/zh-cn/guides/vision/#token-用量
export const DEEPSEEK_CURRENT_FLASH_IMAGE_TOKEN_CEILING = 1024;

export function checkedPngDimensions(data: Uint8Array) {
  const bytes = Buffer.from(data);
  if (
    bytes.length < 33 ||
    bytes.length > 8 * 1024 * 1024 ||
    !bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
    bytes.toString('ascii', 12, 16) !== 'IHDR'
  )
    throw new Error('MIRA_PAID_BUDGET_VISION_IMAGE_INVALID');
  const width = bytes.readUInt32BE(16),
    height = bytes.readUInt32BE(20);
  if (width < 1 || height < 1 || width > 4096 || height > 4096)
    throw new Error('MIRA_PAID_BUDGET_VISION_IMAGE_INVALID');
  return { width, height };
}

/** Never count binary/base64 bytes as text, or fetch an unmetered remote image. */
export function measureModelInput(
  provider: string,
  model: string,
  prompt: readonly any[],
  tools: unknown,
) {
  let imageCount = 0;
  const candidate = [MIRA_FLASH_CANDIDATE_MODEL_POLICY_ID, MIRA_PRO_CURRENT_FLASH_MODEL_POLICY_ID].includes(getMiraSelectedModelPolicyId() as typeof MIRA_FLASH_CANDIDATE_MODEL_POLICY_ID | typeof MIRA_PRO_CURRENT_FLASH_MODEL_POLICY_ID);
  const expectedVisionModel = candidate ? MIRA_DEEPSEEK_CURRENT_FLASH_MODEL_ID : FORMAL_VISION_MODEL;
  const imageTokenCeiling = candidate ? DEEPSEEK_CURRENT_FLASH_IMAGE_TOKEN_CEILING : DEEPSEEK_IMAGE_TOKEN_CEILING;
  const measuredPrompt = prompt.map((message) => ({
    ...message,
    content: Array.isArray(message.content)
      ? message.content.map((part: any) => {
          if (part.type !== 'file') return part;
          if (
            provider !== 'deepseek' ||
            model !== expectedVisionModel ||
            message.role !== 'user' ||
            part.mediaType !== 'image/png' ||
            !(part.data instanceof Uint8Array)
          )
            throw new Error('MIRA_PAID_BUDGET_VISION_METER_UNAVAILABLE');
          const dimensions = checkedPngDimensions(part.data);
          imageCount++;
          return {
            type: 'file',
            mediaType: 'image/png',
            ...dimensions,
            sha256: createHash('sha256').update(part.data).digest('hex'),
          };
        })
      : message.content,
  }));
  if (imageCount > 32) throw new Error('MIRA_PAID_BUDGET_VISION_IMAGE_LIMIT');
  return {
    request: { prompt: measuredPrompt, tools },
    inputTokens:
      Buffer.byteLength(JSON.stringify({ prompt: measuredPrompt, tools })) +
      4096 +
      imageCount * imageTokenCeiling,
  };
}
