import { AnalysisError } from '../../../../src/modules/analysis/analysis.types';
import { OllamaClient } from '../../../../src/modules/analysis/llm/ollamaClient';

const schema = { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] };
const messages = [
  { role: 'system' as const, content: 'You analyse movie reviews.' },
  { role: 'user' as const, content: 'Great acting.' },
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function clientWith(fetchImpl: jest.Mock) {
  return new OllamaClient({
    baseUrl: 'http://ollama.test:11434/',
    model: 'qwen2.5:7b',
    timeoutMs: 1234,
    fetch: fetchImpl as unknown as typeof fetch,
  });
}

/** Runs the call and returns the AnalysisError it rejects with. */
async function failureOf(promise: Promise<unknown>): Promise<AnalysisError> {
  const error = await promise.then(
    () => {
      throw new Error('expected the call to fail');
    },
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AnalysisError);
  return error as AnalysisError;
}

describe('OllamaClient', () => {
  it('exposes the model name', () => {
    expect(clientWith(jest.fn()).model).toBe('qwen2.5:7b');
  });

  it('calls /api/chat with the messages, the schema as format, and fixed options', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValue(jsonResponse({ message: { role: 'assistant', content: '{"ok":true}' } }));

    await clientWith(fetchMock).complete({ messages, schema });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://ollama.test:11434/api/chat');
    expect(init.method).toBe('POST');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(init.body as string)).toEqual({
      model: 'qwen2.5:7b',
      messages,
      format: schema,
      stream: false,
      options: { temperature: 0, num_ctx: 8192, num_predict: 1024 },
    });
  });

  it("returns the model's raw answer", async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValue(jsonResponse({ message: { role: 'assistant', content: '{"ok":true}' } }));

    await expect(clientWith(fetchMock).complete({ messages, schema })).resolves.toBe('{"ok":true}');
  });

  it('reports MODEL_UNAVAILABLE when Ollama is not running', async () => {
    const fetchMock = jest.fn().mockRejectedValue(new TypeError('fetch failed'));

    const error = await failureOf(clientWith(fetchMock).complete({ messages, schema }));

    expect(error.code).toBe('MODEL_UNAVAILABLE');
    expect(error.message).toContain('http://ollama.test:11434');
  });

  it('reports TIMEOUT when the model takes too long', async () => {
    const timeout = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    const fetchMock = jest.fn().mockRejectedValue(timeout);

    const error = await failureOf(clientWith(fetchMock).complete({ messages, schema }));

    expect(error.code).toBe('TIMEOUT');
    expect(error.message).toContain('1234');
  });

  it('says how to fix it when the model is not downloaded (404)', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValue(jsonResponse({ error: "model 'qwen2.5:7b' not found" }, 404));

    const error = await failureOf(clientWith(fetchMock).complete({ messages, schema }));

    expect(error.code).toBe('MODEL_UNAVAILABLE');
    expect(error.message).toContain('ollama pull qwen2.5:7b');
  });

  it('reports MODEL_UNAVAILABLE for any other HTTP error', async () => {
    const fetchMock = jest.fn().mockResolvedValue(jsonResponse({ error: 'out of memory' }, 500));

    const error = await failureOf(clientWith(fetchMock).complete({ messages, schema }));

    expect(error.code).toBe('MODEL_UNAVAILABLE');
    expect(error.message).toContain('500');
    expect(error.message).toContain('out of memory');
  });

  it.each([
    ['no message', {}],
    ['empty content', { message: { role: 'assistant', content: '   ' } }],
  ])('reports INVALID_OUTPUT for a response with %s', async (_label, body) => {
    const fetchMock = jest.fn().mockResolvedValue(jsonResponse(body));

    const error = await failureOf(clientWith(fetchMock).complete({ messages, schema }));

    expect(error.code).toBe('INVALID_OUTPUT');
  });

  it('reports INVALID_OUTPUT when the response body is not JSON', async () => {
    const fetchMock = jest.fn().mockResolvedValue(new Response('<html>proxy error</html>'));

    const error = await failureOf(clientWith(fetchMock).complete({ messages, schema }));

    expect(error.code).toBe('INVALID_OUTPUT');
  });
});
