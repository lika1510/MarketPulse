import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import Sidebar from '../components/Sidebar';
import './ContactsPage.css';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5001';
const EDIT_ROLES = ['Admin', 'Sales Manager'];

function errorMessage(error, fallback) {
  return error.response?.data?.error?.message ||
    error.response?.data?.message ||
    fallback;
}

function ContactForm({ contact, companies, saving, error, onCancel, onSubmit }) {
  const [values, setValues] = useState(() => ({
    firstName: contact?.firstName || '',
    lastName: contact?.lastName || '',
    email: contact?.email || '',
    phone: contact?.phone || '',
    designation: contact?.designation || '',
    companyId: contact?.companyId ? String(contact.companyId) : '',
  }));
  const [validationError, setValidationError] = useState('');

  function update(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  function submit(event) {
    event.preventDefault();
    setValidationError('');

    if (!values.firstName.trim() || !values.lastName.trim()) {
      setValidationError('First and last name are required.');
      return;
    }
    if (!values.email.trim()) {
      setValidationError('Email is required.');
      return;
    }
    if (!values.companyId || !companies.some((company) => company._id === values.companyId)) {
      setValidationError('Select an active company from the list.');
      return;
    }

    onSubmit({
      firstName: values.firstName.trim(),
      lastName: values.lastName.trim(),
      email: values.email.trim().toLowerCase(),
      phone: values.phone.trim(),
      designation: values.designation.trim(),
      companyId: values.companyId,
    });
  }

  return (
    <div className="contacts-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onCancel();
    }}>
      <section className="contacts-modal" role="dialog" aria-modal="true" aria-labelledby="contact-form-title">
        <header className="contacts-modal-heading">
          <div>
            <span className="contacts-eyebrow">CONTACT RECORD</span>
            <h2 id="contact-form-title">{contact ? 'Edit contact' : 'Add contact'}</h2>
          </div>
          <button className="contacts-icon-button" type="button" aria-label="Close form" onClick={onCancel}>×</button>
        </header>

        <form className="contacts-form" onSubmit={submit}>
          <div className="contacts-form-grid">
            <label><span className="contacts-label-text">First name <b>*</b></span>
              <input autoFocus required value={values.firstName} onChange={(event) => update('firstName', event.target.value)} />
            </label>
            <label><span className="contacts-label-text">Last name <b>*</b></span>
              <input required value={values.lastName} onChange={(event) => update('lastName', event.target.value)} />
            </label>
          </div>
          <label><span className="contacts-label-text">Email <b>*</b></span>
            <input type="email" required autoComplete="email" value={values.email} onChange={(event) => update('email', event.target.value)} />
          </label>
          <div className="contacts-form-grid">
            <label>Phone
              <input type="tel" autoComplete="tel" value={values.phone} onChange={(event) => update('phone', event.target.value)} />
            </label>
            <label>Designation
              <input value={values.designation} onChange={(event) => update('designation', event.target.value)} />
            </label>
          </div>
          <label><span className="contacts-label-text">Company <b>*</b></span>
            <select required value={values.companyId} onChange={(event) => update('companyId', event.target.value)}>
              <option value="">Select an active company</option>
              {companies.map((company) => (
                <option key={company._id} value={company._id}>{company.companyName}</option>
              ))}
            </select>
            <small>Each contact must belong to one active company.</small>
          </label>

          {(validationError || error) && <div className="contacts-alert error" role="alert">{validationError || error}</div>}
          <footer className="contacts-modal-actions">
            <button className="contacts-secondary-button" type="button" onClick={onCancel} disabled={saving}>Cancel</button>
            <button className="contacts-primary-button" type="submit" disabled={saving || companies.length === 0}>
              {saving ? 'Saving…' : contact ? 'Save changes' : 'Create contact'}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}

