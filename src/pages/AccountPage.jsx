import { useState } from 'react';
import { ArrowRight, KeyRound, LogIn } from 'lucide-react';
import { createUserWithEmailAndPassword, sendPasswordResetEmail, signInWithEmailAndPassword, updateProfile } from 'firebase/auth';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { auth } from '../firebase.js';
import { Status } from '../ui/MarketViews.jsx';

const messages = {
  'auth/invalid-credential': 'The email or password is incorrect.',
  'auth/wrong-password': 'The email or password is incorrect.',
  'auth/user-not-found': 'The email or password is incorrect.',
  'auth/email-already-in-use': 'An account already uses this email address.',
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/weak-password': 'Choose a password with at least six characters.',
  'auth/too-many-requests': 'Too many attempts. Try again in a few minutes.',
  'auth/network-request-failed': 'Could not reach the sign-in service. Check your connection and try again.',
};

export default function AccountPage({ signup = false, user }) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const [email, setEmail] = useState(state?.email ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const email = values.get('email').trim();
    const password = values.get('password');
    const name = values.get('name')?.trim();
    if (signup && !name) { setError('Enter your name.'); return; }
    setBusy(true);
    setError('');
    try {
      if (signup) {
        const credential = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(credential.user, { displayName: name });
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
      navigate('/dashboard', { replace: true });
    } catch (failure) {
      setError(messages[failure.code] ?? 'The account service could not complete your request. Try again shortly.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="page auth-page"><section className="panel content-panel auth-panel">
    <span className="section-icon tone-blue"><LogIn size={22} /></span>
    <h1>{user ? 'You’re signed in' : signup ? 'Create an account' : 'Sign in to Digit'}</h1>
    {user ? <><p>Signed in as {user.email}.</p><Link to="/dashboard" className="button primary">View paper portfolio <ArrowRight size={16} /></Link></> : <>
      <p>Sign in to place paper orders and access your portfolio across devices.</p>
      <form className="auth-form" onSubmit={submit}>
        {signup && <label>Name<input name="name" autoComplete="name" required maxLength={80} /></label>}
        <label>Email<input name="email" type="email" autoComplete="email" value={email}
          onChange={event => setEmail(event.target.value)} required /></label>
        <label>Password<input name="password" type="password" autoComplete={signup ? 'new-password' : 'current-password'} minLength={signup ? 6 : undefined} required /></label>
        {!signup && <Link className="forgot-password-link" to="/forgot-password" state={{ email: email.trim() }}>Forgot password?</Link>}
        <Status error={error} />
        <button className="button primary wide" disabled={busy}>{busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'} <ArrowRight size={16} /></button>
      </form>
      <p>{signup ? 'Already have an account? ' : 'New to Digit? '}<Link to={signup ? '/login' : '/signup'}>{signup ? 'Sign in' : 'Create an account'}</Link></p>
      <Link to="/dashboard">Continue as a guest</Link>
    </>}
  </section></div>;
}

export function PasswordResetPage() {
  const { state } = useLocation();
  const [email, setEmail] = useState(state?.email ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [requested, setRequested] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setRequested(false);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setRequested(true);
    } catch (failure) {
      if (failure.code === 'auth/user-not-found') setRequested(true);
      else setError(messages[failure.code] ?? 'Could not request a password reset. Try again shortly.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="page auth-page"><section className="panel content-panel auth-panel">
    <span className="section-icon tone-blue"><KeyRound size={22} /></span>
    <h1>Reset your password</h1>
    <p>Enter the email address you use to sign in to Digit.</p>
    <form className="auth-form" onSubmit={submit}>
      <label>Email<input name="email" type="email" autoComplete="email" value={email} required disabled={busy}
        onChange={event => { setEmail(event.target.value); setRequested(false); setError(''); }} /></label>
      <Status error={error} />
      {requested && <div className="status success" role="status">If an account exists for this email, you’ll receive a password reset link. Check your inbox and spam folder.</div>}
      <button className="button primary wide" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'} <ArrowRight size={16} /></button>
    </form>
    <Link to="/login" state={{ email: email.trim() }}>Back to sign in</Link>
  </section></div>;
}
