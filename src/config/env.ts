import dotenv from 'dotenv';
import { z } from 'zod';
import { ANALYZER_NAMES } from '../modules/analysis/analysis.types';

// quiet: dotenv v17+ otherwise logs "injected env (n) from .env" on every load,
// which floods the test output (once per test file).
dotenv.config({ quiet: true });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  MONGO_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/movie-reviews'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  JWT_EXPIRES_IN: z.string().default('1d'),
  // Which review analyzer runs. Defaults to the rule-based one, which needs no model.
  ANALYZER: z.enum(ANALYZER_NAMES).default('rules'),
  // The local model used by the LLM analyzers.
  OLLAMA_URL: z.url().default('http://127.0.0.1:11434'),
  OLLAMA_MODEL: z.string().min(1).default('qwen2.5:7b'),
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:', z.treeifyError(parsed.error));
  throw new Error('Invalid environment configuration');
}

export const env = parsed.data;
export type Env = typeof env;
