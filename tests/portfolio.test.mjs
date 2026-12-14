import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import pg from 'pg';
import { createPortfolioApi } from '../server/api/portfolio-api.mjs';
import { createMockBroker } from '../server/mock-broker/index.mjs';
import { stockBySymbol } from '../src/domain/instruments.js';
import { emptyPortfolio, startingCash } from '../src/domain/ledger.js';
import { sampleStock } from '../src/domain/market.js';
import { billQuote, orderPrice, orderValue, paperAsset, treasuryBills } from '../src/domain/paperAssets.js';

test('paper orders use one consistent portfolio across sessions', async context => {
  const db = new PGlite();
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...await exportJWK(publicKey), kid: 'test-key', alg: 'RS256' };
  const project = 'digit-test';
  const issuer = `https://securetoken.google.com/${project}`;
  const nav = 97.2656;
  const broker = createMockBroker();
  await new Promise(resolve => broker.listen(0, '127.0.0.1', resolve));
  const brokerUrl = `http://127.0.0.1:${broker.address().port}`;
  const realFetch = globalThis.fetch;
  let brokerAvailable = true;
  let forwarded = 0;

  context.after(() => db.close());
  context.after(() => new Promise(resolve => broker.close(resolve)));
  context.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-14T12:00:00Z') });
  context.mock.method(globalThis, 'fetch', async (target, options) => {
    const url = new URL(target.url ?? target);
    if (url.origin === brokerUrl) {
      forwarded++;
      return brokerAvailable ? realFetch(target, options) : Response.json({ error: 'Unavailable' }, { status: 503 });
    }
    if (url.hostname === 'www.googleapis.com') return Response.json({ keys: [jwk] });
    if (url.hostname === 'api.mfapi.in' && url.pathname === '/mf/122639') {
      return Response.json({ meta: { scheme_name: 'Test fund' }, data: [{ date: '14-12-2026', nav: String(nav) }] });
    }
    throw new Error('Unexpected test network request.');
  });

  async function query(sql, values) {
    const result = await db.query(sql, values);
    return { ...result, rowCount: result.rows.length };
  }
  context.mock.method(pg.Pool.prototype, 'query', query);
  context.mock.method(pg.Pool.prototype, 'connect', async () => ({ query, release() {} }));

  const migration = await readFile(new URL('../supabase/migrations/20261214000100_digit_portfolios.sql', import.meta.url), 'utf8');
  await db.exec(migration);
  const { middleware } = createPortfolioApi({ databaseUrl: 'postgres://test:test@localhost/test', firebaseProjectId: project, brokerUrl });
  async function session(uid) {
    return new SignJWT({ auth_time: Math.floor(Date.now() / 1000) })
      .setProtectedHeader({ alg: 'RS256', kid: jwk.kid })
      .setSubject(uid).setAudience(project).setIssuer(issuer).setIssuedAt().setExpirationTime('1h')
      .setJti(crypto.randomUUID()).sign(privateKey);
  }
  async function request(token, mode, trade) {
    const req = Readable.from(trade ? [Buffer.from(JSON.stringify(trade))] : []);
    Object.assign(req, { method: trade ? 'POST' : 'GET', url: `/api/portfolio?mode=${mode}`,
      headers: token ? { authorization: `Bearer ${token}` } : {} });
    let status, body;
    await middleware(req, { writeHead(code) { status = code; }, end(json) { body = JSON.parse(json); } },
      () => assert.fail('Portfolio request did not reach its handler.'));
    return { status, body };
  }
  function order(asset, quote, side, quantity) {
    return { symbol: asset.symbol, side, quantity, price: orderPrice(asset, quote), requestId: crypto.randomUUID() };
  }

  const account = await session('first-user');
  const secondDevice = await session('first-user');
  const otherUser = await session('other-user');
  const stock = paperAsset('RELIANCE');
  const price = sampleStock(stockBySymbol.RELIANCE);
  const stockBuy = order(stock, price, 'buy', 2);

  await context.test('reports broker health on a browser request', async () => {
    for (const path of ['/', '/health']) {
      const response = await realFetch(brokerUrl + path);
      assert.equal(response.status, 200);
      assert.equal((await response.json()).status, 'ok');
    }
  });

  await context.test('rejects requests without a verified identity', async () => {
    assert.equal((await request(null, 'sample')).status, 401);
    assert.equal((await request(null, 'sample', stockBuy)).status, 401);
    assert.equal(forwarded, 0);
  });

  await context.test('rejects insufficient cash without changing the portfolio', async () => {
    const trade = order(stock, price, 'buy', 1_000_000);
    const response = await request(account, 'sample', trade);
    assert.equal(response.status, 409);
    assert.match(response.body.error, /available virtual cash/);
    assert.deepEqual((await request(secondDevice, 'sample')).body, emptyPortfolio());
  });

  await context.test('applies a retried order once and exposes it to a second session', async () => {
    assert.equal((await request(account, 'sample', stockBuy)).status, 200);
    assert.equal((await request(secondDevice, 'sample', stockBuy)).status, 200);
    assert.equal((await request(secondDevice, 'sample', { ...stockBuy, quantity: 1 })).status, 409);
    const { body } = await request(secondDevice, 'sample');
    assert.equal(body.positions.RELIANCE.quantity, 2);
    assert.equal(body.cash, startingCash - orderValue(stock, stockBuy.price, 2));
    assert.equal(body.orders.length, 1);
    assert.equal(forwarded, 1);
    assert.deepEqual((await request(otherUser, 'sample')).body, emptyPortfolio());
    assert.deepEqual((await request(secondDevice, 'market')).body, emptyPortfolio());
  });

  await context.test('preserves the portfolio when the mock broker cannot confirm a fill', async () => {
    const before = (await request(account, 'sample')).body;
    const sell = order(stock, price, 'sell', 1);
    brokerAvailable = false;
    try {
      const response = await request(account, 'sample', sell);
      assert.equal(response.status, 409);
      assert.match(response.body.error, /mock broker could not confirm/);
      assert.deepEqual((await request(secondDevice, 'sample')).body, before);
    } finally {
      brokerAvailable = true;
    }
    assert.equal((await request(account, 'sample', sell)).status, 200);
    assert.equal((await request(secondDevice, 'sample')).body.positions.RELIANCE.quantity, 1);
  });

  await context.test('rejects selling more stock than the portfolio holds', async () => {
    const before = (await request(secondDevice, 'sample')).body;
    assert.equal((await request(account, 'sample', order(stock, price, 'sell', 3))).status, 409);
    assert.deepEqual((await request(secondDevice, 'sample')).body, before);
  });

  await context.test('rejects over-redemption and accepts a fractional fund redemption', async () => {
    const fund = paperAsset('MF:122639');
    const quote = { price: nav };
    assert.equal((await request(account, 'market', order(fund, quote, 'buy', fund.units))).status, 200);
    const before = (await request(secondDevice, 'market')).body;
    assert.equal((await request(secondDevice, 'market', order(fund, quote, 'sell', fund.units + 1))).status, 409);
    assert.deepEqual((await request(account, 'market')).body, before);
    const redeem = order(fund, quote, 'sell', fund.units / 2);
    assert.equal((await request(secondDevice, 'market', redeem)).status, 200);
    const { body } = await request(account, 'market');
    assert.equal(body.positions[fund.symbol].quantity, fund.units / 2);
    assert.equal(body.cash, before.cash + orderValue(fund, redeem.price, redeem.quantity));
  });

  await context.test('blocks Treasury bill redemption before maturity and pays face value afterward', async () => {
    const bill = paperAsset(treasuryBills[0].symbol);
    assert.equal((await request(account, 'market', order(bill, billQuote(bill), 'buy', 2))).status, 200);
    const before = (await request(secondDevice, 'market')).body;
    assert.equal((await request(account, 'market', order(bill, billQuote(bill), 'sell', 2))).status, 409);
    assert.deepEqual((await request(secondDevice, 'market')).body, before);

    context.mock.timers.setTime(bill.maturity);
    const redeemed = await request(await session('first-user'), 'market', order(bill, billQuote(bill), 'sell', 2));
    assert.equal(redeemed.status, 200);
    const { body } = await request(await session('first-user'), 'market');
    assert.equal(body.positions[bill.symbol], undefined);
    assert.equal(body.cash, before.cash + 20_000);
    assert.equal(body.orders.length, before.orders.length + 1);
  });
});
