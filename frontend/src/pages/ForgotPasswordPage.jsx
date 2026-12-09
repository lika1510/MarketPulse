import { useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5001';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);

    try {
      const response = await axios.post(`${API_URL}/api/auth/forgot-password`, { email });
      setMessage(response.data.message);
    } catch (requestError) {
      setError(requestError.response?.data?.error?.message || 'Unable to process the request. Try again shortly.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      <div className="login-brand"><div className="brand-mark">M</div><span>MarketPulse</span></div>
      <section className="login-card">
        <div className="eyebrow">ACCOUNT RECOVERY</div>
        <h1>Forgot password?</h1>
        <p className="muted">Enter your account email. If it matches an account, we’ll send password reset instructions.</p>
        <form onSubmit={handleSubmit}>
          <label htmlFor="reset-email">Email address</label>
          <input id="reset-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
          {error && <div className="error-message" role="alert">{error}</div>}
          {message && <div className="success-message" role="status">{message}</div>}
          <button className="primary-button" disabled={loading}>{loading ? 'Submitting…' : 'Send reset instructions'}</button>
        </form>
        <p className="login-footer"><Link to="/login">Back to sign in</Link></p>
      </section>
    </main>
  );
}
