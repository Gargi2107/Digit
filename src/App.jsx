import { useEffect, useState } from 'react';
import { Activity, ArrowUpRight, LogOut, Menu, X } from 'lucide-react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import AccountPage, { PasswordResetPage } from './pages/AccountPage.jsx';
import { cloudPortfolio } from './client/cloudPortfolio.js';
import { auth } from './firebase.js';
import FundsPage from './pages/FundsPage.jsx';
import HomePage from './pages/HomePage.jsx';
import { AboutPage, BondsPage } from './pages/InfoPages.jsx';
import { stockBySymbol } from './domain/instruments.js';
import { readPortfolio } from './client/localPortfolio.js';
import { EmptyState, Status } from './ui/MarketViews.jsx';
import PortfolioPage from './pages/PortfolioPage.jsx';
import StocksPage from './pages/StocksPage.jsx';

const navItems = [
  ['Overview', '/'], ['Stocks', '/stocks'], ['Mutual funds', '/mutualfunds'],
  ['Bonds', '/bonds'], ['Paper portfolio', '/dashboard'],
];

function readPreference(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}

function usePreference(key, fallback) {
  const [value, setValue] = useState(() => readPreference(key, fallback));
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch { /* Preferences can still be used for the current session. */ }
  }, [key, value]);
  return [value, setValue];
}

function Brand() {
  return <Link className="brand" to="/" aria-label="Digit home"><span className="brand-icon"><Activity size={23} /></span><span className="brand-name">Digit</span></Link>;
}

function Header({ user }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  function logOut() {
    setError('');
    signOut(auth).catch(() => setError('Could not sign out. Try again.'));
  }
  return <header className="site-header">
    <div className="header-inner">
      <Brand />
      <button className="button icon-button mobile-toggle" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open}
        aria-controls="main-navigation" onClick={() => setOpen(value => !value)}>{open ? <X size={22} /> : <Menu size={22} />}</button>
      <nav className={open ? 'main-nav open' : 'main-nav'} id="main-navigation" aria-label="Main navigation">
        {navItems.map(([label, to]) => <NavLink end={to === '/'} key={to} to={to} onClick={() => setOpen(false)}>{label}</NavLink>)}
      </nav>
      <div className="header-account">{user ? <button className="button button-small" onClick={logOut}><LogOut size={15} /> Sign out</button>
        : <Link className="button button-small" to="/login">Sign in <ArrowUpRight size={15} /></Link>}</div>
    </div>
    {error && <Status error={error} />}
  </header>;
}

function Footer() {
  return <footer className="site-footer"><div className="footer-inner">
    <Brand /><p>Indian market research and simulated stock trading.</p>
    <nav aria-label="Footer navigation"><Link to="/about">About</Link><Link to="/services">Tools</Link></nav>
  </div></footer>;
}

export default function App() {
  const { pathname } = useLocation();
  const [user, setUser] = useState(undefined);
  const [preference, setMode] = usePreference('digit-stock-source', 'market');
  const [saved, setSaved] = usePreference('digit-watchlist', []);
  const mode = preference === 'sample' ? 'sample' : 'market';
  const watchlist = Array.isArray(saved) ? saved.filter(symbol => Object.hasOwn(stockBySymbol, symbol)) : [];
  const key = user === undefined ? null : `${user ? 'account:' + user.uid : 'guest'}:${mode}`;
  const [portfolioResult, setPortfolioResult] = useState({});
  const [revision, setRevision] = useState(0);

  useEffect(() => onAuthStateChanged(auth, setUser, () => setUser(null)), []);
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  useEffect(() => {
    if (!key) return;
    let active = true;
    (user ? cloudPortfolio(user, mode) : readPortfolio(key)).then(portfolio => {
      if (active) setPortfolioResult({ key, portfolio });
    }).catch(error => {
      if (active) setPortfolioResult({ key, error: error.message });
    });
    return () => { active = false; };
  }, [key, mode, revision, user]);
  useEffect(() => {
    if (typeof BroadcastChannel !== 'function') return;
    const channel = new BroadcastChannel('digit-portfolio');
    channel.onmessage = event => {
      if (event.data === key) setRevision(value => value + 1);
    };
    return () => channel.close();
  }, [key]);

  async function submitTrade(trade) {
    if (!user || auth.currentUser?.uid !== user.uid) throw new Error('Sign in to place a paper order.');
    const receipt = await cloudPortfolio(user, mode, trade);
    setRevision(value => value + 1);
    if (typeof BroadcastChannel === 'function') {
      const channel = new BroadcastChannel('digit-portfolio');
      channel.postMessage(key);
      channel.close();
    }
    return receipt;
  }

  function toggleWatch(symbol) {
    setSaved(watchlist.includes(symbol) ? watchlist.filter(item => item !== symbol) : [...watchlist, symbol]);
  }

  const portfolio = portfolioResult.key === key ? portfolioResult.portfolio : undefined;
  const pending = portfolio?.orders.some(order => order.status === 'pending');
  useEffect(() => {
    if (!user || !(pending || portfolioResult.key === key && portfolioResult.error)) return;
    const timer = setTimeout(() => setRevision(value => value + 1), 3000);
    return () => clearTimeout(timer);
  }, [pending, portfolioResult, key, user]);
  const portfolioError = portfolioResult.key === key ? portfolioResult.error : undefined;
  const stockProps = { mode, setMode, watchlist, toggleWatch, portfolio, portfolioError, submitTrade, canPlaceOrders: Boolean(user) };
  return <div className="app">
    <a className="skip-link" href="#main-content">Skip to content</a>
    <Header user={user} />
    <main id="main-content">
      <Routes>
        <Route path="/" element={<HomePage mode={mode} watchlist={watchlist} />} />
        <Route path="/stocks/:symbol?" element={<StocksPage {...stockProps} />} />
        <Route path="/mutualfunds/:code?" element={<FundsPage trading={stockProps} />} />
        <Route path="/bonds" element={<BondsPage trading={stockProps} />} />
        <Route path="/dashboard" element={<PortfolioPage mode={mode} setMode={setMode} portfolio={portfolio} portfolioError={portfolioError} user={user} />} />
        <Route path="/login" element={<AccountPage key="login" user={user} />} />
        <Route path="/forgot-password" element={<PasswordResetPage />} />
        <Route path="/signup" element={<AccountPage key="signup" user={user} signup />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/services" element={<AboutPage services />} />
        <Route path="*" element={<div className="page"><EmptyState title="Page not found" to="/" action="Back to overview">Use the navigation to find stocks, funds or your portfolio.</EmptyState></div>} />
      </Routes>
    </main>
    <Footer />
  </div>;
}
