import { useEffect, useRef, useState } from 'react';
import { ArrowDownRight, ArrowRight, ArrowUpRight, ChartNoAxesCombined, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { change, day, direction, inr, percent, rangePoints, updatedAt } from '../domain/market.js';
import { marketRequest } from '../client/marketApi.js';

export function TradeSignIn() {
  return <section className="panel content-panel">
    <h2>Paper order</h2>
    <p>Sign in to place a paper order with virtual money.</p>
    <p className="data-note"><Link className="button primary" to="/login">Sign in</Link></p>
  </section>;
}

export function useMarket(path) {
  const [request, setRequest] = useState(0);
  const [result, setResult] = useState({ path: null, request: -1 });
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    marketRequest(path, controller.signal)
      .then(data => setResult({ path, request, data }))
      .catch(error => {
        if (!controller.signal.aborted) setResult({ path, request, error: error.message });
      });
    return () => controller.abort();
  }, [path, request]);
  const current = result.path === path && result.request === request;
  return { data: current ? result.data : undefined, error: current ? result.error : undefined,
    pending: Boolean(path && !current), reload: () => setRequest(value => value + 1) };
}

export function Status({ error, pending, reload, children }) {
  if (!error && !pending && !children) return null;
  return <div className={`status ${error ? 'status-error' : ''}`} role={error ? 'alert' : 'status'}>
    <span>{error || (pending ? 'Loading market data…' : children)}</span>
    {error && reload && <button className="button button-small" onClick={reload}><RefreshCw size={14} /> Retry</button>}
  </div>;
}

export function Delta({ value, icon = false }) {
  const Icon = value < 0 ? ArrowDownRight : ArrowUpRight;
  return <span className={`delta ${direction(value)}`}>{icon && Number.isFinite(value) && <Icon size={15} />}{percent(value)}</span>;
}

export function InstrumentBadge({ stock }) {
  return <span className={`instrument-badge tone-${stock.color}`} aria-hidden="true">{stock.symbol.slice(0, 2)}</span>;
}

