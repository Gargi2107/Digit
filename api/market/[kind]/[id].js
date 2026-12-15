import { marketApi } from '../../../server/api/market-api.mjs';

export default function handler(request, response) {
  return marketApi(request, response, () => {
    response.writeHead(404, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: 'Market endpoint not found.' }));
  });
}
