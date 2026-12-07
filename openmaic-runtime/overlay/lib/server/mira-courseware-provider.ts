import { copyModelTransportIdentity, getModelTransportIdentity } from '@/lib/ai/model-transport-identity';
import { createHash, timingSafeEqual } from 'node:crypto';
import { mkdir, open } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { NextRequest } from 'next/server';
import { defaultSettingsMiddleware, wrapLanguageModel } from 'ai';
import { callLLM } from '@/lib/ai/llm';
import { isProviderKeyRequired } from '@/lib/ai/providers';
import { resolveModel } from '@/lib/server/resolve-model';
import { qualitySha } from './mira-formal-quality-contract';
import { getMiraSelectedModelPolicyId, MIRA_FLASH_CANDIDATE_MODEL_POLICY_ID, MIRA_DEEPSEEK_CURRENT_FLASH_MODEL_ID, MIRA_PRO_CURRENT_FLASH_MODEL_POLICY_ID } from './model-routes';

export const MIRA_COURSEWARE_PROVIDER_SCHEMA = 'mira.openmaic.courseware-provider-call.v1' as const;

const REQUEST_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;
const PHASES = new Set([
  'progressive_generation',
  'progressive_verification',
  'outline',
  'raw_candidate',
  'candidate_repair',
  'candidate_repair_retry',
  'lesson_text',
  'reconciliation',
  'reconciliation_retry',
  'practice_leak_repair_1',
  'practice_leak_repair_2',
  'choice_prompt_repair',
  'independent_verification',
  'consistency_repair',
  'consistency_repair_retry',
  'verification_after_repair',
  'learner_discussion_repair',
]);

const MAX_PROMPT_CHARS = 200_000;
const MAX_SCHEMA_BYTES = 128_000;
const COURSEWARE_THINKING_DISABLED = { mode: 'disabled', enabled: false } as const;
const VERIFIER_PHASES = new Set(['independent_verification', 'verification_after_repair', 'progressive_verification']);
const COURSEWARE_CREATOR = {
  stage: 'mira-courseware-creator' as const,
  providerId: 'deepseek',
  modelId: 'deepseek-v4-pro',
  temperature: 0.6,
} as const;
const COURSEWARE_VERIFIER = {
  stage: 'mira-courseware-verifier' as const,
  providerId: 'deepseek',
  modelId: 'deepseek-v4-flash',
  temperature: 0.1,
} as const;
const COURSEWARE_CALL_TIMEOUT_MS = 300_000;
const RATE_LIMIT_RETRY_COUNT = 1;
const DEFAULT_RATE_LIMIT_RETRY_AFTER_SECONDS = 30;
const MAX_RATE_LIMIT_RETRY_AFTER_SECONDS = 30;

export class MiraCoursewareProviderError extends Error {
  constructor(
    public readonly code:
      | 'unauthorized'
      | 'invalid_request'
      | 'provider_unavailable'
      | 'provider_rejected'
      | 'provider_failed',
    message: string,
  ) {
    super(message);
    this.name = 'MiraCoursewareProviderError';
  }
}

