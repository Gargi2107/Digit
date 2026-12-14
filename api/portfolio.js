import { fileURLToPath } from 'node:url';
import { createPortfolioApi } from '../server/api/portfolio-api.mjs';

const portfolio = createPortfolioApi({
  databaseUrl: process.env.DIGIT_DATABASE_URL,
  firebaseProjectId: process.env.DIGIT_FIREBASE_PROJECT_ID,
  databaseCaFile: process.env.DIGIT_DATABASE_CA_FILE
    || fileURLToPath(new URL('../supabase-ca.crt', import.meta.url)),
  brokerUrl: process.env.DIGIT_MOCK_BROKER_URL,
});

export default function handler(request, response) {
  return portfolio.middleware(request, response, () => {
    response.writeHead(404, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: 'Portfolio endpoint not found.' }));
  });
}
