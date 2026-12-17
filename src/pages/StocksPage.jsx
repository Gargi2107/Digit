import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronsUpDown, Search, Star, Wallet } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { stockBySymbol, stocks } from '../domain/instruments.js';
import { inr, number, sampleStock, tradableQuote } from '../domain/market.js';
import { EmptyState, InstrumentBadge, QuoteHeader, RangeChart, Status, TradeSignIn, useMarket } from '../ui/MarketViews.jsx';

export function DataMode({ mode, setMode }) {
  return <div className="segmented data-mode" aria-label="Stock data source">
    <button aria-pressed={mode === 'market'} onClick={() => setMode('market')}>Market data</button>
    <button aria-pressed={mode === 'sample'} onClick={() => setMode('sample')}>Sample data</button>
  </div>;
}

function OrderTicket({ stock, quote, mode, portfolio, portfolioError, submitTrade }) {
  const [side, setSide] = useState('buy');
  const [quantity, setQuantity] = useState('1');
  const [review, setReview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const position = portfolio?.positions[stock.symbol];
  const holding = (position?.quantity ?? 0) - (position?.reserved ?? 0);
  const canTrade = tradableQuote(quote, mode);
  const shares = /^\d+$/.test(quantity) ? Number(quantity) : NaN;
  const total = Number.isSafeInteger(shares) && quote ? Math.round(quote.price * 100) * shares : NaN;

  function chooseSide(value) {
    setSide(value);
    setReview(null);
    setFeedback(null);
  }

  function reviewOrder(event) {
    event.preventDefault();
    setFeedback(null);
    if (!canTrade || !portfolio) return;
    if (!Number.isSafeInteger(total) || total <= 0) {
      setFeedback({ error: 'Enter a positive whole number of shares.' });
      return;
    }
    if (side === 'buy' && total > portfolio.cash - (portfolio.reservedCash ?? 0)) {
      setFeedback({ error: 'This order exceeds your available virtual cash.' });
      return;
    }
    if (side === 'sell' && shares > holding) {
      setFeedback({ error: `You hold ${holding} shares of ${stock.symbol}.` });
      return;
    }
    setReview({ side, quantity: shares, total, quote, mode, symbol: stock.symbol, requestId: crypto.randomUUID() });
  }

  async function confirmOrder() {
    setBusy(true);
    setFeedback(null);
    try {
      const receipt = await submitTrade(review);
      setFeedback({ message: `Order ${receipt.status}. View its status in your paper portfolio.` });
      setReview(null);
    } catch (error) {
      setFeedback({ error: error.message });
    } finally {
      setBusy(false);
    }
  }

  return <aside className="panel order-panel" aria-label="Paper order">
    <div className="section-icon tone-blue"><Wallet size={19} /></div>
    <h2>Paper order</h2>
    <p className="muted">Practice with virtual money.</p>
    <div className="trade-sides" aria-label="Order side">
      <button className={side === 'buy' ? 'selected' : ''} aria-pressed={side === 'buy'} disabled={busy} onClick={() => chooseSide('buy')}>Buy</button>
      <button className={side === 'sell' ? 'selected sell' : ''} aria-pressed={side === 'sell'} disabled={busy} onClick={() => chooseSide('sell')}>Sell</button>
    </div>
    <dl className="order-balances"><div><dt>Available cash</dt><dd>{inr((portfolio?.cash - (portfolio?.reservedCash ?? 0)) / 100)}</dd></div>
      <div><dt>Available shares</dt><dd>{number(holding)}</dd></div></dl>
    <form onSubmit={reviewOrder}>
      <label htmlFor="quantity">Quantity</label>
      <input id="quantity" type="number" inputMode="numeric" min="1" step="1" required value={quantity} disabled={busy || Boolean(review)}
        onChange={event => { setQuantity(event.target.value); setFeedback(null); }} />
      <dl className="order-balances totals"><div><dt>Price per share</dt><dd>{inr(quote?.price)}</dd></div>
        <div><dt>{review ? 'Order value' : 'Estimated value'}</dt><dd>{inr((review?.total ?? total) / 100)}</dd></div></dl>
      {review ? <>
        <p className="review-text">{review.side === 'buy' ? 'Buy' : 'Sell'} {review.quantity} {stock.symbol} at {inr(review.quote.price)} per share.</p>
        <button className="button primary wide" type="button" disabled={busy} onClick={confirmOrder}>
          {busy ? 'Saving order…' : `Confirm ${review.side}`} <Check size={16} />
        </button>
        <button className="text-button edit-order" type="button" disabled={busy} onClick={() => setReview(null)}>Edit order</button>
      </> : <button className="button primary wide" disabled={!canTrade || !portfolio}>{`Review ${side}`} <ArrowRight size={16} /></button>}
    </form>
    {feedback?.error && <Status error={feedback.error} />}
    {portfolioError && <Status error={portfolioError} />}
    {feedback?.message && <div className="status success" role="status">{feedback.message} <Link to="/dashboard">View portfolio</Link></div>}
    {!canTrade && <p className="data-note">An available reference price is required. If the market feed is unavailable, switch to Sample data.</p>}
  </aside>;
}

export default function StocksPage({ mode, setMode, watchlist, toggleWatch, portfolio, portfolioError, submitTrade, canPlaceOrders }) {
  const { symbol } = useParams();
  const navigate = useNavigate();
  const stock = Object.hasOwn(stockBySymbol, symbol) ? stockBySymbol[symbol] : stocks[0];
  const [query, setQuery] = useState('');
  const [sector, setSector] = useState('');
  const [onlySaved, setOnlySaved] = useState(false);
  const quoteRequest = useMarket(mode === 'market' ? `stocks/${stock.symbol}` : null);
  const sample = useMemo(() => sampleStock(stock), [stock]);
  const quote = mode === 'sample' ? sample : quoteRequest.data;
  const sectors = [...new Set(stocks.map(item => item.sector))].sort();
  const visible = stocks.filter(item => (!onlySaved || watchlist.includes(item.symbol))
    && (!sector || item.sector === sector)
    && `${item.name} ${item.symbol}`.toLowerCase().includes(query.trim().toLowerCase()));

  if (symbol && !Object.hasOwn(stockBySymbol, symbol)) return <div className="page">
    <EmptyState title="Stock not found" to="/stocks" action="Explore stocks">Choose a company from the Digit stock catalogue.</EmptyState>
  </div>;

  return <div className="page">
    <Link className="back-link" to="/"><ArrowLeft size={15} /> Overview</Link>
    <header className="page-heading"><div><h1>Stocks</h1><p>Research Indian companies and practise buying or selling shares.</p></div><DataMode mode={mode} setMode={setMode} /></header>
    {mode === 'sample' && <div className="status">Sample prices are illustrative and use a separate virtual portfolio.</div>}
    <div className="stock-layout">
      <aside className="panel catalogue">
        <h2>Stock catalogue</h2>
        <label className="search-field"><Search size={16} /><input aria-label="Search stocks" placeholder="Company or symbol" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <label className="select-field"><select aria-label="Filter by sector" value={sector} onChange={event => setSector(event.target.value)}><option value="">All sectors</option>{sectors.map(item => <option key={item}>{item}</option>)}</select><ChevronsUpDown size={14} /></label>
        <label className="check-field"><input type="checkbox" checked={onlySaved} onChange={event => setOnlySaved(event.target.checked)} /> Watchlist only</label>
        <div className="catalogue-list">{visible.map(item => <button key={item.symbol} className={item.symbol === stock.symbol ? 'active' : ''}
          aria-pressed={stock.symbol === item.symbol} onClick={() => navigate(`/stocks/${item.symbol}`)}>
          <InstrumentBadge stock={item} /><span><strong>{item.symbol}</strong><small>{item.name}</small></span>
        </button>)}</div>
        {!visible.length && <p className="muted catalogue-empty">No stocks match these filters.</p>}
      </aside>
      <div className="instrument-detail">
        <section className="panel price-panel">
          <div className="instrument-heading"><InstrumentBadge stock={stock} /><div><h2>{stock.name}</h2><p>NSE: {stock.symbol} · {stock.sector}</p></div>
            <button className={`button icon-button watch-button ${watchlist.includes(stock.symbol) ? 'saved' : ''}`}
              aria-label={watchlist.includes(stock.symbol) ? 'Remove from watchlist' : 'Add to watchlist'}
              aria-pressed={watchlist.includes(stock.symbol)} onClick={() => toggleWatch(stock.symbol)}><Star size={19} /></button></div>
          <Status {...quoteRequest} />
          {quote ? <><QuoteHeader quote={quote} />{mode === 'market' && <button className="text-button refresh-quote" onClick={quoteRequest.reload}>Refresh quote</button>}
            <RangeChart key={stock.symbol} quote={quote} label={stock.name + ' price history'} /></>
            : <div className="chart-placeholder">Price history will appear when the quote is available.</div>}
        </section>
        <section className="panel metrics-panel"><h2>Market details</h2>
          <dl className="metrics-grid">{[
            ['Open', inr(quote?.open)], ['Previous close', inr(quote?.previous)], ['Day high', inr(quote?.high)],
            ['Day low', inr(quote?.low)], ['52-week high', inr(quote?.yearHigh)], ['52-week low', inr(quote?.yearLow)],
            ['Volume', number(quote?.volume)], ['Currency', 'INR'],
          ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        </section>
      </div>
      {canPlaceOrders ? <OrderTicket key={`${stock.symbol}:${mode}:${quote?.time ?? 'loading'}:${quote?.price ?? ''}`} stock={stock} quote={quote}
        mode={mode} portfolio={portfolio} portfolioError={portfolioError} submitTrade={submitTrade} /> : <TradeSignIn />}
    </div>
  </div>;
}