function ContactDetails({ contact, companyName, loading, saving, onClose, onEdit, onDelete }) {
  return (
    <div className="contacts-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="contacts-modal contacts-details-modal" role="dialog" aria-modal="true" aria-labelledby="contact-details-title">
        <header className="contacts-modal-heading">
          <div>
            <span className="contacts-eyebrow">CONTACT DETAILS</span>
            <h2 id="contact-details-title">{loading ? 'Loading contact…' : `${contact.firstName} ${contact.lastName}`}</h2>
          </div>
          <button className="contacts-icon-button" type="button" aria-label="Close details" onClick={onClose}>×</button>
        </header>
        {loading ? <div className="contacts-detail-loading">Loading contact details…</div> : <dl className="contacts-detail-list">
          <div><dt>Email</dt><dd>{contact.email}</dd></div>
          <div><dt>Phone</dt><dd>{contact.phone || '—'}</dd></div>
          <div><dt>Designation</dt><dd>{contact.designation || '—'}</dd></div>
          <div><dt>Company</dt><dd>{companyName || 'Company unavailable'}</dd></div>
          <div><dt>Added</dt><dd>{contact.createdAt ? new Date(contact.createdAt).toLocaleDateString() : '—'}</dd></div>
        </dl>}
        <footer className="contacts-modal-actions">
          <button className="contacts-secondary-button" type="button" onClick={onClose}>Close</button>
          {onDelete && <button className="contacts-secondary-button" type="button" disabled={saving} onClick={() => onDelete(contact)}>{saving ? 'Deleting…' : 'Delete contact'}</button>}
          {onEdit && <button className="contacts-primary-button" type="button" onClick={() => onEdit(contact)}>Edit contact</button>}
        </footer>
      </section>
    </div>
  );
}

