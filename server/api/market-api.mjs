import { stockBySymbol } from '../../src/domain/instruments.js';

const cache = new Map();
const pending = new Map();
const minute = 60_000;

async function cached(key, ttl, load) {
  const previous = cache.get(key);
  if (previous?.expires > Date.now()) return previous.value;
  if (pending.has(key)) return pending.get(key);
  if (pending.size >= 40) throw new Error('Market data service is busy. Try again shortly.');
  const request = (async () => {
    try {
      const value = await load();
      cache.delete(key);
      cache.set(key, { value, expires: Date.now() + ttl });
      if (cache.size > 200) cache.delete(cache.keys().next().value);
      return value;
    } catch (error) {
      if (previous?.expires > Date.now() - 24 * 60 * minute) {
        return { ...previous.value, stale: true };
      }
      throw error;
    } finally {
      pending.delete(key);
    }
  })();
  pending.set(key, request);
  return request;
}

async function json(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(6500),
    headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 DigitMarketResearch/1.0' },
  });
  if (!response.ok) throw new Error('Data provider is temporarily unavailable.');
  return response.json();
}

const indiaDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });
const positive = value => Number.isFinite(value) && value > 0;

export function normalizeStock(result) {
  const meta = result?.meta;
  const series = result?.indicators?.quote?.[0];
  if (meta?.currency !== 'INR' || !series) throw new Error('This NSE quote is unavailable.');
  const candles = (result.timestamp ?? []).flatMap((timestamp, index) => {
    const close = series.close?.[index];
    return Number.isFinite(timestamp) && positive(close) ? [{
      time: timestamp * 1000, close,
      open: series.open?.[index], high: series.high?.[index], low: series.low?.[index],
      volume: series.volume?.[index],
    }] : [];
  }).sort((a, b) => a.time - b.time);
  const latest = candles.at(-1);
  if (!latest) throw new Error('No price history is available for this stock.');

  const hasQuote = positive(meta.regularMarketPrice) && positive(meta.regularMarketTime)
    && meta.regularMarketTime * 1000 >= latest.time;
  const time = hasQuote ? meta.regularMarketTime * 1000 : latest.time;
  const price = hasQuote ? meta.regularMarketPrice : latest.close;
  const asOfDay = indiaDay.format(time);
  const previous = candles.findLast(candle => indiaDay.format(candle.time) < asOfDay)?.close ?? null;
  const session = indiaDay.format(latest.time) === asOfDay ? latest : {};

  return {
    price, time, previous, candles,
    open: session.open, high: session.high, low: session.low, volume: session.volume,
    yearHigh: meta.fiftyTwoWeekHigh, yearLow: meta.fiftyTwoWeekLow,
    source: 'Yahoo Finance', stale: false,
  };
}

async function stockQuote(symbol) {
  for (const host of ['query1', 'query2']) {
    try {
      const payload = await json(`https://${host}.finance.yahoo.com/v8/finance/chart/${symbol}.NS?range=1y&interval=1d`);
      return normalizeStock(payload.chart?.result?.[0]);
    } catch {
      // Both hosts serve the same feed. Retry once through the alternate host.
    }
  }
  throw new Error('The stock feed is unavailable. Retry or switch to sample data.');
}

export function getStockQuote(symbol) {
  if (!Object.hasOwn(stockBySymbol, symbol)) throw new Error('Stock not found.');
  return cached(`stock:${symbol}`, 5 * minute, () => stockQuote(symbol));
}

export function normalizeFund(payload) {
  const points = (payload?.data ?? []).flatMap(record => {
    const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(record.date);
    const nav = Number(record.nav);
    return match && positive(nav) ? [{ time: Date.UTC(+match[3], +match[2] - 1, +match[1]), close: nav }] : [];
  }).sort((a, b) => a.time - b.time);
  if (!points.length || !payload.meta?.scheme_name) throw new Error('No NAV history is available for this scheme.');
  const latest = points.at(-1);
  return {
    meta: payload.meta, price: latest.close, time: latest.time,
    previous: points.at(-2)?.close ?? null,
    candles: points.filter(point => point.time >= latest.time - 370 * 86_400_000),
    source: 'MFapi.in', stale: false,
  };
}

export function getFundQuote(id) {
  return cached(`fund:${id}`, 30 * minute, async () =>
    normalizeFund(await json(`https://api.mfapi.in/mf/${id}`))
  );
}

export async function marketApi(request, response, next) {
  const url = new URL(request.url, 'http://localhost');
  if (!url.pathname.startsWith('/api/market/')) return next();
  const send = (status, payload) => {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify(payload));
  };
  if (request.method !== 'GET') return send(405, { error: 'Use GET for market data.' });

  const [, , , kind, id, extra] = url.pathname.split('/');
  try {
    if (extra === undefined && kind === 'stocks' && Object.hasOwn(stockBySymbol, id)) {
      return send(200, await getStockQuote(id));
    }
    if (extra === undefined && kind === 'funds' && /^\d{5,8}$/.test(id ?? '')) {
      return send(200, await getFundQuote(id));
    }
    if (extra === undefined && kind === 'funds' && id === 'search') {
      const query = url.searchParams.get('q')?.trim().toLowerCase() ?? '';
      if (query.length < 2 || query.length > 85) return send(400, { error: 'Enter 2–85 characters to search funds.' });
      return send(200, await cached(`search:${query}`, 30 * minute, async () => {
        const data = await json(`https://api.mfapi.in/mf/search?q=${encodeURIComponent(query)}`);
        if (!Array.isArray(data)) throw new Error('Mutual fund search is temporarily unavailable.');
        return { results: data.slice(0, 30) };
      }));
    }
    return send(404, { error: 'Instrument or market endpoint not found.' });
  } catch (error) {
    return send(502, { error: error.message || 'The data provider is temporarily unavailable.' });
  }
}