function headerValue(source: unknown, name: string): string | null {
  if (!source || typeof source !== 'object') return null;
  const getter = (source as { get?: unknown }).get;
  if (typeof getter === 'function') {
    try {
      const value = getter.call(source, name);
      return typeof value === 'string' && value.trim() ? value.trim() : null;
    } catch {
      return null;
    }
  }
  const record = source as Record<string, unknown>;
  const value =
    record[name] ??
    record[name.toLowerCase()] ??
    record[name.toUpperCase()] ??
    record['Retry-After'];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function providerRetryAfterSeconds(error: unknown, seen = new Set<unknown>()): number | null {
  if (!error || seen.has(error) || typeof error !== 'object') return null;
  seen.add(error);
  const record = error as Record<string, unknown>;
  const response =
    record.response && typeof record.response === 'object'
      ? (record.response as Record<string, unknown>)
      : null;
  const raw =
    headerValue(record.responseHeaders, 'retry-after') ??
    headerValue(record.headers, 'retry-after') ??
    headerValue(response?.headers, 'retry-after');
  if (raw !== null && /^[0-9]{1,6}$/.test(raw)) {
    return Math.min(Number.parseInt(raw, 10), MAX_RATE_LIMIT_RETRY_AFTER_SECONDS);
  }
  const nested = [record.cause, record.lastError];
  if (Array.isArray(record.errors)) nested.push(...record.errors);
  for (const candidate of nested) {
    const retryAfter = providerRetryAfterSeconds(candidate, seen);
    if (retryAfter !== null) return retryAfter;
  }
  return null;
}

async function waitForRateLimitRetry(milliseconds: number, signal: AbortSignal): Promise<void> {
  if (milliseconds <= 0) return;
  if (signal.aborted) throw signal.reason;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, milliseconds);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function providerStatus(error: unknown, seen = new Set<unknown>()): number | null {
  if (!error || seen.has(error)) return null;
  seen.add(error);
  if (typeof error !== 'object') return null;
  const record = error as Record<string, unknown>;
  const raw = record.statusCode ?? record.status ?? record.status_code;
  const parsed = typeof raw === 'number' ? raw : Number.parseInt(String(raw ?? ''), 10);
  if (Number.isInteger(parsed) && parsed >= 400 && parsed <= 599) return parsed;
  const nested = [record.cause, record.lastError];
  if (Array.isArray(record.errors)) nested.push(...record.errors);
  for (const candidate of nested) {
    const status = providerStatus(candidate, seen);
    if (status !== null) return status;
  }
  return null;
}

function isDefinitiveProviderRejection(error: unknown): boolean {
  const status = providerStatus(error);
  if (status === null) return false;
  // A provider 4xx means it rejected the request before producing courseware.
  // Request/connection timeouts remain ambiguous because work may continue
  // upstream after the local process stops waiting.
  return status >= 400 && status < 500 && status !== 408;
}

export interface MiraCoursewareProviderResult {
  schemaVersion: typeof MIRA_COURSEWARE_PROVIDER_SCHEMA;
  requestId: string;
  phase: string;
  content: string;
  providerRequestIdHash: string;
  inputTokens: number | null;
  outputTokens: number | null;
  billingEvidence: 'reported' | 'unknown';
}

function secureEqual(left: string, right: string): boolean {
  const leftBytes = Buffer.from(left);
  const rightBytes = Buffer.from(right);
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
}

/**
 * This endpoint is the only learning-courseware boundary allowed to invoke the
 * configured model.  It is private and token-authenticated; students and the
 * parent app never reach it directly.
 */
export function authorizeMiraCoursewareProviderRequest(req: NextRequest): void {
  const expected = process.env.MIRA_INTERNAL_API_TOKEN || '';
  const supplied = req.headers.get('x-mira-internal-token') || '';
  if (
    !expected ||
    !supplied ||
    !secureEqual(expected, supplied) ||
    req.headers.has('forwarded') ||
    req.headers.has('via')
  ) {
    throw new MiraCoursewareProviderError('unauthorized', 'Courseware Provider access is private');
  }
}

function plainObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new MiraCoursewareProviderError('invalid_request', 'Request must be an object');
  }
  return value as Record<string, unknown>;
}

function boundedPrompt(value: unknown, field: string): string {
  if (typeof value !== 'string') {
    throw new MiraCoursewareProviderError('invalid_request', `${field} must be text`);
  }
  const text = value.trim();
  if (!text || text.length > MAX_PROMPT_CHARS) {
    throw new MiraCoursewareProviderError('invalid_request', `${field} is invalid`);
  }
  return text;
}

function tokenCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export async function executeMiraCoursewareProvider(
  raw: unknown,
  callerSignal?: AbortSignal,
): Promise<MiraCoursewareProviderResult> {
  const body = plainObject(raw);
  const expectedKeys = [
    'phase',
    'requestId',
    'responseJsonSchema',
    'schemaVersion',
    'systemPrompt',
    'userPrompt',
  ];
  if (Object.keys(body).sort().join(',') !== expectedKeys.sort().join(',')) {
    throw new MiraCoursewareProviderError('invalid_request', 'Request fields are invalid');
  }
  if (body.schemaVersion !== MIRA_COURSEWARE_PROVIDER_SCHEMA) {
    throw new MiraCoursewareProviderError('invalid_request', 'Schema version is invalid');
  }
  const requestId = typeof body.requestId === 'string' ? body.requestId : '';
  const phase = typeof body.phase === 'string' ? body.phase : '';
  if (!REQUEST_ID.test(requestId) || !PHASES.has(phase)) {
    throw new MiraCoursewareProviderError('invalid_request', 'Courseware identity is invalid');
  }
  const responseJsonSchema = body.responseJsonSchema;
  if (
    responseJsonSchema !== null &&
    (!responseJsonSchema ||
      typeof responseJsonSchema !== 'object' ||
      Array.isArray(responseJsonSchema) ||
      Buffer.byteLength(JSON.stringify(responseJsonSchema), 'utf8') > MAX_SCHEMA_BYTES)
  ) {
    throw new MiraCoursewareProviderError('invalid_request', 'Response schema is invalid');
  }

  const systemPrompt = boundedPrompt(body.systemPrompt, 'systemPrompt');
  const userPrompt = boundedPrompt(body.userPrompt, 'userPrompt');
  // A bounded action-only completion repair uses the authorized Flash model;
  // its explicit phase remains distinct from independent verification.
  const legacyRole = VERIFIER_PHASES.has(phase) || phase === 'learner_discussion_repair'
    ? COURSEWARE_VERIFIER : COURSEWARE_CREATOR;
  const coursewareRole = (getMiraSelectedModelPolicyId() === MIRA_FLASH_CANDIDATE_MODEL_POLICY_ID
    || (getMiraSelectedModelPolicyId() === MIRA_PRO_CURRENT_FLASH_MODEL_POLICY_ID && legacyRole === COURSEWARE_VERIFIER))
    ? { ...legacyRole, modelId: MIRA_DEEPSEEK_CURRENT_FLASH_MODEL_ID } : legacyRole;
  const resolved = await resolveModel({ stage: coursewareRole.stage, scope: 'courseware-authoring' });
  if (
    resolved.providerId !== coursewareRole.providerId ||
    resolved.modelId !== coursewareRole.modelId ||
    (isProviderKeyRequired(resolved.providerId) && !resolved.apiKey)
  ) {
    throw new MiraCoursewareProviderError(
      'provider_unavailable',
      'OpenMAIC courseware model is not configured',
    );
  }

  const responseFormat = responseJsonSchema
    ? {
        type: 'json' as const,
        schema: responseJsonSchema as never,
        name: `mira_courseware_${phase}`,
      }
    : { type: 'json' as const };
  const coursewareModel = wrapLanguageModel({
    model: resolved.model as Parameters<typeof wrapLanguageModel>[0]['model'],
    middleware: defaultSettingsMiddleware({ settings: { responseFormat } }),
  });
  copyModelTransportIdentity(resolved.model, coursewareModel);
  const timeoutSignal = AbortSignal.timeout(COURSEWARE_CALL_TIMEOUT_MS);
  const abortSignal = callerSignal ? AbortSignal.any([callerSignal, timeoutSignal]) : timeoutSignal;
  abortSignal.throwIfAborted();
  const retryCount = phase === 'learner_discussion_repair' ? 0 : RATE_LIMIT_RETRY_COUNT;
  for (let attempt = 0; attempt <= retryCount; attempt += 1) {
    try {
      const result = await callLLM(
        {
          model: coursewareModel,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: coursewareRole.temperature,
          maxOutputTokens: Math.min(resolved.modelInfo?.outputWindow || 8_000, 8_000),
          maxRetries: 0,
          abortSignal,
        },
        'mira-courseware-provider',
        undefined,
        COURSEWARE_THINKING_DISABLED,
      );
      // The caller may reject JSON or a later checkpoint. Preserve paid output
      // before those checks without changing the public provider contract.
      const archive = {
        schemaVersion: 'mira.openmaic.courseware-provider-response.v1',
        requestId, phase, inputSha256: qualitySha(body),
        providerId: resolved.providerId, requestedModelId: resolved.modelId,
        ...getModelTransportIdentity(resolved.model),
        responseId: result.response?.id ?? null,
        responseModelId: result.response?.modelId ?? null,
        content: result.text, usage: result.totalUsage ?? result.usage,
      };
      const archiveFolder = resolve('data/formal-courseware-provider-responses', qualitySha({requestId, phase}));
      await mkdir(archiveFolder, {recursive: true, mode: 0o700});
      const archiveFile = await open(join(archiveFolder, `${qualitySha(archive)}.json`), 'wx', 0o600);
      try {
        await archiveFile.writeFile(JSON.stringify(archive));
        await archiveFile.sync();
      } finally {
        await archiveFile.close();
      }
      const content = result.text.trim();
      if (!content) {
        throw new MiraCoursewareProviderError('provider_failed', 'Provider returned no content');
      }
      const usage = result.totalUsage ?? result.usage;
      const inputTokens = tokenCount(usage?.inputTokens);
      const outputTokens = tokenCount(usage?.outputTokens);
      const responseId = String(result.response?.id || '');
      const providerRequestIdHash = createHash('sha256')
        .update(`${requestId}:${phase}:${responseId || content.length}`)
        .digest('hex');
      return {
        schemaVersion: MIRA_COURSEWARE_PROVIDER_SCHEMA,
        requestId,
        phase,
        content,
        providerRequestIdHash,
        inputTokens,
        outputTokens,
        billingEvidence: inputTokens !== null || outputTokens !== null ? 'reported' : 'unknown',
      };
    } catch (error) {
      if (error instanceof MiraCoursewareProviderError) throw error;
      if (providerStatus(error) === 429) {
        const retryAfterSeconds =
          providerRetryAfterSeconds(error) ?? DEFAULT_RATE_LIMIT_RETRY_AFTER_SECONDS;
        if (attempt < retryCount) {
          try {
            await waitForRateLimitRetry(retryAfterSeconds * 1_000, abortSignal);
          } catch {
            throw new MiraCoursewareProviderError(
              'provider_failed',
              'Courseware Provider call failed',
            );
          }
          continue;
        }
        throw new MiraCoursewareProviderError(
          'provider_rejected',
          'Courseware Provider rejected the request',
        );
      }
      if (isDefinitiveProviderRejection(error)) {
        throw new MiraCoursewareProviderError(
          'provider_rejected',
          'Courseware Provider rejected the request',
        );
      }
      throw new MiraCoursewareProviderError('provider_failed', 'Courseware Provider call failed');
    }
  }
  throw new MiraCoursewareProviderError('provider_failed', 'Courseware Provider call failed');
}
