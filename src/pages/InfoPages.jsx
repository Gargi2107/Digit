import { useState } from 'react';
import { ArrowRight, ExternalLink, Landmark, Layers3, ShieldCheck } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { day, inr } from '../domain/market.js';
import InvestmentOrder from '../ui/InvestmentOrder.jsx';
import { billQuote, paperAsset, treasuryBills, treasurySource } from '../domain/paperAssets.js';

const bondTypes = [
  { title: 'Government securities', icon: Landmark, text: 'Dated securities issued by the central government typically pay a stated coupon. Their market price can change with interest rates.' },
  { title: 'Treasury bills', icon: ShieldCheck, text: 'Short-term government securities are generally issued at a discount and redeemed at face value. They do not pay a periodic coupon.' },
  { title: 'Corporate bonds', icon: Layers3, text: 'Companies borrow by issuing bonds. Review the issuer’s credit risk, maturity, and the ability to sell before maturity.' },
];

export function BondsPage({ trading }) {
  const [params, setParams] = useSearchParams();
  const selected = treasuryBills.find(bill => bill.symbol === params.get('bill')) ?? treasuryBills[0];
  const [faceValue, setFaceValue] = useState('10000');
  const [couponRate, setCouponRate] = useState('7');
  const [payments, setPayments] = useState('2');
  const face = Number(faceValue);
  const rate = Number(couponRate);
  const annual = face > 0 && face <= 1_000_000_000 && couponRate !== '' && rate >= 0 && rate <= 100 ? face * rate / 100 : null;
  return <div className="page">
    <header className="page-heading"><div><h1>Bonds</h1><p>Explore fixed income and estimate interest payments for a fixed-rate bond.</p></div>
      <a className="button" href="https://rbiretaildirect.org.in/" target="_blank" rel="noreferrer">RBI Retail Direct <ExternalLink size={16} /></a></header>
    <div className="info-grid">
      <section className="panel content-panel">
        <h2>Treasury bills</h2>
        <p>Use published RBI auction prices for paper purchases and redeem held bills at face value when they mature.</p>
        <div className="auth-form"><label>Treasury bill<select value={selected.symbol} onChange={event => setParams({ bill: event.target.value }, { replace: true })}>
          {treasuryBills.map(bill => <option key={bill.symbol} value={bill.symbol}>{bill.name}</option>)}
        </select></label></div>
        <dl className="metrics-grid">
          <div><dt>Auction price per ₹100</dt><dd>₹{selected.price.toFixed(4)}</dd></div>
          <div><dt>Auction yield</dt><dd>{selected.yieldPercent.toFixed(4)}%</dd></div>
          <div><dt>Auction date</dt><dd>{day(selected.auction)}</dd></div>
          <div><dt>Maturity</dt><dd>{day(selected.maturity)}</dd></div>
        </dl>
        <p className="data-note"><a href={treasurySource} target="_blank" rel="noreferrer">RBI auction result</a> · Dated auction reference</p>
      </section>
      <InvestmentOrder key={`${selected.symbol}:${trading.mode}`} {...trading} asset={paperAsset(selected.symbol)} quote={billQuote(selected)} />
    </div>
    <div className="product-grid home-section">{bondTypes.map(({ title, icon: Icon, text }, index) => <article className="panel product-card static-card" key={title}>
      <div className={`section-icon tone-${['blue', 'purple', 'amber'][index]}`}><Icon size={22} /></div>
      <h2>{title}</h2><p>{text}</p>
    </article>)}</div>
    <div className="info-grid home-section">
      <section className="panel content-panel"><h2>Coupon calculator</h2><p>Estimate cash interest using the face value and fixed annual coupon.</p>
        <div className="calculator-fields">
          <label>Face value (₹)<input type="number" inputMode="decimal" min="1" max="1000000000" value={faceValue} onChange={event => setFaceValue(event.target.value)} /></label>
          <label>Annual coupon (%)<input type="number" inputMode="decimal" min="0" max="100" step="0.01" value={couponRate} onChange={event => setCouponRate(event.target.value)} /></label>
          <label>Payment frequency<select value={payments} onChange={event => setPayments(event.target.value)}><option value="1">Annual</option><option value="2">Semiannual</option><option value="4">Quarterly</option></select></label>
        </div>
        <dl className="metrics-grid"><div><dt>Annual interest</dt><dd>{inr(annual)}</dd></div>
          <div><dt>Interest per payment</dt><dd>{inr(annual == null ? null : annual / Number(payments))}</dd></div></dl>
        <p className="data-note">Estimates use the stated coupon and face value. Market yield depends on price and time to maturity.</p>
      </section>
      <section className="panel content-panel"><h2>Research a bond</h2>
        <p>Before comparing rates, check what you would pay, when principal is due, and whether you can sell the bond before maturity.</p>
        <dl className="bullet-details">
          <div><dt>Coupon</dt><dd>The interest payment as a percentage of face value.</dd></div>
          <div><dt>Maturity</dt><dd>The date the principal is scheduled to be repaid.</dd></div>
          <div><dt>Yield to maturity</dt><dd>An annualised return estimate based on the purchase price and scheduled payments.</dd></div>
        </dl>
      </section>
    </div>
  </div>;
}

export function AboutPage({ services = false }) {
  return <div className="page">
    <header className="page-heading"><div><h1>{services ? 'Research and trading tools' : 'About Digit'}</h1>
      <p>{services ? 'Find the tools available in your investment workspace.' : 'An Indian-market workspace for learning about investments and practising stock trades.'}</p></div></header>
    <div className="panel content-panel prose-panel">
      <h2>{services ? 'Explore the workspace' : 'What you can do with Digit'}</h2>
      <dl className="bullet-details">
        <div><dt><Link to="/stocks">Research stocks</Link></dt><dd>Search the NSE catalogue, review price history and save companies to your watchlist.</dd></div>
        <div><dt><Link to="/mutualfunds">Explore mutual funds</Link></dt><dd>Find Indian schemes and review their published net asset values.</dd></div>
        <div><dt><Link to="/bonds">Learn about bonds</Link></dt><dd>Explore fixed-income basics and estimate coupon payments.</dd></div>
        <div><dt><Link to="/dashboard">Practise stock trading</Link></dt><dd>Buy and sell with virtual cash, then review holdings and order history.</dd></div>
      </dl>
      <Link className="button primary" to="/stocks">Explore stocks <ArrowRight size={16} /></Link>
    </div>
  </div>;
}
