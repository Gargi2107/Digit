import { ArrowDownUp, ArrowRight, ChartNoAxesCombined, Layers3, Landmark, Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import { stocks, stockBySymbol } from '../domain/instruments.js';
import { change, inr, rangePoints, sampleStock } from '../domain/market.js';
import { Delta, EmptyState, InstrumentBadge, PriceChart, useMarket } from '../ui/MarketViews.jsx';

const sample = sampleStock(stocks[0]);
const products = [
  { name: 'Stocks', to: '/stocks', icon: ChartNoAxesCombined, color: 'blue', description: 'Research NSE-listed companies, chart prices and place paper orders.' },
  { name: 'Mutual funds', to: '/mutualfunds', icon: Layers3, color: 'purple', description: 'Explore NAV history and practise investing in and redeeming fund units.' },
  { name: 'Bonds', to: '/bonds', icon: Landmark, color: 'amber', description: 'Practise buying Treasury bills, or estimate fixed-rate bond coupon payments.' },
];

function StockRow({ stock, mode, featuredRequest }) {
  const ownRequest = useMarket(mode === 'market' && !featuredRequest ? `stocks/${stock.symbol}` : null);
  const request = featuredRequest ?? ownRequest;
  const quote = mode === 'sample' ? sampleStock(stock) : request.data;
  return <tr>
    <td><Link className="table-instrument" to={`/stocks/${stock.symbol}`}><InstrumentBadge stock={stock} />
      <span><strong>{stock.name}</strong><small>NSE · {stock.symbol}</small></span></Link></td>
    <td>{stock.sector}</td>
    <td>{request.pending ? 'Loading…' : quote ? inr(quote.price) : 'Unavailable'}{quote?.stale && <small className="muted cell-note">Cached</small>}</td>
    <td><Delta value={change(quote?.price, quote?.previous)} /></td>
    <td><Link className="table-arrow" to={`/stocks/${stock.symbol}`} aria-label={`Research ${stock.name}`}><ArrowRight size={17} /></Link></td>
  </tr>;
}

export default function HomePage({ mode, watchlist }) {
  const featured = useMarket(mode === 'market' ? `stocks/${stocks[0].symbol}` : null);
  const preview = featured.data ?? sample;
  const previewPoints = rangePoints(preview.candles, '3M');
  const saved = watchlist.map(symbol => stockBySymbol[symbol]).filter(Boolean);
  return <div className="page home">
    <section className="hero">
      <div className="hero-copy">
        <div className="hero-label"><span /> THE INDIAN MARKET WORKSPACE</div>
        <h1>Investing starts<br className="hero-break" /> with research.</h1>
        <p>Explore Indian stocks, mutual funds and bonds. Get comfortable with the markets by placing trades with virtual money.</p>
        <div className="hero-actions">
          <Link className="button primary" to="/stocks">Explore stocks <ArrowRight size={17} /></Link>
          <Link className="button hero-secondary" to="/dashboard"><ArrowDownUp size={16} /> Paper portfolio</Link>
        </div>
      </div>
      <div className="hero-market">
        <div className="hero-market-title"><InstrumentBadge stock={stocks[0]} />
          <div><strong>Reliance Industries</strong><small>NSE · RELIANCE</small></div>
          <span className="hero-sample">{preview === sample ? 'Sample chart' : preview.stale ? 'Cached market data' : 'Market reference'}</span></div>
        <div className="hero-quote"><strong>{inr(preview.price)}</strong><Delta value={change(preview.price, previewPoints[0].close)} icon /></div>
        <PriceChart points={previewPoints} dark label={preview === sample ? 'Illustrative Reliance price chart' : 'Reliance price history'} />
      </div>
    </section>

    <section className="home-section" aria-labelledby="products-title">
      <header className="section-heading"><h2 id="products-title">Explore investments</h2></header>
      <div className="product-grid">{products.map(({ name, to, icon: Icon, color, description }) => <Link key={to} to={to} className="panel product-card">
        <div className={`section-icon tone-${color}`}><Icon size={23} /></div>
        <ArrowRight className="product-arrow" size={19} />
        <h3>{name}</h3><p>{description}</p>
      </Link>)}</div>
    </section>

    <section className="home-section" aria-labelledby="market-title">
      <header className="section-heading"><div><h2 id="market-title">{saved.length ? 'Your watchlist' : 'Featured stocks'}</h2>
        <p>{mode === 'sample' ? 'Illustrative prices for practice' : 'Yahoo Finance reference prices · May be delayed'}</p></div>
        <Link className="button button-small" to="/stocks"><Star size={15} /> Manage watchlist</Link></header>
      <div className="panel table-scroll"><table>
        <thead><tr><th scope="col">Company</th><th scope="col">Sector</th><th scope="col">Price</th><th scope="col">Session change</th><th scope="col"><span className="sr-only">Research</span></th></tr></thead>
        <tbody>{(saved.length ? saved : stocks.slice(0, 4)).map(stock => <StockRow key={stock.symbol} stock={stock} mode={mode}
          featuredRequest={stock === stocks[0] ? featured : undefined} />)}</tbody>
      </table></div>
    </section>
  </div>;
}
