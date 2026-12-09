import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { io } from 'socket.io-client';
import Sidebar from '../components/Sidebar';
import './NotificationsPage.css';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5001';
const typeLabels = {
  HIGH_INTENT: 'High intent company detected',
  NEW_LEAD_ASSIGNED: 'New lead assigned',
  TASK_DUE: 'Task due date approaching',
  LEAD_STATUS_CHANGED: 'Lead status changed',
  CAMPAIGN_TARGET_REACHED: 'Campaign target reached',
};

function notificationId(notification) {
  return String(notification._id || notification.id);
}

export default function NotificationsPage({ session, onLogout }) {
  const api = useMemo(() => axios.create({
    baseURL: API_URL,
    headers: { Authorization: `Bearer ${session.token}` },
  }), [session.token]);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.get('/api/notifications');
      setNotifications(Array.isArray(response.data?.notifications) ? response.data.notifications : []);
    } catch (requestError) {
      if (requestError.response?.status === 401) onLogout();
      else setError(requestError.response?.data?.message || 'Unable to load notifications.');
    } finally {
      setLoading(false);
    }
  }, [api, onLogout]);

  // Fetching persisted notifications synchronizes this page with the backend.
  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { loadNotifications(); }, [loadNotifications]);

  useEffect(() => {
    const socket = io(API_URL, { auth: { token: session.token } });
    socket.on('notification:new', (notification) => {
      setNotifications((current) => [
        notification,
        ...current.filter((item) => notificationId(item) !== notificationId(notification)),
      ]);
    });
    socket.on('connect_error', (socketError) => {
      if (socketError.message === 'Unauthorized') onLogout();
    });
    return () => socket.disconnect();
  }, [session.token, onLogout]);

  async function markRead(notification) {
    if (notification.readAt) return;
    const id = notificationId(notification);
    setSavingId(id);
    setError('');
    try {
      const response = await api.patch(`/api/notifications/${id}/read`);
      setNotifications((current) => current.map((item) => notificationId(item) === id ? response.data.notification : item));
    } catch (requestError) {
      if (requestError.response?.status === 401) onLogout();
      else setError(requestError.response?.data?.message || 'Unable to mark notification as read.');
    } finally {
      setSavingId('');
    }
  }

  const unreadCount = notifications.filter((notification) => !notification.readAt).length;

  return (
    <div className="app-layout notifications-layout">
      <Sidebar session={session} onLogout={onLogout} />
      <main className="notifications-main">
        <header className="notifications-topbar">
          <div><span className="notifications-eyebrow">MARKETPULSE / INBOX</span><h1>Notifications</h1><p>Updates associated with your account.</p></div>
          <span className="notifications-unread-count">{unreadCount} unread</span>
        </header>
        {error && <div className="notifications-alert" role="alert">{error}<button type="button" onClick={loadNotifications}>Retry</button></div>}
        <section className="notifications-card">
          {loading ? <p className="notifications-state">Loading notifications…</p> : notifications.length === 0 ? (
            <div className="notifications-state"><h2>No notifications</h2><p>Notifications will appear here when an approved event recipient is configured.</p></div>
          ) : (
            <ul className="notifications-list">
              {notifications.map((notification) => {
                const id = notificationId(notification);
                return (
                  <li className={`notification-item${notification.readAt ? ' is-read' : ' is-unread'}`} key={id}>
                    <div className="notification-mark" aria-hidden="true">{notification.readAt ? '✓' : '•'}</div>
                    <div className="notification-copy">
                      <strong>{typeLabels[notification.type] || notification.type}</strong>
                      <time>{notification.createdAt ? new Date(notification.createdAt).toLocaleString() : 'Date unavailable'}</time>
                    </div>
                    {!notification.readAt && <button type="button" disabled={savingId === id} onClick={() => markRead(notification)}>{savingId === id ? 'Saving…' : 'Mark read'}</button>}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
