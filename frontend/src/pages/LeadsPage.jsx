import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import Sidebar from '../components/Sidebar';
import './LeadsPage.css';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5001';
const STATUSES = ['New', 'Contacted', 'Qualified', 'Proposal', 'Negotiation', 'Converted', 'Lost'];
const OPEN_STATUSES = new Set(['New', 'Contacted', 'Qualified', 'Proposal', 'Negotiation']);
const MANAGE_ROLES = ['Admin', 'Sales Manager'];

function messageFor(error, fallback) {
  return error.response?.data?.error?.message || error.response?.data?.message || fallback;
}

function personName(person) {
  if (!person) return '—';
  const name = [person.firstName, person.lastName].filter(Boolean).join(' ');
  return name || person.email || '—';
}

function companyName(company) {
  return typeof company === 'object' ? company?.companyName || '—' : '—';
}

function contactName(contact) {
  return typeof contact === 'object'
    ? [contact.firstName, contact.lastName].filter(Boolean).join(' ') || '—'
    : '—';
}

function amount(value) {
  return Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

function referenceId(reference) {
  if (!reference) return '';
  return typeof reference === 'object' ? String(reference._id || reference.id || '') : String(reference);
}

function LeadForm({ lead, companies, contacts, representatives, canManage, saving, error, onCancel, onSubmit }) {
  const [values, setValues] = useState(() => ({
    companyId: referenceId(lead?.companyId),
    contactId: referenceId(lead?.contactId),
    assignedSalesRepresentativeId: referenceId(lead?.assignedSalesRepresentativeId),
    estimatedValue: lead?.estimatedValue ?? '',
    status: lead?.status || 'New',
  }));
  const [validationError, setValidationError] = useState('');
  const availableContacts = contacts.filter((contact) => String(contact.companyId) === values.companyId);

  function update(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  function submit(event) {
    event.preventDefault();
    setValidationError('');
    const estimatedValue = Number(values.estimatedValue);
    if (canManage) {
      if (!companies.some((company) => company._id === values.companyId)) {
        setValidationError('Select an active company.');
        return;
      }
      if (!availableContacts.some((contact) => contact._id === values.contactId)) {
        setValidationError('Select a contact associated with the selected company.');
        return;
      }
    }
    if (!Number.isFinite(estimatedValue) || estimatedValue < 0) {
      setValidationError('Estimated value must be a non-negative number.');
      return;
    }
    if (canManage && !representatives.some((user) => user.id === values.assignedSalesRepresentativeId)) {
      setValidationError('Select a Sales Representative.');
      return;
    }

    const payload = { estimatedValue, status: values.status };
    if (canManage) {
      payload.companyId = values.companyId;
      payload.contactId = values.contactId;
      payload.assignedSalesRepresentativeId = values.assignedSalesRepresentativeId;
    }
    onSubmit(payload);
  }

  return (
    <div className="leads-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onCancel();
    }}>
      <section className="leads-modal leads-form-modal" role="dialog" aria-modal="true" aria-labelledby="lead-form-title">
        <header className="leads-modal-heading">
          <div><span className="leads-eyebrow">SALES OPPORTUNITY</span><h2 id="lead-form-title">{lead ? 'Edit lead' : 'Add lead'}</h2></div>
          <button className="leads-icon-button" type="button" aria-label="Close form" onClick={onCancel}>×</button>
        </header>
        <form className="leads-form" onSubmit={submit}>
          {canManage && companies.length === 0 && <div className="leads-alert error" role="status">No active companies are available to use for a Lead.</div>}
          {canManage && companies.length > 0 && contacts.length === 0 && <div className="leads-alert error" role="status">No contacts are available. Add a Contact to an active Company first.</div>}
          {canManage && representatives.length === 0 && <div className="leads-alert error" role="status">No Sales Representatives are available for assignment.</div>}
          {canManage ? <>
            <label>Company <b>*</b>
              <select required value={values.companyId} onChange={(event) => { update('companyId', event.target.value); update('contactId', ''); }}>
                <option value="">Select an active company</option>
                {companies.map((company) => <option key={company._id} value={company._id}>{company.companyName}</option>)}
              </select>
            </label>
            <label>Contact <b>*</b>
              <select required disabled={!values.companyId} value={values.contactId} onChange={(event) => update('contactId', event.target.value)}>
                <option value="">Select a contact at this company</option>
                {availableContacts.map((contact) => <option key={contact._id} value={contact._id}>{contact.firstName} {contact.lastName} · {contact.email}</option>)}
              </select>
              {values.companyId && availableContacts.length === 0 && <small>No contacts are available for this company.</small>}
            </label>
          </> : <div className="leads-form-grid">
            <div className="leads-readonly-assignment"><span>Company</span><strong>{companyName(lead?.companyId)}</strong></div>
            <div className="leads-readonly-assignment"><span>Contact</span><strong>{contactName(lead?.contactId)}</strong><small>{lead?.contactId?.email || ''}</small></div>
          </div>}
          {canManage ? (
            <label>Assigned Sales Representative <b>*</b>
              <select required value={values.assignedSalesRepresentativeId} onChange={(event) => update('assignedSalesRepresentativeId', event.target.value)}>
                <option value="">Select a representative</option>
                {representatives.map((representative) => <option key={representative.id} value={representative.id}>{representative.email}</option>)}
              </select>
            </label>
          ) : <div className="leads-readonly-assignment"><span>Assigned Sales Representative</span><strong>{personName(lead?.assignedSalesRepresentativeId)}</strong><small>Sales Representatives cannot change lead assignment.</small></div>}
          <div className="leads-form-grid">
            <label>Estimated value <b>*</b>
              <input required type="number" min="0" step="any" value={values.estimatedValue} onChange={(event) => update('estimatedValue', event.target.value)} />
            </label>
            <label>Status <b>*</b>
              <select required value={values.status} onChange={(event) => update('status', event.target.value)}>{STATUSES.map((status) => <option key={status}>{status}</option>)}</select>
            </label>
          </div>
          {(validationError || error) && <div className="leads-alert error" role="alert">{validationError || error}</div>}
          <footer className="leads-modal-actions">
            <button type="button" className="leads-secondary-button" onClick={onCancel} disabled={saving}>Cancel</button>
            <button type="submit" className="leads-primary-button" disabled={saving || (canManage && (companies.length === 0 || contacts.length === 0 || representatives.length === 0))}>{saving ? 'Saving…' : lead ? 'Save changes' : 'Create lead'}</button>
          </footer>
        </form>
      </section>
    </div>
  );
}

