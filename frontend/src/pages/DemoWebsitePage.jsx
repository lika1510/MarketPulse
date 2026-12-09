import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import Sidebar from '../components/Sidebar';
import './DemoWebsitePage.css';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5001';
const DEMO_PAGES = ['Home', 'Product', 'Pricing', 'About', 'Contact'];
const PAGE_EVENTS = { Home: 'HomepageView', Product: 'ProductView', Pricing: 'PricingView' };
const BROCHURE = 'ERP for the jewellery industry\n\nDemonstration overview\nMarketPulse demonstrates a fictional ERP product for jewellery manufacturers, wholesalers, and retailers. This brochure is a demonstration artifact and does not describe unverified product capabilities.\n';

function persistentId(storage, key) {
  let id = storage.getItem(key);
  if (!id) { id = crypto.randomUUID(); storage.setItem(key, id); }
  return id;
}

function eventId() { return crypto.randomUUID(); }

export default function DemoWebsitePage({ session, onLogout }) {
  const api = useMemo(() => axios.create({ baseURL: API_URL, headers: { Authorization: `Bearer ${session.token}` } }), [session.token]);
  const [companies, setCompanies] = useState([]);
  const [companyId, setCompanyId] = useState('');
  const [page, setPage] = useState('Home');
  const [started, setStarted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadCompanies = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await api.get('/api/companies');
      const records = response.data.companies || [];
      setCompanies(records);
    } catch (requestError) {
      if (requestError.response?.status === 401) onLogout();
      else setError(requestError.response?.data?.message || 'Unable to load available Companies.');
    } finally { setLoading(false); }
  }, [api, onLogout]);

  // The Company choices come from the authenticated backend and respect its role filters.
  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { loadCompanies(); }, [loadCompanies]);

  async function record(eventType) {
    setSaving(true); setError(''); setNotice('');
    try {
      const visitorId = persistentId(window.localStorage, 'marketpulse_demo_visitor_id');
      const sessionId = persistentId(window.sessionStorage, 'marketpulse_demo_session_id');
      const response = await api.post('/api/activities', { eventId: eventId(), companyId, visitorId, sessionId, eventType });
      setNotice(`${eventType.replace(/([a-z])([A-Z])/g, '$1 $2')} recorded. Buying Intent Score: ${response.data.intentScore}.`);
      return true;
    } catch (requestError) {
      if (requestError.response?.status === 401) onLogout();
      else setError(requestError.response?.data?.message || 'Unable to record the activity. Check that the selected Company is accessible.');
      return false;
    } finally { setSaving(false); }
  }

  async function startDemo() {
    if (!companyId) { setError('Select a real Company before starting the demo.'); return; }
    if (await record('HomepageView')) setStarted(true);
  }

  async function visit(nextPage) {
    setPage(nextPage);
    const eventType = PAGE_EVENTS[nextPage];
    if (eventType) await record(eventType);
  }

  async function downloadBrochure() {
    if (!await record('BrochureDownload')) return;
    const blob = new Blob([BROCHURE], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a'); link.href = url; link.download = 'marketpulse-erp-demo-overview.txt'; link.click();
    URL.revokeObjectURL(url);
  }

  async function submitContact(event) {
    event.preventDefault();
    if (await record('ContactFormSubmission')) setNotice('Contact enquiry activity recorded for the explicitly selected Company. No Lead was created.');
  }

  return <div className="app-layout demo-layout"><Sidebar session={session} onLogout={onLogout} /><main className="demo-main">
    <header className="demo-header"><div><span className="demo-eyebrow">MARKETPULSE / TRACKING DEMO</span><h1>ERP Demonstration Website</h1><p>A small visitor journey for testing authenticated Buying Intent events.</p></div></header>
    <div className="demo-attribution-note"><strong>Explicit test account selection</strong><span>Activities are recorded only for the real Company you select below. This does not infer visitor identity or Company attribution. API permissions still apply.</span></div>
    {error && <div className="demo-message error" role="alert">{error}<button type="button" onClick={loadCompanies}>Retry</button></div>}
    {notice && <div className="demo-message success" role="status">{notice}<button type="button" onClick={() => setNotice('')}>×</button></div>}
    <section className="demo-site-card">
      <div className="demo-site-brand"><span className="demo-logo">ERP</span><div><strong>Jewellery ERP</strong><small>Demonstration site</small></div></div>
      {!started ? <div className="demo-start"><h2>Choose a Company for this test journey</h2><p>Selection is explicit and does not claim the website visitor belongs to that Company.</p><label>Company<select disabled={loading} value={companyId} onChange={(event) => setCompanyId(event.target.value)}><option value="">{loading ? 'Loading Companies…' : 'Select an accessible Company'}</option>{companies.map((company) => <option value={company._id} key={company._id}>{company.companyName} · {company.industry}</option>)}</select></label><button className="demo-primary" type="button" disabled={!companyId || saving} onClick={startDemo}>{saving ? 'Starting…' : 'Start demo and record Home visit'}</button>{!loading && companies.length === 0 && <p className="demo-inline-empty">No accessible active Companies are available.</p>}</div> : <>
        <nav className="demo-site-nav" aria-label="Demonstration website">{DEMO_PAGES.map((item) => <button type="button" key={item} className={page === item ? 'active' : ''} onClick={() => visit(item)} disabled={saving}>{item}</button>)}</nav>
        <div className="demo-site-content">
          {page === 'Home' && <><span className="demo-eyebrow">FOR THE JEWELLERY TRADE</span><h2>Business software demonstration</h2><p>A fictional ERP product demonstration for jewellery manufacturers, wholesalers, and retailers.</p><button className="demo-primary" type="button" onClick={() => visit('Product')}>Explore product</button></>}
          {page === 'Product' && <><span className="demo-eyebrow">PRODUCT</span><h2>ERP for jewellery businesses</h2><p>This demonstration illustrates the visitor journey and does not assert product capabilities beyond the stated target market.</p><button className="demo-primary" type="button" onClick={downloadBrochure}>Download overview</button></>}
          {page === 'Pricing' && <><span className="demo-eyebrow">PRICING</span><h2>Request pricing information</h2><p>Pricing details are not specified in this demo. Use the contact form to record an enquiry event.</p><button className="demo-primary" type="button" onClick={() => visit('Contact')}>Contact us</button></>}
          {page === 'About' && <><span className="demo-eyebrow">ABOUT</span><h2>About this demonstration</h2><p>This sample site creates real Activity records for an explicitly selected Company using your authenticated MarketPulse session.</p></>}
          {page === 'Contact' && <><span className="demo-eyebrow">CONTACT</span><h2>Contact the team</h2><p>Submitting records a Contact Form Submission activity only. It does not create a Contact or Lead.</p><form className="demo-contact-form" onSubmit={submitContact}><label>Your name<input required /></label><label>Email<input type="email" required /></label><button className="demo-primary" disabled={saving}>{saving ? 'Submitting…' : 'Submit enquiry'}</button></form></>}
        </div>
        <footer className="demo-site-footer"><span>Activity Company: {companies.find((company) => company._id === companyId)?.companyName || 'Unavailable'}</span><button type="button" onClick={() => { setStarted(false); setPage('Home'); setCompanyId(''); setNotice(''); }}>End demo</button></footer>
      </>}
    </section>
  </main></div>;
}
