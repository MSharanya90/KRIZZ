import 'dotenv/config';

const nodeEnv = process.env.NODE_ENV || 'development';
const storageMode = (process.env.STORAGE_MODE || 'prisma').toLowerCase();

function parseOrigins(raw) {
  if (!raw) return ['http://localhost:5173', 'http://127.0.0.1:5173'];
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (secret && secret.length >= 16) return secret;
  if (nodeEnv === 'production') {
    throw new Error('JWT_SECRET must be set to a strong secret (16+ chars) in production.');
  }
  return 'dev-only-insecure-krikbuzz-secret-change-in-prod';
}

export const env = {
  nodeEnv,
  isProd: nodeEnv === 'production',
  isTest: nodeEnv === 'test',
  port: Number(process.env.PORT) || 4000,
  storageMode,
  databaseUrl: process.env.DATABASE_URL || '',
  redisUrl: process.env.REDIS_URL || '',
  corsOrigins: parseOrigins(process.env.CORS_ORIGIN),
  jwtSecret: getJwtSecret(),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  simulatorEnabled: process.env.SIMULATOR_ENABLED !== 'false',
  simulatorIntervalMs: Math.max(500, Number(process.env.SIMULATOR_INTERVAL_MS) || 3000),
  simulatorMatchId: process.env.SIMULATOR_MATCH_ID || 'demo',
  inningsBreakMs: Math.max(1000, Number(process.env.INNINGS_BREAK_MS) || 9000),
  matchResetMs: Math.max(1000, Number(process.env.MATCH_RESET_MS) || 15000),
  aiProvider: (process.env.AI_PROVIDER || 'gemini').toLowerCase(),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
  groqApiKey: process.env.GROQ_API_KEY || '',
  groqModel: process.env.GROQ_MODEL || 'llama-3.1-8b-instant',
  aiTimeoutMs: Math.max(1000, Number(process.env.AI_TIMEOUT_MS) || 4000),
  adminEmail: process.env.ADMIN_EMAIL || '',
  adminPassword: process.env.ADMIN_PASSWORD || '',
  adminName: process.env.ADMIN_NAME || 'Match Admin',
};