function LeadDetails({ lead, onClose, canUpdate, onEdit, loading }) {
  return (
    <div className="leads-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="leads-modal" role="dialog" aria-modal="true" aria-labelledby="lead-details-title">
        <header className="leads-modal-heading">
          <div><span className="leads-eyebrow">LEAD DETAILS</span><h2 id="lead-details-title">{loading ? 'Loading lead…' : companyName(lead.companyId)}</h2></div>
          <button className="leads-icon-button" type="button" aria-label="Close details" onClick={onClose}>×</button>
        </header>
        {loading ? <div className="leads-detail-loading">Loading lead details…</div> : <dl className="leads-detail-grid">
          <div><dt>Contact</dt><dd>{contactName(lead.contactId)}</dd></div>
          <div><dt>Assigned representative</dt><dd>{personName(lead.assignedSalesRepresentativeId)}</dd></div>
          <div><dt>Status</dt><dd><span className={`lead-status status-${String(lead.status).toLowerCase()}`}>{lead.status}</span></dd></div>
          <div><dt>Estimated value</dt><dd>{amount(lead.estimatedValue)}</dd></div>
          <div><dt>Created</dt><dd>{lead.createdAt ? new Date(lead.createdAt).toLocaleDateString() : '—'}</dd></div>
          <div><dt>Last updated</dt><dd>{lead.updatedAt ? new Date(lead.updatedAt).toLocaleDateString() : '—'}</dd></div>
        </dl>}
        <footer className="leads-modal-actions">
          <button type="button" className="leads-secondary-button" onClick={onClose}>Close</button>
          {canUpdate && <button type="button" className="leads-primary-button" onClick={() => onEdit(lead)}>Edit lead</button>}
        </footer>
      </section>
    </div>
  );
}

