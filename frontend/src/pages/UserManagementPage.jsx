import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import Sidebar from '../components/Sidebar';
import './UserManagementPage.css';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5001';
const ROLES = ['Admin', 'Sales Manager', 'Sales Representative', 'Marketing Manager'];

function apiMessage(error, fallback) {
  return error.response?.data?.error?.message || error.response?.data?.message || fallback;
}

export default function UserManagementPage({ session, onLogout }) {
  const api = useMemo(() => axios.create({ baseURL: API_URL, headers: { Authorization: `Bearer ${session.token}` } }), [session.token]);
  const [users, setUsers] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState({ email: '', password: '', role: 'Sales Representative' });

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await api.get('/api/auth/users');
      const results = response.data.users || [];
      setUsers(results);
      setDrafts(Object.fromEntries(results.map((user) => [user.id, { email: user.email, role: user.role }])));
    } catch (requestError) {
      if (requestError.response?.status === 401) onLogout();
      else setError(apiMessage(requestError, 'Unable to load Users.'));
    } finally { setLoading(false); }
  }, [api, onLogout]);

  // Authenticated data loads when the admin page is opened.
  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  async function createUser(event) {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      await api.post('/api/auth/users', form);
      setForm({ email: '', password: '', role: 'Sales Representative' });
      setNotice('User created.'); await load();
    } catch (requestError) {
      if (requestError.response?.status === 401) onLogout();
      else setError(apiMessage(requestError, 'Unable to create User.'));
    } finally { setSaving(false); }
  }

  async function saveUser(user) {
    const values = drafts[user.id]; setSaving(true); setError(''); setNotice('');
    try {
      const response = await api.patch(`/api/auth/users/${user.id}`, values);
      setUsers((current) => current.map((item) => item.id === user.id ? response.data.user : item));
      setNotice(`Updated ${response.data.user.email}.`);
    } catch (requestError) {
      if (requestError.response?.status === 401) onLogout();
      else setError(apiMessage(requestError, 'Unable to update User.'));
    } finally { setSaving(false); }
  }

  async function deleteUser(user) {
    if (!window.confirm(`Delete ${user.email}? Users linked to existing records cannot be deleted.`)) return;
    setSaving(true); setError(''); setNotice('');
    try {
      await api.delete(`/api/auth/users/${user.id}`);
      setNotice('User deleted.'); await load();
    } catch (requestError) {
      if (requestError.response?.status === 401) onLogout();
      else setError(apiMessage(requestError, 'Unable to delete User.'));
    } finally { setSaving(false); }
  }

  return <div className="app-layout users-layout"><Sidebar session={session} onLogout={onLogout} /><main className="users-main">
    <header className="users-header"><div><span className="users-eyebrow">MARKETPULSE / ADMIN</span><h1>User Management</h1><p>Create accounts and manage access roles.</p></div></header>
    {notice && <div className="users-notice success" role="status">{notice}<button type="button" onClick={() => setNotice('')}>×</button></div>}
    {error && <div className="users-notice error" role="alert">{error}<button type="button" onClick={load}>Retry</button></div>}
    <section className="users-card users-create-card"><div><span className="users-eyebrow">NEW ACCOUNT</span><h2>Create a User</h2></div><form className="users-create-form" onSubmit={createUser}>
      <label>Email<input type="email" required autoComplete="off" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
      <label>Initial password<input type="password" required autoComplete="new-password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /><small>Use a temporary password and ask the User to reset it.</small></label>
      <label>Role<select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>{ROLES.map((role) => <option key={role}>{role}</option>)}</select></label>
      <button className="users-primary" disabled={saving}>{saving ? 'Saving…' : 'Create User'}</button>
    </form></section>
    <section className="users-card"><div className="users-section-heading"><div><span className="users-eyebrow">ACCESS CONTROL</span><h2>Accounts</h2></div><span>{users.length} users</span></div>
      {loading ? <div className="users-state">Loading users…</div> : users.length === 0 ? <div className="users-state">No Users found.</div> : <div className="users-table-wrap"><table className="users-table"><thead><tr><th>Email</th><th>Role</th><th>Created</th><th>Actions</th></tr></thead><tbody>{users.map((user) => <tr key={user.id}>
        <td><input type="email" aria-label={`Email for ${user.email}`} value={drafts[user.id]?.email || ''} onChange={(event) => setDrafts((current) => ({ ...current, [user.id]: { ...current[user.id], email: event.target.value } }))} /></td>
        <td><select aria-label={`Role for ${user.email}`} value={drafts[user.id]?.role || user.role} onChange={(event) => setDrafts((current) => ({ ...current, [user.id]: { ...current[user.id], role: event.target.value } }))}>{ROLES.map((role) => <option key={role}>{role}</option>)}</select></td>
        <td>{user.createdAt ? new Date(user.createdAt).toLocaleDateString() : '—'}</td>
        <td className="users-actions"><button type="button" className="users-secondary" disabled={saving || user.id === session.user.id} onClick={() => saveUser(user)}>Save</button><button type="button" className="users-danger" disabled={saving || user.id === session.user.id} onClick={() => deleteUser(user)}>Delete</button></td>
      </tr>)}</tbody></table></div>}
    </section>
  </main></div>;
}
