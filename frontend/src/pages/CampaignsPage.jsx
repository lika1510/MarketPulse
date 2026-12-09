import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import Sidebar from '../components/Sidebar';
import './CampaignsPage.css';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5001';
const STATUSES = ['Draft', 'Active', 'Completed'];
const SIZES = ['Small', 'Medium', 'Large'];

function errorMessage(error, fallback) {
  return error.response?.data?.error?.message || error.response?.data?.message || fallback;
}

function locationText(location = {}) {
  return [location.city, location.state, location.country].filter(Boolean).join(', ') || '—';
}

function targetMatches(company, campaign) {
  const locations = [company.location?.city, company.location?.state, company.location?.country]
    .filter(Boolean).map((value) => value.toLowerCase());
  return company.industry?.toLowerCase() === campaign.targetIndustry.toLowerCase() &&
    locations.includes(campaign.targetLocation.toLowerCase()) &&
    Number(company.intentScore || 0) >= campaign.minimumIntentScore &&
    (!campaign.targetCompanySizes?.length || campaign.targetCompanySizes.includes(company.companySize));
}

function CampaignForm({ campaign, saving, error, onCancel, onSubmit }) {
  const [values, setValues] = useState(() => ({
    campaignName: campaign?.campaignName || '',
    description: campaign?.description || '',
    targetIndustry: campaign?.targetIndustry || '',
    targetLocation: campaign?.targetLocation || '',
    minimumIntentScore: campaign?.minimumIntentScore ?? 0,
    targetCompanySizes: campaign?.targetCompanySizes || [],
    startDate: campaign?.startDate ? new Date(campaign.startDate).toISOString().slice(0, 10) : '',
    endDate: campaign?.endDate ? new Date(campaign.endDate).toISOString().slice(0, 10) : '',
    status: campaign?.status || 'Draft',
  }));
  const [validationError, setValidationError] = useState('');

  function submit(event) {
    event.preventDefault();
    if (!values.campaignName.trim() || !values.targetIndustry.trim() || !values.targetLocation.trim()) {
      setValidationError('Campaign name, industry, and target location are required.');
      return;
    }
    const minimumIntentScore = Number(values.minimumIntentScore);
    if (!Number.isFinite(minimumIntentScore) || minimumIntentScore < 0 || minimumIntentScore > 100) {
      setValidationError('Minimum intent score must be between 0 and 100.');
      return;
    }
    if (values.startDate && values.endDate && values.endDate < values.startDate) {
      setValidationError('Campaign end date must be on or after its start date.');
      return;
    }
    onSubmit({ ...values, campaignName: values.campaignName.trim(), targetIndustry: values.targetIndustry.trim(), targetLocation: values.targetLocation.trim(), minimumIntentScore });
  }

  return <div className="campaign-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
    <section className="campaign-modal" role="dialog" aria-modal="true" aria-labelledby="campaign-form-heading">
      <header className="campaign-modal-heading"><div><span className="campaign-eyebrow">MARKETING</span><h2 id="campaign-form-heading">{campaign ? 'Edit campaign' : 'Create campaign'}</h2></div><button type="button" className="campaign-close" aria-label="Close" onClick={onCancel}>×</button></header>
      <form className="campaign-form" onSubmit={submit}>
        <label>Campaign name <b>*</b><input required value={values.campaignName} onChange={(event) => setValues({ ...values, campaignName: event.target.value })} /></label>
        <label>Description<input value={values.description} onChange={(event) => setValues({ ...values, description: event.target.value })} /></label>
        <div className="campaign-form-grid">
          <label>Target industry <b>*</b><input required value={values.targetIndustry} onChange={(event) => setValues({ ...values, targetIndustry: event.target.value })} /></label>
          <label>Target location <b>*</b><input required value={values.targetLocation} onChange={(event) => setValues({ ...values, targetLocation: event.target.value })} placeholder="City, state, or country" /></label>
          <label>Minimum Buying Intent score <b>*</b><input type="number" min="0" max="100" step="1" required value={values.minimumIntentScore} onChange={(event) => setValues({ ...values, minimumIntentScore: event.target.value })} /></label>
          <label>Status<select value={values.status} onChange={(event) => setValues({ ...values, status: event.target.value })}>{STATUSES.map((status) => <option key={status}>{status}</option>)}</select></label>
          <label>Start date<input type="date" value={values.startDate} onChange={(event) => setValues({ ...values, startDate: event.target.value })} /></label>
          <label>End date<input type="date" value={values.endDate} onChange={(event) => setValues({ ...values, endDate: event.target.value })} /></label>
        </div>
        <fieldset className="campaign-sizes"><legend>Target company sizes <small>(optional; none means any size)</small></legend>{SIZES.map((size) => <label key={size}><input type="checkbox" checked={values.targetCompanySizes.includes(size)} onChange={(event) => setValues({ ...values, targetCompanySizes: event.target.checked ? [...values.targetCompanySizes, size] : values.targetCompanySizes.filter((item) => item !== size) })} />{size}</label>)}</fieldset>
        {(validationError || error) && <div className="campaign-error" role="alert">{validationError || error}</div>}
        <footer className="campaign-actions"><button type="button" className="campaign-secondary" onClick={onCancel} disabled={saving}>Cancel</button><button type="submit" className="campaign-primary" disabled={saving}>{saving ? 'Saving…' : 'Save campaign'}</button></footer>
      </form>
    </section>
  </div>;
}

