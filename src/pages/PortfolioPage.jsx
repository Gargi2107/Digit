import { useEffect, useState } from 'react';
import { ArrowUpRight, BriefcaseBusiness, History, PieChart, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';
import { inr, number, sampleStock, updatedAt } from '../domain/market.js';
import { marketRequest } from '../client/marketApi.js';
import { EmptyState, InstrumentBadge, Status } from '../ui/MarketViews.jsx';
import { DataMode } from './StocksPage.jsx';
import { billQuote, orderLabel, orderPrice, orderValue, paperAsset } from '../domain/paperAssets.js';

const unitsFormat = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 6 });

function usePositionPrices(symbols) {
  const [quotes, setQuotes] = useState({ key: null, data: {} });
  const [attempt, setAttempt] = useState(0);
  const key = symbols.join(',');
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const load = async () => {
      const entries = await Promise.all(key.split(',').map(async symbol => {
        const asset = paperAsset(symbol);
        const endpoint = asset.type === 'fund' ? `funds/${symbol.slice(3)}` : `stocks/${symbol}`;
        try { return [symbol, await marketRequest(endpoint, controller.signal)]; }
        catch { return [symbol, null]; }
      }));
      if (!controller.signal.aborted) setQuotes({ key, attempt, data: Object.fromEntries(entries) });
    };
    load();
    return () => controller.abort();
  }, [key, attempt]);
  return {
    quotes: quotes.key === key && quotes.attempt === attempt ? quotes.data : {},
    pending: Boolean(key && (quotes.key !== key || quotes.attempt !== attempt)),
    reload: () => setAttempt(value => value + 1),
  };
}

export default function PortfolioPage({ mode, setMode, portfolio, portfolioError, user }) {
  const positions = Object.entries(portfolio?.positions ?? {}).map(([symbol, position]) => ({ asset: paperAsset(symbol), ...position }));
  const market = usePositionPrices(mode === 'market' ? positions.filter(({ asset }) => asset && asset.type !== 'bill').map(({ asset }) => asset.symbol) : []);
  const rows = positions.filter(({ asset }) => asset).map(({ asset, ...position }) => {
    const quote = asset.type === 'bill' ? billQuote(asset)
      : mode === 'sample' && asset.type === 'stock' ? sampleStock(asset) : market.quotes[asset.symbol];
    const value = quote ? orderValue(asset, orderPrice(asset, quote), position.quantity) : NaN;
    return { ...position, asset, quote, value: Number.isFinite(value) ? value : null };
  });
  const complete = rows.every(row => row.value !== null);
  const latestValue = rows.reduce((sum, row) => sum + (row.value ?? 0), 0);
  const cost = rows.reduce((sum, row) => sum + row.cost, 0);
  const realized = portfolio?.orders.reduce((sum, order) => sum + (order.realized ?? 0), 0);
  return <div className="page">
    <header className="page-heading"><div><h1>Paper portfolio</h1>
      <p>{user ? `Signed in as ${user.email}. Your cloud portfolio follows your account.` : 'Past guest activity stays in this browser. Sign in to place new orders.'}</p></div>
      <DataMode mode={mode} setMode={setMode} /></header>
    <div className="status">You start with ₹10,00,000 in virtual cash. {mode === 'sample' ? 'This portfolio uses illustrative sample prices.' : 'This portfolio uses market reference prices, which may be delayed.'}</div>
    <Status error={portfolioError} pending={!portfolio && !portfolioError} />
    <div className="portfolio-grid">
      {[
        ['Portfolio value', portfolio && complete ? portfolio.cash + latestValue : null, PieChart, 'blue'],
        ['Available cash', portfolio && portfolio.cash - (portfolio.reservedCash ?? 0), Wallet, 'blue'],
        ['Holdings value', portfolio && complete ? latestValue : null, BriefcaseBusiness, 'purple'],
        ['Unrealised P/L', portfolio && complete ? latestValue - cost : null, ArrowUpRight, 'amber'],
        ['Realised P/L', realized, History, 'cyan'],
      ].map(([name, value, Icon, color]) => <div className="panel portfolio-card" key={name}>
        <span className={`section-icon tone-${color}`}><Icon size={20} /></span><span>{name}</span>
        <strong>{inr(value == null ? null : value / 100)}</strong></div>)}
    </div>

    <section className="home-section"><header className="section-heading"><div><h2>Holdings</h2>
      <p>{rows.length ? `${rows.length} ${rows.length === 1 ? 'investment' : 'investments'} in this portfolio` : 'Investments from your completed paper orders appear here.'}</p></div></header>
      <Status pending={market.pending} error={!market.pending && !complete ? 'Some reference prices are unavailable.' : undefined} reload={market.reload} />
      <div className="panel table-scroll">{rows.length ? <table>
        <thead><tr><th>Investment</th><th>Quantity</th><th>Avg. cost</th><th>Reference price</th><th>Market value</th><th>Unrealised P/L</th></tr></thead>
        <tbody>{rows.map(({ asset, quantity, cost: positionCost, quote, value }) => <tr key={asset.symbol}>
          <td><Link className="table-instrument" to={asset.to}>{asset.type === 'stock' && <InstrumentBadge stock={asset} />}<strong>{quote?.meta?.scheme_name ?? (asset.type === 'stock' ? asset.symbol : asset.name)}</strong></Link></td>
          <td>{unitsFormat.format(quantity / asset.units)}</td><td>{inr(positionCost * asset.units / quantity / 100)}</td>
          <td>{inr(quote?.price)}{quote?.stale && <small className="muted cell-note">Cached</small>}</td>
          <td>{inr(value == null ? null : value / 100)}</td>
          <td className={value == null ? '' : value > positionCost ? 'up' : value < positionCost ? 'down' : ''}>{inr(value == null ? null : (value - positionCost) / 100)}</td>
        </tr>)}</tbody>
      </table> : portfolio && <EmptyState icon={BriefcaseBusiness} title="No holdings yet" to="/stocks" action="Explore stocks">Place a paper buy order to add your first holding.</EmptyState>}</div>
    </section>

    <section className="home-section"><header className="section-heading"><h2>Order history</h2></header>
      <div className="panel table-scroll">{portfolio?.orders.length ? <table>
        <thead><tr><th>Submitted at</th><th>Status</th><th>Investment</th><th>Action</th><th>Quantity</th><th>Price</th><th>Order value</th></tr></thead>
        <tbody>{portfolio.orders.map(order => {
          const asset = paperAsset(order.symbol);
          const name = market.quotes[order.symbol]?.meta?.scheme_name ?? (asset?.type === 'stock' ? order.symbol : asset?.name ?? order.symbol);
          return <tr key={order.id}>
            <td>{updatedAt(order.time)}</td><td>{order.status ?? 'filled'}</td><td>{asset ? <Link to={asset.to}>{name}</Link> : name}</td>
            <td className={order.side === 'buy' ? 'up' : 'down'}>{orderLabel(asset, order.side)}</td>
            <td>{asset ? unitsFormat.format(order.quantity / asset.units) : number(order.quantity)}</td>
            <td>{inr(order.price / (asset?.scale ?? 100))}</td><td>{inr(order.total / 100)}</td>
          </tr>;
        })}</tbody>
      </table> : portfolio && <EmptyState icon={History} title="No orders yet">Your paper orders will be listed here.</EmptyState>}</div>
    </section>
  </div>;
}
