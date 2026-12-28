// Keep the developer's own .env out of these tests: it would hide the defaults.
jest.mock('dotenv', () => ({ config: jest.fn() }));

/** Loads src/config/env with the given variables, without leaking them to other tests. */
function loadEnv(vars: Record<string, string | undefined>) {
  const saved = { ...process.env };
  Object.assign(process.env, vars);
  for (const [key, value] of Object.entries(vars)) if (value === undefined) delete process.env[key];
  try {
    let loaded: typeof import('../../../src/config/env') | undefined;
    jest.isolateModules(() => {
      // A fresh copy of the module, so it re-reads process.env.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      loaded = require('../../../src/config/env');
    });
    return loaded!.env;
  } finally {
    process.env = saved;
  }
}

describe('env: ANALYZER', () => {
  beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  it('defaults to the rule-based analyzer, which needs no model', () => {
    expect(loadEnv({ ANALYZER: undefined }).ANALYZER).toBe('rules');
  });

  it.each(['rules', 'llm-basic', 'llm-improved'])('accepts %s', (name) => {
    expect(loadEnv({ ANALYZER: name }).ANALYZER).toBe(name);
  });

  it('rejects an unknown analyzer at startup', () => {
    expect(() => loadEnv({ ANALYZER: 'gpt' })).toThrow('Invalid environment configuration');
  });
});

describe('env: Ollama', () => {
  beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  it('has defaults for a local Ollama', () => {
    const env = loadEnv({
      OLLAMA_URL: undefined,
      OLLAMA_MODEL: undefined,
      LLM_TIMEOUT_MS: undefined,
    });
    expect(env.OLLAMA_URL).toBe('http://127.0.0.1:11434');
    expect(env.OLLAMA_MODEL).toBe('qwen2.5:7b');
    expect(env.LLM_TIMEOUT_MS).toBe(60_000);
  });

  it('reads the settings from the environment', () => {
    const env = loadEnv({
      OLLAMA_URL: 'http://ollama:11434',
      OLLAMA_MODEL: 'llama3.1:8b',
      LLM_TIMEOUT_MS: '5000',
    });
    expect(env).toMatchObject({
      OLLAMA_URL: 'http://ollama:11434',
      OLLAMA_MODEL: 'llama3.1:8b',
      LLM_TIMEOUT_MS: 5000,
    });
  });

  it.each([
    ['a URL that is not a URL', { OLLAMA_URL: 'not a url' }],
    ['a timeout that is not a positive number', { LLM_TIMEOUT_MS: '0' }],
  ])('rejects %s', (_label, vars) => {
    expect(() => loadEnv(vars)).toThrow('Invalid environment configuration');
  });
});
