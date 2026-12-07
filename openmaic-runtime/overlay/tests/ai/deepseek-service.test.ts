import { describe, expect, it } from 'vitest';
import { adaptDeepSeekRequest, adaptDeepSeekJsonSchema, isBailianDeepSeekEndpoint, isOfficialDeepSeekEndpoint } from '@/lib/ai/deepseek-service';

describe('DeepSeek service wire adaptation', () => {
  it('preserves the schema and original prompt when using JSON-object compatibility', () => {
    const schema = { type: 'object', required: ['dimensions', 'objectives'], additionalProperties: false };
    const original = { response_format: { type: 'json_schema', json_schema: { schema } },
      messages: [{ role: 'system', content: 'Review actual classroom evidence.' }, { role: 'user', content: 'course' }] };
    const result = adaptDeepSeekJsonSchema(original);
    expect(result.response_format).toEqual({ type: 'json_object' });
    expect((result.messages as Array<{ content: string }>)[0].content).toContain(JSON.stringify(schema));
    expect((result.messages as Array<{ content: string }>)[0].content).toContain('Review actual classroom evidence.');
    expect(original.messages[0].content).toBe('Review actual classroom evidence.');
    expect(original.response_format.type).toBe('json_schema');
    expect(adaptDeepSeekJsonSchema(result)).toBe(result);
  });
  it('adds the contract as a system message when there was no system prompt', () => {
    const result = adaptDeepSeekJsonSchema({ response_format: { type: 'json_schema', json_schema: { schema: { type: 'object' } } },
      messages: [{ role: 'user', content: 'course' }] });
    expect(result.messages).toEqual([expect.objectContaining({ role: 'system' }), { role: 'user', content: 'course' }]);
  });
  const body = {
    model: 'deepseek-v4-pro',
    thinking: { type: 'disabled' },
    reasoning_effort: 'high',
    stream_options: { include_usage: true },
  };
  it('leaves the official request and credentials path unchanged', () => {
    expect(adaptDeepSeekRequest('https://api.deepseek.com/v1/chat/completions', body)).toBe(body);
  });
  it('adapts readiness and non-streaming requests without mutating the original', () => {
    const result = adaptDeepSeekRequest(
      'https://ws-example.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/chat/completions',
      body,
    );
    expect(result).toEqual({ model: 'deepseek-v4-pro-0813', enable_thinking: false });
    expect(body.thinking.type).toBe('disabled');
  });
  it.each([
    'https://dashscope.aliyuncs.com.attacker.test/compatible-mode/v1',
    'https://attacker.test/compatible-mode/v1',
    'http://dashscope.aliyuncs.com/compatible-mode/v1',
    'https://user:pass@dashscope.aliyuncs.com/compatible-mode/v1',
    'https://dashscope.aliyuncs.com/api/v1',
  ])('does not apply this profile to %s', (url) => {
    expect(isBailianDeepSeekEndpoint(url)).toBe(false);
    expect(adaptDeepSeekRequest(url, body)).toBe(body);
  });
  it('keeps current Flash on the official wire with a preserved JSON contract', () => {
    const schema = { type: 'object', required: ['answer'] };
    const original = { model: 'deepseek-flash', thinking: { type: 'disabled' }, reasoning_effort: 'high',
      stream_options: { include_usage: true }, response_format: { type: 'json_schema', json_schema: { schema } },
      messages: [{ role: 'system', content: 'Teach honestly.' }] };
    const result = adaptDeepSeekRequest('https://api.deepseek.com/v1/chat/completions', original);
    expect(result).toMatchObject({ model: 'deepseek-flash', thinking: { type: 'disabled' }, response_format: { type: 'json_object' } });
    expect(result).not.toHaveProperty('reasoning_effort');
    expect(result).not.toHaveProperty('stream_options');
    expect((result.messages as Array<{ content: string }>)[0].content).toContain(JSON.stringify(schema));
    expect(original).toHaveProperty('reasoning_effort', 'high');
  });
  it('preserves enabled Agent reasoning and streaming usage when allowed', () => {
    const result = adaptDeepSeekRequest('https://api.deepseek.com/chat/completions', {
      model: 'deepseek-flash', thinking: { type: 'enabled' }, stream: true, stream_options: { include_usage: true } });
    expect(result).toMatchObject({ thinking: { type: 'enabled' }, stream_options: { include_usage: true } });
  });
  it.each(['https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
    'https://api.deepseek.com.attacker.test/v1', 'https://user:pass@api.deepseek.com/v1',
    'http://api.deepseek.com/v1', 'https://api.deepseek.com/v1?token=private', 'https://api.deepseek.com:444/v1'])
    ('rejects an unverified endpoint for current Flash: %s', endpoint => {
      expect(isOfficialDeepSeekEndpoint(endpoint)).toBe(false);
      expect(() => adaptDeepSeekRequest(endpoint, { model: 'deepseek-flash' })).toThrow(/requires the official service/);
    });

});
