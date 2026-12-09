import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import Sidebar from '../components/Sidebar';
import './CompaniesPage.css';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5001';
const COMPANY_STATUSES = ['Prospect', 'Customer', 'Inactive'];
const COMPANY_SIZES = ['Small', 'Medium', 'Large'];
const PAGE_SIZE = 10;
const ACTIVITY_POINTS = {
  HomepageView: 5,
  ProductView: 10,
  PricingView: 20,
  BrochureDownload: 15,
  ContactFormSubmission: 30,
  RepeatedVisit: 10,
};

function apiErrorMessage(error, fallback) {
  return error.response?.data?.error?.message ||
    error.response?.data?.message ||
    fallback;
}

function displayLocation(location = {}) {
  return [location.city, location.state, location.country]
    .filter(Boolean)
    .join(', ') || '—';
}

function formatNumber(value) {
  if (value === undefined || value === null || value === '') return '—';
  return Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

function fieldValue(company, key) {
  if (key === 'location') return displayLocation(company.location);
  if (key === 'annualRevenue') return formatNumber(company.annualRevenue);
  if (key === 'employeeCount') return formatNumber(company.employeeCount);
  if (key === 'intentScore') return formatNumber(company.intentScore ?? 0);
  if (key === 'createdAt') {
    return company.createdAt ? new Date(company.createdAt).toLocaleDateString() : '—';
  }
  return company[key] || '—';
}

function CompanyForm({ company, saving, error, onCancel, onSubmit }) {
  const [values, setValues] = useState(() => ({
    companyName: company?.companyName || '',
    website: company?.website || '',
    industry: company?.industry || '',
    city: company?.location?.city || '',
    state: company?.location?.state || '',
    country: company?.location?.country || '',
    employeeCount: company?.employeeCount ?? '',
    annualRevenue: company?.annualRevenue ?? '',
    status: company?.status || 'Prospect',
  }));
  const [validationError, setValidationError] = useState('');

  function update(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  function handleSubmit(event) {
    event.preventDefault();
    setValidationError('');

    const employeeCount = Number(values.employeeCount);
    if (!values.companyName.trim()) {
      setValidationError('Company name is required.');
      return;
    }
    if (!values.industry.trim()) {
      setValidationError('Industry is required.');
      return;
    }
    if (!Number.isInteger(employeeCount) || employeeCount < 1) {
      setValidationError('Employee count must be a positive whole number.');
      return;
    }
    if (!values.city.trim() && !values.country.trim()) {
      setValidationError('Enter a city or country for the Company location.');
      return;
    }

    let annualRevenue;
    if (values.annualRevenue !== '') {
      annualRevenue = Number(values.annualRevenue);
      if (!Number.isFinite(annualRevenue)) {
        setValidationError('Annual revenue must be a valid number.');
        return;
      }
    }

    const payload = {
      companyName: values.companyName.trim(),
      website: values.website.trim(),
      industry: values.industry.trim(),
      location: {
        city: values.city.trim(),
        state: values.state.trim(),
        country: values.country.trim(),
      },
      employeeCount,
      status: values.status,
    };
    if (annualRevenue !== undefined) payload.annualRevenue = annualRevenue;
    onSubmit(payload);
  }

  return (
    <div className="companies-modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onCancel();
    }}>
      <section className="companies-modal companies-form-modal" role="dialog" aria-modal="true" aria-labelledby="company-form-title">
        <header className="modal-heading">
          <div>
            <span className="companies-eyebrow">COMPANY RECORD</span>
            <h2 id="company-form-title">{company ? 'Edit company' : 'Add company'}</h2>
          </div>
          <button className="icon-button" type="button" aria-label="Close form" onClick={onCancel}>×</button>
        </header>

        <form className="company-form" onSubmit={handleSubmit}>
          <label>
            Company name <span className="required-mark">*</span>
            <input autoFocus value={values.companyName} onChange={(event) => update('companyName', event.target.value)} />
          </label>
          <div className="form-grid two-columns">
            <label>
              Industry <span className="required-mark">*</span>
              <input value={values.industry} onChange={(event) => update('industry', event.target.value)} />
            </label>
            <label>
              Website
              <input type="text" value={values.website} onChange={(event) => update('website', event.target.value)} placeholder="https://example.com" />
            </label>
          </div>

          <fieldset className="location-fieldset">
            <legend>Location <span className="required-mark">* City or country required</span></legend>
            <div className="form-grid three-columns">
              <label>City<input value={values.city} onChange={(event) => update('city', event.target.value)} /></label>
              <label>State<input value={values.state} onChange={(event) => update('state', event.target.value)} /></label>
              <label>Country<input value={values.country} onChange={(event) => update('country', event.target.value)} /></label>
            </div>
          </fieldset>

          <div className="form-grid two-columns">
            <label>
              Employee count <span className="required-mark">*</span>
              <input type="number" min="1" step="1" value={values.employeeCount} onChange={(event) => update('employeeCount', event.target.value)} />
            </label>
            <label>
              Annual revenue
              <input type="number" step="any" value={values.annualRevenue} onChange={(event) => update('annualRevenue', event.target.value)} />
              <span className="field-hint">Enter a number; currency is not specified.</span>
            </label>
          </div>

          <div className="form-grid two-columns">
            <label>
              Status
              <select value={values.status} onChange={(event) => update('status', event.target.value)}>
                {COMPANY_STATUSES.map((status) => <option key={status}>{status}</option>)}
              </select>
            </label>
            <label>
              Company size
              <input readOnly value={Number(values.employeeCount) > 500 ? 'Large' : Number(values.employeeCount) > 50 ? 'Medium' : Number(values.employeeCount) > 0 ? 'Small' : 'Calculated from employee count'} />
            </label>
          </div>

          {(validationError || error) && <div className="companies-alert error" role="alert">{validationError || error}</div>}
          <footer className="modal-actions">
            <button className="secondary-button" type="button" onClick={onCancel} disabled={saving}>Cancel</button>
            <button className="primary-button" type="submit" disabled={saving}>{saving ? 'Saving…' : company ? 'Save changes' : 'Create company'}</button>
          </footer>
        </form>
      </section>
    </div>
  );
}

