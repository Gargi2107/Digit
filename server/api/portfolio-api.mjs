import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import pg from 'pg';
import { getFundQuote, getStockQuote } from './market-api.mjs';
import { executeTrade, emptyPortfolio, startingCash } from '../../src/domain/ledger.js';
import { sampleStock } from '../../src/domain/market.js';
import { billQuote, canPaperTrade, orderPrice, paperAsset } from '../../src/domain/paperAssets.js';

const firebaseKeys = createRemoteJWKSet(new URL(
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
));
const requestIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function verifyUser(authorization, projectId) {
  const match = /^Bearer ([^\s]+)$/i.exec(authorization ?? '');
  if (!match) throw new Error('Missing sign-in token.');
  const { payload } = await jwtVerify(match[1], firebaseKeys, {
    algorithms: ['RS256'], issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId, requiredClaims: ['exp', 'iat', 'sub', 'auth_time'],
  });
  const now = Math.floor(Date.now() / 1000);
  if (!payload.sub || payload.sub.length > 128 || payload.iat > now ||
      !Number.isFinite(payload.auth_time) || payload.auth_time > now) {
    throw new Error('Invalid sign-in token.');
  }
  return payload.sub;
}

async function readOrder(request) {
  let length = 0;
  const chunks = [];
  for await (const chunk of request) {
    length += chunk.length;
    if (length > 4096) throw new Error('Order request is too large.');
    chunks.push(chunk);
  }
  const trade = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!trade || !paperAsset(trade.symbol) ||
      !['buy', 'sell'].includes(trade.side) || !Number.isSafeInteger(trade.quantity) || trade.quantity < 1 ||
      !Number.isSafeInteger(trade.price) || trade.price < 1 || !requestIdPattern.test(trade.requestId ?? '')) {
    throw new Error('Enter a valid investment, order side, and quantity.');
  }
  return trade;
}

async function readPortfolio(pool, uid, mode) {
  const result = await pool.query(
    `select cash, coalesce((select jsonb_object_agg(symbol, jsonb_build_object('quantity', quantity, 'cost', cost))
       from digit.holdings where portfolio_id = p.id), '{}'::jsonb) as positions,
       coalesce((select jsonb_agg(jsonb_build_object('id', id, 'symbol', symbol, 'side', side, 'quantity', quantity,
         'price', price, 'total', total, 'realized', realized, 'time', time, 'quoteTime', quote_time)
         order by time desc, id) from digit.orders where portfolio_id = p.id), '[]'::jsonb) as orders
       from digit.portfolios p where firebase_uid = $1 and mode = $2`, [uid, mode],
  );
  const row = result.rows[0];
  return row ? { ...row, cash: Number(row.cash) } : emptyPortfolio();
}

async function requestMockFill(broker, walletId, trade) {
  const reference = createHash('sha256').update(`${walletId}:${trade.requestId}`).digest('hex');
  const { symbol, side, quantity, price } = trade;
  const response = await fetch(new URL(broker.path, broker.url), {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...broker.headers },
    redirect: 'error',
    body: JSON.stringify({ reference, symbol, side, quantity, price }),
    signal: AbortSignal.timeout(2000),
  });
  const fill = response.ok ? await response.json() : null;
  if (fill?.status !== 'filled' || fill.reference !== reference || fill.symbol !== symbol ||
      fill.side !== side || fill.quantity !== quantity || fill.price !== price ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(fill.orderId ?? '')) {
    throw new Error('The mock broker did not confirm the order.');
  }
  return fill.orderId;
}

