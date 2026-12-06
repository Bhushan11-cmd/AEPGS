import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell, CheckCheck, Eye, Mail, Settings, ArrowRight, Search,
  Trash2, CheckSquare, X, RotateCcw,
} from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { PageHeader, StatusBadge, Modal, LoadingSpinner, EmptyState, AlertBanner } from '../../components/UI';

const CATEGORIES = ['', 'Paper Pattern', 'Question Bank', 'Examination', 'Syllabus', 'Subject Assignment', 'Department', 'Announcements', 'System'];

export default function NotificationsPage() {
  const { refreshUnreadCount } = useAuth();
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [selected, setSelected] = useState(null);

  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('desc');

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [confirmClearAllOpen, setConfirmClearAllOpen] = useState(false);

  const [prefsOpen, setPrefsOpen] = useState(false);
  const [prefs, setPrefs] = useState({ emailEnabled: true, inAppEnabled: true });
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = async () => {
    try {
      const { data } = await api.get('/notifications', {
        params: {
          ...(category ? { category } : {}),
          ...(search ? { search } : {}),
          sort,
        },
      });
      setNotifications(data.notifications || []);
      await refreshUnreadCount();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to load notifications.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [category, sort]);

  const openPreferences = async () => {
    const { data } = await api.get('/notifications/preferences');
    setPrefs(data.preferences || { emailEnabled: true, inAppEnabled: true });
    setPrefsOpen(true);
  };

  const savePreferences = async (e) => {
    e.preventDefault();
    setSavingPrefs(true);
    try {
      await api.put('/notifications/preferences', prefs);
      setMsg('Notification preferences saved.');
      setPrefsOpen(false);
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to save preferences.');
    } finally {
      setSavingPrefs(false);
    }
  };

  const markRead = async (id) => {
    setErr('');
    try {
      await api.patch(`/notifications/${id}/read`);
      await load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to mark notification as read.');
    }
  };

  const markUnread = async (id) => {
    setErr('');
    try {
      await api.patch(`/notifications/${id}/unread`);
      await load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to mark notification as unread.');
    }
  };

  const markAllRead = async () => {
    setErr('');
    setActionLoading(true);
    try {
      const { data } = await api.patch('/notifications/read-all');
      setMsg(data.message || 'All notifications marked as read.');
      await load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to mark all as read.');
    } finally {
      setActionLoading(false);
    }
  };

  const deleteSingle = async (id) => {
    setErr('');
    setActionLoading(true);
    try {
      const { data } = await api.delete(`/notifications/${id}`);
      setMsg(data.message || 'Notification removed.');
      setSelectedIds((prev) => prev.filter((x) => x !== id));
      await load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to delete notification.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleClearSelected = async () => {
    if (selectedIds.length === 0) return;
    setErr('');
    setActionLoading(true);
    try {
      const { data } = await api.delete('/notifications/clear-selected', {
        data: { notificationIds: selectedIds },
      });
      setMsg(data.message || 'Selected notifications cleared.');
      setSelectedIds([]);
      setSelectMode(false);
      await load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to clear selected notifications.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmClearAll = async () => {
    setErr('');
    setActionLoading(true);
    try {
      const { data } = await api.delete('/notifications/clear-all');
      setMsg(data.message || 'All notifications cleared.');
      setSelectedIds([]);
      setSelectMode(false);
      setConfirmClearAllOpen(false);
      await load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to clear notifications.');
    } finally {
      setActionLoading(false);
    }
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === notifications.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(notifications.map((n) => n._id));
    }
  };

  const openDetails = async (n) => {
    setSelected(n);
    if (!n.isRead) {
      await markRead(n._id);
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Notifications"
        subtitle="Manage your in-app notifications, read status, and notification preferences"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={openPreferences}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
            >
              <Settings className="w-4 h-4" />
              Preferences
            </button>
            {notifications.length > 0 && (
              <>
                <button
                  onClick={() => {
                    setSelectMode((v) => !v);
                    setSelectedIds([]);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold ${
                    selectMode
                      ? 'bg-blue-50 border-blue-300 text-blue-900'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {selectMode ? <X className="w-4 h-4" /> : <CheckSquare className="w-4 h-4" />}
                  {selectMode ? 'Cancel Selection' : 'Select Notifications'}
                </button>
                {notifications.some((n) => !n.isRead) && (
                  <button
                    onClick={markAllRead}
                    disabled={actionLoading}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-900 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50"
                  >
                    <CheckCheck className="w-4 h-4" />
                    Mark All as Read
                  </button>
                )}
                <button
                  onClick={() => setConfirmClearAllOpen(true)}
                  disabled={actionLoading}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                  Clear All Notifications
                </button>
              </>
            )}
          </div>
        }
      />

      <AlertBanner type="error" message={err} onClose={() => setErr('')} />
      <AlertBanner type="success" message={msg} onClose={() => setMsg('')} />

      {/* Selection Bar */}
      {selectMode && notifications.length > 0 && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-xs font-semibold text-blue-900">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={selectedIds.length === notifications.length && notifications.length > 0}
                onChange={toggleSelectAll}
              />
              Select All ({notifications.length})
            </label>
            <span className="text-blue-700">| Selected: {selectedIds.length}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleClearSelected}
              disabled={selectedIds.length === 0 || actionLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Selected ({selectedIds.length})
            </button>
            <button
              onClick={() => {
                setSelectMode(false);
                setSelectedIds([]);
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center gap-3">
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
        >
          <option value="">All Categories</option>
          {CATEGORIES.filter(Boolean).map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>

        <select
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
        >
          <option value="desc">Newest First</option>
          <option value="asc">Oldest First</option>
        </select>

        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && load()}
              placeholder="Search notifications..."
              className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 text-xs"
            />
          </div>
          <button
            onClick={load}
            className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Search
          </button>
        </div>
      </div>

      {notifications.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="No notifications available."
          description="You will be notified here when important academic or system updates occur."
        />
      ) : (
        <div className="space-y-3">
          {notifications.map((n) => (
            <div
              key={n._id}
              className={`p-4 rounded-xl border transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-4 ${
                n.isRead ? 'bg-white border-slate-200' : 'bg-blue-50/60 border-blue-200'
              }`}
            >
              <div className="flex items-start gap-3">
                {selectMode && (
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(n._id)}
                    onChange={() => toggleSelect(n._id)}
                    className="mt-1"
                  />
                )}
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {!n.isRead && <span className="w-2 h-2 rounded-full bg-blue-600" />}
                    <h3 className="text-sm font-semibold text-slate-900">{n.title}</h3>
                    {n.category && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-semibold">
                        {n.category}
                      </span>
                    )}
                    {n.priority && n.priority !== 'normal' && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-semibold uppercase">
                        {n.priority}
                      </span>
                    )}
                    {n.emailDeliveryStatus && n.emailDeliveryStatus !== 'disabled' && (
                      <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">
                        <Mail className="w-3 h-3" /> {n.emailDeliveryStatus}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-slate-600">{n.message}</p>
                  <p className="text-xs text-slate-400">{new Date(n.createdAt).toLocaleString()}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {n.actionUrl && (
                  <button
                    onClick={() => navigate(n.actionUrl)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 text-xs font-semibold hover:bg-blue-100"
                  >
                    Open <ArrowRight className="w-3 h-3" />
                  </button>
                )}
                <button
                  onClick={() => openDetails(n)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Eye className="w-3.5 h-3.5" /> Details
                </button>
                {!n.isRead ? (
                  <button
                    onClick={() => markRead(n._id)}
                    className="px-2 py-1 rounded-lg text-xs font-semibold text-blue-700 hover:bg-blue-50"
                  >
                    Mark read
                  </button>
                ) : (
                  <button
                    onClick={() => markUnread(n._id)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100"
                    title="Mark as Unread"
                  >
                    <RotateCcw className="w-3 h-3" /> Unread
                  </button>
                )}
                <button
                  onClick={() => deleteSingle(n._id)}
                  disabled={actionLoading}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 disabled:opacity-50"
                  title="Delete Notification"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Clear All Confirmation Modal */}
      <Modal
        open={confirmClearAllOpen}
        onClose={() => setConfirmClearAllOpen(false)}
        title="Clear All Notifications"
        maxWidth="max-w-md"
      >
        <div className="space-y-4 text-sm">
          <p className="text-slate-600">
            Are you sure you want to clear all notifications from your notification list?
          </p>
          <p className="text-xs text-slate-500 bg-slate-50 p-3 rounded-lg border border-slate-200">
            This will only remove notifications from your personal dashboard view. Email delivery logs and examination records will not be affected.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmClearAllOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmClearAll}
              disabled={actionLoading}
              className="px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-50"
            >
              {actionLoading ? 'Clearing...' : 'Confirm Clear All'}
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected?.title || 'Notification Details'}>
        {selected && (
          <div className="space-y-3 text-sm">
            <p className="text-slate-700 leading-relaxed whitespace-pre-line">{selected.message}</p>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
              <p>Category: <strong>{selected.category || 'General'}</strong></p>
              <p>Type: <strong className="capitalize">{selected.type?.replace(/_/g, ' ')}</strong></p>
              <p>Received: <strong>{new Date(selected.createdAt).toLocaleString()}</strong></p>
              <div className="flex items-center gap-2">
                <span>Email Delivery:</span>
                <StatusBadge status={selected.emailDeliveryStatus || 'pending'} />
              </div>
              {selected.emailError && <p className="text-rose-600">Error: {selected.emailError}</p>}
            </div>
          </div>
        )}
      </Modal>

      <Modal open={prefsOpen} onClose={() => setPrefsOpen(false)} title="Notification Preferences">
        <form onSubmit={savePreferences} className="space-y-4 text-sm">
          <div className="space-y-2">
            <label className="flex items-center justify-between p-3 rounded-lg border border-slate-200 cursor-pointer">
              <div>
                <p className="font-semibold text-slate-800">Email Notifications</p>
                <p className="text-xs text-slate-500">Receive email alerts for non-mandatory updates (mandatory security/exam alerts always send)</p>
              </div>
              <input
                type="checkbox"
                checked={prefs.emailEnabled !== false}
                onChange={(e) => setPrefs({ ...prefs, emailEnabled: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between p-3 rounded-lg border border-slate-200 cursor-pointer">
              <div>
                <p className="font-semibold text-slate-800">In-App Notifications</p>
                <p className="text-xs text-slate-500">Show updates in your dashboard notification feed</p>
              </div>
              <input
                type="checkbox"
                checked={prefs.inAppEnabled !== false}
                onChange={(e) => setPrefs({ ...prefs, inAppEnabled: e.target.checked })}
              />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPrefsOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold">
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingPrefs}
              className="px-4 py-2 rounded-lg bg-blue-900 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50"
            >
              {savingPrefs ? 'Saving...' : 'Save Preferences'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