export function PriceChart({ points, dark = false, label = 'Price history', interactive = false }) {
  const canvas = useRef(null);
  const [hover, setHover] = useState(null);
  const point = points[hover];
  useEffect(() => {
    const element = canvas.current;
    if (!element || points.length < 2) return;
    function paint() {
      const ratio = window.devicePixelRatio || 1;
      const { width, height } = element.getBoundingClientRect();
      if (!width || !height) return;
      element.width = Math.round(width * ratio);
      element.height = Math.round(height * ratio);
      const ctx = element.getContext('2d');
      if (!ctx) return;
      ctx.scale(ratio, ratio);
      const left = 8;
      const right = width - 58;
      const top = 9;
      const bottom = height - 24;
      const values = points.map(item => item.close);
      const min = Math.min(...values);
      const max = Math.max(...values);
      const padding = Math.max((max - min) * 0.13, max * 0.001);
      const low = min - padding;
      const high = max + padding;
      const x = index => left + index / (points.length - 1) * (right - left);
      const y = value => bottom - (value - low) / (high - low) * (bottom - top);

      ctx.font = '10px Inter, system-ui, sans-serif';
      ctx.fillStyle = dark ? '#a9b5e0' : '#64748b';
      ctx.strokeStyle = dark ? '#ffffff1e' : '#e5e9f2';
      ctx.textBaseline = 'middle';
      for (let index = 0; index <= 4; index++) {
        const value = low + (high - low) * index / 4;
        const row = y(value);
        ctx.beginPath();
        ctx.moveTo(left, row);
        ctx.lineTo(right, row);
        ctx.stroke();
        ctx.fillText(value.toLocaleString('en-IN', { maximumFractionDigits: 0 }), right + 8, row);
      }
      [0, 0.33, 0.66, 1].forEach((fraction, index) => {
        const position = Math.round(fraction * (points.length - 1));
        ctx.textAlign = ['left', 'center', 'center', 'right'][index];
        ctx.fillText(new Date(points[position].time).toLocaleDateString('en-IN', {
          day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata',
        }), x(position), height - 7);
      });

      const trace = () => points.forEach((item, index) => {
        if (index) ctx.lineTo(x(index), y(item.close));
        else ctx.moveTo(x(index), y(item.close));
      });
      const gradient = ctx.createLinearGradient(0, top, 0, bottom);
      gradient.addColorStop(0, dark ? '#98a7ff78' : '#5269ff3b');
      gradient.addColorStop(1, dark ? '#6c79ff06' : '#5269ff01');
      ctx.beginPath();
      trace();
      ctx.lineTo(right, bottom);
      ctx.lineTo(left, bottom);
      ctx.closePath();
      ctx.fillStyle = gradient;
      ctx.fill();
      ctx.beginPath();
      trace();
      ctx.lineWidth = 2.3;
      ctx.strokeStyle = dark ? '#adb8ff' : '#4359e8';
      ctx.lineJoin = 'round';
      ctx.stroke();

      if (point) {
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x(hover), top);
        ctx.lineTo(x(hover), bottom);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x(hover), y(point.close), 4, 0, Math.PI * 2);
        ctx.fillStyle = dark ? '#d4daff' : '#4359e8';
        ctx.fill();
      }
    }
    const observer = new ResizeObserver(paint);
    observer.observe(element);
    paint();
    return () => observer.disconnect();
  }, [points, dark, hover, point]);

  if (points.length < 2) return <div className="chart-placeholder"><ChartNoAxesCombined size={26} /> Not enough history to chart this period.</div>;
  function move(event) {
    if (!interactive) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const progress = (event.clientX - bounds.left - 8) / (bounds.width - 66);
    setHover(Math.min(points.length - 1, Math.max(0, Math.round(progress * (points.length - 1)))));
  }
  return <div className={`chart ${dark ? 'dark-chart' : ''}`}>
    {interactive && <div className="chart-caption">{point ? `${day(point.time)} · ${inr(point.close)}` : 'Daily values'}</div>}
    <canvas ref={canvas} role="img"
      aria-label={`${label}, ${day(points[0].time)} to ${day(points.at(-1).time)}, from ${inr(points[0].close)} to ${inr(points.at(-1).close)}`}
      onPointerMove={move} onPointerLeave={() => setHover(null)} />
  </div>;
}

export function RangeChart({ quote, label }) {
  const [range, setRange] = useState('3M');
  const points = rangePoints(quote.candles, range);
  return <>
    <div className="chart-controls">
      <div><span className="muted">Period change</span> <Delta value={points.length > 1 ? change(points.at(-1)?.close, points[0]?.close) : null} /></div>
      <div className="segmented" aria-label="Chart period">
        {['1M', '3M', '6M', '1Y'].map(item => <button key={item} aria-pressed={range === item} onClick={() => setRange(item)}>{item}</button>)}
      </div>
    </div>
    <PriceChart key={range} points={points} label={label} interactive />
  </>;
}

export function QuoteHeader({ quote, nav = false }) {
  return <>
    <div className="quote-price"><strong>{inr(quote.price)}</strong><Delta value={change(quote.price, quote.previous)} icon /></div>
    <p className="data-note">{nav ? 'NAV' : 'Reference price'} · {quote.source} · {nav || quote.source === 'Sample data' ? day(quote.time) : updatedAt(quote.time)}
      {!nav && quote.source !== 'Sample data' && ' · May be delayed'}{quote.stale && ' · Cached'}</p>
  </>;
}

export function EmptyState({ icon: Icon = ChartNoAxesCombined, title, children, to, action }) {
  return <div className="empty-state">
    <span className="empty-icon"><Icon size={25} /></span>
    <strong>{title}</strong>
    <p>{children}</p>
    {to && <Link className="button button-small" to={to}>{action} <ArrowRight size={14} /></Link>}
  </div>;
}
