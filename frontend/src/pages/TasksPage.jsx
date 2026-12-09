import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import Sidebar from '../components/Sidebar';
import './TasksPage.css';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5001';
const STATUSES = ['Pending', 'In Progress', 'Completed'];
const MANAGER_ROLES = ['Admin', 'Sales Manager'];

function apiError(error, fallback) {
  return error.response?.data?.error?.message || error.response?.data?.message || fallback;
}

function refId(reference) {
  if (!reference) return '';
  return typeof reference === 'object' ? String(reference._id || reference.id || '') : String(reference);
}

function leadCompanyId(lead) {
  return refId(lead?.companyId);
}

function formatDueDate(value) {
  return value ? new Date(value).toLocaleString() : 'No due date';
}

function isOverdue(task) {
  return Boolean(task.dueAt && task.status !== 'Completed' && new Date(task.dueAt).getTime() < Date.now());
}

function leadSummary(lead) {
  if (!lead) return '';
  const company = typeof lead.companyId === 'object' ? lead.companyId?.companyName : '';
  const contact = typeof lead.contactId === 'object'
    ? [lead.contactId?.firstName, lead.contactId?.lastName].filter(Boolean).join(' ')
    : '';
  return ['Lead', company, contact].filter(Boolean).join(' · ');
}

function taskSummary(task) {
  const company = typeof task.companyId === 'object' ? task.companyId?.companyName : '';
  if (task.leadId) return leadSummary(task.leadId) || (company ? `Lead · ${company}` : 'Lead follow-up');
  return company ? `Company · ${company}` : 'Task';
}

function localDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function TaskForm({ task, companies, leads, assignees, canAssign, saving, error, onCancel, onSubmit }) {
  const [values, setValues] = useState(() => ({
    companyId: refId(task?.companyId),
    leadId: refId(task?.leadId),
    assignedToUserId: refId(task?.assignedToUserId),
    dueAt: localDateTime(task?.dueAt),
    status: task?.status || '',
  }));
  const [validationError, setValidationError] = useState('');
  const canChangeAssociations = canAssign || !task;
  const availableLeads = useMemo(() => values.companyId
    ? leads.filter((lead) => leadCompanyId(lead) === values.companyId)
    : leads, [leads, values.companyId]);

  function update(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  function changeCompany(companyId) {
    update('companyId', companyId);
    const selectedLead = leads.find((lead) => refId(lead) === values.leadId);
    if (selectedLead && companyId && leadCompanyId(selectedLead) !== companyId) update('leadId', '');
  }

  function submit(event) {
    event.preventDefault();
    setValidationError('');
    const selectedLead = leads.find((lead) => refId(lead) === values.leadId);
    if (canChangeAssociations) {
      if (!values.companyId && !values.leadId) {
        setValidationError('Select a Company, a Lead, or both.');
        return;
      }
      if (values.leadId && !selectedLead) {
        setValidationError('Select a valid Lead.');
        return;
      }
      if (values.companyId && !companies.some((company) => company._id === values.companyId)) {
        setValidationError('Select a valid Company.');
        return;
      }
      if (values.companyId && selectedLead && leadCompanyId(selectedLead) !== values.companyId) {
        setValidationError('The selected Lead must belong to the selected Company.');
        return;
      }
    }
    if (!STATUSES.includes(values.status)) {
      setValidationError('Select a task status.');
      return;
    }
    if (canAssign && !assignees.some((user) => user.id === values.assignedToUserId)) {
      setValidationError('Select a valid User to assign this Task to.');
      return;
    }

    let dueAt = null;
    if (values.dueAt) {
      dueAt = new Date(values.dueAt);
      if (Number.isNaN(dueAt.getTime())) {
        setValidationError('Enter a valid due date.');
        return;
      }
      dueAt = dueAt.toISOString();
    }

    const payload = { dueAt, status: values.status };
    if (canChangeAssociations) {
      payload.companyId = values.companyId || null;
      payload.leadId = values.leadId || null;
    }
    if (canAssign) payload.assignedToUserId = values.assignedToUserId;
    onSubmit(payload);
  }

  return (
    <div className="tasks-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onCancel();
    }}>
      <section className="tasks-modal" role="dialog" aria-modal="true" aria-labelledby="task-form-title">
        <header className="tasks-modal-heading">
          <div><span className="tasks-eyebrow">FOLLOW-UP TASK</span><h2 id="task-form-title">{task ? 'Edit task' : 'Create task'}</h2></div>
          <button className="tasks-icon-button" type="button" aria-label="Close form" onClick={onCancel}>×</button>
        </header>
        <form className="tasks-form" onSubmit={submit}>
          {canChangeAssociations ? <>
          <label>Company
            <select value={values.companyId} onChange={(event) => changeCompany(event.target.value)}>
              <option value="">No Company</option>
              {companies.map((company) => <option key={company._id} value={company._id}>{company.companyName}</option>)}
            </select>
          </label>
          <label>Lead
            <select value={values.leadId} onChange={(event) => update('leadId', event.target.value)}>
              <option value="">No Lead</option>
              {availableLeads.map((lead) => <option key={lead._id} value={lead._id}>{taskSummary({ leadId: lead })}</option>)}
            </select>
            {values.companyId && availableLeads.length === 0 && <small>No Leads are associated with this Company.</small>}
          </label>
          </> : <div className="tasks-readonly-assignee"><span>Associated records</span><strong>{taskSummary(task)}</strong></div>}
          {canAssign ? (
            <label>Assign to <b>*</b>
              <select required value={values.assignedToUserId} onChange={(event) => update('assignedToUserId', event.target.value)}>
                <option value="">Select a User</option>
                {assignees.map((user) => <option key={user.id} value={user.id}>{user.email} · {user.role}</option>)}
              </select>
            </label>
          ) : <div className="tasks-readonly-assignee"><span>Assigned to</span><strong>{task?.assignedToUserId?.email || 'You'}</strong><small>New tasks are assigned to your account.</small></div>}
          <div className="tasks-form-grid">
            <label>Due date
              <input type="datetime-local" value={values.dueAt} onChange={(event) => update('dueAt', event.target.value)} />
            </label>
            <label>Status <b>*</b>
              <select required value={values.status} onChange={(event) => update('status', event.target.value)}>
                <option value="">Select a status</option>
                {STATUSES.map((status) => <option key={status}>{status}</option>)}
              </select>
            </label>
          </div>
          {canAssign && assignees.length === 0 && <div className="tasks-alert error" role="status">No Users are available to assign this Task to.</div>}
          {(validationError || error) && <div className="tasks-alert error" role="alert">{validationError || error}</div>}
          <footer className="tasks-modal-actions">
            <button className="tasks-secondary-button" type="button" onClick={onCancel} disabled={saving}>Cancel</button>
            <button className="tasks-primary-button" type="submit" disabled={saving || (canAssign && assignees.length === 0)}>{saving ? 'Saving…' : task ? 'Save task' : 'Create task'}</button>
          </footer>
        </form>
      </section>
    </div>
  );
}