function ArchiveRequestForm({ company, saving, error, onCancel, onSubmit }) {
  const [reason, setReason] = useState('');
  const [validationError, setValidationError] = useState('');

  function submit(event) {
    event.preventDefault();
    if (!reason.trim()) {
      setValidationError('A reason is required to submit an archive request.');
      return;
    }
    onSubmit(reason.trim());
  }

  return (
    <div className="companies-modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onCancel();
    }}>
      <section className="companies-modal companies-form-modal" role="dialog" aria-modal="true" aria-labelledby="archive-request-title">
        <header className="modal-heading">
          <div><span className="companies-eyebrow">ADMIN REVIEW REQUIRED</span><h2 id="archive-request-title">Request company archive</h2></div>
          <button className="icon-button" type="button" aria-label="Close request form" onClick={onCancel}>×</button>
        </header>
        <form className="company-form" onSubmit={submit}>
          <p>Submit a reason for archiving <strong>{company.companyName}</strong>. An Admin will review this request.</p>
          <label htmlFor="archive-request-reason">Reason <span className="required-mark">*</span>
            <textarea id="archive-request-reason" required rows="5" maxLength="1000" value={reason} onChange={(event) => setReason(event.target.value)} />
          </label>
          {(validationError || error) && <div className="companies-alert error" role="alert">{validationError || error}</div>}
          <footer className="modal-actions">
            <button className="secondary-button" type="button" onClick={onCancel} disabled={saving}>Cancel</button>
            <button className="primary-button" type="submit" disabled={saving}>{saving ? 'Submitting…' : 'Submit request'}</button>
          </footer>
        </form>
      </section>
    </div>
  );
}

