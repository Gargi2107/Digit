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
  let pauseBroker;
  let brokerMode = 'normal';
  const references = [];
  let forwarded = 0;

  context.after(() => db.close());
  context.after(() => new Promise(resolve => broker.close(resolve)));
  context.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-14T12:00:00Z') });
  context.mock.method(globalThis, 'fetch', async (target, options) => {
    const url = new URL(target.url ?? target);
    if (url.origin === brokerUrl) {
      forwarded++;
      if (pauseBroker) await pauseBroker();
      references.push(JSON.parse(options.body).reference);
      if (brokerMode === 'reject') return Response.json({ error: 'Rejected' }, { status: 422 });
      const response = await realFetch(target, options);
      if (brokerMode === 'lost') throw new Error('Fill response lost');
      return response;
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
  let portfolioPool;
  context.mock.method(pg.Pool.prototype, 'connect', async function () {
    portfolioPool = this;
    return { query, release() {} };
  });

  let migration = await readFile(new URL('../supabase/migrations/20261214000100_digit_portfolios.sql', import.meta.url), 'utf8');
  migration += await readFile(new URL('../supabase/migrations/20261217000100_async_stock_orders.sql', import.meta.url), 'utf8');
  await db.exec(migration);
  const { middleware, processNext } = createPortfolioApi({ databaseUrl: 'postgres://test:test@localhost/test', firebaseProjectId: project, brokerUrl });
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
    const accepted = await request(account, 'sample', stockBuy);
    assert.equal(accepted.status, 202);
    assert.equal((await request(secondDevice, 'sample', stockBuy)).body.id, accepted.body.id);
    assert.equal((await request(secondDevice, 'sample', { ...stockBuy, quantity: 1 })).status, 409);
    const pending = (await request(secondDevice, 'sample')).body;
    assert.equal(pending.cash, startingCash);
    assert.equal(pending.reservedCash, stockBuy.price * 2);
    assert.equal(pending.orders[0].status, 'pending');
    assert.equal(forwarded, 0);
    await processNext();
    const replay = await request(account, 'sample', stockBuy);
    assert.equal(replay.body.status, 'filled');
    assert.equal(replay.body.id, accepted.body.id);
    const { body } = await request(secondDevice, 'sample');
    assert.equal(body.positions.RELIANCE.quantity, 2);
    assert.equal(body.cash, startingCash - orderValue(stock, stockBuy.price, 2));
    assert.equal(body.orders.length, 1);
    assert.equal(forwarded, 1);
    assert.deepEqual((await request(otherUser, 'sample')).body, emptyPortfolio());
    assert.deepEqual((await request(secondDevice, 'market')).body, emptyPortfolio());
  });

  await context.test('retains reservations after lost confirmation and recovers the same fill', async () => {
    const sell = order(stock, price, 'sell', 1);
    const accepted = await request(account, 'sample', sell);
    assert.equal(accepted.status, 202);
    brokerMode = 'lost';
    try {
      await processNext();
      assert.equal(await processNext(), false);
      const { body } = await request(account, 'sample');
      assert.equal(body.positions.RELIANCE.reserved, 1);
      assert.equal(body.positions.RELIANCE.quantity, 2);
      assert.equal((await request(account, 'sample', order(stock, price, 'sell', 2))).status, 409);
    } finally {
      brokerMode = 'normal';
    }
    await db.query("update digit.orders set ready_at = now() where id = $1", [accepted.body.id]);
    await processNext();
    assert.equal(references.at(-1), references.at(-2));
    assert.equal((await request(secondDevice, 'sample')).body.positions.RELIANCE.quantity, 1);
    assert.equal(await processNext(), false);
  });

  await context.test('releases reserved shares after a definitive rejection', async () => {
    const sell = order(stock, price, 'sell', 1);
    await request(account, 'sample', sell);
    brokerMode = 'reject';
    try { await processNext(); } finally { brokerMode = 'normal'; }
    const { body } = await request(account, 'sample');
    assert.deepEqual(body.positions.RELIANCE, { quantity: 1, cost: stockBuy.price });
    assert.equal((await request(account, 'sample', sell)).body.status, 'failed');
  });

  await context.test('an expired worker lease can be recovered without settling twice', async () => {
    const token = await session('worker-recovery');
    const accepted = await request(token, 'sample', stockBuy);
    const entered = gate();
    const release = gate();
    pauseBroker = () => { entered.resolve(); return release.promise; };
    const firstWorker = processNext();
    try {
      await Promise.race([entered.promise, firstWorker.then(() => assert.fail('Worker missed the broker'))]);
      pauseBroker = undefined;
      await db.query('update digit.orders set ready_at = now() where id = $1', [accepted.body.id]);
      assert.equal(await processNext(), true);
    } finally {
      pauseBroker = undefined;
      release.resolve();
      await firstWorker;
    }
    const { body } = await request(token, 'sample');
    assert.equal(body.cash, startingCash - stockBuy.price * 2);
    assert.equal(body.positions.RELIANCE.quantity, 2);
    assert.equal(body.orders.length, 1);
    assert.equal(body.orders[0].status, 'filled');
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

  await context.test('serializes competing buys against the same cash', {
    skip: !process.env.DIGIT_TEST_POSTGRES_URL && 'Set DIGIT_TEST_POSTGRES_URL to a local PostgreSQL server',
  }, async t => {
    // PGlite shares one session. This case needs independently lockable transactions.
    pg.Pool.prototype.query.mock.restore();
    pg.Pool.prototype.connect.mock.restore();
    const url = new URL(process.env.DIGIT_TEST_POSTGRES_URL);
    assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
    const admin = new pg.Client({ connectionString: url.href });
    await admin.connect();
    const database = 'digit_test_' + crypto.randomUUID().replaceAll('-', '');
    try {
      await admin.query('create database ' + database);
      url.pathname = '/' + database;
      const sessions = new pg.Pool({ connectionString: url.href });
      try {
        await sessions.query(migration);
        const buy = order(stock, price, 'buy', 1);
        const uid = 'competing-buys';
        await sessions.query('insert into digit.portfolios (firebase_uid, mode, cash) values ($1, $2, $3)', [uid, 'sample', buy.price]);
        // Route the existing middleware through the disposable pool, preserving real pg sessions.
        t.mock.method(portfolioPool, 'connect', sessions.connect.bind(sessions));
        t.mock.method(portfolioPool, 'query', sessions.query.bind(sessions));
        const token = await session(uid);
        const entered = gate();
        const release = gate();
        pauseBroker = () => { entered.resolve(); return release.promise; };
        const calls = forwarded;
        const results = await Promise.all([request(token, 'sample', buy),
          request(token, 'sample', { ...buy, requestId: crypto.randomUUID() })]);
        assert.deepEqual(results.map(result => result.status).sort(), [202, 409]);
        assert.match(results.find(result => result.status === 409).body.error, /available virtual cash/);
        const processing = processNext();
        try {
          await Promise.race([entered.promise, processing.then(() => assert.fail('Worker missed the broker'))]);
          const pending = (await request(token, 'sample')).body;
          assert.equal(pending.reservedCash, buy.price);
          assert.equal(pending.orders[0].status, 'pending');
          assert.equal(await processNext(), false);
          const competing = await request(token, 'sample', { ...buy, requestId: crypto.randomUUID() });
          assert.equal(competing.status, 409);
        } finally {
          release.resolve();
          pauseBroker = undefined;
          await processing;
        }
        assert.equal(forwarded - calls, 1);
        const { body } = await request(token, 'sample');
        assert.equal(body.cash, 0);
        assert.equal(body.positions.RELIANCE.quantity, 1);
        assert.equal(body.orders.length, 1);
      } finally {
        await sessions.end();
        await admin.query('drop database ' + database);
      }
    } finally {
      await admin.end();
    }
  });
});

function gate() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}