function CampaignDetails({ detail, companies, savingAudience, onClose, onSaveAudience, onArchive }) {
  const [selected, setSelected] = useState(() => new Set((detail.accounts || []).map((item) => String(item.companyId?._id || item.companyId))));
  const candidates = companies.filter((company) => targetMatches(company, detail.campaign));
  const [message, setMessage] = useState('');

  async function save() {
    setMessage('');
    try {
      await onSaveAudience(detail.campaign._id, [...selected]);
      setMessage('Audience saved.');
    } catch (error) {
      setMessage(errorMessage(error, 'Unable to save audience.'));
    }
  }

  const metrics = detail.metrics || {};
  return <div className="campaign-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="campaign-modal campaign-details-modal" role="dialog" aria-modal="true" aria-labelledby="campaign-details-heading">
      <header className="campaign-modal-heading"><div><span className="campaign-eyebrow">CAMPAIGN DETAILS</span><h2 id="campaign-details-heading">{detail.campaign.campaignName}</h2><p>{detail.campaign.description || 'No description provided.'}</p></div><button type="button" className="campaign-close" aria-label="Close" onClick={onClose}>×</button></header>
      <div className="campaign-metrics">
        <article><span>Targeted companies</span><strong>{metrics.targetedCompanyCount ?? 0}</strong></article>
        <article><span>Contacts at selected companies</span><strong>{metrics.targetedContactCount ?? 0}</strong></article>
        <article><span>Related contact-form activities</span><strong>{metrics.relatedEnquiryActivityCount ?? 0}</strong><small>Not attributed to this campaign</small></article>
        <article><span>Related converted leads</span><strong>{metrics.relatedConvertedLeadCount ?? 0}</strong><small>Not attributed to this campaign</small></article>
      </div>
      <p className="campaign-attribution-note">Campaign-specific enquiry and conversion attribution is undefined. Related activity and Lead counts above are contextual only.</p>
      <section className="campaign-audience">
        <div className="campaign-audience-heading"><div><h3>Manual audience</h3><p>Only active Companies matching the campaign criteria can be selected.</p></div><span>{selected.size} selected</span></div>
        {candidates.length === 0 ? <div className="campaign-empty">No active Companies currently match these criteria.</div> : <div className="campaign-company-list">{candidates.map((company) => <label key={company._id}><input type="checkbox" disabled={Boolean(detail.campaign.archivedAt)} checked={selected.has(String(company._id))} onChange={(event) => setSelected((current) => { const next = new Set(current); if (event.target.checked) next.add(String(company._id)); else next.delete(String(company._id)); return next; })} /><span><strong>{company.companyName}</strong><small>{company.industry} · {locationText(company.location)} · {company.companySize} · intent {company.intentScore || 0}</small></span></label>)}</div>}
        {message && <div className={message === 'Audience saved.' ? 'campaign-success' : 'campaign-error'} role="status">{message}</div>}
        <footer className="campaign-actions"><button type="button" className="campaign-secondary" onClick={onClose}>Close</button>{detail.campaign.archivedAt == null && <><button type="button" className="campaign-secondary" onClick={() => onArchive(detail.campaign)}>Archive</button><button type="button" className="campaign-primary" onClick={save} disabled={savingAudience}>{savingAudience ? 'Saving…' : 'Save audience'}</button></>}</footer>
      </section>
    </section>
  </div>;
}

