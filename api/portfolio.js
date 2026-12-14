import { fileURLToPath } from 'node:url';
import { createPortfolioApi } from '../server/api/portfolio-api.mjs';

const hostedBroker = !process.env.DIGIT_MOCK_BROKER_URL && process.env.VERCEL_URL;
const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;

const portfolio = createPortfolioApi({
  databaseUrl: process.env.DIGIT_DATABASE_URL,
  firebaseProjectId: process.env.DIGIT_FIREBASE_PROJECT_ID,
  databaseCaFile: process.env.DIGIT_DATABASE_CA_FILE
    || fileURLToPath(new URL('../supabase-ca.crt', import.meta.url)),
  brokerUrl: hostedBroker ? `https://${hostedBroker}` : process.env.DIGIT_MOCK_BROKER_URL,
  brokerPath: hostedBroker ? '/api/mock-broker' : undefined,
  brokerHeaders: hostedBroker && bypass ? { 'x-vercel-protection-bypass': bypass } : undefined,
});

export default function handler(request, response) {
  return portfolio.middleware(request, response, () => {
    response.writeHead(404, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: 'Portfolio endpoint not found.' }));
  });
}