async function placeOrder(pool, uid, mode, trade, broker) {
  const completed = await pool.query(
    `select symbol, side, quantity, price from digit.orders o join digit.portfolios p on p.id = o.portfolio_id
     where p.firebase_uid = $1 and p.mode = $2 and o.request_id = $3`, [uid, mode, trade.requestId],
  );
  if (completed.rowCount) return verifyRetry(completed.rows[0], trade);

  let quote;
  const asset = paperAsset(trade.symbol);
  try {
    if (asset.type === 'fund') quote = await getFundQuote(asset.symbol.slice(3));
    else if (asset.type === 'bill') quote = billQuote(asset);
    else quote = mode === 'sample' ? sampleStock(asset) : await getStockQuote(asset.symbol);
  } catch {
    return 'The reference price is temporarily unavailable. Try again shortly.';
  }
  if (!canPaperTrade(asset, trade.side, quote, mode) || orderPrice(asset, quote) !== trade.price) {
    return 'This order is unavailable at the reviewed price. Refresh the page and review the order again.';
  }

  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(
      'insert into digit.portfolios (firebase_uid, mode, cash) values ($1, $2, $3) on conflict do nothing',
      [uid, mode, startingCash],
    );
    const { rows: [wallet] } = await client.query(
      'select id, cash from digit.portfolios where firebase_uid = $1 and mode = $2 for update', [uid, mode],
    );
    const existing = await client.query(
      'select symbol, side, quantity, price from digit.orders where portfolio_id = $1 and request_id = $2',
      [wallet.id, trade.requestId],
    );
    if (existing.rowCount) {
      await client.query('commit');
      return verifyRetry(existing.rows[0], trade);
    }
    const { rows: [holding] } = await client.query(
      'select quantity, cost from digit.holdings where portfolio_id = $1 and symbol = $2', [wallet.id, trade.symbol],
    );
    const positions = holding ? { [trade.symbol]: { quantity: Number(holding.quantity), cost: Number(holding.cost) } } : {};
    let next;
    try {
      next = executeTrade({ cash: Number(wallet.cash), positions, orders: [] }, { ...trade, mode, quote });
    } catch (error) {
      await client.query('rollback');
      return error.message;
    }
    const [order] = next.orders;
    if (asset.type === 'stock') {
      try {
        order.id = await requestMockFill(broker, wallet.id, trade);
      } catch {
        await client.query('rollback');
        return 'The mock broker could not confirm this order. Your portfolio was not updated. Try confirming again.';
      }
    }
    const position = next.positions[trade.symbol];
    if (position) {
      await client.query(
        `insert into digit.holdings (portfolio_id, symbol, quantity, cost) values ($1, $2, $3, $4)
         on conflict (portfolio_id, symbol) do update set quantity = excluded.quantity, cost = excluded.cost`,
        [wallet.id, trade.symbol, position.quantity, position.cost],
      );
    } else {
      await client.query('delete from digit.holdings where portfolio_id = $1 and symbol = $2', [wallet.id, trade.symbol]);
    }
    await client.query(
      `insert into digit.orders (id, portfolio_id, request_id, symbol, side, quantity, price, total, realized, time, quote_time)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [order.id, wallet.id, trade.requestId, order.symbol, order.side, order.quantity, order.price, order.total,
        order.realized, order.time, order.quoteTime],
    );
    await client.query('update digit.portfolios set cash = $1 where id = $2', [next.cash, wallet.id]);
    await client.query('commit');
  } catch (error) {
    await client.query('rollback').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

function verifyRetry(order, trade) {
  if (order.symbol !== trade.symbol || order.side !== trade.side ||
      Number(order.quantity) !== trade.quantity || Number(order.price) !== trade.price) {
    return 'This request already belongs to another order. Review the order again.';
  }
}

export function createPortfolioApi({
  databaseUrl, firebaseProjectId, databaseCaFile, brokerUrl = 'http://127.0.0.1:3100',
  brokerPath = '/orders', brokerHeaders,
}) {
  const broker = { url: brokerUrl, path: brokerPath, headers: brokerHeaders };
  let pool;
  async function middleware(request, response, next) {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname !== '/api/portfolio') return next();
    const send = (status, payload) => {
      response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify(payload));
    };
    const mode = url.searchParams.get('mode');
    if (!['market', 'sample'].includes(mode)) return send(400, { error: 'Choose a portfolio mode.' });
    if (!['GET', 'POST'].includes(request.method)) return send(405, { error: 'Unsupported portfolio request.' });
    if (!databaseUrl || !firebaseProjectId) return send(503, { error: 'Cloud portfolio storage is not configured.' });
    let uid;
    try {
      uid = await verifyUser(request.headers.authorization, firebaseProjectId);
    } catch {
      return send(401, { error: 'Could not verify your session. Sign in again and retry.' });
    }
    let trade;
    if (request.method === 'POST') {
      try { trade = await readOrder(request); }
      catch { return send(400, { error: 'Enter a valid investment, order side, and quantity.' }); }
    }
    try {
      if (!pool) {
        const connection = new URL(databaseUrl);
        pool = new pg.Pool({
          host: connection.hostname, port: Number(connection.port || 5432),
          user: decodeURIComponent(connection.username), password: decodeURIComponent(connection.password),
          database: decodeURIComponent(connection.pathname.slice(1)),
          ssl: {
            rejectUnauthorized: true,
            ...(databaseCaFile && { ca: readFileSync(databaseCaFile, 'utf8') }),
          },
          max: 5, connectionTimeoutMillis: 5000,
        });
        pool.on('error', error => console.error('Digit database pool error:', error.code ?? 'UNKNOWN'));
      }
      if (trade) {
        const error = await placeOrder(pool, uid, mode, trade, broker);
        return error ? send(409, { error }) : send(200, { success: true });
      }
      return send(200, await readPortfolio(pool, uid, mode));
    } catch (error) {
      console.error('Digit portfolio request failed:', error.code ?? 'UNKNOWN');
      return send(503, { error: 'Cloud portfolio storage is temporarily unavailable.' });
    }
  }
  return { middleware, close: () => pool?.end() };
}