function CompanyDetails({ company, loading, error, isManager, isReadOnlyViewer, showBuyingActivity, activities, activityLoading, activityError, onClose, onEdit, onRequestArchive }) {
  const requests = company?.archiveRequests || [];
  const scoreBreakdown = activities.reduce((totals, activity) => {
    const points = ACTIVITY_POINTS[activity.eventType];
    if (points !== undefined) {
      totals[activity.eventType] ||= { count: 0, points: 0 };
      totals[activity.eventType].count += 1;
      totals[activity.eventType].points += points;
    }
    return totals;
  }, {});
  return (
    <div className="companies-modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="companies-modal details-modal" role="dialog" aria-modal="true" aria-labelledby="company-details-title">
        <header className="modal-heading">
          <div>
            <span className="companies-eyebrow">COMPANY DETAILS</span>
            <h2 id="company-details-title">{loading ? 'Loading company…' : company?.companyName || 'Company'}</h2>
          </div>
          <button className="icon-button" type="button" aria-label="Close details" onClick={onClose}>×</button>
        </header>

        {loading ? <div className="modal-loading">Loading company details…</div> : error ? (
          <div className="companies-alert error" role="alert">{error}</div>
        ) : company && (
          <>
            <div className="detail-grid">
              {[
                ['Industry', 'industry'],
                ['Status', 'status'],
                ['Website', 'website'],
                ['Location', 'location'],
                ['Employees', 'employeeCount'],
                ['Company size', 'companySize'],
                ['Annual revenue', 'annualRevenue'],
                ['Buying Intent Score', 'intentScore'],
                ['Created', 'createdAt'],
                ['Assigned representative', 'assignedSalesRepresentativeId'],
              ].map(([label, key]) => (
                <div className="detail-item" key={key}>
                  <span>{label}</span>
                  <strong>{key === 'assignedSalesRepresentativeId' ? company[key] || 'Unassigned' : fieldValue(company, key)}</strong>
                </div>
              ))}
            </div>

            {!isReadOnlyViewer && <section className="request-history">
              <div className="subsection-heading">
                <div><h3>Archive request history</h3><p>Requests and Admin decisions recorded for this Company.</p></div>
                <span className="count-pill">{requests.length}</span>
              </div>
              {requests.length === 0 ? <p className="inline-empty">No archive requests for this Company.</p> : (
                <div className="history-list">
                  {requests.map((request) => (
                    <article className="history-item" key={request._id}>
                      <div className="history-item-top">
                        <span className={`status-pill status-${String(request.status).toLowerCase()}`}>{request.status}</span>
                        <time>{request.requestedAt ? new Date(request.requestedAt).toLocaleString() : 'Request date unavailable'}</time>
                      </div>
                      <p>{request.reason}</p>
                      <small>Requested by {request.requestedByUserId || 'Unknown user'}</small>
                      {request.decidedAt && <small>Decision recorded {new Date(request.decidedAt).toLocaleString()} · Admin {request.decidedByUserId || 'unknown'}</small>}
                    </article>
                  ))}
                </div>
              )}
            </section>}

            {showBuyingActivity && (
              <section className="request-history activity-timeline">
                <div className="subsection-heading"><div><h3>Buying activity</h3><p>Activity history and its approved contributions. The Company score is capped at 100.</p></div></div>
                {activityLoading ? <p className="inline-empty">Loading account activity…</p> : activityError ? (
                  <p className="companies-alert error" role="alert">{activityError}</p>
                ) : activities.length === 0 ? <p className="inline-empty">No buying activity recorded for this account.</p> : <>
                  <div className="activity-score-breakdown" aria-label="Buying Intent activity score breakdown">
                    {Object.entries(scoreBreakdown).map(([eventType, totals]) => (
                      <div key={eventType}><span>{eventType.replace(/([a-z])([A-Z])/g, '$1 $2')} × {totals.count}</span><strong>+{totals.points}</strong></div>
                    ))}
                  </div>
                  <ol className="activity-list">
                    {activities.map((activity) => (
                      <li key={activity._id}>
                        <span className="activity-event">{String(activity.eventType || '').replace(/([a-z])([A-Z])/g, '$1 $2')} <b>+{ACTIVITY_POINTS[activity.eventType] ?? 0}</b></span>
                        <time>{activity.occurredAt ? new Date(activity.occurredAt).toLocaleString() : 'Date unavailable'}</time>
                      </li>
                    ))}
                  </ol>
                </>}
              </section>
            )}

            <footer className="modal-actions">
              <button className="secondary-button" type="button" onClick={onClose}>Close</button>
              {!isReadOnlyViewer && <button className="primary-button" type="button" onClick={() => onEdit(company)}>Edit company</button>}
              {isManager && !company.archiveRequests?.some((request) => request.status === 'Pending') && (
                <button className="secondary-button" type="button" onClick={() => onRequestArchive(company)}>Request archive</button>
              )}
            </footer>
          </>
        )}
      </section>
    </div>
  );
}

