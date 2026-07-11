import dotenv from 'dotenv';
import path from 'path';
 
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
 
type NodeEnv = 'development' | 'production' | 'test';
 
interface EnvConfig {
  NODE_ENV: NodeEnv;
  PORT: number;
  MONGO_URI: string;
  MONGO_DB_NAME: string;
  CORS_ORIGIN: string;
  LOG_LEVEL: string;
  SHUTDOWN_TIMEOUT_MS: number;
}
 
const REQUIRED_VARS = ['MONGO_URI'] as const;
 
function assertRequiredVars(): void {
  const missing: string[] = [];
 
  for (const key of REQUIRED_VARS) {
    if (!process.env[key] || process.env[key]?.trim() === '') {
      missing.push(key);
    }
  }
 
  if (missing.length > 0) {
    throw new Error(
      `[env] Missing required environment variable(s): ${missing.join(', ')}. ` +
        `Check your .env file against .env.example.`,
    );
  }
}
 
function parseNodeEnv(value: string | undefined): NodeEnv {
  const allowed: NodeEnv[] = ['development', 'production', 'test'];
  if (value && allowed.includes(value as NodeEnv)) {
    return value as NodeEnv;
  }
  return 'development';
}
 
function parseNumber(value: string | undefined, fallback: number, label: string): number {
  if (value === undefined || value.trim() === '') {
    return fallback;
  }
  const parsed = Number(value);
  if (Number.isNaN(parsed)) {
    throw new Error(`[env] Environment variable ${label} must be a valid number, received "${value}"`);
  }
  return parsed;
}
 
assertRequiredVars();
 
export const env: Readonly<EnvConfig> = Object.freeze({
  NODE_ENV: parseNodeEnv(process.env.NODE_ENV),
  PORT: parseNumber(process.env.PORT, 4000, 'PORT'),
  MONGO_URI: process.env.MONGO_URI as string,
  MONGO_DB_NAME: process.env.MONGO_DB_NAME ?? 'learningos',
  CORS_ORIGIN: process.env.CORS_ORIGIN ?? '*',
  LOG_LEVEL: process.env.LOG_LEVEL ?? 'info',
  SHUTDOWN_TIMEOUT_MS: parseNumber(process.env.SHUTDOWN_TIMEOUT_MS, 10000, 'SHUTDOWN_TIMEOUT_MS'),
});
 
export const isProduction = env.NODE_ENV === 'production';
export const isDevelopment = env.NODE_ENV === 'development';
export const isTest = env.NODE_ENV === 'test';