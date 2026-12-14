import { stockBySymbol } from './instruments.js';
import { tradableQuote } from './market.js';

export const treasurySource = 'https://www.rbi.org.in/SCRIPTs/BS_PressReleaseDisplay.aspx?prid=64155';
const issue = Date.parse('2026-12-10T00:00:00+05:30');
const auction = Date.parse('2026-12-09T00:00:00+05:30');
export const treasuryBills = [[91, 98.4911, 6.1449], [182, 96.7912, 6.6486], [364, 93.695, 6.7478]]
  .map(([days, price, yieldPercent]) => ({
    symbol: `TBILL:20261210:${days}`, name: `${days}-day Treasury bill`, price, yieldPercent,
    maturity: issue + days * 86_400_000, auction, issue,
  }));

export function paperAsset(symbol) {
  if (typeof symbol !== 'string') return null;
  if (Object.hasOwn(stockBySymbol, symbol)) return { ...stockBySymbol[symbol], type: 'stock', units: 1, scale: 100, to: `/stocks/${symbol}` };
  if (/^MF:\d{5,8}$/.test(symbol)) return { symbol, name: 'Fund ' + symbol.slice(3), type: 'fund', units: 1_000_000, scale: 10_000, to: `/mutualfunds/${symbol.slice(3)}` };
  const bill = treasuryBills.find(item => item.symbol === symbol);
  return bill ? { ...bill, type: 'bill', units: 1, scale: 10_000, to: `/bonds?bill=${encodeURIComponent(symbol)}` } : null;
}

export function billQuote(asset, now = Date.now()) {
  const mature = now >= asset.maturity;
  return { price: mature ? 100 : asset.price, time: mature ? asset.maturity : asset.auction, source: 'RBI auction' };
}

export function canPaperTrade(asset, side, quote, mode, now = Date.now()) {
  if (!asset || !['buy', 'sell'].includes(side)) return false;
  if (asset.type === 'stock') return tradableQuote(quote, mode, now);
  if (mode !== 'market' || !Number.isFinite(quote?.price) || quote.price <= 0 || quote.stale) return false;
  if (asset.type === 'fund') return quote.source === 'MFapi.in' && quote.time <= now && now - quote.time < 7 * 86_400_000;
  const expected = billQuote(asset, now);
  return now >= asset.issue && (side === 'sell') === (now >= asset.maturity) &&
    quote.source === expected.source && quote.price === expected.price && quote.time === expected.time;
}

export function orderPrice(asset, quote) {
  return Math.round(quote?.price * asset.scale);
}

export function orderValue(asset, price, quantity) {
  if (!Number.isSafeInteger(price) || price < 1 || !Number.isSafeInteger(quantity) || quantity < 1) return NaN;
  const divisor = BigInt(asset.scale * asset.units);
  return Number((BigInt(price) * BigInt(quantity) * 100n + divisor / 2n) / divisor);
}

export function unitsForCash(asset, price, cash) {
  if (!Number.isSafeInteger(price) || price < 1 || !Number.isSafeInteger(cash) || cash < 1) return NaN;
  return Number(BigInt(cash) * BigInt(asset.scale * asset.units) / (BigInt(price) * 100n));
}

export function orderLabel(asset, side) {
  if (asset?.type === 'fund') return side === 'buy' ? 'Invest' : 'Redeem';
  if (asset?.type === 'bill' && side === 'sell') return 'Redeem';
  return side === 'buy' ? 'Buy' : 'Sell';
}