export default function LeadsPage({ session, onLogout }) {
  const api = useMemo(() => axios.create({
    baseURL: API_URL,
    headers: { Authorization: `Bearer ${session.token}` },
  }), [session.token]);
  const role = session.user?.role;
  const canManage = MANAGE_ROLES.includes(role);
  const canUpdate = canManage || role === 'Sales Representative';

  const [leads, setLeads] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [representatives, setRepresentatives] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [companyFilter, setCompanyFilter] = useState('');
  const [selectedLead, setSelectedLead] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [statusSavingId, setStatusSavingId] = useState('');
  const [formLead, setFormLead] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const requests = [api.get('/api/leads'), api.get('/api/companies'), api.get('/api/contacts')];
      if (canManage) requests.push(api.get('/api/auth/users/sales-representatives'));
      const [leadsResponse, companiesResponse, contactsResponse, representativesResponse] = await Promise.all(requests);
      setLeads(Array.isArray(leadsResponse.data?.leads) ? leadsResponse.data.leads : []);
      setCompanies(Array.isArray(companiesResponse.data?.companies) ? companiesResponse.data.companies : []);
      setContacts(Array.isArray(contactsResponse.data?.contacts) ? contactsResponse.data.contacts : []);
      setRepresentatives(Array.isArray(representativesResponse?.data?.users) ? representativesResponse.data.users : []);
    } catch (requestError) {
      if (requestError.response?.status === 401) {
        onLogout();
        return;
      }
      setError(messageFor(requestError, 'Unable to load leads.'));
    } finally {
      setLoading(false);
    }
  }, [api, canManage, onLogout]);

  // Fetching API data synchronizes this page with the backend.
  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { loadData(); }, [loadData]);

  async function loadLeads() {
    try {
      const response = await api.get('/api/leads');
      setLeads(Array.isArray(response.data?.leads) ? response.data.leads : []);
    } catch (requestError) {
      if (requestError.response?.status === 401) onLogout();
      else setError(messageFor(requestError, 'Unable to load leads.'));
    }
  }

  const filteredLeads = useMemo(() => {
    const query = search.trim().toLowerCase();
    return leads.filter((lead) => {
      const matchesQuery = !query || [
        companyName(lead.companyId), contactName(lead.contactId),
        lead.contactId?.email, personName(lead.assignedSalesRepresentativeId), lead.status,
      ].some((value) => String(value || '').toLowerCase().includes(query));
      return matchesQuery &&
        (!statusFilter || lead.status === statusFilter) &&
        (!companyFilter || referenceId(lead.companyId) === companyFilter);
    });
  }, [leads, search, statusFilter, companyFilter]);

  const pipeline = useMemo(() => leads
    .filter((lead) => OPEN_STATUSES.has(lead.status))
    .reduce((total, lead) => total + (Number(lead.estimatedValue) || 0), 0), [leads]);

  async function openDetails(lead) {
    setSelectedLead(lead);
    setDetailLoading(true);
    try {
      const response = await api.get(`/api/leads/${lead._id}`);
      setSelectedLead(response.data.lead);
    } catch (requestError) {
      if (requestError.response?.status === 401) {
        onLogout();
        return;
      }
      setError(messageFor(requestError, 'Unable to load lead details.'));
      setSelectedLead(null);
    } finally {
      setDetailLoading(false);
    }
  }

  async function updateStatus(lead, status) {
    if (status === lead.status) return;
    setStatusSavingId(lead._id);
    setError('');
    try {
      const response = await api.patch(`/api/leads/${lead._id}`, { status });
      setLeads((current) => current.map((item) => item._id === lead._id ? { ...item, status: response.data.lead.status } : item));
      setSelectedLead((current) => current?._id === lead._id ? { ...current, status: response.data.lead.status } : current);
      setNotice('Lead status updated.');
    } catch (requestError) {
      if (requestError.response?.status === 401) {
        onLogout();
        return;
      }
      setError(messageFor(requestError, 'Unable to update lead status.'));
    } finally {
      setStatusSavingId('');
    }
  }

  function openForm(lead = null) {
    setFormLead(lead);
    setFormError('');
    setFormOpen(true);
    setSelectedLead(null);
  }

  async function saveLead(payload) {
    setSaving(true);
    setFormError('');
    try {
      if (formLead) await api.patch(`/api/leads/${formLead._id}`, payload);
      else await api.post('/api/leads', payload);
      setFormOpen(false);
      setFormLead(null);
      setNotice(formLead ? 'Lead changes saved.' : 'Lead created successfully.');
      await loadLeads();
    } catch (requestError) {
      if (requestError.response?.status === 401) {
        onLogout();
        return;
      }
      setFormError(messageFor(requestError, 'Unable to save the lead.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="app-layout leads-layout">
      <Sidebar session={session} onLogout={onLogout} />
      <main className="leads-main">
        <header className="leads-topbar">
          <div><span className="leads-eyebrow">MARKETPULSE / OPPORTUNITIES</span><h1>Leads</h1><p>Manage sales opportunities and track the open pipeline.</p></div>
          {canManage && <button className="leads-primary-button" type="button" onClick={() => openForm()}>＋ Add lead</button>}
        </header>

        {notice && <div className="leads-alert success" role="status">{notice}<button type="button" aria-label="Dismiss notice" onClick={() => setNotice('')}>×</button></div>}
        {error && <div className="leads-alert error" role="alert">{error}<button type="button" onClick={loadLeads}>Retry</button></div>}

        <section className="leads-summary-grid" aria-label="Lead summary">
          <article><span>Total leads</span><strong>{leads.length.toLocaleString('en-IN')}</strong></article>
          <article><span>Open pipeline</span><strong>{amount(pipeline)}</strong><small>Sum of open Lead estimated values</small></article>
          <article><span>Converted</span><strong>{leads.filter((lead) => lead.status === 'Converted').length.toLocaleString('en-IN')}</strong></article>
        </section>

        <section className="leads-card">
          <div className="leads-list-heading"><div><span className="leads-eyebrow">SALES PIPELINE</span><h2>All leads</h2></div><span className="leads-count">{filteredLeads.length} leads</span></div>
          <div className="leads-filters">
            <label className="leads-search"><span aria-hidden="true">⌕</span><input aria-label="Search leads" placeholder="Search company, contact, representative or status" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
            <label className="leads-status-filter">Status
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">All statuses</option>{STATUSES.map((status) => <option key={status}>{status}</option>)}</select>
            </label>
            <label className="leads-company-filter">Company
              <select value={companyFilter} onChange={(event) => setCompanyFilter(event.target.value)}><option value="">All companies</option>{companies.map((company) => <option key={company._id} value={company._id}>{company.companyName}</option>)}</select>
            </label>
            {(search || statusFilter || companyFilter) && <button type="button" className="leads-clear-button" onClick={() => { setSearch(''); setStatusFilter(''); setCompanyFilter(''); }}>Clear</button>}
          </div>

          {loading ? <div className="leads-state"><span className="leads-spinner" /><p>Loading leads…</p></div> : error && leads.length === 0 ? null : leads.length === 0 ? (
            <div className="leads-state leads-empty"><div className="leads-empty-icon">↗</div><h3>No leads yet</h3><p>There are no leads available for your account.</p></div>
          ) : filteredLeads.length === 0 ? (
            <div className="leads-state leads-empty"><h3>No matching leads</h3><p>Change the search or status filter to see other leads.</p></div>
          ) : (
            <div className="leads-table-wrap"><table className="leads-table">
              <thead><tr><th>Company</th><th>Contact</th><th>Assigned representative</th><th>Estimated value</th><th>Status</th><th>Created</th><th><span className="leads-sr-only">Actions</span></th></tr></thead>
              <tbody>{filteredLeads.map((lead) => (
                <tr key={lead._id}>
                  <td>{companyName(lead.companyId)}</td>
                  <td><span className="lead-contact-name">{contactName(lead.contactId)}</span><small>{lead.contactId?.email || ''}</small></td>
                  <td>{personName(lead.assignedSalesRepresentativeId)}</td>
                  <td className="lead-value">{amount(lead.estimatedValue)}</td>
                  <td>{canUpdate ? (
                    <select className="lead-status-select" aria-label={`Status for ${companyName(lead.companyId)} lead`} disabled={statusSavingId === lead._id} value={lead.status} onChange={(event) => updateStatus(lead, event.target.value)}>{STATUSES.map((status) => <option key={status}>{status}</option>)}</select>
                  ) : <span className={`lead-status status-${String(lead.status).toLowerCase()}`}>{lead.status}</span>}</td>
                  <td>{lead.createdAt ? new Date(lead.createdAt).toLocaleDateString() : '—'}</td>
                  <td><div className="leads-row-actions"><button type="button" onClick={() => openDetails(lead)}>View</button>{canUpdate && <button type="button" onClick={() => openForm(lead)}>Edit</button>}</div></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </section>
      </main>
      {formOpen && <LeadForm lead={formLead} companies={companies} contacts={contacts} representatives={representatives} canManage={canManage} saving={saving} error={formError} onCancel={() => { setFormOpen(false); setFormLead(null); }} onSubmit={saveLead} />}
      {selectedLead && (
        <LeadDetails lead={selectedLead} loading={detailLoading} onClose={() => setSelectedLead(null)} canUpdate={canUpdate} onEdit={openForm} />
      )}
    </div>
  );
}
