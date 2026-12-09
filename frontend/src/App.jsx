
import { useEffect, useState } from 'react';
import axios from 'axios';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  LineChart,
  Line,
} from 'recharts';
import './index.css';

const API_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:5001';

function Login({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setLoading(true);

    try {
      const response = await axios.post(`${API_URL}/api/auth/login`, {
        email,
        password,
      });

      onLogin(response.data);
    } catch (err) {
      setError(
        err.response?.data?.error?.message ||
        'Unable to sign in. Check your backend connection.',
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      <div className="login-brand">
        <div className="brand-mark">M</div>
        <span>MarketPulse</span>
      </div>

      <section className="login-card">
        <div className="eyebrow">B2B SALES INTELLIGENCE</div>
        <h1>Welcome back.</h1>
        <p className="muted">
          Sign in to access your sales and marketing workspace.
        </p>

        <form onSubmit={handleSubmit}>
          <label htmlFor="email">Email address</label>
          <input
            id="email"
            type="email"
            placeholder="you@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          {error && <div className="error-message">{error}</div>}

          <button className="primary-button" disabled={loading}>
            {loading ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        <p className="login-footer">
          Secure access to your MarketPulse workspace.
        </p>
      </section>
    </main>
  );
}

function MetricCard({ label, value, detail }) {
  return (
    <article className="metric-card">
      <p>{label}</p>
      <h2>{value}</h2>
      <span>{detail}</span>
    </article>
  );
}

function Dashboard({ session, onLogout }) {
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function loadDashboard() {
      try {
        const response = await axios.get(
          `${API_URL}/api/dashboard`,
          {
            headers: {
              Authorization: `Bearer ${session.token}`,
            },
          },
        );

        setDashboard(response.data);
      } catch (err) {
        if (err.response?.status === 401) {
          onLogout();
          return;
        }

        setError(
          err.response?.data?.message ||
          'Could not load dashboard data.',
        );
      } finally {
        setLoading(false);
      }
    }

    loadDashboard();
  }, [session.token, onLogout]);

  if (loading) {
    return <div className="loading-screen">Loading MarketPulse...</div>;
  }

  if (error) {
    return (
      <div className="loading-screen">
        <p className="error-message">{error}</p>
        <button className="primary-button" onClick={onLogout}>
          Sign out
        </button>
      </div>
    );
  }

  const summary = dashboard?.summary || {};
  const charts = dashboard?.charts || {};

  const number = (value) =>
    Number(value || 0).toLocaleString('en-IN');

  return (
    <div className="app-layout">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="brand-mark">M</div>
          <span>MarketPulse</span>
        </div>

        <div className="sidebar-section-label">WORKSPACE</div>

        <div className="sidebar-link active">
          <span>▦</span> Overview
        </div>

        <div className="sidebar-bottom">
          <div className="user-info">
            <div className="user-avatar">
              {session.user.email.charAt(0).toUpperCase()}
            </div>
            <div className="user-details">
              <strong>{session.user.email}</strong>
              <span>{session.user.role}</span>
            </div>
          </div>

          <button className="logout-button" onClick={onLogout}>
            Sign out
          </button>
        </div>
      </aside>

      <main className="dashboard-main">
        <header className="topbar">
          <div>
            <span className="eyebrow">MARKETPULSE / OVERVIEW</span>
            <h1>Dashboard</h1>
          </div>
          <div className="role-label">{session.user.role}</div>
        </header>

        <section className="welcome-section">
          <div>
            <h2>Your business at a glance.</h2>
            <p>Track leads, accounts and buying intent in one place.</p>
          </div>
          <div className="welcome-decoration">MP</div>
        </section>

        <section className="metrics-grid">
          <MetricCard
            label="Total companies"
            value={number(summary.totalCompanies)}
            detail="Active accounts"
          />
          <MetricCard
            label="Total contacts"
            value={number(summary.totalContacts)}
            detail="Associated contacts"
          />
          <MetricCard
            label="Total leads"
            value={number(summary.totalLeads)}
            detail="Tracked opportunities"
          />
          <MetricCard
            label="High-intent companies"
            value={number(summary.highIntentCompanies)}
            detail="Intent score 70 or above"
          />
          <MetricCard
            label="Converted leads"
            value={number(summary.convertedLeads)}
            detail="Successfully converted"
          />
          <MetricCard
            label="Conversion rate"
            value={`${number(summary.conversionRate)}%`}
            detail="Converted / total leads"
          />
          <MetricCard
            label="Revenue pipeline"
            value={number(summary.revenuePipeline)}
            detail="Open lead estimated value"
          />
        </section>

        <section className="charts-grid">
          <article className="chart-card">
            <div className="chart-heading">
              <div>
                <h3>Leads by status</h3>
                <p>Current lead distribution</p>
              </div>
            </div>

            <div className="chart-area">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.leadsByStatus || []}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="status" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Bar
                    dataKey="count"
                    fill="#A9DF58"
                    radius={[5, 5, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </article>

          <article className="chart-card">
            <div className="chart-heading">
              <div>
                <h3>Monthly lead generation</h3>
                <p>Leads created over time</p>
              </div>
            </div>

            <div className="chart-area">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={charts.monthlyLeadGeneration || []}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="count"
                    stroke="#315C3D"
                    strokeWidth={3}
                    dot={{ r: 4 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </article>
        </section>

        <section className="chart-card industry-card">
          <div className="chart-heading">
            <div>
              <h3>Companies by industry</h3>
              <p>Active company distribution</p>
            </div>
          </div>

          <div className="industry-list">
            {(charts.companiesByIndustry || []).length === 0 ? (
              <p className="muted">No company data available yet.</p>
            ) : (
              charts.companiesByIndustry.map((item) => (
                <div className="industry-row" key={item.industry}>
                  <span>{item.industry}</span>
                  <strong>{number(item.count)}</strong>
                </div>
              ))
            )}
          </div>
        </section>
      </main>
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('marketpulse_session'));
    } catch {
      return null;
    }
  });

  function handleLogin(data) {
    const newSession = {
      token: data.token,
      user: data.user,
    };

    localStorage.setItem(
      'marketpulse_session',
      JSON.stringify(newSession),
    );

    setSession(newSession);
  }

  function handleLogout() {
    localStorage.removeItem('marketpulse_session');
    setSession(null);
  }

  return session?.token ? (
    <Dashboard
      session={session}
      onLogout={handleLogout}
    />
  ) : (
    <Login onLogin={handleLogin} />
  );
}
