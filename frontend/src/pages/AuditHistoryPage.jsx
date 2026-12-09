import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import Sidebar from '../components/Sidebar';
import './AuditHistoryPage.css';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5001';
const ROLES = ['Admin', 'Sales Manager', 'Sales Representative', 'Marketing Manager', 'System'];
const OUTCOMES = ['SUCCESS', 'FAILURE', 'DENIED', 'ATTEMPTED'];
const emptyFilters = { q: '', actorRole: '', action: '', resourceType: '', outcome: '', from: '', to: '' };

function actorLabel(record) {
  const actor = record.actorUserId;
  const email = actor && typeof actor === 'object' ? actor.email : '';
  return `${email || (record.actorRole === 'System' ? 'System' : actor || 'Unknown user')} · ${record.actorRole}`;
}

function Snapshot({ label, value }) {
  if (value === undefined || value === null) return null;
  return <details className="audit-snapshot"><summary>{label}</summary><pre>{JSON.stringify(value, null, 2)}</pre></details>;
}

export default function AuditHistoryPage({ session, onLogout }) {
  const api = useMemo(() => axios.create({
    baseURL: API_URL,
    headers: { Authorization: `Bearer ${session.token}` },
  }), [session.token]);
  const [filters, setFilters] = useState(emptyFilters);
  const [appliedFilters, setAppliedFilters] = useState(emptyFilters);
  const [records, setRecords] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadRecords = useCallback(async (page = 1) => {
    setLoading(true);
    setError('');
    try {
      const response = await api.get('/api/audit-logs', {
        params: { ...appliedFilters, page, limit: pagination.limit },
      });
      setRecords(Array.isArray(response.data?.records) ? response.data.records : []);
      setPagination(response.data?.pagination || { page, limit: 25, total: 0, totalPages: 0 });
    } catch (requestError) {
      if (requestError.response?.status === 401) onLogout();
      else setError(requestError.response?.data?.message || 'Unable to load audit history.');
    } finally {
      setLoading(false);
    }
  }, [api, appliedFilters, pagination.limit, onLogout]);

  // Fetching server audit records synchronizes this page with the backend.
  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { loadRecords(1); }, [loadRecords]);

  function updateFilter(field, value) {
    setFilters((current) => ({ ...current, [field]: value }));
  }

  function submitFilters(event) {
    event.preventDefault();
    setAppliedFilters({ ...filters });
  }

  function clearFilters() {
    setFilters(emptyFilters);
    setAppliedFilters(emptyFilters);
  }

  return (
    <div className="app-layout audit-layout">
      <Sidebar session={session} onLogout={onLogout} />
      <main className="audit-main">
        <header className="audit-topbar">
          <div><span className="audit-eyebrow">MARKETPULSE / ADMIN</span><h1>Audit history</h1><p>Append-only record of application actions and changes.</p></div>
          <span className="audit-total">{pagination.total.toLocaleString('en-IN')} records</span>
        </header>
        <form className="audit-filters" onSubmit={submitFilters}>
          <label className="audit-search">Search<input value={filters.q} onChange={(event) => updateFilter('q', event.target.value)} placeholder="Actor, action, record ID or reason" /></label>
          <label>Actor role<select value={filters.actorRole} onChange={(event) => updateFilter('actorRole', event.target.value)}><option value="">All roles</option>{ROLES.map((role) => <option key={role}>{role}</option>)}</select></label>
          <label>Action<input value={filters.action} onChange={(event) => updateFilter('action', event.target.value)} placeholder="e.g. COMPANY_UPDATE" /></label>
          <label>Record type<input value={filters.resourceType} onChange={(event) => updateFilter('resourceType', event.target.value)} placeholder="e.g. Company" /></label>
          <label>Outcome<select value={filters.outcome} onChange={(event) => updateFilter('outcome', event.target.value)}><option value="">All outcomes</option>{OUTCOMES.map((outcome) => <option key={outcome}>{outcome}</option>)}</select></label>
          <label>From<input type="date" value={filters.from} onChange={(event) => updateFilter('from', event.target.value)} /></label>
          <label>To<input type="date" value={filters.to} onChange={(event) => updateFilter('to', event.target.value)} /></label>
          <div className="audit-filter-actions"><button className="audit-primary-button" type="submit">Apply filters</button><button className="audit-secondary-button" type="button" onClick={clearFilters}>Clear</button></div>
        </form>

        {error && <div className="audit-alert" role="alert">{error}<button type="button" onClick={() => loadRecords(pagination.page)}>Retry</button></div>}
        <section className="audit-card">
          {loading ? <div className="audit-state">Loading audit records…</div> : records.length === 0 ? <div className="audit-state">No audit records match these filters.</div> : (
            <div className="audit-table-wrap">
              <table className="audit-table">
                <thead><tr><th>Timestamp</th><th>Actor</th><th>Action</th><th>Affected record</th><th>Outcome</th><th>Details</th></tr></thead>
                <tbody>{records.map((record) => (
                  <tr key={record._id}>
                    <td>{record.occurredAt ? new Date(record.occurredAt).toLocaleString() : '—'}</td>
                    <td>{actorLabel(record)}</td>
                    <td><span className="audit-action">{record.action}</span></td>
                    <td><strong>{record.resourceType}</strong><small>{record.resourceId || '—'}</small></td>
                    <td><span className={`audit-outcome outcome-${String(record.outcome).toLowerCase()}`}>{record.outcome}</span></td>
                    <td className="audit-details">
                      {record.reason && <p>{record.reason}</p>}
                      <Snapshot label="Before" value={record.before} />
                      <Snapshot label="After" value={record.after} />
                    </td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
          <footer className="audit-pagination">
            <span>Page {pagination.page || 1} of {Math.max(pagination.totalPages || 0, 1)}</span>
            <div><button type="button" className="audit-secondary-button" disabled={loading || pagination.page <= 1} onClick={() => loadRecords(pagination.page - 1)}>Previous</button><button type="button" className="audit-secondary-button" disabled={loading || pagination.page >= pagination.totalPages} onClick={() => loadRecords(pagination.page + 1)}>Next</button></div>
          </footer>
        </section>
      </main>
    </div>
  );
}
