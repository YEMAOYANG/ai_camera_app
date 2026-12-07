/** Server-owned courseware connection override; never selected by request headers. */
import {
  AUTOROUTER_DEEPSEEK_MODELS,
  describeDeepSeekService,
  isAutoRouterDeepSeekEndpoint,
} from '@/lib/ai/deepseek-service';
import { setModelTransportIdentity } from '@/lib/ai/model-transport-identity';
import { getProvider } from '@/lib/ai/providers';
import type { ProviderId } from '@/lib/types/provider';

export function resolveMiraAuthoringConnection(providerId: string, modelId: string) {
  if (providerId !== 'deepseek') return undefined;
  const service = process.env.MIRA_OPENMAIC_AUTHORING_DEEPSEEK_SERVICE?.trim();
  if (!service || service === 'inherit') return undefined;
  if (service !== 'autorouter') throw new Error('MIRA_AUTHORING_SERVICE_INVALID');
  const apiKey = process.env.AUTOROUTER_DEEPSEEK_API_KEY?.trim();
  const baseUrl = process.env.AUTOROUTER_DEEPSEEK_BASE_URL?.trim();
  if (!apiKey || !baseUrl || !isAutoRouterDeepSeekEndpoint(baseUrl)
    || !/^\/v1\/?$/.test(new URL(baseUrl).pathname))
    throw new Error('MIRA_AUTHORING_SERVICE_UNAVAILABLE');
  if (!Object.prototype.hasOwnProperty.call(AUTOROUTER_DEEPSEEK_MODELS, modelId))
    throw new Error('MIRA_AUTHORING_MODEL_UNSUPPORTED');
  return { apiKey, baseUrl };
}

export function attachModelTransportIdentity(
  model: unknown,
  providerId: string,
  modelId: string,
  baseUrl?: string,
): void {
  if (!model || typeof model !== 'object') return;
  if (providerId !== 'deepseek') return;
  const endpoint =
    baseUrl ||
    getProvider(providerId as ProviderId)?.defaultBaseUrl ||
    'https://api.deepseek.com/v1';
  const service = describeDeepSeekService(endpoint);
  setModelTransportIdentity(model, {
    providerService: service.service,
    providerHost: new URL(endpoint).hostname,
    wireModelId: service.wireModels[modelId] || modelId,
  });
}

export function getMiraAuthoringModelService() {
  const connection = resolveMiraAuthoringConnection('deepseek', 'deepseek-v4-pro');
  return connection
    ? { scope: 'courseware-authoring', service: 'autorouter', host: 'api.autorouter.top',
        wireModels: AUTOROUTER_DEEPSEEK_MODELS, automaticFallback: false }
    : { scope: 'courseware-authoring', service: 'inherit', automaticFallback: false };
}
