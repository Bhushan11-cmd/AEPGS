import { useState, useEffect } from 'react';
import {
  Mail, Send, RefreshCw, CheckCircle2, AlertTriangle, Clock,
  Megaphone, Calendar, FileText, Eye, RotateCcw, XCircle, Download, Trash2,
} from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { PageHeader, StatCard, StatusBadge, Modal, LoadingSpinner, AlertBanner } from '../../components/UI';

const CATEGORIES = ['Announcements', 'Department', 'Paper Pattern', 'Question Bank', 'Examination', 'Syllabus', 'Subject Assignment', 'System'];

export default function EmailNotificationsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const basePath = isAdmin ? '/admin' : '/department';

  const [tab, setTab] = useState('logs');
  const [logs, setLogs] = useState([]);
  const [summary, setSummary] = useState({ total: 0, sent: 0, failed: 0, pendingOrDev: 0 });
  const [schedules, setSchedules] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [teachers, setTeachers] = useState([]);

  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [recipientFilter, setRecipientFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedLog, setSelectedLog] = useState(null);

  const [tplSearch, setTplSearch] = useState('');
  const [tplCategoryFilter, setTplCategoryFilter] = useState('');

  const [testEmail, setTestEmail] = useState(user?.email || '');
  const [testing, setTesting] = useState(false);

  const [sendOpen, setSendOpen] = useState(false);
  const [sendForm, setSendForm] = useState({
    title: '',
    message: '',
    category: 'Announcements',
    type: 'announcement',
    priority: 'normal',
    targetScope: isAdmin ? 'departments' : 'all_teachers',
    recipientGroups: [isAdmin ? 'department' : 'teacher'],
    departmentIds: [],
    subjectIds: [],
    recipientIds: [],
    customEmails: [],
    htmlContent: '',
    sendEmail: true,
    isScheduled: false,
    scheduledFor: '',
    recurrence: 'none',
  });
  const [customEmailInput, setCustomEmailInput] = useState('');
  const [customEmailErr, setCustomEmailErr] = useState('');
  const [showHtmlEditor, setShowHtmlEditor] = useState(false);
  const [attachmentFiles, setAttachmentFiles] = useState([]);
  const [sending, setSending] = useState(false);

  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('');
  const [userDeptFilter, setUserDeptFilter] = useState('');
  const [userSubjectFilter, setUserSubjectFilter] = useState('');
  const [eligibleUsers, setEligibleUsers] = useState([]);
  const [selectedUserCache, setSelectedUserCache] = useState({});
  const [loadingUsers, setLoadingUsers] = useState(false);

  const [previewData, setPreviewData] = useState(null);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [tplPreview, setTplPreview] = useState(null);
  const [savingTemplate, setSavingTemplate] = useState(false);

  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadLogs = async () => {
    const { data } = await api.get(`${basePath}/email-logs`, {
      params: {
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(search ? { search } : {}),
        ...(recipientFilter ? { recipient: recipientFilter } : {}),
        ...(fromDate ? { fromDate } : {}),
        ...(toDate ? { toDate } : {}),
      },
    });
    setLogs(data.logs || []);
    setSummary(data.summary || { total: 0, sent: 0, failed: 0, pendingOrDev: 0 });
  };

  const loadSchedules = async () => {
    const { data } = await api.get('/notifications/schedules');
    setSchedules(data.schedules || []);
  };

  const loadTemplates = async () => {
    if (!isAdmin) return;
    const { data } = await api.get('/admin/email-templates');
    setTemplates(data.templates || []);
  };

  const loadTargets = async () => {
    if (isAdmin) {
      const [deptRes, teacherRes] = await Promise.all([
        api.get('/admin/departments'),
        api.get('/admin/teachers').catch(() => ({ data: { teachers: [] } })),
      ]);
      setDepartments(deptRes.data.departments || []);
      setTeachers(teacherRes.data.teachers || []);
    } else {
      const [subjRes, teacherRes] = await Promise.all([
        api.get('/department/subjects').catch(() => ({ data: { subjects: [] } })),
        api.get('/department/teachers').catch(() => ({ data: { teachers: [] } })),
      ]);
      setSubjects(subjRes.data.subjects || []);
      setTeachers(teacherRes.data.teachers || []);
    }
  };

  const loadAll = async () => {
    try {
      await Promise.all([loadLogs(), loadSchedules(), loadTemplates(), loadTargets()]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    loadLogs();
  }, [statusFilter]);

  const loadEligibleUsers = async () => {
    setLoadingUsers(true);
    try {
      const { data } = await api.get('/notifications/recipients', {
        params: {
          ...(userSearch ? { search: userSearch } : {}),
          ...(userRoleFilter ? { role: userRoleFilter } : {}),
          ...(userDeptFilter ? { departmentId: userDeptFilter } : {}),
          ...(userSubjectFilter ? { subjectId: userSubjectFilter } : {}),
        },
      });
      setEligibleUsers(data.users || []);
    } finally {
      setLoadingUsers(false);
    }
  };

  useEffect(() => {
    if (sendOpen && sendForm.recipientGroups.includes('specific_users')) {
      loadEligibleUsers();
    }
  }, [sendOpen, sendForm.recipientGroups, userRoleFilter, userDeptFilter, userSubjectFilter]);

  const toggleSpecificUser = (u) => {
    setSelectedUserCache((prev) => ({ ...prev, [u._id]: u }));
    setSendForm((prev) => {
      const exists = prev.recipientIds.includes(u._id);
      return {
        ...prev,
        recipientIds: exists ? prev.recipientIds.filter((id) => id !== u._id) : [...prev.recipientIds, u._id],
      };
    });
  };

  const selectAllSearchResults = () => {
    const newCache = { ...selectedUserCache };
    eligibleUsers.forEach((u) => {
      newCache[u._id] = u;
    });
    setSelectedUserCache(newCache);
    setSendForm((prev) => ({
      ...prev,
      recipientIds: Array.from(new Set([...prev.recipientIds, ...eligibleUsers.map((u) => u._id)])),
    }));
  };

  const clearSpecificUsers = () => {
    setSendForm((prev) => ({ ...prev, recipientIds: [] }));
  };

  const handleTestEmail = async () => {
    setErr('');
    setMsg('');
    setTesting(true);
    try {
      const { data } = await api.post(`${basePath}/email/test`, { testEmail });
      setMsg(`${data.message} (Provider: ${data.provider?.provider || data.smtp?.provider || data.smtp?.mode || 'email'})`);
      loadLogs();
    } catch (error) {
      setErr(error.response?.data?.message || 'Email provider test failed.');
      loadLogs();
    } finally {
      setTesting(false);
    }
  };

  const handleRetry = async (id) => {
    setErr('');
    setMsg('');
    try {
      const { data } = await api.post(`${basePath}/email-logs/${id}/retry`);
      if (data.emailLog?.status === 'failed') {
        setErr(data.emailLog?.errorMessage || 'Retry failed.');
      } else {
        setMsg(`Retry completed with status: ${data.emailLog?.status}`);
      }
      loadLogs();
    } catch (error) {
      setErr(error.response?.data?.message || 'Retry failed.');
    }
  };

  const handleDeleteLog = async (id) => {
    setErr('');
    setMsg('');
    try {
      const { data } = await api.delete(`${basePath}/email-logs/${id}`);
      setMsg(data.message || 'Email log deleted.');
      loadLogs();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to delete email log.');
    }
  };

  const handleClearAllLogs = async () => {
    if (!window.confirm('Are you sure you want to delete all email logs?')) return;
    setErr('');
    setMsg('');
    try {
      const { data } = await api.delete(`${basePath}/email-logs`);
      setMsg(data.message || 'All email logs cleared.');
      loadLogs();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to clear email logs.');
    }
  };

  const handleExportCsv = () => {
    const header = ['Recipient', 'Sender', 'Subject', 'Category', 'Status', 'Attempts', 'Provider Response', 'Message ID', 'Error', 'Timestamp'];
    const rows = logs.map((l) => [
      l.recipientEmail,
      l.senderId?.name || 'System',
      `"${String(l.subject || '').replace(/"/g, '""')}"`,
      l.notificationId?.category || l.relatedEntityType || 'System',
      l.status,
      l.attempts || 1,
      `"${String(l.smtpResponse || '').replace(/"/g, '""')}"`,
      l.messageId || '',
      `"${String(l.errorMessage || '').replace(/"/g, '""')}"`,
      new Date(l.sentAt || l.createdAt).toISOString(),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `examportal-email-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleRecipientGroup = (group) => {
    setSendForm((prev) => {
      const exists = prev.recipientGroups.includes(group);
      return {
        ...prev,
        recipientGroups: exists
          ? prev.recipientGroups.filter((g) => g !== group)
          : [...prev.recipientGroups, group],
      };
    });
  };

  const handleAddCustomEmails = () => {
    setCustomEmailErr('');
    const parts = customEmailInput
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (parts.length === 0) {
      setCustomEmailErr('Please enter at least one email address.');
      return;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const invalid = parts.filter((p) => !emailRegex.test(p));
    if (invalid.length > 0) {
      setCustomEmailErr(`Invalid email format: ${invalid.join(', ')}`);
      return;
    }
    const existing = new Set(sendForm.customEmails);
    const duplicates = parts.filter((p) => existing.has(p));
    const uniqueNew = [...new Set(parts)].filter((p) => !existing.has(p));

    if (uniqueNew.length > 0) {
      setSendForm((prev) => ({
        ...prev,
        customEmails: [...prev.customEmails, ...uniqueNew],
      }));
    }
    if (duplicates.length > 0) {
      setCustomEmailErr(`Duplicate email(s) skipped: ${duplicates.join(', ')}`);
    }
    setCustomEmailInput('');
  };

  const handleRemoveCustomEmail = (emailToRemove) => {
    setSendForm((prev) => ({
      ...prev,
      customEmails: prev.customEmails.filter((e) => e !== emailToRemove),
    }));
  };

  const handlePreview = async () => {
    setErr('');
    try {
      const { data } = await api.post(`${basePath}/email/preview`, {
        template: 'adminDepartmentEmail',
        title: sendForm.title || 'Notification Preview',
        message: sendForm.message || 'Preview message body',
        templateData: {
          title: sendForm.title || 'Sample Notification',
          description: sendForm.message || 'Sample description',
          category: sendForm.category,
          priority: sendForm.priority,
          departmentName: user?.departmentName || 'Computer Science',
          publishedDate: new Date().toLocaleDateString(),
          ...(sendForm.htmlContent ? { customHtml: sendForm.htmlContent } : {}),
        },
      });
      setPreviewData(data.preview);
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to generate preview.');
    }
  };

  const handleSendSubmit = async (e) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    setCustomEmailErr('');

    if (sendForm.recipientGroups.length === 0 && sendForm.customEmails.length === 0) {
      setErr('Please select at least one recipient group or add a custom email address.');
      return;
    }
    if (sendForm.recipientGroups.includes('custom') && sendForm.customEmails.length === 0 && !customEmailInput.trim()) {
      setCustomEmailErr('Please add at least one custom email address.');
      return;
    }

    setSending(true);
    try {
      const endpoint = sendForm.isScheduled ? '/notifications/schedule' : '/notifications/send';
      let response;
      if (!sendForm.isScheduled && attachmentFiles.length > 0) {
        const fd = new FormData();
        fd.append('title', sendForm.title);
        fd.append('message', sendForm.message);
        fd.append('htmlContent', sendForm.htmlContent || '');
        fd.append('category', sendForm.category);
        fd.append('type', sendForm.type);
        fd.append('priority', sendForm.priority);
        fd.append('recipientGroups', JSON.stringify(sendForm.recipientGroups));
        fd.append('departmentIds', JSON.stringify(sendForm.departmentIds));
        fd.append('subjectIds', JSON.stringify(sendForm.subjectIds));
        fd.append('recipientIds', JSON.stringify(sendForm.recipientIds));
        fd.append('customEmails', JSON.stringify(sendForm.customEmails));
        fd.append('sendEmail', String(sendForm.sendEmail));
        attachmentFiles.forEach((file) => fd.append('attachments', file));
        response = await api.post(endpoint, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      } else {
        response = await api.post(endpoint, sendForm);
      }
      const { data } = response;
      setMsg(data.message);
      setSendOpen(false);
      setPreviewData(null);
      setCustomEmailInput('');
      setAttachmentFiles([]);
      setSendForm({
        title: '',
        message: '',
        category: 'Announcements',
        type: 'announcement',
        priority: 'normal',
        targetScope: isAdmin ? 'departments' : 'all_teachers',
        recipientGroups: [isAdmin ? 'department' : 'teacher'],
        departmentIds: [],
        subjectIds: [],
        recipientIds: [],
        customEmails: [],
        htmlContent: '',
        sendEmail: true,
        isScheduled: false,
        scheduledFor: '',
        recurrence: 'none',
      });
      loadLogs();
      loadSchedules();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to send notification.');
    } finally {
      setSending(false);
    }
  };

  const handleCancelSchedule = async (id) => {
    setErr('');
    setMsg('');
    try {
      const { data } = await api.patch(`/notifications/schedules/${id}/cancel`);
      setMsg(data.message);
      loadSchedules();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to cancel schedule.');
    }
  };

  const handleSaveTemplate = async (e) => {
    e.preventDefault();
    if (!editingTemplate) return;
    setSavingTemplate(true);
    setErr('');
    setMsg('');
    try {
      const { data } = await api.post('/admin/email-templates', {
        key: editingTemplate.key,
        name: editingTemplate.name,
        category: editingTemplate.category,
        subjectTemplate: editingTemplate.subjectTemplate,
        htmlTemplate: editingTemplate.htmlTemplate,
        isActive: editingTemplate.isActive !== false,
      });
      setMsg(data.message);
      setEditingTemplate(null);
      setTplPreview(null);
      loadTemplates();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to save template.');
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleToggleTemplateActive = async (tpl) => {
    setErr('');
    setMsg('');
    try {
      const { data } = await api.post('/admin/email-templates', {
        key: tpl.key,
        name: tpl.name,
        category: tpl.category,
        subjectTemplate: tpl.subjectTemplate,
        htmlTemplate: tpl.htmlTemplate,
        isActive: tpl.isActive === false,
      });
      setMsg(`Template "${tpl.name}" ${data.template.isActive ? 'enabled' : 'disabled'}.`);
      loadTemplates();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to update template status.');
    }
  };

  const handlePreviewTemplate = async (key) => {
    try {
      const { data } = await api.post('/admin/email/preview', { template: key });
      setTplPreview(data.preview);
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to preview template.');
    }
  };

  const handleRestoreTemplate = async (key) => {
    setErr('');
    setMsg('');
    try {
      const { data } = await api.post(`/admin/email-templates/${key}/restore`);
      setMsg(data.message);
      loadTemplates();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to restore default template.');
    }
  };

  const toggleId = (field, id) => {
    setSendForm((prev) => ({
      ...prev,
      [field]: prev[field].includes(id)
        ? prev[field].filter((item) => item !== id)
        : [...prev[field], id],
    }));
  };

  const filteredTemplates = templates.filter((t) => {
    const matchesSearch =
      !tplSearch ||
      t.name?.toLowerCase().includes(tplSearch.toLowerCase()) ||
      t.key?.toLowerCase().includes(tplSearch.toLowerCase()) ||
      t.subjectTemplate?.toLowerCase().includes(tplSearch.toLowerCase());
    const matchesCat = !tplCategoryFilter || t.category === tplCategoryFilter;
    return matchesSearch && matchesCat;
  });

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Examportal Email & Notification Management"
        subtitle="Monitor email provider delivery, test connectivity, resend failed emails, and manage Examportal templates"
        actions={
          <button
            onClick={() => setSendOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800"
          >
            <Megaphone className="w-4 h-4" /> Send / Schedule Notification
          </button>
        }
      />

      <AlertBanner type="error" message={err} onClose={() => setErr('')} />
      <AlertBanner type="success" message={msg} onClose={() => setMsg('')} />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Total Emails" value={summary.total} icon={Mail} accent="navy" />
        <StatCard title="Accepted by Provider" value={summary.sent} icon={CheckCircle2} accent="emerald" />
        <StatCard title="Failed" value={summary.failed} icon={AlertTriangle} accent="rose" />
        <StatCard title="Queued / Retrying / Dev" value={summary.pendingOrDev} icon={Clock} accent="amber" />
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setTab('logs')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold ${
            tab === 'logs' ? 'bg-blue-900 text-white' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Mail className="w-3.5 h-3.5" /> Delivery Logs
        </button>
        <button
          onClick={() => setTab('schedules')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold ${
            tab === 'schedules' ? 'bg-blue-900 text-white' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" /> Scheduled Reminders ({schedules.filter((s) => s.status === 'pending').length})
        </button>
        {isAdmin && (
          <button
            onClick={() => setTab('templates')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold ${
              tab === 'templates' ? 'bg-blue-900 text-white' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <FileText className="w-3.5 h-3.5" /> Email Templates
          </button>
        )}
      </div>

      {tab === 'logs' && (
        <>
          {/* Test Email Config & Filters */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="">All Statuses</option>
                  <option value="queued">Queued</option>
                  <option value="sending">Sending</option>
                  <option value="sent">Accepted by Provider</option>
                  <option value="retrying">Retrying</option>
                  <option value="failed">Failed</option>
                  <option value="logged_dev">Dev Logged</option>
                </select>
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search subject or message ID..."
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
                <input
                  type="text"
                  value={recipientFilter}
                  onChange={(e) => setRecipientFilter(e.target.value)}
                  placeholder="Filter recipient email..."
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs"
                  title="From date"
                />
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs"
                  title="To date"
                />
                <button
                  onClick={loadLogs}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Apply
                </button>
                <button
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </button>
                {logs.length > 0 && (
                  <button
                    onClick={handleClearAllLogs}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Clear All
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="email"
                  value={testEmail}
                  onChange={(e) => setTestEmail(e.target.value)}
                  placeholder="recipient@gmail.com"
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs w-52"
                />
                <button
                  onClick={handleTestEmail}
                  disabled={testing}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 text-white text-xs font-semibold hover:bg-slate-700 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" /> {testing ? 'Testing...' : 'Test Email Config'}
                </button>
              </div>
            </div>
          </div>

          {/* Email Logs Table */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Recipient</th>
                    <th className="px-4 py-3">Sender</th>
                    <th className="px-4 py-3">Subject</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Attempts</th>
                    <th className="px-4 py-3">Provider Response / Error</th>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.map((l) => (
                    <tr key={l._id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-medium text-slate-900">{l.recipientEmail}</td>
                      <td className="px-4 py-3 text-slate-600">{l.senderId?.name || 'System'}</td>
                      <td className="px-4 py-3 text-slate-700 max-w-xs truncate">{l.subject}</td>
                      <td className="px-4 py-3 text-slate-600">{l.notificationId?.category || l.relatedEntityType || 'System'}</td>
                      <td className="px-4 py-3"><StatusBadge status={l.status} /></td>
                      <td className="px-4 py-3">{l.attempts || 1}</td>
                      <td className="px-4 py-3 text-slate-500 max-w-[200px] truncate" title={l.errorMessage || l.smtpResponse || l.messageId}>
                        {l.errorMessage ? (
                          <span className="text-rose-600">{l.errorMessage}</span>
                        ) : (
                          l.smtpResponse || l.messageId || '-'
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                        {new Date(l.sentAt || l.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          onClick={() => setSelectedLog(l)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50"
                        >
                          <Eye className="w-3 h-3" /> Details
                        </button>
                        {l.status !== 'sent' && (
                          <button
                            onClick={() => handleRetry(l._id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 font-semibold hover:bg-blue-100"
                          >
                            <RefreshCw className="w-3 h-3" /> Retry
                          </button>
                        )}
                        <button
                          onClick={() => handleDeleteLog(l._id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 text-rose-700 font-semibold hover:bg-rose-100"
                          title="Delete email log"
                        >
                          <Trash2 className="w-3 h-3" /> Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                  {logs.length === 0 && (
                    <tr>
                      <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                        No email delivery records found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'schedules' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Title</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Target Scope</th>
                  <th className="px-4 py-3">Scheduled For</th>
                  <th className="px-4 py-3">Recurrence</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {schedules.map((s) => (
                  <tr key={s._id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-medium text-slate-900">{s.title}</td>
                    <td className="px-4 py-3 text-slate-600">{s.category}</td>
                    <td className="px-4 py-3 capitalize text-slate-600">{s.targetScope?.replace(/_/g, ' ')}</td>
                    <td className="px-4 py-3 text-slate-500">{new Date(s.scheduledFor).toLocaleString()}</td>
                    <td className="px-4 py-3 capitalize text-slate-600">{s.recurrence}</td>
                    <td className="px-4 py-3"><StatusBadge status={s.status} /></td>
                    <td className="px-4 py-3 text-right">
                      {s.status === 'pending' && (
                        <button
                          onClick={() => handleCancelSchedule(s._id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 font-semibold hover:bg-rose-100"
                        >
                          <XCircle className="w-3 h-3" /> Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {schedules.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                      No scheduled notifications found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'templates' && isAdmin && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={tplSearch}
              onChange={(e) => setTplSearch(e.target.value)}
              placeholder="Search templates by name, key, or subject..."
              className="px-3 py-2 rounded-lg border border-slate-300 text-xs flex-1 min-w-[200px]"
            />
            <select
              value={tplCategoryFilter}
              onChange={(e) => setTplCategoryFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
            >
              <option value="">All Categories</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {filteredTemplates.map((t) => (
              <div key={t.key} className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900">{t.name}</h3>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${t.isActive !== false ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                      {t.isActive !== false ? 'Active' : 'Disabled'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-500">
                    <span className="px-1.5 py-0.5 rounded bg-slate-100">{t.category || 'System'}</span>
                    {t.recipientRole && <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 capitalize">Role: {t.recipientRole}</span>}
                  </div>
                  <p className="text-xs text-slate-600 mt-2 line-clamp-2">{t.subjectTemplate}</p>
                  <div className="flex flex-wrap gap-1 mt-2">
                    {(t.variables || []).slice(0, 6).map((v) => (
                      <span key={v} className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-mono">
                        {`{{${v}}}`}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    onClick={() => {
                      setEditingTemplate({ ...t });
                      setTplPreview(null);
                    }}
                    className="flex-1 px-3 py-1.5 rounded-lg bg-blue-900 text-white text-xs font-semibold hover:bg-blue-800"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => handleToggleTemplateActive(t)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {t.isActive !== false ? 'Disable' : 'Enable'}
                  </button>
                  <button
                    onClick={() => handleRestoreTemplate(t.key)}
                    title="Restore Default"
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Email Log Details Modal */}
      <Modal open={!!selectedLog} onClose={() => setSelectedLog(null)} title="Email Delivery Details" maxWidth="max-w-xl">
        {selectedLog && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
              <p><strong>Recipient Name:</strong> {selectedLog.recipientName || '-'}</p>
              <p><strong>Recipient Role:</strong> <span className="capitalize">{selectedLog.recipientRole || '-'}</span></p>
              <p><strong>Recipient Email:</strong> {selectedLog.recipientEmail}</p>
              <p><strong>Sender:</strong> {selectedLog.senderId?.name || 'System'}</p>
              <p><strong>Status:</strong> {selectedLog.status}</p>
              <p><strong>Attempts:</strong> {selectedLog.attempts || 1}</p>
              <p className="col-span-2"><strong>Subject:</strong> {selectedLog.subject}</p>
              <p className="col-span-2"><strong>Message ID:</strong> {selectedLog.messageId || '-'}</p>
              <p className="col-span-2"><strong>Provider Response:</strong> {selectedLog.smtpResponse || '-'}</p>
              {selectedLog.errorMessage && (
                <p className="col-span-2 text-rose-600"><strong>Error ({selectedLog.errorCode}):</strong> {selectedLog.errorMessage}</p>
              )}
            </div>
            {Array.isArray(selectedLog.attemptHistory) && selectedLog.attemptHistory.length > 0 && (
              <div>
                <p className="font-semibold text-slate-700 mb-1">Attempt History</p>
                <div className="space-y-1 max-h-40 overflow-y-auto">
                  {selectedLog.attemptHistory.map((h, i) => (
                    <div key={i} className="p-2 rounded border border-slate-200 flex justify-between gap-2">
                      <span>Attempt #{h.attempt}: <strong>{h.status}</strong> {h.smtpResponse || h.errorMessage}</span>
                      <span className="text-slate-400">{new Date(h.timestamp).toLocaleTimeString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Targeted Send / Schedule Modal */}
      <Modal open={sendOpen} onClose={() => setSendOpen(false)} title="Compose & Send Email / Notification" maxWidth="max-w-2xl">
        <form onSubmit={handleSendSubmit} className="space-y-4">
          {/* Select Recipients */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Select Recipients</label>
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'admin', label: 'Admin' },
                { id: 'department', label: 'Department' },
                { id: 'teacher', label: 'Teachers' },
                { id: 'all', label: 'All Users' },
                ...(!isAdmin ? [{ id: 'subject_teachers', label: 'By Subject' }] : []),
                { id: 'specific_users', label: 'Specific User' },
                { id: 'custom', label: 'Custom Email Address' },
              ].map((opt) => {
                const active = sendForm.recipientGroups.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleRecipientGroup(opt.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-blue-900 text-white border-blue-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {sendForm.recipientGroups.includes('custom') && (
            <div className="p-3 rounded-xl border border-blue-200 bg-blue-50/50 space-y-2.5">
              <label className="block text-xs font-semibold text-blue-900">
                Enter Email Address (comma-separated supported)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={customEmailInput}
                  onChange={(e) => {
                    setCustomEmailInput(e.target.value);
                    if (customEmailErr) setCustomEmailErr('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCustomEmails();
                    }
                  }}
                  placeholder="example@gmail.com, teacher@gmail.com"
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                />
                <button
                  type="button"
                  onClick={handleAddCustomEmails}
                  className="px-3.5 py-2 rounded-lg bg-blue-900 text-white text-xs font-semibold hover:bg-blue-800 whitespace-nowrap"
                >
                  + Add Recipient
                </button>
              </div>
              {customEmailErr && <p className="text-xs text-rose-600 font-medium">{customEmailErr}</p>}
              {sendForm.customEmails.length > 0 && (
                <div>
                  <p className="text-[11px] font-semibold text-slate-600 mb-1">
                    Selected Custom Recipients ({sendForm.customEmails.length}):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {sendForm.customEmails.map((em) => (
                      <span
                        key={em}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-blue-200 text-xs font-medium text-blue-900"
                      >
                        {em}
                        <button
                          type="button"
                          onClick={() => handleRemoveCustomEmail(em)}
                          className="text-slate-400 hover:text-rose-600 font-bold"
                          title="Remove recipient"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
              <select
                value={sendForm.category}
                onChange={(e) => setSendForm({ ...sendForm, category: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Priority</label>
              <select
                value={sendForm.priority}
                onChange={(e) => setSendForm({ ...sendForm, priority: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>

          {isAdmin && sendForm.recipientGroups.includes('department') && departments.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Filter Departments (leave empty for all active departments)
              </label>
              <div className="flex flex-wrap gap-2 max-h-28 overflow-y-auto p-2 rounded-lg border border-slate-200 bg-slate-50">
                {departments.map((d) => (
                  <label key={d._id} className="inline-flex items-center gap-1.5 text-xs bg-white px-2.5 py-1 rounded-md border border-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sendForm.departmentIds.includes(d._id)}
                      onChange={() => toggleId('departmentIds', d._id)}
                    />
                    {d.name} ({d.code})
                  </label>
                ))}
              </div>
            </div>
          )}

          {!isAdmin && sendForm.recipientGroups.includes('subject_teachers') && subjects.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Select Subjects</label>
              <div className="flex flex-wrap gap-2 max-h-28 overflow-y-auto p-2 rounded-lg border border-slate-200 bg-slate-50">
                {subjects.map((s) => (
                  <label key={s._id} className="inline-flex items-center gap-1.5 text-xs bg-white px-2.5 py-1 rounded-md border border-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sendForm.subjectIds.includes(s._id)}
                      onChange={() => toggleId('subjectIds', s._id)}
                    />
                    {s.code} - {s.name}
                  </label>
                ))}
              </div>
            </div>
          )}

          {sendForm.recipientGroups.includes('specific_users') && (
            <div className="p-3 rounded-xl border border-blue-200 bg-blue-50/40 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-blue-900">
                  Search & Select Specific Users ({sendForm.recipientIds.length} selected)
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={selectAllSearchResults}
                    disabled={eligibleUsers.length === 0}
                    className="px-2.5 py-1 rounded-lg bg-blue-900 text-white text-[11px] font-semibold hover:bg-blue-800 disabled:opacity-50"
                  >
                    Select All Search Results
                  </button>
                  {sendForm.recipientIds.length > 0 && (
                    <button
                      type="button"
                      onClick={clearSpecificUsers}
                      className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 text-[11px] font-semibold hover:bg-slate-50"
                    >
                      Clear ({sendForm.recipientIds.length})
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      loadEligibleUsers();
                    }
                  }}
                  placeholder="Name, email, ID, subject..."
                  className="sm:col-span-2 px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                />
                <select
                  value={userRoleFilter}
                  onChange={(e) => setUserRoleFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="">All Roles</option>
                  {isAdmin && <option value="admin">Admin</option>}
                  <option value="department">Department</option>
                  <option value="teacher">Teacher</option>
                </select>
                {isAdmin ? (
                  <select
                    value={userDeptFilter}
                    onChange={(e) => setUserDeptFilter(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    <option value="">All Departments</option>
                    {departments.map((d) => (
                      <option key={d._id} value={d._id}>{d.name}</option>
                    ))}
                  </select>
                ) : (
                  <select
                    value={userSubjectFilter}
                    onChange={(e) => setUserSubjectFilter(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    <option value="">All Subjects</option>
                    {subjects.map((s) => (
                      <option key={s._id} value={s._id}>{s.code} - {s.name}</option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={loadEligibleUsers}
                  className="px-3 py-1 rounded-lg bg-slate-800 text-white text-[11px] font-semibold hover:bg-slate-700"
                >
                  {loadingUsers ? 'Searching...' : 'Search Users'}
                </button>
              </div>

              <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
                {eligibleUsers.map((u) => {
                  const checked = sendForm.recipientIds.includes(u._id);
                  return (
                    <label
                      key={u._id}
                      className={`flex items-start gap-2.5 p-2.5 text-xs cursor-pointer hover:bg-slate-50 ${checked ? 'bg-blue-50/60' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSpecificUser(u)}
                        className="mt-0.5"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-900">{u.name}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 capitalize font-semibold">{u.role}</span>
                          {u.userId && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono">
                              ID: {u.userId}
                            </span>
                          )}
                        </div>
                        <p className="text-slate-600 truncate">{u.email}</p>
                        <div className="flex flex-wrap gap-2 text-[11px] text-slate-500 mt-0.5">
                          {u.departmentName && <span>Dept: {u.departmentName}</span>}
                          {u.subjects?.length > 0 && (
                            <span>Subjects: {u.subjects.map((s) => s.code || s.name).join(', ')}</span>
                          )}
                        </div>
                      </div>
                    </label>
                  );
                })}
                {!loadingUsers && eligibleUsers.length === 0 && (
                  <p className="p-4 text-center text-xs text-slate-400">No matching active users found.</p>
                )}
              </div>

              {sendForm.recipientIds.length > 0 && (
                <div>
                  <p className="text-[11px] font-semibold text-slate-600 mb-1">
                    Selected Specific Users ({sendForm.recipientIds.length}):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {sendForm.recipientIds.map((uid) => {
                      const u = selectedUserCache[uid] || eligibleUsers.find((x) => x._id === uid);
                      return (
                        <span
                          key={uid}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-blue-200 text-xs font-medium text-blue-900"
                        >
                          {u ? `${u.name} (${u.email})` : uid}
                          <button
                            type="button"
                            onClick={() => setSendForm((prev) => ({ ...prev, recipientIds: prev.recipientIds.filter((id) => id !== uid) }))}
                            className="text-slate-400 hover:text-rose-600 font-bold"
                            title="Remove user"
                          >
                            ×
                          </button>
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Email Subject</label>
            <input
              type="text"
              required
              value={sendForm.title}
              onChange={(e) => setSendForm({ ...sendForm, title: e.target.value })}
              placeholder="End-Semester Exam Paper Submission Deadline"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-slate-700">Email Message</label>
              <button
                type="button"
                onClick={() => setShowHtmlEditor((v) => !v)}
                className="text-[11px] font-semibold text-blue-700 hover:underline"
              >
                {showHtmlEditor ? 'Hide Rich HTML Editor' : '+ Add Rich HTML Content'}
              </button>
            </div>
            <textarea
              required
              rows={4}
              value={sendForm.message}
              onChange={(e) => setSendForm({ ...sendForm, message: e.target.value })}
              placeholder="Please submit all Set A, B, and C papers before Friday 5 PM."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          {showHtmlEditor && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Rich HTML Email Body (optional — sanitized on server)
              </label>
              <textarea
                rows={4}
                value={sendForm.htmlContent}
                onChange={(e) => setSendForm({ ...sendForm, htmlContent: e.target.value })}
                placeholder="<p>Dear Faculty, please review the <strong>updated schedule</strong>.</p>"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
              />
            </div>
          )}

          {!sendForm.isScheduled && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Attachments (optional — PDF, Word, Excel, CSV, TXT, max 5MB, up to 3 files)
              </label>
              <input
                type="file"
                multiple
                accept=".pdf,.doc,.docx,.xlsx,.csv,.txt"
                onChange={(e) => setAttachmentFiles(Array.from(e.target.files || []).slice(0, 3))}
                className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-800 hover:file:bg-blue-100"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-4 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
            <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={sendForm.sendEmail}
                onChange={(e) => setSendForm({ ...sendForm, sendEmail: e.target.checked })}
              />
              Send Email Notification
            </label>
            <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={sendForm.isScheduled}
                onChange={(e) => setSendForm({ ...sendForm, isScheduled: e.target.checked })}
              />
              Schedule for Later
            </label>
          </div>

          {sendForm.isScheduled && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Scheduled Date & Time</label>
                <input
                  type="datetime-local"
                  required
                  value={sendForm.scheduledFor}
                  onChange={(e) => setSendForm({ ...sendForm, scheduledFor: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Recurrence</label>
                <select
                  value={sendForm.recurrence}
                  onChange={(e) => setSendForm({ ...sendForm, recurrence: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="none">One-Time</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>
            </div>
          )}

          {previewData && (
            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-1">
              <p className="text-xs font-semibold text-slate-700">Preview Subject: {previewData.subject}</p>
              <div
                className="p-3 rounded bg-white border border-slate-200 text-xs max-h-48 overflow-y-auto"
                dangerouslySetInnerHTML={{ __html: previewData.html }}
              />
            </div>
          )}

          <div className="flex justify-between gap-2 pt-2">
            <button
              type="button"
              onClick={handlePreview}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Eye className="w-3.5 h-3.5" /> Preview Email
            </button>
            <div className="flex gap-2">
              <button type="button" onClick={() => setSendOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">
                Cancel
              </button>
              <button
                type="submit"
                disabled={sending}
                className="px-4 py-2 rounded-lg bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800 disabled:opacity-50"
              >
                {sending ? 'Processing...' : sendForm.isScheduled ? 'Schedule Notification' : 'Send Notification'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Edit Email Template Modal (Admin) */}
      <Modal
        open={!!editingTemplate}
        onClose={() => setEditingTemplate(null)}
        title={`Edit Template: ${editingTemplate?.name || ''}`}
        maxWidth="max-w-2xl"
      >
        {editingTemplate && (
          <form onSubmit={handleSaveTemplate} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Subject Template</label>
              <input
                type="text"
                required
                value={editingTemplate.subjectTemplate}
                onChange={(e) => setEditingTemplate({ ...editingTemplate, subjectTemplate: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">HTML Body Template</label>
              <textarea
                rows={10}
                required
                value={editingTemplate.htmlTemplate || ''}
                onChange={(e) => setEditingTemplate({ ...editingTemplate, htmlTemplate: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {(editingTemplate.variables || []).map((v) => (
                <span key={v} className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-mono">
                  {`{{${v}}}`}
                </span>
              ))}
            </div>
            {tplPreview && (
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-1">
                <p className="text-xs font-semibold text-slate-700">Preview Subject: {tplPreview.subject}</p>
                <div
                  className="p-3 rounded bg-white border border-slate-200 text-xs max-h-48 overflow-y-auto"
                  dangerouslySetInnerHTML={{ __html: tplPreview.html }}
                />
              </div>
            )}
            <div className="flex justify-between gap-2">
              <button
                type="button"
                onClick={() => handlePreviewTemplate(editingTemplate.key)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Eye className="w-3.5 h-3.5" /> Preview
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingTemplate(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTemplate}
                  className="px-4 py-2 rounded-lg bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800 disabled:opacity-50"
                >
                  {savingTemplate ? 'Saving...' : 'Save Template'}
                </button>
              </div>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
