/** Loads src/config/env with the given variables, without leaking them to other tests. */
function loadEnv(vars: Record<string, string | undefined>) {
  const saved = { ...process.env };
  Object.assign(process.env, vars);
  for (const [key, value] of Object.entries(vars)) if (value === undefined) delete process.env[key];
  try {
    let loaded: typeof import('../../../src/config/env');
    jest.isolateModules(() => {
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
