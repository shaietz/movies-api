// Runs before every test file, before any app code is imported.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-that-is-long-enough';
process.env.JWT_EXPIRES_IN = '1h';
// Whatever the developer's .env says, tests never talk to a real model.
process.env.ANALYZER = 'rules';
