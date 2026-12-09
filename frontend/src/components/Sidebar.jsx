import { NavLink } from 'react-router-dom';

export default function Sidebar({ session, onLogout }) {
  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <div className="brand-mark">M</div>
        <span>MarketPulse</span>
      </div>

      <div className="sidebar-section-label">WORKSPACE</div>
      <nav className="sidebar-nav" aria-label="Workspace">
        <NavLink
          to="/"
          end
          className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
        >
          <span aria-hidden="true">▦</span> Overview
        </NavLink>
        <NavLink
          to="/contacts"
          className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
        >
          <span aria-hidden="true">▧</span> Contacts
        </NavLink>
        <NavLink
          to="/leads"
          className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
        >
          <span aria-hidden="true">↗</span> Leads
        </NavLink>
        {['Admin', 'Marketing Manager'].includes(session.user.role) && (
          <NavLink
            to="/campaigns"
            className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
          >
            <span aria-hidden="true">◈</span> Campaigns
          </NavLink>
        )}
        <NavLink
          to="/demo-website"
          className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
        >
          <span aria-hidden="true">▤</span> Demo website
        </NavLink>
        {session.user.role !== 'Marketing Manager' && (
          <NavLink
            to="/tasks"
            className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
          >
            <span aria-hidden="true">✓</span> Tasks
          </NavLink>
        )}
        <NavLink
          to="/notifications"
          className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
        >
          <span aria-hidden="true">◉</span> Notifications
        </NavLink>
        {session.user.role === 'Admin' && (
          <NavLink
            to="/users"
            className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
          >
            <span aria-hidden="true">♙</span> User management
          </NavLink>
        )}
        {session.user.role === 'Admin' && (
          <NavLink
            to="/audit-history"
            className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
          >
            <span aria-hidden="true">▤</span> Audit history
          </NavLink>
        )}
        <NavLink
          to="/profile"
          className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
        >
          <span aria-hidden="true">◉</span> Profile
        </NavLink>
        {['Admin', 'Sales Manager', 'Sales Representative', 'Marketing Manager'].includes(session.user.role) && (
          <NavLink
            to="/companies"
            className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
          >
          <span aria-hidden="true">▤</span> {session.user.role === 'Sales Representative' ? 'My Accounts' : session.user.role === 'Marketing Manager' ? 'Accounts' : 'Companies'}
          </NavLink>
        )}
      </nav>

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
  );
}
