import { useState } from 'react';
import { Link } from 'react-router-dom';
import { inr } from '../domain/market.js';
import { canPaperTrade, orderLabel, orderPrice, orderValue, unitsForCash } from '../domain/paperAssets.js';
import { Status, TradeSignIn } from './MarketViews.jsx';

export default function InvestmentOrder(props) {
  return props.canPlaceOrders ? <OrderForm {...props} /> : <TradeSignIn />;
}

function OrderForm({ asset, quote, mode, setMode, portfolio, portfolioError, submitTrade }) {
  const [side, setSide] = useState('buy');
  const [input, setInput] = useState('');
  const [review, setReview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const fund = asset.type === 'fund';
  const holding = portfolio?.positions[asset.symbol]?.quantity ?? 0;
  const label = orderLabel(asset, side);
  const buyByAmount = fund && side === 'buy';
  const eligible = canPaperTrade(asset, side, quote, mode);
  const price = orderPrice(asset, quote);
  const inputPattern = buyByAmount ? /^\d+(?:\.\d{1,2})?$/ : fund ? /^\d+(?:\.\d{1,6})?$/ : /^\d+$/;
  const value = inputPattern.test(input) ? Number(input) : NaN;
  const quantity = buyByAmount ? unitsForCash(asset, price, Math.round(value * 100))
    : Math.round(value * asset.units);
  const total = orderValue(asset, price, quantity);

  function changeSide(next) {
    setSide(next);
    setInput('');
    setReview(null);
    setError('');
    setDone(false);
  }

  function reviewOrder(event) {
    event.preventDefault();
    setDone(false);
    if (!eligible || !portfolio) return;
    if (!Number.isSafeInteger(total) || total <= 0) return setError('Enter a valid amount or quantity.');
    if (side === 'buy' && total > portfolio.cash - (portfolio.reservedCash ?? 0)) return setError('This order exceeds your available virtual cash.');
    if (side === 'sell' && quantity > holding) return setError('This redemption exceeds your available units.');
    setError('');
    setReview({ symbol: asset.symbol, side, quantity, quote, mode, requestId: crypto.randomUUID() });
  }

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      await submitTrade(review);
      setReview(null);
      setInput('');
      setDone(true);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel content-panel">
    <h2>Paper order</h2>
    {mode !== 'market' ? <><p>Fund and Treasury bill orders use the Market data portfolio.</p>
      <button className="button button-small" onClick={() => setMode('market')}>Switch to Market data</button></> : <>
      <dl className="order-balances"><div><dt>Available cash</dt><dd>{inr((portfolio?.cash - (portfolio?.reservedCash ?? 0)) / 100)}</dd></div>
        <div><dt>{fund ? 'Fund units held' : 'Bills held'}</dt><dd>{holding / asset.units}</dd></div></dl>
      <div className="trade-sides" aria-label="Order side">
        {['buy', 'sell'].map(option => <button key={option} disabled={busy} aria-pressed={option === side}
          className={option === side ? 'selected' : ''} onClick={() => changeSide(option)}>{orderLabel(asset, option)}</button>)}
      </div>
      <form className="auth-form" onSubmit={reviewOrder}>
        <label>{buyByAmount ? 'Investment amount (₹)' : fund ? 'Fund units to redeem' : 'Bills (₹100 face value each)'}
          <input inputMode={fund ? 'decimal' : 'numeric'} value={input} required disabled={busy || Boolean(review)}
            onChange={event => { setInput(event.target.value); setError(''); setDone(false); }} /></label>
        <p>{review ? 'Order value' : 'Estimated value'} · <strong>{inr(total / 100)}</strong>
          {fund && Number.isSafeInteger(quantity) && quantity > 0 && ` · ${quantity / asset.units} units`}</p>
        {review ? <><button type="button" className="button primary" disabled={busy} onClick={confirm}>{busy ? 'Saving…' : `Confirm ${label.toLowerCase()}`}</button>
          <button type="button" className="text-button" disabled={busy} onClick={() => setReview(null)}>Edit order</button></>
          : <button className="button primary" disabled={!eligible || !portfolio}>{`Review ${label.toLowerCase()}`}</button>}
      </form>
      {!eligible && <p className="data-note">{fund ? 'A recent published NAV is required.' : side === 'sell' ? 'Bills can be redeemed from the maturity date.' : 'Purchases are available before maturity.'}</p>}
      <Status error={error || portfolioError} />
      {done && <div className="status success" role="status">Paper order completed. <Link to="/dashboard">View portfolio</Link></div>}
    </>}
  </section>;
}