export default function ContactsPage({ session, onLogout }) {
  const api = useMemo(() => axios.create({
    baseURL: API_URL,
    headers: { Authorization: `Bearer ${session.token}` },
  }), [session.token]);
  const canEdit = EDIT_ROLES.includes(session.user?.role);

  const [contacts, setContacts] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [companyFilter, setCompanyFilter] = useState('');
  const [formContact, setFormContact] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [selectedContact, setSelectedContact] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [contactsResponse, companiesResponse] = await Promise.all([
        api.get('/api/contacts'),
        api.get('/api/companies'),
      ]);
      setContacts(Array.isArray(contactsResponse.data?.contacts) ? contactsResponse.data.contacts : []);
      setCompanies(Array.isArray(companiesResponse.data?.companies) ? companiesResponse.data.companies : []);
    } catch (requestError) {
      if (requestError.response?.status === 401) {
        onLogout();
        return;
      }
      setError(errorMessage(requestError, 'Unable to load contacts.'));
    } finally {
      setLoading(false);
    }
  }, [api, onLogout]);

  // Fetching backend records synchronizes this page with the existing API.
  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { loadData(); }, [loadData]);

  const companiesById = useMemo(() => new Map(companies.map((company) => [company._id, company])), [companies]);
  const filteredContacts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return contacts.filter((contact) => {
      const company = companiesById.get(String(contact.companyId));
      const searchable = [
        contact.firstName,
        contact.lastName,
        contact.email,
        contact.phone,
        contact.designation,
        company?.companyName,
      ].some((value) => String(value || '').toLowerCase().includes(query));
      return (!query || searchable) && (!companyFilter || String(contact.companyId) === companyFilter);
    });
  }, [contacts, companiesById, search, companyFilter]);

  function openForm(contact = null) {
    setFormContact(contact);
    setFormError('');
    setFormOpen(true);
    setSelectedContact(null);
  }

  async function saveContact(payload) {
    setSaving(true);
    setFormError('');
    try {
      const response = formContact
        ? await api.patch(`/api/contacts/${formContact._id}`, payload)
        : await api.post('/api/contacts', payload);
      const savedContact = response.data.contact;
      setContacts((current) => formContact
        ? current.map((contact) => contact._id === savedContact._id ? savedContact : contact)
        : [savedContact, ...current]);
      setFormOpen(false);
      setFormContact(null);
      setNotice(formContact ? 'Contact changes saved.' : 'Contact created successfully.');
    } catch (requestError) {
      if (requestError.response?.status === 401) {
        onLogout();
        return;
      }
      setFormError(errorMessage(requestError, 'Unable to save the contact.'));
    } finally {
      setSaving(false);
    }
  }

  async function openDetails(contact) {
    setSelectedContact(contact);
    setDetailLoading(true);
    try {
      const response = await api.get(`/api/contacts/${contact._id}`);
      setSelectedContact(response.data.contact);
    } catch (requestError) {
      if (requestError.response?.status === 401) {
        onLogout();
        return;
      }
      setError(errorMessage(requestError, 'Unable to load contact details.'));
      setSelectedContact(null);
    } finally {
      setDetailLoading(false);
    }
  }

  function editFromDetails(contact) {
    setSelectedContact(null);
    openForm(contact);
  }

  async function deleteContact(contact) {
    if (!window.confirm(`Delete ${contact.firstName} ${contact.lastName}? Contacts referenced by Leads cannot be deleted.`)) return;
    setDeleting(true); setError('');
    try {
      await api.delete(`/api/contacts/${contact._id}`);
      setContacts((current) => current.filter((item) => item._id !== contact._id));
      setSelectedContact(null);
      setNotice('Contact deleted.');
    } catch (requestError) {
      if (requestError.response?.status === 401) onLogout();
      else setError(errorMessage(requestError, 'Unable to delete contact.'));
    } finally { setDeleting(false); }
  }

  return (
    <div className="app-layout contacts-layout">
      <Sidebar session={session} onLogout={onLogout} />
      <main className="contacts-main">
        <header className="contacts-topbar">
          <div>
            <span className="contacts-eyebrow">MARKETPULSE / PEOPLE</span>
            <h1>Contacts</h1>
            <p>Keep company relationships and contact information organized.</p>
          </div>
          {canEdit && <button className="contacts-primary-button" onClick={() => openForm()}>＋ Add contact</button>}
        </header>

        {notice && <div className="contacts-alert success" role="status">{notice}<button type="button" aria-label="Dismiss message" onClick={() => setNotice('')}>×</button></div>}
        {error && <div className="contacts-alert error" role="alert">{error}<button type="button" onClick={loadData}>Retry</button></div>}

        <section className="contacts-card">
          <div className="contacts-list-heading">
            <div><span className="contacts-eyebrow">DIRECTORY</span><h2>All contacts</h2></div>
            <span className="contacts-count">{filteredContacts.length} contacts</span>
          </div>

          <div className="contacts-filters">
            <label className="contacts-search">
              <span aria-hidden="true">⌕</span>
              <input aria-label="Search contacts" placeholder="Search name, email, phone or company" value={search} onChange={(event) => setSearch(event.target.value)} />
            </label>
            <label className="contacts-company-filter">Company
              <select value={companyFilter} onChange={(event) => setCompanyFilter(event.target.value)}>
                <option value="">All companies</option>
                {companies.map((company) => <option key={company._id} value={company._id}>{company.companyName}</option>)}
              </select>
            </label>
            {(search || companyFilter) && <button className="contacts-clear-button" onClick={() => { setSearch(''); setCompanyFilter(''); }}>Clear</button>}
          </div>

          {loading ? (
            <div className="contacts-state"><span className="contacts-spinner" /><p>Loading contacts…</p></div>
          ) : error ? null : contacts.length === 0 ? (
            <div className="contacts-state contacts-empty">
              <div className="contacts-empty-icon">▧</div>
              <h3>No contacts yet</h3>
              <p>Contacts are linked to an active company. Add a company first if none are available.</p>
              {canEdit && companies.length > 0 && <button className="contacts-primary-button" onClick={() => openForm()}>Add first contact</button>}
            </div>
          ) : filteredContacts.length === 0 ? (
            <div className="contacts-state contacts-empty"><h3>No matching contacts</h3><p>Try another search or company filter.</p></div>
          ) : (
            <div className="contacts-table-wrap">
              <table className="contacts-table">
                <thead><tr><th>Contact</th><th>Email</th><th>Phone</th><th>Designation</th><th>Company</th><th><span className="contacts-sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {filteredContacts.map((contact) => (
                    <tr key={contact._id}>
                      <td><button className="contacts-name-button" onClick={() => openDetails(contact)}>{contact.firstName} {contact.lastName}</button></td>
                      <td>{contact.email}</td>
                      <td>{contact.phone || '—'}</td>
                      <td>{contact.designation || '—'}</td>
                      <td><span className="contacts-company-name">{companiesById.get(String(contact.companyId))?.companyName || 'Company unavailable'}</span></td>
                      <td><div className="contacts-row-actions">
                        <button type="button" onClick={() => openDetails(contact)}>View</button>
                        {canEdit && <button type="button" onClick={() => openForm(contact)}>Edit</button>}
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      {formOpen && <ContactForm contact={formContact} companies={companies} saving={saving} error={formError} onCancel={() => { setFormOpen(false); setFormContact(null); }} onSubmit={saveContact} />}
      {detailLoading && !selectedContact ? <div className="contacts-backdrop"><div className="contacts-modal-loading">Loading contact details…</div></div> : selectedContact && (
        <ContactDetails
          contact={selectedContact}
          companyName={companiesById.get(String(selectedContact.companyId))?.companyName}
          loading={detailLoading}
          saving={deleting}
          onClose={() => setSelectedContact(null)}
          onEdit={canEdit ? editFromDetails : null}
          onDelete={canEdit ? deleteContact : null}
        />
      )}
    </div>
  );
}
