import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { marketApi } from './server/api/market-api.mjs';
import { createPortfolioApi } from './server/api/portfolio-api.mjs';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'DIGIT_');
  const portfolio = createPortfolioApi({
    databaseUrl: env.DIGIT_DATABASE_URL,
    databaseCaFile: env.DIGIT_DATABASE_CA_FILE,
    brokerUrl: env.DIGIT_MOCK_BROKER_URL,
    firebaseProjectId: env.DIGIT_FIREBASE_PROJECT_ID,
  });
  function registerApi(server) {
    server.middlewares.use(marketApi);
    server.middlewares.use(portfolio.middleware);
    server.httpServer?.once('close', () => portfolio.close()?.catch(() => {}));
  }
  return {
    plugins: [
      react(),
      {
        name: 'digit-api',
        configureServer: registerApi,
        configurePreviewServer: registerApi,
      },
    ],
  };
});
