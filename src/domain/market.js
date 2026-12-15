const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const integer = new Intl.NumberFormat('en-IN');
const date = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const dateTime = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata',
});

export const inr = amount => Number.isFinite(amount) ? money.format(amount) : '—';
export const number = amount => Number.isFinite(amount) ? integer.format(amount) : '—';
export const day = time => date.format(time);
export const updatedAt = time => dateTime.format(time) + ' IST';
export const percent = value => Number.isFinite(value) ? `${value > 0 ? '+' : ''}${value.toFixed(2)}%` : '—';
export const change = (price, base) => Number.isFinite(price) && base > 0 ? (price - base) / base * 100 : null;
export const direction = value => value > 0 ? 'up' : value < 0 ? 'down' : '';

export const ranges = { '1M': 30, '3M': 90, '6M': 180, '1Y': 365 };
export function rangePoints(candles, range) {
  const cutoff = (candles.at(-1)?.time ?? 0) - ranges[range] * 86_400_000;
  return candles.filter(point => point.time >= cutoff);
}

export function sampleStock(stock) {
  const end = Date.UTC(2025, 5, 30, 10);
  const phase = stock.symbol.charCodeAt(0) / 4 + stock.symbol.length;
  const candles = [];
  for (let index = 365; index >= 0; index--) {
    const time = end - index * 86_400_000;
    const weekday = new Date(time).getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    const trend = 1 - index / 2400 + 0.033 * (Math.sin(index / 13 + phase) - Math.sin(phase));
    const ripple = 0.01 * (Math.cos(index * 2.17 + phase) - Math.cos(phase));
    const close = Math.round(stock.samplePrice * (trend + ripple) * 100) / 100;
    candles.push({
      time, close, open: close * 0.995, high: close * 1.008, low: close * 0.99,
      volume: Math.round(600_000 + phase * 100_000 + 400_000 * Math.abs(Math.sin(index + phase))),
    });
  }
  const latest = candles.at(-1);
  return {
    ...latest, candles, price: latest.close, previous: candles.at(-2).close,
    yearHigh: Math.max(...candles.map(point => point.high)),
    yearLow: Math.min(...candles.map(point => point.low)),
    source: 'Sample data',
  };
}

export function tradableQuote(quote, mode, now = Date.now()) {
  return Boolean(quote && Number.isFinite(quote.price) && quote.price > 0 && (
    mode === 'sample' ? quote.source === 'Sample data'
      : mode === 'market' && quote.source === 'Yahoo Finance' && !quote.stale
        && Number.isFinite(quote.time) && quote.time <= now + 60_000 && now - quote.time < 7 * 86_400_000
  ));
}