function TaskDetails({ task, loading, canEdit, onClose, onEdit }) {
  return (
    <div className="tasks-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="tasks-modal" role="dialog" aria-modal="true" aria-labelledby="task-details-title">
        <header className="tasks-modal-heading">
          <div><span className="tasks-eyebrow">TASK DETAILS</span><h2 id="task-details-title">{loading ? 'Loading task…' : taskSummary(task)}</h2></div>
          <button className="tasks-icon-button" type="button" aria-label="Close details" onClick={onClose}>×</button>
        </header>
        {loading ? <div className="tasks-detail-loading">Loading task details…</div> : <dl className="tasks-detail-grid">
          <div><dt>Assigned to</dt><dd>{task.assignedToUserId?.email || '—'}</dd></div>
          <div><dt>Status</dt><dd><span className={`task-status status-${String(task.status).toLowerCase().replace(' ', '-')}`}>{task.status}</span></dd></div>
          <div><dt>Due date</dt><dd>{formatDueDate(task.dueAt)}</dd></div>
          <div><dt>Overdue</dt><dd>{isOverdue(task) ? 'Yes' : 'No'}</dd></div>
          <div><dt>Company</dt><dd>{task.companyId?.companyName || '—'}</dd></div>
          <div><dt>Lead</dt><dd>{task.leadId ? taskSummary({ leadId: task.leadId }) : '—'}</dd></div>
          <div><dt>Created</dt><dd>{task.createdAt ? new Date(task.createdAt).toLocaleString() : '—'}</dd></div>
          <div><dt>Last updated</dt><dd>{task.updatedAt ? new Date(task.updatedAt).toLocaleString() : '—'}</dd></div>
        </dl>}
        <footer className="tasks-modal-actions">
          <button className="tasks-secondary-button" type="button" onClick={onClose}>Close</button>
          {!loading && canEdit && <button className="tasks-primary-button" type="button" onClick={() => onEdit(task)}>Edit task</button>}
        </footer>
      </section>
    </div>
  );
}

