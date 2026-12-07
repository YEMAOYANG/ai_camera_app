import { isServerProviderDisabled, resolveWebSearchApiKey } from '@/lib/server/provider-config';

/** Configuration metadata only: no request, secret, or connectivity claim. */
export function getMiraWebSearchProductionConfig(providerId?: string) {
  // One argument is the legacy Tavily client-key overload. Explicit undefined
  // is essential: the literal provider name must never be treated as a key.
  const supported = providerId === 'brave' || providerId === 'baidu';
  const hasKey = supported && Boolean(resolveWebSearchApiKey(providerId, undefined).trim());
  const searchDisabled = ['0', 'false'].includes(
    process.env.MIRA_OPENMAIC_ENABLE_WEB_SEARCH?.trim().toLowerCase() ?? '',
  );
  const isBrave = providerId === 'brave';
  return {
    schemaVersion: 'mira.openmaic.web-search-production-config.v1',
    providerId: providerId ?? null,
    productionMode: isBrave
      ? hasKey
        ? 'brave_api'
        : 'public_html'
      : providerId === 'baidu' && hasKey
        ? 'baidu_api'
        : null,
    formalProductionConfigured:
      supported && hasKey && !searchDisabled && !isServerProviderDisabled('webSearch', providerId),
    verification: 'configuration_only',
  };
}
