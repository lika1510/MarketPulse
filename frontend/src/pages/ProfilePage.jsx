import Sidebar from '../components/Sidebar';
import './ProfilePage.css';

export default function ProfilePage({ session, onLogout }) {
  const user = session.user || {};
  return <div className="app-layout profile-layout"><Sidebar session={session} onLogout={onLogout} /><main className="profile-main">
    <header className="profile-header"><span className="profile-eyebrow">MARKETPULSE / ACCOUNT</span><h1>My Profile</h1><p>Your authenticated MarketPulse account details.</p></header>
    <section className="profile-card"><div className="profile-avatar">{user.email?.[0]?.toUpperCase() || '?'}</div><dl>
      <div><dt>Email</dt><dd>{user.email || '—'}</dd></div>
      <div><dt>Role</dt><dd>{user.role || '—'}</dd></div>
      <div><dt>Member since</dt><dd>{user.createdAt ? new Date(user.createdAt).toLocaleDateString() : '—'}</dd></div>
    </dl><p className="profile-help">Account email and role are managed by an Admin. To reset your password, sign out and use “Forgot password” on the login screen.</p><button className="profile-signout" type="button" onClick={onLogout}>Sign out</button></section>
  </main></div>;
}
