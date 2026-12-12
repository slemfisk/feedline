import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config();

const isStandaloneApi = process.env.STANDALONE_API === 'true';
const rawPort = isStandaloneApi
  ? process.env.API_PORT || '3001'
  : process.env.PORT || process.env.API_PORT || '3000';

export const config = {
  port: Number.parseInt(rawPort, 10) || 3000,
  standaloneApi: isStandaloneApi,
  isProduction: process.env.NODE_ENV === 'production',
  // Improved: configurable bind address; loopback by default outside production.
  host: process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1'),
  databasePath: path.resolve(
    process.cwd(),
    process.env.DATABASE_PATH || './data/feedline.db'
  ),
  allowedOrigin: process.env.ALLOWED_ORIGIN || 'http://localhost:3000',
  userAgent: 'Feedline/1.0 (+https://feedline.local; personal RSS reader)',
  fetchTimeoutMs: 10_000,
  maxResponseBytes: 2 * 1024 * 1024,
  maxRedirects: 5,
};
