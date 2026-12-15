import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { stockBySymbol } from '../../src/domain/instruments.js';

export function fillMockOrder(order) {
  if (!order || typeof order.reference !== 'string' || !/^[a-f0-9]{64}$/.test(order.reference) ||
      typeof order.symbol !== 'string' || !Object.hasOwn(stockBySymbol, order.symbol) ||
      !['buy', 'sell'].includes(order.side) || !Number.isSafeInteger(order.quantity) || order.quantity < 1 ||
      !Number.isSafeInteger(order.price) || order.price < 1 || !Number.isSafeInteger(order.quantity * order.price)) {
    return null;
  }
  const id = order.reference;
  return {
    status: 'filled',
    orderId: `${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${id.slice(16, 20)}-${id.slice(20, 32)}`,
    reference: order.reference, symbol: order.symbol, side: order.side, quantity: order.quantity, price: order.price,
  };
}

export async function handleMockBroker(request, response, ordersPath = '/orders') {
  const send = (status, payload) => {
    response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify(payload));
  };
  if (request.method === 'GET' && (request.url === '/' || request.url === '/health')) {
    return send(200, { service: 'Digit mock broker', status: 'ok', orders: 'POST /orders' });
  }
  if (request.url !== ordersPath) return send(404, { error: 'Unknown broker endpoint.' });
  if (request.method !== 'POST') return send(405, { error: 'Use POST to submit an order.' });
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > 4096) return send(413, { error: 'Order request is too large.' });
      chunks.push(chunk);
    }
    const fill = fillMockOrder(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    return fill ? send(200, fill) : send(422, { error: 'Invalid stock order.' });
  } catch {
    return send(400, { error: 'Invalid order JSON.' });
  }
}

export function createMockBroker() {
  return createServer((request, response) => handleMockBroker(request, response));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const port = Number(process.env.DIGIT_MOCK_BROKER_PORT ?? 3100);
  createMockBroker().listen(port, '127.0.0.1', () => {
    console.log(`Digit mock broker listening on http://127.0.0.1:${port}/orders`);
  });
}
