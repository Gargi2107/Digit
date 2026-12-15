import { orderPrice, paperAsset } from '../domain/paperAssets.js';

export async function cloudPortfolio(user, mode, trade) {
  const token = await user.getIdToken();
  const response = await fetch(`/api/portfolio?mode=${mode}`, {
    method: trade ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}`, ...(trade && { 'Content-Type': 'application/json' }) },
    body: trade ? JSON.stringify({
      symbol: trade.symbol, side: trade.side, quantity: trade.quantity,
      price: orderPrice(paperAsset(trade.symbol), trade.quote), requestId: trade.requestId,
    }) : undefined,
  });
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('Cloud portfolio storage is unavailable.');
  }
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? 'The portfolio request could not be completed.');
  return payload;
}