export default function CampaignsPage({ session, onLogout }) {
  const api = useMemo(() => axios.create({ baseURL: API_URL, headers: { Authorization: `Bearer ${session.token}` } }), [session.token]);
  const canManage = ['Admin', 'Marketing Manager'].includes(session.user?.role);
  const [campaigns, setCampaigns] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState(null);
  const [detail, setDetail] = useState(null);
  const [saving, setSaving] = useState(false);
  const [savingAudience, setSavingAudience] = useState(false);
  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [campaignResponse, companyResponse] = await Promise.all([api.get('/api/campaigns', { params: { ...(session.user?.role === 'Admin' && showArchived ? { includeArchived: 'true' } : {}) } }), ...(canManage ? [api.get('/api/companies')] : [])]);
      setCampaigns(campaignResponse.data.campaigns || []);
      if (canManage) setCompanies(companyResponse.data.companies || []);
    } catch (requestError) {
      if (requestError.response?.status === 401) onLogout();
      else setError(errorMessage(requestError, 'Unable to load campaigns.'));
    } finally { setLoading(false); }
  }, [api, canManage, onLogout, session.user, showArchived]);

  // API data is loaded when the authenticated campaign page opens.
  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const visibleCampaigns = useMemo(() => campaigns.filter((campaign) => `${campaign.campaignName} ${campaign.targetIndustry} ${campaign.targetLocation} ${campaign.status}`.toLowerCase().includes(search.trim().toLowerCase())), [campaigns, search]);

  async function saveCampaign(values) {
    setSaving(true);
    try {
      if (editing?._id) await api.patch(`/api/campaigns/${editing._id}`, values);
      else await api.post('/api/campaigns', values);
      setEditing(null); setNotice(editing?._id ? 'Campaign updated.' : 'Campaign created.'); await load();
    } catch (requestError) { setError(errorMessage(requestError, 'Unable to save campaign.')); }
    finally { setSaving(false); }
  }

  async function openDetails(campaign) {
    setDetail({ campaign, loading: true });
    try { const response = await api.get(`/api/campaigns/${campaign._id}`); setDetail(response.data); }
    catch (requestError) { setDetail(null); setError(errorMessage(requestError, 'Unable to load campaign details.')); }
  }

  async function saveAudience(campaignId, companyIds) {
    setSavingAudience(true);
    try {
      await api.post(`/api/campaigns/${campaignId}/audience`, { companyIds });
      const response = await api.get(`/api/campaigns/${campaignId}`);
      setDetail(response.data);
    } finally { setSavingAudience(false); }
  }

  async function archiveCampaign(campaign) {
    if (!window.confirm(`Archive “${campaign.campaignName}”? Its audience history will be retained.`)) return;
    try {
      await api.post(`/api/campaigns/${campaign._id}/archive`);
      setDetail(null); setNotice('Campaign archived.'); await load();
    } catch (requestError) { setError(errorMessage(requestError, 'Unable to archive campaign.')); }
  }

  return <div className="app-layout campaigns-layout"><Sidebar session={session} onLogout={onLogout} /><main className="campaign-main">
    <header className="campaign-topbar"><div><span className="campaign-eyebrow">MARKETPULSE / MARKETING</span><h1>Campaigns</h1><p>Build a targeted audience from active Company records.</p></div>{canManage && <button type="button" className="campaign-primary" onClick={() => setEditing({})}>＋ Create campaign</button>}</header>
    {notice && <div className="campaign-success" role="status">{notice}<button type="button" onClick={() => setNotice('')}>×</button></div>}
    {error && <div className="campaign-error" role="alert">{error}<button type="button" onClick={load}>Retry</button></div>}
    <section className="campaign-card"><div className="campaign-list-heading"><div><span className="campaign-eyebrow">ACTIVE WORKSPACE</span><h2>Campaign list</h2></div><span>{visibleCampaigns.length} campaigns</span></div>
      <div className="campaign-list-filters"><label className="campaign-search">Search campaigns<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, industry, location or status" /></label>{session.user?.role === 'Admin' && <label className="campaign-archived-toggle"><input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />Include archived</label>}</div>
      {loading ? <div className="campaign-empty">Loading campaigns…</div> : visibleCampaigns.length === 0 ? <div className="campaign-empty">No campaigns are available yet.</div> : <div className="campaign-table-wrap"><table><thead><tr><th>Campaign</th><th>Target</th><th>Minimum intent</th><th>Status</th><th>Actions</th></tr></thead><tbody>{visibleCampaigns.map((campaign) => <tr key={campaign._id}><td><strong>{campaign.campaignName}</strong><small>{campaign.description || '—'}</small></td><td>{campaign.targetIndustry} · {campaign.targetLocation}<small>{campaign.targetCompanySizes?.length ? campaign.targetCompanySizes.join(', ') : 'Any company size'}</small></td><td>{campaign.minimumIntentScore}</td><td><span className={`campaign-status ${campaign.archivedAt ? 'status-archived' : `status-${campaign.status.toLowerCase()}`}`}>{campaign.archivedAt ? 'Archived' : campaign.status}</span></td><td><button type="button" className="campaign-row-button" onClick={() => openDetails(campaign)}>Details</button>{canManage && !campaign.archivedAt && <button type="button" className="campaign-row-button" onClick={() => setEditing(campaign)}>Edit</button>}</td></tr>)}</tbody></table></div>}
    </section>
  </main>
  {editing && <CampaignForm campaign={editing._id ? editing : null} saving={saving} error={error} onCancel={() => { setEditing(null); setError(''); }} onSubmit={saveCampaign} />}
  {detail && !detail.loading && <CampaignDetails key={detail.campaign._id} detail={detail} companies={companies} savingAudience={savingAudience} onClose={() => setDetail(null)} onSaveAudience={saveAudience} onArchive={archiveCampaign} />}
  {detail?.loading && <div className="campaign-backdrop"><section className="campaign-modal">Loading campaign…</section></div>}
  </div>;
}
