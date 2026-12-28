import { createLlmClient } from '../../../../src/modules/analysis/llm/createLlmClient';
import { OllamaClient } from '../../../../src/modules/analysis/llm/ollamaClient';

describe('createLlmClient', () => {
  const config = {
    OLLAMA_URL: 'http://ollama.test:11434',
    OLLAMA_MODEL: 'llama3.1:8b',
    LLM_TIMEOUT_MS: 2000,
  };

  it('builds an Ollama client from the settings', () => {
    const client = createLlmClient(config);
    expect(client).toBeInstanceOf(OllamaClient);
    expect(client.model).toBe('llama3.1:8b');
  });

  it('sends requests to the configured URL', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ message: { content: '{}' } }), { status: 200 }),
      );

    await createLlmClient(config, fetchMock as unknown as typeof fetch).complete({
      messages: [],
      schema: {},
    });

    expect(fetchMock.mock.calls[0][0]).toBe('http://ollama.test:11434/api/chat');
  });
});