export default function TasksPage({ session, onLogout }) {
  const api = useMemo(() => axios.create({
    baseURL: API_URL,
    headers: { Authorization: `Bearer ${session.token}` },
  }), [session.token]);
  const role = session.user?.role;
  const canAssign = MANAGER_ROLES.includes(role);
  const canEdit = canAssign || role === 'Sales Representative';

  const [tasks, setTasks] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [leads, setLeads] = useState([]);
  const [assignees, setAssignees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [referencesLoading, setReferencesLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [assigneeFilter, setAssigneeFilter] = useState('');
  const [overdueFilter, setOverdueFilter] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [formTask, setFormTask] = useState(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [selectedTask, setSelectedTask] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [statusSavingId, setStatusSavingId] = useState('');

  const loadTasks = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (statusFilter) params.status = statusFilter;
      if (canAssign && assigneeFilter) params.assignedToUserId = assigneeFilter;
      if (overdueFilter) params.overdue = overdueFilter;
      const response = await api.get('/api/tasks', { params });
      setTasks(Array.isArray(response.data?.tasks) ? response.data.tasks : []);
    } catch (requestError) {
      if (requestError.response?.status === 401) onLogout();
      else setError(apiError(requestError, 'Unable to load tasks.'));
    } finally {
      setLoading(false);
    }
  }, [api, statusFilter, assigneeFilter, overdueFilter, canAssign, onLogout]);

  // Server-side filters synchronize the list with the task API.
  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { loadTasks(); }, [loadTasks]);

  const loadReferences = useCallback(async () => {
    setReferencesLoading(true);
    try {
      const requests = [api.get('/api/companies'), api.get('/api/leads')];
      if (canAssign) requests.push(api.get('/api/auth/users/task-assignees'));
      const [companiesResponse, leadsResponse, assigneesResponse] = await Promise.all(requests);
      setCompanies(Array.isArray(companiesResponse.data?.companies) ? companiesResponse.data.companies : []);
      setLeads(Array.isArray(leadsResponse.data?.leads) ? leadsResponse.data.leads : []);
      setAssignees(Array.isArray(assigneesResponse?.data?.users) ? assigneesResponse.data.users : []);
    } catch (requestError) {
      if (requestError.response?.status === 401) onLogout();
      else setError(apiError(requestError, 'Unable to load task reference data.'));
    } finally {
      setReferencesLoading(false);
    }
  }, [api, canAssign, onLogout]);

  // Reference data synchronizes the selectors with the existing backend records.
  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { loadReferences(); }, [loadReferences]);

  const overdueCount = useMemo(() => tasks.filter(isOverdue).length, [tasks]);

  async function saveTask(payload) {
    setSaving(true);
    setFormError('');
    try {
      if (formTask) await api.patch(`/api/tasks/${formTask._id}`, payload);
      else await api.post('/api/tasks', payload);
      setFormOpen(false);
      setFormTask(null);
      setNotice(formTask ? 'Task changes saved.' : 'Task created successfully.');
      await loadTasks();
    } catch (requestError) {
      if (requestError.response?.status === 401) onLogout();
      else setFormError(apiError(requestError, 'Unable to save the Task.'));
    } finally {
      setSaving(false);
    }
  }

  async function openDetails(task) {
    setSelectedTask(task);
    setDetailLoading(true);
    try {
      const response = await api.get(`/api/tasks/${task._id}`);
      setSelectedTask(response.data.task);
    } catch (requestError) {
      if (requestError.response?.status === 401) onLogout();
      else {
        setError(apiError(requestError, 'Unable to load task details.'));
        setSelectedTask(null);
      }
    } finally {
      setDetailLoading(false);
    }
  }

  async function updateStatus(task, status) {
    if (status === task.status) return;
    setStatusSavingId(task._id);
    setError('');
    try {
      await api.patch(`/api/tasks/${task._id}`, { status });
      setTasks((current) => current.map((item) => item._id === task._id ? { ...item, status } : item));
      setSelectedTask((current) => current?._id === task._id ? { ...current, status } : current);
      setNotice('Task status updated.');
      await loadTasks();
    } catch (requestError) {
      if (requestError.response?.status === 401) onLogout();
      else setError(apiError(requestError, 'Unable to update task status.'));
    } finally {
      setStatusSavingId('');
    }
  }

  function openForm(task = null) {
    setFormTask(task);
    setFormError('');
    setFormOpen(true);
    setSelectedTask(null);
  }

  const taskCount = tasks.length;

  return (
    <div className="app-layout tasks-layout">
      <Sidebar session={session} onLogout={onLogout} />
      <main className="tasks-main">
        <header className="tasks-topbar">
          <div><span className="tasks-eyebrow">MARKETPULSE / FOLLOW-UPS</span><h1>Tasks</h1><p>Organize follow-ups across companies and leads.</p></div>
          {canEdit && <button className="tasks-primary-button" type="button" onClick={() => openForm()} disabled={referencesLoading}>＋ Create task</button>}
        </header>

        {notice && <div className="tasks-alert success" role="status">{notice}<button type="button" aria-label="Dismiss notice" onClick={() => setNotice('')}>×</button></div>}
        {error && <div className="tasks-alert error" role="alert">{error}<button type="button" onClick={() => { loadTasks(); loadReferences(); }}>Retry</button></div>}

        <section className="tasks-summary-grid" aria-label="Task summary">
          <article><span>Tasks</span><strong>{taskCount.toLocaleString('en-IN')}</strong></article>
          <article><span>Pending</span><strong>{tasks.filter((task) => task.status === 'Pending').length.toLocaleString('en-IN')}</strong></article>
          <article><span>Overdue</span><strong>{overdueCount.toLocaleString('en-IN')}</strong></article>
        </section>

        <section className="tasks-card">
          <div className="tasks-list-heading"><div><span className="tasks-eyebrow">TASK DIRECTORY</span><h2>All tasks</h2></div><span className="tasks-count">{taskCount} tasks</span></div>
          <div className="tasks-filters">
            <label>Status
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">All statuses</option>{STATUSES.map((status) => <option key={status}>{status}</option>)}</select>
            </label>
            {canAssign && <label>Assignee
              <select value={assigneeFilter} onChange={(event) => setAssigneeFilter(event.target.value)}><option value="">All assignees</option>{assignees.map((user) => <option key={user.id} value={user.id}>{user.email}</option>)}</select>
            </label>}
            <label>Due date
              <select value={overdueFilter} onChange={(event) => setOverdueFilter(event.target.value)}><option value="">All tasks</option><option value="true">Overdue</option><option value="false">Not overdue</option></select>
            </label>
            {(statusFilter || assigneeFilter || overdueFilter) && <button className="tasks-clear-button" type="button" onClick={() => { setStatusFilter(''); setAssigneeFilter(''); setOverdueFilter(''); }}>Clear</button>}
          </div>

          {loading ? <div className="tasks-state"><span className="tasks-spinner" /><p>Loading tasks…</p></div> : error && tasks.length === 0 ? null : tasks.length === 0 ? (
            <div className="tasks-state tasks-empty"><div className="tasks-empty-icon">✓</div><h3>No tasks found</h3><p>Create a follow-up task or adjust the selected filters.</p>{canEdit && <button className="tasks-primary-button" type="button" onClick={() => openForm()}>Create first task</button>}</div>
          ) : (
            <div className="tasks-table-wrap"><table className="tasks-table">
              <thead><tr><th>Task</th><th>Company</th><th>Lead</th><th>Assignee</th><th>Due date</th><th>Status</th><th><span className="tasks-sr-only">Actions</span></th></tr></thead>
              <tbody>{tasks.map((task) => (
                <tr key={task._id}>
                  <td><button className="tasks-name-button" type="button" onClick={() => openDetails(task)}>{taskSummary(task)}</button>{isOverdue(task) && <span className="task-overdue-badge">Overdue</span>}</td>
                  <td>{task.companyId?.companyName || task.leadId?.companyId?.companyName || '—'}</td>
                  <td>{task.leadId ? taskSummary({ leadId: task.leadId }) : '—'}</td>
                  <td>{task.assignedToUserId?.email || '—'}</td>
                  <td>{formatDueDate(task.dueAt)}</td>
                  <td>{canEdit ? <select className="task-status-select" aria-label={`Status for ${taskSummary(task)}`} value={task.status} disabled={statusSavingId === task._id} onChange={(event) => updateStatus(task, event.target.value)}>{STATUSES.map((status) => <option key={status}>{status}</option>)}</select> : <span className={`task-status status-${String(task.status).toLowerCase().replace(' ', '-')}`}>{task.status}</span>}</td>
                  <td><div className="tasks-row-actions"><button type="button" onClick={() => openDetails(task)}>View</button>{canEdit && <button type="button" onClick={() => openForm(task)}>Edit</button>}</div></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </section>
      </main>

      {formOpen && <TaskForm task={formTask} companies={companies} leads={leads} assignees={assignees} canAssign={canAssign} saving={saving} error={formError} onCancel={() => { setFormOpen(false); setFormTask(null); }} onSubmit={saveTask} />}
      {selectedTask && <TaskDetails task={selectedTask} loading={detailLoading} canEdit={canEdit} onClose={() => setSelectedTask(null)} onEdit={openForm} />}
    </div>
  );
}
