
import { useEffect, useState } from 'react';
import axios from 'axios';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import Sidebar from './components/Sidebar';
import CompaniesPage from './pages/CompaniesPage';
import ContactsPage from './pages/ContactsPage';
import LeadsPage from './pages/LeadsPage';
import CampaignsPage from './pages/CampaignsPage';
import TasksPage from './pages/TasksPage';
import NotificationsPage from './pages/NotificationsPage';
import AuditHistoryPage from './pages/AuditHistoryPage';
import UserManagementPage from './pages/UserManagementPage';
import ProfilePage from './pages/ProfilePage';
import DemoWebsitePage from './pages/DemoWebsitePage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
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
  Legend,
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
          <Link to="/forgot-password">Forgot password?</Link>
          <br />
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

function ChartEmptyState({ children }) {
  return <div className="dashboard-chart-empty">{children}</div>;
}

function Dashboard({ session, onLogout }) {
  const isSalesRepresentative = session.user?.role === 'Sales Representative';
  const isMarketingManager = session.user?.role === 'Marketing Manager';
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
  const leadStatusData = charts.leadsByStatus || [];
  const companyIndustryData = charts.companiesByIndustry || [];
  const monthlyLeadData = charts.monthlyLeadGeneration || [];
  const highIntentData = charts.highIntentCompanies || [];
  const representativeData = charts.salesRepresentativePerformance || [];

  return (
    <div className="app-layout">
      <Sidebar session={session} onLogout={onLogout} />

      <main className="dashboard-main">
        <header className="topbar">
          <div>
            <span className="eyebrow">{session.user.role === 'Sales Manager' ? 'MARKETPULSE / TEAM OVERVIEW' : isSalesRepresentative ? 'MARKETPULSE / MY SALES' : isMarketingManager ? 'MARKETPULSE / MARKETING' : 'MARKETPULSE / OVERVIEW'}</span>
            <h1>{session.user.role === 'Sales Manager' ? 'Sales Manager Dashboard' : isSalesRepresentative ? 'My Sales Dashboard' : isMarketingManager ? 'Marketing Dashboard' : 'Admin Dashboard'}</h1>
          </div>
          <div className="role-label">{session.user.role}</div>
        </header>

        <section className="welcome-section">
          <div>
            <h2>{session.user.role === 'Sales Manager' ? 'Your sales team at a glance.' : isSalesRepresentative ? 'Your sales at a glance.' : isMarketingManager ? 'Your campaigns and audience at a glance.' : 'Your business at a glance.'}</h2>
            <p>{session.user.role === 'Sales Manager' ? 'Track team leads, accounts and buying intent in one place.' : isSalesRepresentative ? 'Track your assigned leads, account activity and pipeline.' : isMarketingManager ? 'Review campaign audiences, account intent and campaign analytics.' : 'Track leads, accounts and buying intent in one place.'}</p>
          </div>
          <div className="welcome-decoration">MP</div>
        </section>

        <section className="metrics-grid">
          <MetricCard
            label="Total companies"
            value={number(summary.totalCompanies)}
            detail={isSalesRepresentative ? 'Active accounts assigned to you' : 'Active accounts'}
          />
          <MetricCard
            label="Total contacts"
            value={number(summary.totalContacts)}
            detail={isSalesRepresentative ? 'Contacts at your assigned accounts' : 'Associated contacts'}
          />
          <MetricCard
            label="Total leads"
            value={number(summary.totalLeads)}
            detail={isSalesRepresentative ? 'Assigned to you' : 'Tracked opportunities'}
          />
          <MetricCard
            label="High-intent companies"
            value={number(summary.highIntentCompanies)}
            detail="Buying Intent Score 70 or above"
          />
          <MetricCard
            label="Active campaigns"
            value={summary.activeCampaigns == null ? '—' : number(summary.activeCampaigns)}
            detail={summary.activeCampaigns == null ? 'Campaign data unavailable' : 'Currently active'}
          />
          <MetricCard
            label={isSalesRepresentative ? 'My converted leads' : 'Converted leads'}
            value={number(summary.convertedLeads)}
            detail={isSalesRepresentative ? 'Your successfully converted leads' : 'Successfully converted'}
          />
          <MetricCard
            label={isSalesRepresentative ? 'My conversion rate' : 'Conversion rate'}
            value={`${number(summary.conversionRate)}%`}
            detail={isSalesRepresentative ? 'Your converted / assigned leads' : 'Converted / total leads'}
          />
          <MetricCard
            label={isSalesRepresentative ? 'My revenue pipeline' : 'Revenue pipeline'}
            value={number(summary.revenuePipeline)}
            detail={isSalesRepresentative ? 'Open assigned lead estimated value' : 'Open lead estimated value'}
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
              {leadStatusData.some((item) => item.count > 0) ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={leadStatusData}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="status" tick={{ fontSize: 11 }} interval={0} angle={-20} textAnchor="end" height={55} />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#A9DF58" radius={[5, 5, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : <ChartEmptyState>No leads are available for this dashboard.</ChartEmptyState>}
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
              {monthlyLeadData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={monthlyLeadData}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Line type="monotone" dataKey="count" stroke="#315C3D" strokeWidth={3} dot={{ r: 4 }} />
                  </LineChart>
                </ResponsiveContainer>
              ) : <ChartEmptyState>No lead-generation history is available yet.</ChartEmptyState>}
            </div>
          </article>
          <article className="chart-card">
            <div className="chart-heading"><div><h3>Companies by industry</h3><p>Active company distribution</p></div></div>
            <div className="chart-area">
              {companyIndustryData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={companyIndustryData} layout="vertical" margin={{ left: 12, right: 12 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                    <XAxis type="number" allowDecimals={false} />
                    <YAxis type="category" dataKey="industry" width={100} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#315C3D" radius={[0, 5, 5, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : <ChartEmptyState>No active company data is available yet.</ChartEmptyState>}
            </div>
          </article>

          <article className="chart-card">
            <div className="chart-heading"><div><h3>Top high-intent companies</h3><p>Buying Intent Score of 70 or above</p></div></div>
            <div className="chart-area">
              {highIntentData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={highIntentData} layout="vertical" margin={{ left: 12, right: 12 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                    <XAxis type="number" domain={[0, 100]} />
                    <YAxis type="category" dataKey="companyName" width={120} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(value) => [`${value}`, 'Buying Intent Score']} />
                    <Bar dataKey="intentScore" fill="#A9DF58" radius={[0, 5, 5, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : <ChartEmptyState>No high-intent companies match your access.</ChartEmptyState>}
            </div>
          </article>

          <article className="chart-card">
            <div className="chart-heading"><div><h3>Sales Representative performance</h3><p>Assigned and converted Leads</p></div></div>
            <div className="chart-area">
              {representativeData.some((item) => item.leads > 0) ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={representativeData} margin={{ bottom: 30 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="salesRepresentative" tick={{ fontSize: 10 }} angle={-20} textAnchor="end" interval={0} height={65} />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="leads" name="Assigned Leads" fill="#315C3D" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="convertedLeads" name="Converted Leads" fill="#A9DF58" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : <ChartEmptyState>No Sales Representative lead data is available yet.</ChartEmptyState>}
            </div>
          </article>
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

  return (
    <BrowserRouter>
      {session?.token ? (
        <Routes>
          <Route
            path="/"
            element={<Dashboard session={session} onLogout={handleLogout} />}
          />
          <Route
            path="/companies"
            element={['Admin', 'Sales Manager', 'Sales Representative', 'Marketing Manager'].includes(session.user?.role)
              ? <CompaniesPage session={session} onLogout={handleLogout} />
              : <Navigate to="/" replace />}
          />
          <Route
            path="/contacts"
            element={<ContactsPage session={session} onLogout={handleLogout} />}
          />
          <Route
            path="/leads"
            element={<LeadsPage session={session} onLogout={handleLogout} />}
          />
          <Route
            path="/campaigns"
            element={['Admin', 'Marketing Manager'].includes(session.user?.role)
              ? <CampaignsPage session={session} onLogout={handleLogout} />
              : <Navigate to="/" replace />}
          />
          <Route
            path="/users"
            element={session.user?.role === 'Admin'
              ? <UserManagementPage session={session} onLogout={handleLogout} />
              : <Navigate to="/" replace />}
          />
          <Route path="/profile" element={<ProfilePage session={session} onLogout={handleLogout} />} />
          <Route path="/demo-website" element={<DemoWebsitePage session={session} onLogout={handleLogout} />} />
          <Route
            path="/tasks"
            element={session.user?.role === 'Marketing Manager'
              ? <Navigate to="/" replace />
              : <TasksPage session={session} onLogout={handleLogout} />}
          />
          <Route path="/notifications" element={<NotificationsPage session={session} onLogout={handleLogout} />} />
          <Route
            path="/audit-history"
            element={session.user?.role === 'Admin'
              ? <AuditHistoryPage session={session} onLogout={handleLogout} />
              : <Navigate to="/" replace />}
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      ) : (
        <Routes>
          <Route path="/login" element={<Login onLogin={handleLogin} />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      )}
    </BrowserRouter>
  );
}
