import { useState, useEffect } from 'react';
import { Plus, Download, Users, Edit3, Trash2, X } from 'lucide-react';
import api, { buildApiUrl } from '../../services/api';
import { useSystemConfig } from '../../hooks/useSystemConfig';
import { PageHeader, StatusBadge, Modal, LoadingSpinner, AlertBanner } from '../../components/UI';

const DEFAULT_FORM = {
  name: '',
  version: '1.0',
  subjectId: '',
  permittedQuestionTypes: [],
  allowedMarks: '1,2,5,10',
  instructions: 'Fill all required columns without altering header names.',
  status: 'active',
};

export default function TemplatesPage() {
  const { config } = useSystemConfig();
  const allQuestionTypes = config.questionTypes || [];
  const [templates, setTemplates] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [assignModal, setAssignModal] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [selectedTeachers, setSelectedTeachers] = useState([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const [form, setForm] = useState(DEFAULT_FORM);
  const [customQuestionType, setCustomQuestionType] = useState('');

  const load = async () => {
    try {
      const [tplRes, subRes, tRes] = await Promise.all([
        api.get('/templates'),
        api.get('/department/subjects'),
        api.get('/department/teachers'),
      ]);
      setTemplates(tplRes.data.templates || []);
      setSubjects((subRes.data.subjects || []).filter((s) => s.status === 'active'));
      setTeachers((tRes.data.teachers || []).filter((t) => t.approvalStatus === 'approved'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (allQuestionTypes.length > 0 && form.permittedQuestionTypes.length === 0 && !editingId) {
      setForm((f) => ({ ...f, permittedQuestionTypes: [...allQuestionTypes] }));
    }
  }, [allQuestionTypes, editingId]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm({ ...DEFAULT_FORM, permittedQuestionTypes: [...allQuestionTypes] });
    setCustomQuestionType('');
    setErr('');
    setModalOpen(true);
  };

  const openEditModal = (t) => {
    setEditingId(t._id);
    setForm({
      name: t.name || '',
      version: t.version || '1.0',
      subjectId: t.subjectId?._id || t.subjectId || '',
      permittedQuestionTypes: t.permittedQuestionTypes?.length ? t.permittedQuestionTypes : [...allQuestionTypes],
      allowedMarks: (t.allowedMarks || [1, 2, 5, 10]).join(', '),
      instructions: t.instructions || '',
      status: t.status || 'active',
    });
    setCustomQuestionType('');
    setErr('');
    setModalOpen(true);
  };

  const addCustomQuestionType = () => {
    const val = customQuestionType.trim();
    if (!val) return;
    setForm((f) => {
      const exists = f.permittedQuestionTypes.some((t) => t.toLowerCase() === val.toLowerCase());
      if (exists) return f;
      return { ...f, permittedQuestionTypes: [...f.permittedQuestionTypes, val] };
    });
    setCustomQuestionType('');
  };

  const toggleQuestionType = (type) => {
    setForm((f) => {
      const exists = f.permittedQuestionTypes.includes(type);
      const next = exists
        ? f.permittedQuestionTypes.filter((x) => x !== type)
        : [...f.permittedQuestionTypes, type];
      return { ...f, permittedQuestionTypes: next };
    });
  };

  const handleSaveTemplate = async (e) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      const marksArr = form.allowedMarks
        .split(',')
        .map((m) => Number(m.trim()))
        .filter((n) => !Number.isNaN(n) && n > 0);

      if (marksArr.length === 0) {
        setErr('Enter at least one valid positive mark value.');
        return;
      }
      if (form.permittedQuestionTypes.length === 0) {
        setErr('Select at least one permitted question type.');
        return;
      }

      const payload = {
        ...form,
        subjectId: form.subjectId || null,
        allowedMarks: marksArr,
      };

      if (editingId) {
        const { data } = await api.put(`/templates/${editingId}`, payload);
        setMsg(data.message || 'Question bank template updated.');
      } else {
        await api.post('/templates', payload);
        setMsg('Question bank template created.');
      }
      setModalOpen(false);
      setEditingId(null);
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to save template.');
    }
  };

  const handleAssign = async (e) => {
    e.preventDefault();
    await api.post(`/templates/${assignModal._id}/assign`, { teacherIds: selectedTeachers });
    setMsg('Template assigned to selected teachers.');
    setAssignModal(null);
    load();
  };

  const downloadFile = (id, format) => {
    const token = sessionStorage.getItem('aepgs_token');
    window.open(buildApiUrl(`/templates/${id}/download?format=${format}&token=${token}`), '_blank');
  };

  const handleDeleteTemplate = async () => {
    if (!deleteTarget) return;
    setErr('');
    setMsg('');
    setDeleting(true);
    try {
      const { data } = await api.delete(`/templates/${deleteTarget._id}`);
      setMsg(data.message || 'Question bank template deleted.');
      setDeleteTarget(null);
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to delete template.');
    } finally {
      setDeleting(false);
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div>
      <PageHeader
        title="Question Bank Templates"
        subtitle="Create, edit, delete, and distribute standardized Excel/CSV templates to teachers"
        actions={
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800"
          >
            <Plus className="w-4 h-4" /> Create Template
          </button>
        }
      />

      <AlertBanner type="error" message={err} onClose={() => setErr('')} />
      <AlertBanner type="success" message={msg} onClose={() => setMsg('')} />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {templates.map((t) => (
          <div key={t._id} className="bg-white rounded-xl border border-slate-200 p-5">
            <div className="flex items-start justify-between mb-2">
              <div>
                <h3 className="font-bold text-slate-900">{t.name}</h3>
                <p className="text-xs text-slate-500">
                  v{t.version} • {t.subjectId ? `${t.subjectId.code} - ${t.subjectId.name}` : 'All Subjects'}
                </p>
              </div>
              <StatusBadge status={t.status} />
            </div>

            <div className="text-xs text-slate-600 space-y-1 my-3">
              <p>Allowed Marks: <strong>{(t.allowedMarks || []).join(', ')}</strong></p>
              <p>Types: <strong>{(t.permittedQuestionTypes || []).join(', ')}</strong></p>
              <p>Assigned Teachers: <strong>{t.assignedTeachers?.length || 0}</strong> • Downloads: <strong>{t.downloadCount || 0}</strong></p>
            </div>

            <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-100">
              <button
                onClick={() => openEditModal(t)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50/60 text-xs font-semibold text-blue-800 hover:bg-blue-100"
              >
                <Edit3 className="w-3.5 h-3.5" /> Edit
              </button>
              <button
                onClick={() => downloadFile(t._id, 'xlsx')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5" /> Excel (.xlsx)
              </button>
              <button
                onClick={() => downloadFile(t._id, 'csv')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5" /> CSV (.csv)
              </button>
              <button
                onClick={() => {
                  setAssignModal(t);
                  setSelectedTeachers((t.assignedTeachers || []).map((x) => x._id || x));
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 text-slate-800 text-xs font-semibold hover:bg-slate-200"
              >
                <Users className="w-3.5 h-3.5" /> Assign Teachers
              </button>
              <button
                onClick={() => setDeleteTarget(t)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            </div>
          </div>
        ))}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Question Bank Template' : 'Create Question Bank Template'}
      >
        <form onSubmit={handleSaveTemplate} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Template Name</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Standard BCS Question Template"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Version</label>
              <input
                type="text"
                value={form.version}
                onChange={(e) => setForm({ ...form, version: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Subject (Optional)</label>
              <select
                value={form.subjectId}
                onChange={(e) => setForm({ ...form, subjectId: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="">All Department Subjects</option>
                {subjects.map((s) => (
                  <option key={s._id} value={s._id}>{s.code} - {s.name}</option>
                ))}
              </select>
            </div>
            {editingId && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="active">Active</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Permitted Question Types</label>
            <div className="flex flex-wrap gap-2 mb-2.5">
              {allQuestionTypes.map((qt) => (
                <label key={qt} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.permittedQuestionTypes.includes(qt)}
                    onChange={() => toggleQuestionType(qt)}
                  />
                  {qt}
                </label>
              ))}
              {form.permittedQuestionTypes
                .filter((qt) => !allQuestionTypes.includes(qt))
                .map((qt) => (
                  <span
                    key={qt}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50 text-blue-800 text-xs font-medium"
                  >
                    {qt}
                    <button
                      type="button"
                      onClick={() => toggleQuestionType(qt)}
                      className="text-blue-600 hover:text-rose-600"
                      title="Remove custom type"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={customQuestionType}
                onChange={(e) => setCustomQuestionType(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCustomQuestionType();
                  }
                }}
                placeholder="Add custom question type (e.g., Case Study, Descriptive)"
                className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
              />
              <button
                type="button"
                onClick={addCustomQuestionType}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-semibold hover:bg-slate-700"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Allowed Marks (comma-separated)</label>
            <input
              type="text"
              value={form.allowedMarks}
              onChange={(e) => setForm({ ...form, allowedMarks: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Instructions</label>
            <textarea
              rows={2}
              value={form.instructions}
              onChange={(e) => setForm({ ...form, instructions: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800">
              {editingId ? 'Save Changes' : 'Create Template'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={!!assignModal} onClose={() => setAssignModal(null)} title={`Assign Template: ${assignModal?.name}`}>
        <form onSubmit={handleAssign} className="space-y-4">
          <div className="space-y-2 max-h-60 overflow-y-auto border border-slate-200 rounded-lg p-3">
            {teachers.map((t) => (
              <label key={t._id} className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedTeachers.includes(t._id)}
                  onChange={() =>
                    setSelectedTeachers((prev) =>
                      prev.includes(t._id) ? prev.filter((x) => x !== t._id) : [...prev, t._id]
                    )
                  }
                />
                {t.name} ({t.email})
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAssignModal(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">
              Cancel
            </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-900 text-white text-sm font-semibold">
              Save Assignments
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!deleteTarget}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="Delete Question Bank Template"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-700">
            Are you sure you want to permanently delete template{' '}
            <strong>{deleteTarget?.name}</strong> (v{deleteTarget?.version})? Teachers will no longer be able to download this template.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleDeleteTemplate}
              className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 disabled:opacity-50"
            >
              {deleting ? 'Deleting...' : 'Delete Template'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