export default function CompaniesPage({ session, onLogout }) {
  const isAdmin = session.user?.role === 'Admin';
  const isManager = session.user?.role === 'Sales Manager';
  const isSalesRepresentative = session.user?.role === 'Sales Representative';
  const isMarketingManager = session.user?.role === 'Marketing Manager';
  const isReadOnlyViewer = isSalesRepresentative || isMarketingManager;
  const showBuyingActivity = true;
  const canManageCompanies = isAdmin || isManager;
  const api = useMemo(() => axios.create({
    baseURL: API_URL,
    headers: { Authorization: `Bearer ${session.token}` },
  }), [session.token]);

  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [industryFilter, setIndustryFilter] = useState('');
  const [sizeFilter, setSizeFilter] = useState('');
  const [highIntentOnly, setHighIntentOnly] = useState(false);
  const [sort, setSort] = useState({ key: 'createdAt', direction: 'desc' });
  const [page, setPage] = useState(1);
  const [formCompany, setFormCompany] = useState(null);
  const [formMode, setFormMode] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [actionId, setActionId] = useState('');
  const [selectedCompany, setSelectedCompany] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [activities, setActivities] = useState([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState('');
  const [archivedCompanies, setArchivedCompanies] = useState([]);
  const [archivedLoading, setArchivedLoading] = useState(false);
  const [archivedError, setArchivedError] = useState('');
  const [archiveRequests, setArchiveRequests] = useState([]);
  const [requestCompany, setRequestCompany] = useState(null);
  const [requestError, setRequestError] = useState('');
  const [requesting, setRequesting] = useState(false);
  const [notice, setNotice] = useState('');

  const loadCompanies = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.get('/api/companies');
      setCompanies(Array.isArray(response.data?.companies) ? response.data.companies : []);
    } catch (requestError) {
      if (requestError.response?.status === 401) {
        onLogout();
        return;
      }
      setError(apiErrorMessage(requestError, 'Unable to load companies.'));
    } finally {
      setLoading(false);
    }
  }, [api, onLogout]);

  const loadArchiveRequests = useCallback(async () => {
    if (!isManager) return;
    try {
      const response = await api.get('/api/companies/archive-requests/mine');
      setArchiveRequests(Array.isArray(response.data?.requests) ? response.data.requests : []);
    } catch (requestError) {
      if (requestError.response?.status === 401) onLogout();
      else setError(apiErrorMessage(requestError, 'Unable to load your archive requests.'));
    }
  }, [api, isManager, onLogout]);

  const loadArchivedCompanies = useCallback(async () => {
    if (!isAdmin) return;
    setArchivedLoading(true);
    setArchivedError('');
    try {
      const response = await api.get('/api/companies/archived');
      setArchivedCompanies(Array.isArray(response.data?.companies) ? response.data.companies : []);
    } catch (requestError) {
      if (requestError.response?.status === 401) onLogout();
      else setArchivedError(apiErrorMessage(requestError, 'Unable to load archived companies.'));
    } finally {
      setArchivedLoading(false);
    }
  }, [api, isAdmin, onLogout]);

  // Fetching backend data is the external synchronization for this page.
  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { loadCompanies(); }, [loadCompanies]);
  // Fetching archive decisions synchronizes this page with the backend.
  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { loadArchiveRequests(); }, [loadArchiveRequests]);
  // Archived records are loaded from the backend so restore remains available after reload.
  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { loadArchivedCompanies(); }, [loadArchivedCompanies]);

  const industries = useMemo(() => [...new Set(companies.map((company) => company.industry).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [companies]);

  const filteredCompanies = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    const result = companies.filter((company) => {
      const matchesSearch = !normalizedSearch || [company.companyName, company.industry, company.website, displayLocation(company.location)]
        .some((value) => String(value || '').toLowerCase().includes(normalizedSearch));
      return matchesSearch &&
        (!industryFilter || company.industry === industryFilter) &&
        (!sizeFilter || company.companySize === sizeFilter) &&
        (!highIntentOnly || Number(company.intentScore) >= 70);
    });

    result.sort((left, right) => {
      const a = left[sort.key];
      const b = right[sort.key];
      let comparison;
      if (sort.key === 'createdAt') {
        comparison = new Date(a || 0).getTime() - new Date(b || 0).getTime();
      } else if (sort.key === 'employeeCount' || sort.key === 'intentScore' || sort.key === 'annualRevenue') {
        comparison = (Number(a) || 0) - (Number(b) || 0);
      } else {
        comparison = String(a || '').localeCompare(String(b || ''), undefined, { sensitivity: 'base' });
      }
      return sort.direction === 'asc' ? comparison : -comparison;
    });
    return result;
  }, [companies, search, industryFilter, sizeFilter, highIntentOnly, sort]);

  const pageCount = Math.max(1, Math.ceil(filteredCompanies.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibleCompanies = filteredCompanies.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const pendingRequests = companies.flatMap((company) => (company.archiveRequests || [])
    .filter((request) => request.status === 'Pending')
    .map((request) => ({ company, request })));

  function openForm(mode, company = null) {
    setFormMode(mode);
    setFormCompany(company);
    setFormError('');
    setNotice('');
  }

  async function saveCompany(payload) {
    setSaving(true);
    setFormError('');
    try {
      if (formMode === 'edit') {
        const response = await api.patch(`/api/companies/${formCompany._id}`, payload);
        setCompanies((current) => current.map((company) => company._id === response.data.company._id ? response.data.company : company));
        setNotice('Company changes saved.');
      } else {
        const response = await api.post('/api/companies', payload);
        setCompanies((current) => [response.data.company, ...current]);
        setPage(1);
        setNotice('Company created successfully.');
      }
      setFormMode('');
      setFormCompany(null);
    } catch (requestError) {
      if (requestError.response?.status === 401) {
        onLogout();
        return;
      }
      setFormError(apiErrorMessage(requestError, 'Unable to save the Company.'));
    } finally {
      setSaving(false);
    }
  }

  async function openDetails(company) {
    setSelectedCompany(company);
    setDetailLoading(true);
    setDetailError('');
    setActivities([]);
    setActivityError('');
    setActivityLoading(showBuyingActivity);
    try {
      const response = await api.get(`/api/companies/${company._id}`);
      setSelectedCompany(response.data.company);
      if (showBuyingActivity) {
        try {
          const activityResponse = await api.get('/api/activities', { params: { companyId: company._id } });
          setActivities(Array.isArray(activityResponse.data?.activities) ? activityResponse.data.activities : []);
        } catch (requestError) {
          if (requestError.response?.status === 401) onLogout();
          else setActivityError(apiErrorMessage(requestError, 'Unable to load account activity.'));
        } finally {
          setActivityLoading(false);
        }
      }
    } catch (requestError) {
      if (requestError.response?.status === 401) {
        onLogout();
        return;
      }
      setDetailError(apiErrorMessage(requestError, 'Unable to load Company details.'));
    } finally {
      setDetailLoading(false);
      setActivityLoading(false);
    }
  }

  async function archiveCompany(company) {
    if (!isAdmin) return;
    if (!window.confirm(`Archive ${company.companyName}? Related records will be preserved.`)) return;
    setActionId(company._id);
    setNotice('');
    try {
      const response = await api.post(`/api/companies/${company._id}/archive`);
      const archived = response.data.company;
      setCompanies((current) => current.filter((item) => item._id !== company._id));
      setArchivedCompanies((current) => [archived, ...current.filter((item) => item._id !== archived._id)]);
      setSelectedCompany(null);
      setNotice(`${company.companyName} archived. It remains available in the archived companies list.`);
    } catch (requestError) {
      if (requestError.response?.status === 401) {
        onLogout();
        return;
      }
      setError(apiErrorMessage(requestError, 'Unable to archive the Company.'));
    } finally {
      setActionId('');
    }
  }

  async function submitArchiveRequest(reason) {
    if (!isManager || !requestCompany) return;
    setRequesting(true);
    setRequestError('');
    try {
      const response = await api.post(`/api/companies/${requestCompany._id}/archive-requests`, { reason });
      const updated = response.data.company;
      setCompanies((current) => current.map((company) => company._id === updated._id ? updated : company));
      setSelectedCompany((current) => current?._id === updated._id ? updated : current);
      setRequestCompany(null);
      setNotice(`Archive request submitted for ${updated.companyName}.`);
      await loadArchiveRequests();
    } catch (requestError) {
      if (requestError.response?.status === 401) onLogout();
      else setRequestError(apiErrorMessage(requestError, 'Unable to submit the archive request.'));
    } finally {
      setRequesting(false);
    }
  }

  async function decideArchiveRequest(companyId, requestId, decision) {
    setActionId(requestId);
    setNotice('');
    try {
      const response = await api.patch(`/api/companies/${companyId}/archive-requests/${requestId}`, { decision });
      const updated = response.data.company;
      if (decision === 'Approved') {
        setCompanies((current) => current.filter((company) => company._id !== updated._id));
        setArchivedCompanies((current) => [updated, ...current.filter((company) => company._id !== updated._id)]);
      } else {
        setCompanies((current) => current.map((company) => company._id === updated._id ? updated : company));
      }
      if (selectedCompany?._id === updated._id) setSelectedCompany(updated);
      setNotice(`Archive request ${decision.toLowerCase()}.`);
    } catch (requestError) {
      if (requestError.response?.status === 401) {
        onLogout();
        return;
      }
      setError(apiErrorMessage(requestError, 'Unable to process the archive request.'));
    } finally {
      setActionId('');
    }
  }

  async function restoreCompany(company) {
    setActionId(company._id);
    setNotice('');
    try {
      const response = await api.post(`/api/companies/${company._id}/restore`);
      const restored = response.data.company;
      setCompanies((current) => [restored, ...current.filter((item) => item._id !== restored._id)]);
      setArchivedCompanies((current) => current.filter((item) => item._id !== restored._id));
      setNotice(`${restored.companyName} restored.`);
    } catch (requestError) {
      if (requestError.response?.status === 401) {
        onLogout();
        return;
      }
      setError(apiErrorMessage(requestError, 'Unable to restore the Company.'));
    } finally {
      setActionId('');
    }
  }

  function changeSort(key) {
    setSort((current) => current.key === key
      ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
      : { key, direction: ['companyName', 'industry', 'companySize', 'status'].includes(key) ? 'asc' : 'desc' });
  }

  function sortLabel(key, label) {
    if (sort.key !== key) return label;
    return `${label} ${sort.direction === 'asc' ? '↑' : '↓'}`;
  }

  return (
    <div className="app-layout companies-layout">
      <Sidebar session={session} onLogout={onLogout} />
      <main className="companies-main">
        <header className="companies-topbar">
          <div>
            <span className="companies-eyebrow">MARKETPULSE / ACCOUNTS</span>
            <h1>Companies</h1>
            <p>{isAdmin ? 'Manage company accounts and review archive requests.' : isManager ? 'Manage company accounts and track your archive requests.' : isSalesRepresentative ? 'View your assigned accounts and their buying activity.' : 'Review account intent and buying activity.'}</p>
          </div>
          {canManageCompanies && <button className="primary-button create-company-button" onClick={() => openForm('create')}>＋ Add company</button>}
        </header>

        {notice && <div className="companies-alert success" role="status">{notice}<button type="button" aria-label="Dismiss message" onClick={() => setNotice('')}>×</button></div>}
        {error && <div className="companies-alert error" role="alert">{error}<button type="button" onClick={loadCompanies}>Retry</button></div>}

        <section className="companies-summary-grid" aria-label="Company totals">
          <article className="companies-summary-card"><span>{isSalesRepresentative ? 'Assigned companies' : 'Active companies'}</span><strong>{companies.length.toLocaleString('en-IN')}</strong></article>
          <article className="companies-summary-card"><span>{isAdmin ? 'Pending archive requests' : isManager ? 'Your archive requests' : 'High-intent accounts'}</span><strong>{(isAdmin ? pendingRequests.length : isManager ? archiveRequests.length : companies.filter((company) => Number(company.intentScore) >= 70).length).toLocaleString('en-IN')}</strong></article>
          <article className="companies-summary-card"><span>Showing filtered results</span><strong>{filteredCompanies.length.toLocaleString('en-IN')}</strong></article>
        </section>

        {isAdmin && pendingRequests.length > 0 && (
          <section className="request-queue card-surface">
            <div className="section-title-row">
              <div><span className="companies-eyebrow">ADMIN REVIEW</span><h2>Archive requests</h2></div>
              <span className="count-pill">{pendingRequests.length} pending</span>
            </div>
            <div className="request-table-wrap">
              <table className="request-table">
                <thead><tr><th>Company</th><th>Reason</th><th>Requested</th><th>Actions</th></tr></thead>
                <tbody>
                  {pendingRequests.map(({ company, request }) => (
                    <tr key={request._id}>
                      <td><button className="text-button" onClick={() => openDetails(company)}>{company.companyName}</button></td>
                      <td className="request-reason">{request.reason}</td>
                      <td>{request.requestedAt ? new Date(request.requestedAt).toLocaleDateString() : '—'}</td>
                      <td><div className="request-actions">
                        <button className="approve-button" disabled={actionId === request._id} onClick={() => decideArchiveRequest(company._id, request._id, 'Approved')}>Approve</button>
                        <button className="reject-button" disabled={actionId === request._id} onClick={() => decideArchiveRequest(company._id, request._id, 'Rejected')}>Reject</button>
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {isManager && (
          <section className="request-queue card-surface">
            <div className="section-title-row">
              <div><span className="companies-eyebrow">REQUEST TRACKING</span><h2>My archive requests</h2></div>
              <span className="count-pill">{archiveRequests.length}</span>
            </div>
            {archiveRequests.length === 0 ? <p className="inline-empty">You have not submitted any archive requests.</p> : (
              <div className="request-table-wrap">
                <table className="request-table">
                  <thead><tr><th>Company</th><th>Reason</th><th>Requested</th><th>Status</th><th>Decision date</th></tr></thead>
                  <tbody>{archiveRequests.map((request) => (
                    <tr key={request.requestId}>
                      <td>{request.companyName}</td>
                      <td className="request-reason">{request.reason}</td>
                      <td>{request.requestedAt ? new Date(request.requestedAt).toLocaleDateString() : '—'}</td>
                      <td><span className={`status-pill status-${String(request.status).toLowerCase()}`}>{request.status}</span></td>
                      <td>{request.decidedAt ? new Date(request.decidedAt).toLocaleDateString() : '—'}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </section>
        )}

        <section className="company-list-card card-surface">
          <div className="company-list-heading">
            <div><span className="companies-eyebrow">ACCOUNT DIRECTORY</span><h2>All companies</h2></div>
            <span className="result-count">{filteredCompanies.length} records</span>
          </div>

          <div className="company-filters">
            <label className="search-field">
              <span aria-hidden="true">⌕</span>
              <input aria-label="Search companies" placeholder="Search name, industry or location" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
            </label>
            <label className="filter-control">Industry
              <select value={industryFilter} onChange={(event) => { setIndustryFilter(event.target.value); setPage(1); }}>
                <option value="">All industries</option>
                {industries.map((industry) => <option key={industry} value={industry}>{industry}</option>)}
              </select>
            </label>
            <label className="filter-control">Company size
              <select value={sizeFilter} onChange={(event) => { setSizeFilter(event.target.value); setPage(1); }}>
                <option value="">All sizes</option>
                {COMPANY_SIZES.map((size) => <option key={size}>{size}</option>)}
              </select>
            </label>
            <label className="filter-control high-intent-filter"><input type="checkbox" checked={highIntentOnly} onChange={(event) => { setHighIntentOnly(event.target.checked); setPage(1); }} />High intent (70+)</label>
            <button className="clear-filters-button" onClick={() => { setSearch(''); setIndustryFilter(''); setSizeFilter(''); setHighIntentOnly(false); setPage(1); }}>Clear</button>
          </div>

          {loading ? <div className="companies-state"><div className="loading-spinner" /><p>Loading companies…</p></div> : error ? null : companies.length === 0 ? (
            <div className="companies-state empty-state"><div className="empty-icon">▤</div><h3>{isReadOnlyViewer ? 'No accessible companies' : 'No companies yet'}</h3><p>{isSalesRepresentative ? 'Companies assigned to you will appear here.' : isMarketingManager ? 'No active companies are available to review.' : 'Create a company to start building your account directory.'}</p>{canManageCompanies && <button className="primary-button" onClick={() => openForm('create')}>Add first company</button>}</div>
          ) : filteredCompanies.length === 0 ? (
            <div className="companies-state empty-state"><div className="empty-icon">⌕</div><h3>No matching companies</h3><p>Try another search or clear the selected filters.</p><button className="secondary-button" onClick={() => { setSearch(''); setIndustryFilter(''); setSizeFilter(''); }}>Clear filters</button></div>
          ) : (
            <>
              <div className="company-table-wrap">
                <table className="company-table">
                  <thead><tr>
                    <th><button onClick={() => changeSort('companyName')}>{sortLabel('companyName', 'Company')}</button></th>
                    <th><button onClick={() => changeSort('industry')}>{sortLabel('industry', 'Industry')}</button></th>
                    <th>Location</th>
                    <th><button onClick={() => changeSort('employeeCount')}>{sortLabel('employeeCount', 'Employees')}</button></th>
                    <th><button onClick={() => changeSort('companySize')}>{sortLabel('companySize', 'Size')}</button></th>
                    <th><button onClick={() => changeSort('intentScore')}>{sortLabel('intentScore', 'Intent')}</button></th>
                    <th><button onClick={() => changeSort('status')}>{sortLabel('status', 'Status')}</button></th>
                    <th><span className="sr-only">Actions</span></th>
                  </tr></thead>
                  <tbody>
                    {visibleCompanies.map((company) => (
                      <tr key={company._id}>
                        <td><button className="company-name-button" onClick={() => openDetails(company)}>{company.companyName}</button><span className="company-website">{company.website || 'No website'}</span></td>
                        <td>{company.industry}</td>
                        <td>{displayLocation(company.location)}</td>
                        <td>{formatNumber(company.employeeCount)}</td>
                        <td><span className="size-pill">{company.companySize || '—'}</span></td>
                        <td><span className="intent-value">{formatNumber(company.intentScore ?? 0)}</span></td>
                        <td><span className={`company-status status-${String(company.status || 'Prospect').toLowerCase()}`}>{company.status || 'Prospect'}</span></td>
                        <td><div className="row-actions">
                          <button className="row-action" aria-label={`View ${company.companyName}`} title="View details" onClick={() => openDetails(company)}>View</button>
                          {canManageCompanies && <button className="row-action" aria-label={`Edit ${company.companyName}`} title="Edit company" onClick={() => openForm('edit', company)}>Edit</button>}
                          {isAdmin && <button className="row-action archive-action" aria-label={`Archive ${company.companyName}`} title="Archive company" disabled={actionId === company._id} onClick={() => archiveCompany(company)}>Archive</button>}
                          {isManager && !company.archiveRequests?.some((request) => request.status === 'Pending') && <button className="row-action" aria-label={`Request archive for ${company.companyName}`} title="Request archive" onClick={() => { setRequestCompany(company); setRequestError(''); }}>Request archive</button>}
                        </div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <footer className="table-footer">
                <span>Showing {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filteredCompanies.length)} of {filteredCompanies.length}</span>
                <div className="pagination-controls">
                  <button className="secondary-button" disabled={currentPage <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</button>
                  <span>Page {currentPage} of {pageCount}</span>
                  <button className="secondary-button" disabled={currentPage >= pageCount} onClick={() => setPage((current) => Math.min(pageCount, current + 1))}>Next</button>
                </div>
              </footer>
            </>
          )}
        </section>

        {isAdmin && <section className="recently-archived card-surface">
          <div className="section-title-row">
            <div><span className="companies-eyebrow">RESTORE</span><h2>Archived companies</h2></div>
            <span className="count-pill">{archivedCompanies.length}</span>
          </div>
          {archivedError ? <p className="companies-alert error" role="alert">{archivedError}</p> : archivedLoading ? (
            <p className="inline-empty">Loading archived companies…</p>
          ) : archivedCompanies.length === 0 ? (
            <p className="inline-empty">No archived companies.</p>
          ) : (
            <div className="archived-list">
              {archivedCompanies.map((company) => (
                <div className="archived-row" key={company._id}>
                  <div><strong>{company.companyName}</strong><span>Archived {company.archivedAt ? new Date(company.archivedAt).toLocaleString() : 'recently'}</span></div>
                  <button className="restore-button" disabled={actionId === company._id} onClick={() => restoreCompany(company)}>{actionId === company._id ? 'Restoring…' : 'Restore'}</button>
                </div>
              ))}
            </div>
          )}
        </section>}
      </main>

      {formMode && <CompanyForm company={formCompany} saving={saving} error={formError} onCancel={() => { setFormMode(''); setFormCompany(null); }} onSubmit={saveCompany} />}
      {selectedCompany && <CompanyDetails company={selectedCompany} loading={detailLoading} error={detailError} isManager={isManager} isReadOnlyViewer={isReadOnlyViewer} showBuyingActivity={showBuyingActivity} activities={activities} activityLoading={activityLoading} activityError={activityError} onClose={() => setSelectedCompany(null)} onRequestArchive={(company) => { setSelectedCompany(null); setRequestCompany(company); setRequestError(''); }} onEdit={(company) => { setSelectedCompany(null); openForm('edit', company); }} />}
      {requestCompany && <ArchiveRequestForm company={requestCompany} saving={requesting} error={requestError} onCancel={() => setRequestCompany(null)} onSubmit={submitArchiveRequest} />}
    </div>
  );
}
