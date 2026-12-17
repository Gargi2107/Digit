import { setTimeout as sleep } from 'node:timers/promises';
import { createPortfolioApi } from './api/portfolio-api.mjs';

try {
  process.loadEnvFile('.env.local');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
if (!process.env.DIGIT_DATABASE_URL) throw new Error('Set DIGIT_DATABASE_URL before starting the stock worker.');
const worker = createPortfolioApi({
  databaseUrl: process.env.DIGIT_DATABASE_URL,
  databaseCaFile: process.env.DIGIT_DATABASE_CA_FILE || new URL('../supabase-ca.crt', import.meta.url),
  brokerUrl: process.env.DIGIT_MOCK_BROKER_URL,
  brokerPath: process.env.DIGIT_MOCK_BROKER_PATH || '/orders',
  brokerHeaders: process.env.VERCEL_AUTOMATION_BYPASS_SECRET
    ? { 'x-vercel-protection-bypass': process.env.VERCEL_AUTOMATION_BYPASS_SECRET } : undefined,
});
let stopping = false;
process.on('SIGTERM', () => { stopping = true; });
process.on('SIGINT', () => { stopping = true; });
try {
  while (!stopping) {
    try {
      if (await worker.processNext()) continue;
    } catch (error) {
      console.error('Stock order worker failed:', error.code ?? error.name);
    }
    await sleep(1000);
  }
} finally {
  await worker.close();
}
