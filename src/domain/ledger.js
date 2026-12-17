import { canPaperTrade, orderPrice, orderValue, paperAsset } from './paperAssets.js';

export const startingCash = 100_000_000;
export const emptyPortfolio = () => ({ cash: startingCash, positions: {}, orders: [] });

export function executeTrade(portfolio, { symbol, side, quantity, quote, mode }) {
  const asset = paperAsset(symbol);
  if (!asset || !['buy', 'sell'].includes(side)) throw new Error('Choose a valid investment and action.');
  if (!Number.isSafeInteger(quantity) || quantity < 1) throw new Error('Enter a valid positive quantity.');
  if (!canPaperTrade(asset, side, quote, mode)) throw new Error('This order needs a valid reference price and an eligible investment.');

  return applyPricedTrade(portfolio, { symbol, side, quantity, price: orderPrice(asset, quote), quoteTime: quote.time });
}

export function applyPricedTrade(portfolio, { symbol, side, quantity, price, quoteTime }) {
  const asset = paperAsset(symbol);
  const total = orderValue(asset, price, quantity);
  if (!Number.isSafeInteger(total) || total < 1) throw new Error('Order amount is out of range.');

  const current = portfolio.positions[symbol] ?? { quantity: 0, cost: 0 };
  const positions = { ...portfolio.positions };
  let cash = portfolio.cash;
  let realized = null;
  if (side === 'buy') {
    if (cash < total) throw new Error('This order exceeds your available virtual cash.');
    if (!Number.isSafeInteger(current.quantity + quantity) || !Number.isSafeInteger(current.cost + total)) throw new Error('The resulting holding is out of range.');
    positions[symbol] = { quantity: current.quantity + quantity, cost: current.cost + total };
    cash -= total;
  } else {
    if (current.quantity < quantity) throw new Error(asset.type === 'stock' ? `You hold ${current.quantity} shares of ${symbol}.` : 'This redemption exceeds your available units.');
    const remaining = current.quantity - quantity;
    const soldCost = Math.round(current.cost * (quantity / current.quantity));
    realized = total - soldCost;
    if (remaining) positions[symbol] = { quantity: remaining, cost: current.cost - soldCost };
    else delete positions[symbol];
    cash += total;
    if (!Number.isSafeInteger(cash)) throw new Error('The resulting virtual cash balance is out of range.');
  }

  const order = {
    id: globalThis.crypto.randomUUID(), symbol, side, quantity, price, total, realized,
    time: Date.now(), quoteTime,
  };
  return { cash, positions, orders: [order, ...portfolio.orders] };
}
