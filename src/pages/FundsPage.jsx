import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { useParams, useNavigate } from 'react-router-dom';
import { featuredFunds } from '../domain/instruments.js';
import InvestmentOrder from '../ui/InvestmentOrder.jsx';
import { paperAsset } from '../domain/paperAssets.js';
import { change, inr, rangePoints } from '../domain/market.js';
import { Delta, EmptyState, QuoteHeader, RangeChart, Status, useMarket } from '../ui/MarketViews.jsx';

export default function FundsPage({ trading }) {
  const { code } = useParams();
  const navigate = useNavigate();
  const selected = code ?? String(featuredFunds[0].schemeCode);
  const valid = /^\d{5,8}$/.test(selected);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [query]);

  const searchRequest = useMarket(search.length >= 2 ? `funds/search?q=${encodeURIComponent(search)}` : null);
  const result = useMarket(valid ? `funds/${selected}` : null);
  const fund = result.data;
  const matchingFeatured = featuredFunds.filter(item => `${item.schemeName} ${item.schemeCode}`.toLowerCase().includes(search.toLowerCase()));
  const matchingRemote = (searchRequest.data?.results ?? []).filter(item =>
    !matchingFeatured.some(featured => String(featured.schemeCode) === String(item.schemeCode)));
  const entries = query.trim().length < 2 ? featuredFunds
    : query.trim() === search ? [...matchingFeatured, ...matchingRemote] : [];

  return <div className="page">
    <header className="page-heading"><div><h1>Mutual funds</h1><p>Find Indian schemes and compare their published NAV history across periods.</p></div></header>
    <div className="fund-layout">
      <aside className="panel catalogue">
        <h2>Find a scheme</h2>
        <label className="search-field"><Search size={17} /><input placeholder="Search by fund name" aria-label="Search mutual funds" value={query}
          maxLength={85} onChange={event => setQuery(event.target.value)} /></label>
        {query.trim().length >= 2 ? <Status {...searchRequest} /> : <p className="data-note">Featured schemes</p>}
        <div className="catalogue-list funds-list">{entries.map(item => <button key={item.schemeCode}
          className={String(item.schemeCode) === selected ? 'active' : ''} aria-pressed={String(item.schemeCode) === selected}
          onClick={() => navigate(`/mutualfunds/${item.schemeCode}`)}>
          <span><strong>{item.schemeName}</strong><small>Scheme {item.schemeCode}</small></span>
        </button>)}</div>
        {searchRequest.data && !entries.length && query.trim() === search && <p className="muted catalogue-empty">No matching funds. Try a shorter name.</p>}
      </aside>
      <div className="instrument-detail"><section className="panel price-panel">
        {!valid ? <EmptyState title="Scheme not found" to="/mutualfunds" action="Browse funds">Choose a scheme from the fund search.</EmptyState> : <>
          <h2>{fund?.meta.scheme_name ?? entries.find(item => String(item.schemeCode) === selected)?.schemeName ?? 'Scheme details'}</h2>
          <Status {...result} />
          {fund && <>
            <p className="muted">{fund.meta.fund_house} · {fund.meta.scheme_category}</p>
            <QuoteHeader quote={fund} nav />
            <RangeChart key={selected} quote={fund} label={fund.meta.scheme_name + ' NAV history'} />
            <dl className="metrics-grid fund-metrics">
              <div><dt>Scheme type</dt><dd>{fund.meta.scheme_type || '—'}</dd></div>
              <div><dt>Previous NAV</dt><dd>{inr(fund.previous)}</dd></div>
              {['1M', '3M', '6M', '1Y'].map(range => {
                const points = rangePoints(fund.candles, range);
                return <div key={range}><dt>{range} NAV change</dt><dd><Delta value={points.length > 1 ? change(fund.price, points[0].close) : null} /></dd></div>;
              })}
            </dl>
            <p className="data-note">NAV changes use the available published values within each period. They may exclude distributions.</p>
          </>}
        </>}
      </section>
      {fund && <InvestmentOrder key={`${selected}:${trading.mode}:${fund.time}`} {...trading} asset={paperAsset('MF:' + selected)} quote={fund} />}
      </div>
    </div>
  </div>;
}
