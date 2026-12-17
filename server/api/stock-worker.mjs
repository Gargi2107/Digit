import { createHash, randomUUID } from 'node:crypto';
import { applyPricedTrade } from '../../src/domain/ledger.js';

async function requestMockFill(broker, walletId, trade) {
  const reference = createHash('sha256').update(`${walletId}:${trade.requestId}`).digest('hex');
  const { symbol, side, quantity, price } = trade;
  const response = await fetch(new URL(broker.path, broker.url), {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...broker.headers },
    redirect: 'error',
    body: JSON.stringify({ reference, symbol, side, quantity, price }),
    signal: AbortSignal.timeout(2000),
  });
  if (response.status === 422) return null;
  const fill = response.ok ? await response.json() : null;
  if (fill?.status !== 'filled' || fill.reference !== reference || fill.symbol !== symbol ||
      fill.side !== side || fill.quantity !== quantity || fill.price !== price ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(fill.orderId ?? '')) {
    throw new Error('The mock broker did not confirm the order.');
  }
  return fill.orderId;
}

export async function writePosition(client, walletId, trade, next) {
  const position = next.positions[trade.symbol];
  if (position) {
    await client.query(
      `insert into digit.holdings (portfolio_id, symbol, quantity, cost) values ($1, $2, $3, $4)
       on conflict (portfolio_id, symbol) do update set quantity = excluded.quantity, cost = excluded.cost`,
      [walletId, trade.symbol, position.quantity, position.cost],
    );
  } else {
    await client.query('delete from digit.holdings where portfolio_id = $1 and symbol = $2', [walletId, trade.symbol]);
  }
}

export async function processStockOrder(pool, broker) {
  const token = randomUUID();
  const { rows: [job] } = await pool.query(
    `update digit.orders set lease_token = $1, ready_at = now() + interval '30 seconds'
     where id = (select id from digit.orders where status = 'pending' and ready_at <= now()
       order by ready_at, id limit 1 for update skip locked)
     returning id, portfolio_id, request_id, symbol, side, quantity, price, quote_time`, [token]);
  if (!job) return false;
  const trade = { symbol: job.symbol, side: job.side, quantity: Number(job.quantity),
    price: Number(job.price), quoteTime: Number(job.quote_time), requestId: job.request_id };
  let fill;
  try {
    fill = await requestMockFill(broker, job.portfolio_id, trade);
  } catch {
    // Delivery is ambiguous. Keep the reservation and replay the same reference after lease expiry.
    return true;
  }
  const client = await pool.connect();
  try {
    await client.query('begin');
    const { rows: [wallet] } = await client.query('select cash from digit.portfolios where id = $1 for update', [job.portfolio_id]);
    const owned = await client.query(
      "select id from digit.orders where id = $1 and lease_token = $2 and status = 'pending' for update", [job.id, token]);
    if (owned.rowCount) {
      let realized = null;
      if (fill) {
        const { rows: [holding] } = await client.query(
          'select quantity, cost from digit.holdings where portfolio_id = $1 and symbol = $2', [job.portfolio_id, job.symbol]);
        const positions = holding ? { [job.symbol]: { quantity: Number(holding.quantity), cost: Number(holding.cost) } } : {};
        const next = applyPricedTrade({ cash: Number(wallet.cash), positions, orders: [] }, trade);
        realized = next.orders[0].realized;
        await writePosition(client, job.portfolio_id, trade, next);
        await client.query('update digit.portfolios set cash = $1 where id = $2', [next.cash, job.portfolio_id]);
      }
      await client.query('update digit.orders set status = $1, realized = $2, fill_id = $3, lease_token = null where id = $4',
        [fill ? 'filled' : 'failed', realized, fill, job.id]);
    }
    await client.query('commit');
    return true;
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}
