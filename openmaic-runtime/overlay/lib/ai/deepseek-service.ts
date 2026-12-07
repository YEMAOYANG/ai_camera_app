/** Wire adaptation only; contains no credentials or server-only imports. */
export function isBailianDeepSeekEndpoint(baseUrl: string): boolean {
  try {
    const url = new URL(baseUrl);
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      (url.hostname === 'dashscope.aliyuncs.com' ||
        /^[a-z0-9-]+\.cn-beijing\.maas\.aliyuncs\.com$/.test(url.hostname)) &&
      /^\/compatible-mode\/v1(?:\/chat\/completions)?\/?$/.test(url.pathname)
    );
  } catch {
    return false;
  }
}

export const BAILIAN_DEEPSEEK_MODELS: Record<string, string> = {
  'deepseek-v4-pro': 'deepseek-v4-pro-0813',
  'deepseek-v4-flash': 'deepseek-v4-flash-0731',
};

/** Reviewed authoring service: logical current Flash is never the older 0731 model. */
export const AUTOROUTER_DEEPSEEK_MODELS: Record<string, string> = {
  'deepseek-v4-pro': 'deepseek-v4-pro',
  'deepseek-flash': 'deepseek-v4.1-flash',
};
export function isAutoRouterDeepSeekEndpoint(baseUrl: string): boolean {
  try {
    const url = new URL(baseUrl);
    return url.protocol === 'https:' && url.hostname === 'api.autorouter.top'
      && !url.username && !url.password && !url.port && !url.search && !url.hash
      && /^\/v1(?:\/chat\/completions)?\/?$/.test(url.pathname);
  } catch { return false; }
}

/** Current-alias requests are confined to the verified official service. */
export function isOfficialDeepSeekEndpoint(baseUrl: string): boolean {
  try {
    const url = new URL(baseUrl);
    return url.protocol === 'https:' && url.hostname === 'api.deepseek.com'
      && !url.username && !url.password && !url.search && !url.hash
      && (!url.port || url.port === '443')
      && /^\/(?:v1\/?)?(?:chat\/completions\/?)?$/.test(url.pathname);
  } catch { return false; }
}

/** Preserve the required output contract when the endpoint uses JSON mode. */
export function adaptDeepSeekJsonSchema(body: Record<string, unknown>): Record<string, unknown> {
  const format = body.response_format as { type?: string; json_schema?: { schema?: unknown } } | undefined;
  if (format?.type !== 'json_schema' || format.json_schema?.schema === undefined || !Array.isArray(body.messages)) return body;
  const instruction = 'Return one JSON object matching this JSON Schema exactly. '
    + 'Use the specified property names and required fields; do not add commentary or markdown. '
    + 'The server validates this schema and the evidence in the result.\n'
    + JSON.stringify(format.json_schema.schema);
  const messages = [...body.messages];
  const systemIndex = messages.findIndex((message) => message?.role === 'system' && typeof message.content === 'string');
  if (systemIndex >= 0) {
    messages[systemIndex] = { ...messages[systemIndex], content: `${messages[systemIndex].content}\n\n${instruction}` };
  } else {
    messages.unshift({ role: 'system', content: instruction });
  }
  return { ...body, response_format: { type: 'json_object' }, messages };
}

export function adaptDeepSeekRequest(
  endpoint: string,
  body: Record<string, unknown>,
): Record<string, unknown> {
  if (isAutoRouterDeepSeekEndpoint(endpoint)) {
    const model = String(body.model || '');
    if (!Object.prototype.hasOwnProperty.call(AUTOROUTER_DEEPSEEK_MODELS, model))
      throw new Error('AutoRouter authoring model is not registered.');
    const adapted = adaptDeepSeekJsonSchema({ ...body, model: AUTOROUTER_DEEPSEEK_MODELS[model] });
    if ((adapted.thinking as { type?: string } | undefined)?.type === 'disabled') delete adapted.reasoning_effort;
    if (adapted.stream !== true) delete adapted.stream_options;
    return adapted;
  }
  if (body.model === 'deepseek-flash') {
    if (!isOfficialDeepSeekEndpoint(endpoint)) throw new Error('DeepSeek Flash candidate requires the official service.');
    const adapted = adaptDeepSeekJsonSchema({ ...body });
    if ((adapted.thinking as { type?: string } | undefined)?.type === 'disabled') delete adapted.reasoning_effort;
    if (adapted.stream !== true) delete adapted.stream_options;
    return adapted;
  }
  if (!isBailianDeepSeekEndpoint(endpoint)) return body;
  const adapted = { ...body };
  const model = String(body.model || '');
  adapted.model = BAILIAN_DEEPSEEK_MODELS[model] || model;
  const thinking = body.thinking as { type?: string } | undefined;
  if (thinking?.type === 'enabled' || thinking?.type === 'disabled') {
    adapted.enable_thinking = thinking.type === 'enabled';
    delete adapted.thinking;
  }
  if (adapted.enable_thinking === false) delete adapted.reasoning_effort;
  if (adapted.stream !== true) delete adapted.stream_options;
  return adapted;
}

export function describeDeepSeekService(endpoint: string) {
  if (isAutoRouterDeepSeekEndpoint(endpoint)) return {
    service: 'autorouter', wireModels: AUTOROUTER_DEEPSEEK_MODELS, automaticFallback: false,
  };
  const bailian = isBailianDeepSeekEndpoint(endpoint);
  return {
    service: bailian ? 'bailian' : 'official-or-custom',
    wireModels: bailian
      ? BAILIAN_DEEPSEEK_MODELS
      : {
          'deepseek-v4-pro': 'deepseek-v4-pro',
          'deepseek-v4-flash': 'deepseek-v4-flash',
          'deepseek-flash': 'deepseek-flash',
        },
    automaticFallback: false,
  };
}
