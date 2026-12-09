import { useState } from 'react';
import axios from 'axios';
import { Link, useSearchParams } from 'react-router-dom';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5001';

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState(token ? '' : 'This password reset link is invalid or expired.');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setMessage('');

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const response = await axios.post(`${API_URL}/api/auth/reset-password`, { token, password });
      setMessage(response.data.message);
      setPassword('');
      setConfirmPassword('');
    } catch (requestError) {
      setError(requestError.response?.data?.error?.message || 'Unable to reset the password. Try again shortly.');
    } finally {
      setLoading(false);
    }
  }

  const resetComplete = Boolean(message);

  return (
    <main className="login-page">
      <div className="login-brand"><div className="brand-mark">M</div><span>MarketPulse</span></div>
      <section className="login-card">
        <div className="eyebrow">ACCOUNT RECOVERY</div>
        <h1>Reset your password</h1>
        <p className="muted">Choose a new password for your MarketPulse account.</p>
        {!resetComplete && token && (
          <form onSubmit={handleSubmit}>
            <label htmlFor="new-password">New password</label>
            <input id="new-password" type="password" autoComplete="new-password" required maxLength={72} value={password} onChange={(event) => setPassword(event.target.value)} />
            <label htmlFor="confirm-password">Confirm new password</label>
            <input id="confirm-password" type="password" autoComplete="new-password" required maxLength={72} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
            <button className="primary-button" disabled={loading}>{loading ? 'Updating…' : 'Update password'}</button>
          </form>
        )}
        {resetComplete && <div className="success-message" role="status">{message}</div>}
        {!token && <div className="error-message" role="alert">{error}</div>}
        {token && error && <div className="error-message" role="alert">{error}</div>}
        <p className="login-footer"><Link to="/login">Back to sign in</Link></p>
      </section>
    </main>
  );
}
