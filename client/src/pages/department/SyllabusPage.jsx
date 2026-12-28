import { useState, useEffect, useCallback } from 'react';
import {
  Plus,
  Archive,
  Edit3,
  Trash2,
  ArrowUp,
  ArrowDown,
  GitCompare,
  CheckCircle2,
  Clock,
  BookOpen,
  Sparkles,
} from 'lucide-react';
import api from '../../services/api';
import { useSystemConfig } from '../../hooks/useSystemConfig';
import { PageHeader, StatusBadge, Modal, LoadingSpinner, EmptyState, AlertBanner } from '../../components/UI';
import SyllabusAiImportModal from '../../components/SyllabusAiImportModal';
import SyllabusWeightageMarksPanel from '../../components/SyllabusWeightageMarksPanel';

const createEmptyModule = (num = 1) => ({
  unitNumber: num,
  title: '',
  description: '',
  hours: 8,
  marksWeightage: 15,
  topics: [{ topicNumber: `${num}.1`, title: '', subtopicsText: '' }],
});

const createInitialForm = (subjects = [], config = {}) => {
  const first = subjects[0];
  return {
    subjectId: first?._id || '',
    courseProgram: first?.courseProgram || config.defaultCourseProgram || '',
    semester: first?.semester || config.defaultSemester || '',
    version: '1.0',
    title: '',
    academicYear: config.academicYear || '',
    effectiveDate: '',
    status: 'active',
    units: [createEmptyModule(1)],
  };
};

export default function SyllabusPage() {
  const { config } = useSystemConfig();
  const [syllabi, setSyllabi] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [loading, setLoading] = useState(true);

  const [filterSubject, setFilterSubject] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingSyllabus, setEditingSyllabus] = useState(null);
  const [form, setForm] = useState(() => createInitialForm());
  const [saving, setSaving] = useState(false);

  const [compareOpen, setCompareOpen] = useState(false);
  const [compareSubjectId, setCompareSubjectId] = useState('');
  const [baseId, setBaseId] = useState('');
  const [targetId, setTargetId] = useState('');
  const [compareResult, setCompareResult] = useState(null);
  const [comparing, setComparing] = useState(false);

  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [modalErr, setModalErr] = useState('');
  const [aiImportOpen, setAiImportOpen] = useState(false);
  const [importDrafts, setImportDrafts] = useState([]);
  const [activeDraft, setActiveDraft] = useState(null);
  const [activeTab, setActiveTab] = useState('versions');
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const load = useCallback(async () => {
    try {
      const [sylRes, subRes, draftRes] = await Promise.all([
        api.get('/syllabi', {
          params: {
            ...(filterSubject ? { subjectId: filterSubject } : {}),
            ...(filterStatus ? { status: filterStatus } : {}),
          },
        }),
        api.get('/department/subjects'),
        api.get('/syllabi/ai-import/drafts', { params: { status: 'Draft' } }).catch(() => ({ data: { drafts: [] } })),
      ]);
      setSyllabi(sylRes.data.syllabi || []);
      setSelectedIds([]);
      const activeSubs = (subRes.data.subjects || []).filter((s) => s.status === 'active');
      setSubjects(activeSubs);
      setImportDrafts((draftRes.data.drafts || []).filter((d) => (d.subjects || []).length > 0));
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to load syllabi.');
    } finally {
      setLoading(false);
    }
  }, [filterSubject, filterStatus]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreateModal = () => {
    setEditingSyllabus(null);
    setModalErr('');
    setForm(createInitialForm(subjects, config));
    setModalOpen(true);
  };

  const openEditOrNewVersionModal = (s) => {
    setEditingSyllabus(s);
    setModalErr('');
    const isPublishedOrArchived = ['active', 'approved', 'archived'].includes(s.status);
    const verParts = String(s.version || '1.0').split('.');
    const suggestedVer = isPublishedOrArchived
      ? `${Number(verParts[0]) || 1}.${(Number(verParts[1]) || 0) + 1}`
      : s.version;

    setForm({
      subjectId: s.subjectId?._id || s.subjectId || '',
      courseProgram: s.courseProgram || s.subjectId?.courseProgram || 'BCS',
      semester: s.semester || s.subjectId?.semester || '',
      version: suggestedVer,
      newVersion: suggestedVer,
      title: isPublishedOrArchived ? `${s.subjectId?.name || ''} Syllabus v${suggestedVer}` : s.title,
      academicYear: s.academicYear || '2025-26',
      effectiveDate: s.effectiveDate ? String(s.effectiveDate).slice(0, 10) : '',
      status: isPublishedOrArchived ? 'active' : s.status,
      units: (s.units || []).map((u, idx) => ({
        unitNumber: idx + 1,
        title: u.title || '',
        description: u.description || '',
        hours: u.hours || 0,
        marksWeightage: u.marksWeightage || 0,
        topics: (u.topics || []).length
          ? u.topics.map((t, tIdx) => ({
            topicNumber: t.topicNumber || `${idx + 1}.${tIdx + 1}`,
            title: t.title || '',
            subtopicsText: Array.isArray(t.subtopics) ? t.subtopics.join(', ') : '',
          }))
          : [{ topicNumber: `${idx + 1}.1`, title: '', subtopicsText: '' }],
      })),
    });
    setModalOpen(true);
  };

  const renumberModules = (mods) =>
    mods.map((m, idx) => ({
      ...m,
      unitNumber: idx + 1,
      topics: (m.topics || []).map((t, tIdx) => ({
        ...t,
        topicNumber: `${idx + 1}.${tIdx + 1}`,
      })),
    }));

  const addModule = () => {
    setForm((f) => ({
      ...f,
      units: [...f.units, createEmptyModule(f.units.length + 1)],
    }));
  };

  const removeModule = (idx) => {
    setForm((f) => ({
      ...f,
      units: renumberModules(f.units.filter((_, i) => i !== idx)),
    }));
  };

  const moveModule = (idx, dir) => {
    const targetIdx = idx + dir;
    setForm((f) => {
      if (targetIdx < 0 || targetIdx >= f.units.length) return f;
      const copy = [...f.units];
      [copy[idx], copy[targetIdx]] = [copy[targetIdx], copy[idx]];
      return { ...f, units: renumberModules(copy) };
    });
  };

  const addTopicToModule = (mIdx) => {
    setForm((f) => {
      const next = [...f.units];
      const mod = next[mIdx];
      next[mIdx] = {
        ...mod,
        topics: [
          ...mod.topics,
          { topicNumber: `${mod.unitNumber}.${mod.topics.length + 1}`, title: '', subtopicsText: '' },
        ],
      };
      return { ...f, units: next };
    });
  };

  const removeTopicFromModule = (mIdx, tIdx) => {
    setForm((f) => {
      const next = [...f.units];
      const mod = next[mIdx];
      next[mIdx] = {
        ...mod,
        topics: mod.topics
          .filter((_, i) => i !== tIdx)
          .map((t, i) => ({ ...t, topicNumber: `${mod.unitNumber}.${i + 1}` })),
      };
      return { ...f, units: next };
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setModalErr('');
    setErr('');

    if (!form.subjectId || !form.version.trim()) {
      setModalErr('Subject and Version Number are required.');
      return;
    }
    if (form.units.length === 0) {
      setModalErr('Add at least one module to the syllabus.');
      return;
    }
    for (let i = 0; i < form.units.length; i++) {
      if (!form.units[i].title.trim()) {
        setModalErr(`Module ${i + 1} requires a Module Title.`);
        return;
      }
    }

    const payload = {
      ...form,
      units: form.units.map((u, idx) => ({
        unitNumber: idx + 1,
        title: u.title.trim(),
        description: u.description.trim(),
        hours: Number(u.hours) || 0,
        marksWeightage: Number(u.marksWeightage) || 0,
        topics: (u.topics || [])
          .filter((t) => t.title.trim())
          .map((t, tIdx) => ({
            topicNumber: `${idx + 1}.${tIdx + 1}`,
            title: t.title.trim(),
            subtopics: String(t.subtopicsText || '')
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
          })),
      })),
    };

    setSaving(true);
    try {
      if (editingSyllabus) {
        const { data } = await api.put(`/syllabi/${editingSyllabus._id}`, payload);
        setMsg(data.message || 'Syllabus updated.');
      } else {
        const { data } = await api.post('/syllabi', payload);
        setMsg(data.message || 'Syllabus version created.');
      }
      setModalOpen(false);
      load();
    } catch (error) {
      setModalErr(error.response?.data?.message || 'Failed to save syllabus.');
    } finally {
      setSaving(false);
    }
  };

  const publishSyllabus = async (id) => {
    setErr('');
    try {
      const { data } = await api.patch(`/syllabi/${id}/publish`);
      setMsg(data.message);
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to publish syllabus.');
    }
  };

  const archiveSyllabus = async (id) => {
    setErr('');
    try {
      const { data } = await api.patch(`/syllabi/${id}/archive`);
      setMsg(data.message);
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to archive syllabus.');
    }
  };

  const openCompareModal = () => {
    setCompareResult(null);
    const subId = filterSubject || subjects[0]?._id || '';
    setCompareSubjectId(subId);
    const subSyllabi = syllabi.filter((s) => (s.subjectId?._id || s.subjectId) === subId);
    setBaseId(subSyllabi[1]?._id || subSyllabi[0]?._id || '');
    setTargetId(subSyllabi[0]?._id || '');
    setCompareOpen(true);
  };

  const runComparison = async () => {
    if (!baseId || !targetId) return;
    setComparing(true);
    setErr('');
    try {
      const { data } = await api.get('/syllabi/compare', { params: { baseId, targetId } });
      setCompareResult(data);
    } catch (error) {
      setErr(error.response?.data?.message || 'Comparison failed.');
    } finally {
      setComparing(false);
    }
  };

  const deleteSyllabus = async (s) => {
    const ok = window.confirm(
      `Permanently delete syllabus v${s.version} (${s.subjectId?.name || s.title})?\n\nNote: Syllabi referenced by paper patterns or generated papers cannot be deleted and should be archived instead.`
    );
    if (!ok) return;
    setErr('');
    setMsg('');
    try {
      const { data } = await api.delete(`/syllabi/${s._id}`);
      setMsg(data.message);
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to delete syllabus.');
    }
  };

  const clearAllDraftSyllabi = async () => {
    const draftCount = syllabi.filter((s) => s.status === 'draft').length;
    const ok = window.confirm(
      `Clear all ${draftCount} draft syllabus version(s)? Unreferenced drafts will be permanently deleted.`
    );
    if (!ok) return;
    setErr('');
    setMsg('');
    try {
      const { data } = await api.delete('/syllabi/clear-drafts');
      setMsg(data.message);
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to clear draft syllabi.');
    }
  };

  const clearAiImportDraft = async () => {
    const latest = importDrafts[0];
    if (!latest) return;
    const ok = window.confirm(
      `Delete AI import draft "${latest.originalFileName}"? Subjects already added to Subject Management will NOT be affected.`
    );
    if (!ok) return;
    setErr('');
    setMsg('');
    try {
      await api.delete(`/syllabi/ai-import/drafts/${latest._id}`);
      setMsg('AI import draft cleared.');
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to clear AI import draft.');
    }
  };

  const compareVersions = syllabi.filter((s) => (s.subjectId?._id || s.subjectId) === compareSubjectId);

  const allSelected = syllabi.length > 0 && selectedIds.length === syllabi.length;
  const toggleSelectAll = () => {
    setSelectedIds(allSelected ? [] : syllabi.map((s) => s._id));
  };
  const toggleSelectOne = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleBulkDeleteSyllabi = async () => {
    if (selectedIds.length === 0) return;
    setErr('');
    setMsg('');
    setBulkDeleting(true);
    try {
      const { data } = await api.post('/syllabi/bulk-delete', { syllabusIds: selectedIds });
      setMsg(data.message || 'Selected syllabi deleted.');
      setBulkDeleteOpen(false);
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to delete selected syllabi.');
    } finally {
      setBulkDeleting(false);
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div>
      <PageHeader
        title="Syllabus Version Management"
        subtitle="Create versioned, module-wise syllabi, publish active versions to teachers, and compare version history"
        actions={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveDraft(null);
                setAiImportOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-700 text-white text-sm font-semibold hover:bg-indigo-800"
            >
              <Sparkles className="w-4 h-4" /> AI Import from PDF
            </button>
            {importDrafts.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={async () => {
                    const latest = importDrafts[0];
                    const { data } = await api.get(`/syllabi/ai-import/drafts/${latest._id}`);
                    setActiveDraft(data.draft);
                    setAiImportOpen(true);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-sm font-semibold hover:bg-amber-100"
                >
                  Resume Draft ({(importDrafts[0].subjects || []).filter((s) => s.importStatus !== 'imported' && s.importStatus !== 'updated').length})
                </button>
                <button
                  type="button"
                  onClick={clearAiImportDraft}
                  title="Clear AI Import Draft"
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-sm font-semibold hover:bg-rose-100"
                >
                  <Trash2 className="w-4 h-4" /> Clear Draft
                </button>
              </>
            )}
            <button
              type="button"
              onClick={openCompareModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50"
            >
              <GitCompare className="w-4 h-4" /> Compare Versions
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800"
            >
              <Plus className="w-4 h-4" /> Create Syllabus Version
            </button>
          </div>
        }
      />

      <AlertBanner type="error" message={err} onClose={() => setErr('')} />
      <AlertBanner type="success" message={msg} onClose={() => setMsg('')} />

      {/* Section Tabs inside Existing Syllabus Manager */}
      <div className="flex flex-wrap gap-2 mb-5 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('versions')}
          className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
            activeTab === 'versions'
              ? 'bg-blue-900 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          Syllabus Versions
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('weightage_marks')}
          className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
            activeTab === 'weightage_marks'
              ? 'bg-blue-900 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          Syllabus Weightage &amp; Examination Marks
        </button>
      </div>

      {activeTab === 'weightage_marks' ? (
        <SyllabusWeightageMarksPanel />
      ) : (
        <>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 mb-5 bg-white p-4 rounded-xl border border-slate-200">
        <select
          value={filterSubject}
          onChange={(e) => setFilterSubject(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
        >
          <option value="">All Subjects</option>
          {subjects.map((s) => (
            <option key={s._id} value={s._id}>
              {s.code} - {s.name}
            </option>
          ))}
        </select>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
        >
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="approved">Approved</option>
          <option value="draft">Draft</option>
          <option value="pending_approval">Pending Approval</option>
          <option value="archived">Archived</option>
        </select>
        {syllabi.length > 0 && (
          <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-600 cursor-pointer ml-auto">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={toggleSelectAll}
              className="rounded border-slate-300"
            />
            Select All ({syllabi.length})
          </label>
        )}
        {selectedIds.length > 0 && (
          <button
            type="button"
            onClick={() => setBulkDeleteOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete Selected ({selectedIds.length})
          </button>
        )}
        {syllabi.some((s) => s.status === 'draft') && (
          <button
            type="button"
            onClick={clearAllDraftSyllabi}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100"
          >
            <Trash2 className="w-3.5 h-3.5" /> Clear Draft Syllabi ({syllabi.filter((s) => s.status === 'draft').length})
          </button>
        )}
      </div>

      {syllabi.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No syllabus versions found"
          description="Create a syllabus version for a subject to define modules, topics, hours, and marks weightage."
        />
      ) : (
        <div className="space-y-4">
          {syllabi.map((s) => {
            const isPublished = ['active', 'approved'].includes(s.status);
            return (
              <div key={s._id} className={`bg-white rounded-xl border p-5 shadow-xs ${selectedIds.includes(s._id) ? 'border-rose-300 bg-rose-50/20' : 'border-slate-200'}`}>
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-3">
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(s._id)}
                      onChange={() => toggleSelectOne(s._id)}
                      className="mt-1 rounded border-slate-300"
                    />
                    <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-blue-700">{s.subjectId?.code}</span>
                      <span className="text-xs px-2 py-0.5 rounded bg-slate-100 font-semibold">v{s.version}</span>
                      <StatusBadge status={s.status} />
                      {(s.courseProgram || s.semester) && (
                        <span className="text-xs text-slate-500">
                          {[s.courseProgram, s.semester].filter(Boolean).join(' • ')}
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-bold text-slate-900 mt-1">{s.title}</h3>
                    <p className="text-xs text-slate-500">
                      Academic Year: {s.academicYear}
                      {s.effectiveDate ? ` • Effective: ${String(s.effectiveDate).slice(0, 10)}` : ''} •{' '}
                      {s.units?.length || 0} Module(s)
                    </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditOrNewVersionModal(s)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-800 hover:bg-blue-100"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      {isPublished || s.status === 'archived' ? 'New Version' : 'Edit Draft'}
                    </button>
                    {!isPublished && s.status !== 'archived' && (
                      <button
                        type="button"
                        onClick={() => publishSyllabus(s._id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Publish Active
                      </button>
                    )}
                    {s.status !== 'archived' && (
                      <button
                        type="button"
                        onClick={() => archiveSyllabus(s._id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        <Archive className="w-3.5 h-3.5" /> Archive
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => deleteSyllabus(s)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                      title="Delete Syllabus Version"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 mt-3">
                  {(s.units || []).map((u) => (
                    <div key={u.unitNumber} className="p-3.5 rounded-lg bg-slate-50 border border-slate-100">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-bold text-slate-800">
                          Module {u.unitNumber}: {u.title}
                        </p>
                        <span className="text-[11px] text-slate-500 whitespace-nowrap flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {u.hours || 0}h • {u.marksWeightage || 0}m
                        </span>
                      </div>
                      {u.description && <p className="text-[11px] text-slate-500 mt-1">{u.description}</p>}
                      <ul className="mt-2 space-y-1 text-xs text-slate-700">
                        {(u.topics || []).map((t, i) => (
                          <li key={i}>
                            <span className="font-medium">• {t.title}</span>
                            {t.subtopics?.length > 0 && (
                              <p className="text-[11px] text-slate-500 pl-3">{t.subtopics.join(', ')}</p>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit / New Version Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingSyllabus
            ? ['active', 'approved', 'archived'].includes(editingSyllabus.status)
              ? `Create New Version from v${editingSyllabus.version}`
              : `Edit Draft Syllabus v${editingSyllabus.version}`
            : 'Create Syllabus Version'
        }
        maxWidth="max-w-4xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <AlertBanner type="error" message={modalErr} onClose={() => setModalErr('')} />

          {editingSyllabus && ['active', 'approved', 'archived'].includes(editingSyllabus.status) && (
            <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900">
              Published and archived syllabi are immutable. Saving this form will create a <strong>new version</strong>{' '}
              and preserve v{editingSyllabus.version} in version history.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Subject *</label>
              <select
                required
                disabled={!!editingSyllabus}
                value={form.subjectId}
                onChange={(e) => {
                  const sub = subjects.find((x) => x._id === e.target.value);
                  setForm({
                    ...form,
                    subjectId: e.target.value,
                    courseProgram: sub?.courseProgram || form.courseProgram,
                    semester: sub?.semester || form.semester,
                  });
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white disabled:bg-slate-50"
              >
                {subjects.map((sub) => (
                  <option key={sub._id} value={sub._id}>
                    {sub.code} - {sub.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Course / Program</label>
              <input
                type="text"
                value={form.courseProgram}
                onChange={(e) => setForm({ ...form, courseProgram: e.target.value })}
                placeholder="BCS"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Semester</label>
              <input
                type="text"
                value={form.semester}
                onChange={(e) => setForm({ ...form, semester: e.target.value })}
                placeholder="Sem V"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Version Number *</label>
              <input
                type="text"
                required
                value={form.version}
                onChange={(e) => setForm({ ...form, version: e.target.value, newVersion: e.target.value })}
                placeholder="1.0"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Academic Year</label>
              <input
                type="text"
                value={form.academicYear}
                onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
                placeholder="2025-26"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Effective Date</label>
              <input
                type="date"
                value={form.effectiveDate}
                onChange={(e) => setForm({ ...form, effectiveDate: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="active">Active (Publish)</option>
                <option value="draft">Draft</option>
                <option value="pending_approval">Pending Approval</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Syllabus Title</label>
            <input
              type="text"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. BCS Sem V DBMS Syllabus 2026"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          {/* Dynamic Module Builder */}
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-blue-900">
                Modules ({form.units.length})
              </span>
              <button
                type="button"
                onClick={addModule}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-50 text-blue-800 text-xs font-semibold hover:bg-blue-100"
              >
                <Plus className="w-3.5 h-3.5" /> Add Module
              </button>
            </div>

            <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
              {form.units.map((u, mIdx) => (
                <div key={mIdx} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-800">Module {u.unitNumber}</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={mIdx === 0}
                        onClick={() => moveModule(mIdx, -1)}
                        className="p-1 rounded border border-slate-200 bg-white disabled:opacity-40"
                        title="Move Up"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={mIdx === form.units.length - 1}
                        onClick={() => moveModule(mIdx, 1)}
                        className="p-1 rounded border border-slate-200 bg-white disabled:opacity-40"
                        title="Move Down"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      {form.units.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeModule(mIdx)}
                          className="p-1 rounded border border-rose-200 bg-rose-50 text-rose-600"
                          title="Delete Module"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <input
                      type="text"
                      required
                      value={u.title}
                      onChange={(e) => {
                        const next = [...form.units];
                        next[mIdx].title = e.target.value;
                        setForm({ ...form, units: next });
                      }}
                      placeholder="Module Title *"
                      className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                    />
                    <input
                      type="number"
                      min={0}
                      value={u.hours}
                      onChange={(e) => {
                        const next = [...form.units];
                        next[mIdx].hours = Number(e.target.value);
                        setForm({ ...form, units: next });
                      }}
                      placeholder="Teaching Hours"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                    />
                    <input
                      type="number"
                      min={0}
                      value={u.marksWeightage}
                      onChange={(e) => {
                        const next = [...form.units];
                        next[mIdx].marksWeightage = Number(e.target.value);
                        setForm({ ...form, units: next });
                      }}
                      placeholder="Marks Weightage"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                    />
                  </div>

                  <input
                    type="text"
                    value={u.description}
                    onChange={(e) => {
                      const next = [...form.units];
                      next[mIdx].description = e.target.value;
                      setForm({ ...form, units: next });
                    }}
                    placeholder="Module Description (optional)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                  />

                  <div className="space-y-1.5 pl-2 border-l-2 border-blue-200">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-600">Topics & Subtopics</span>
                      <button
                        type="button"
                        onClick={() => addTopicToModule(mIdx)}
                        className="text-blue-700 font-semibold hover:underline"
                      >
                        + Add Topic
                      </button>
                    </div>
                    {u.topics.map((t, tIdx) => (
                      <div key={tIdx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                        <input
                          type="text"
                          value={t.title}
                          onChange={(e) => {
                            const next = [...form.units];
                            next[mIdx].topics[tIdx].title = e.target.value;
                            setForm({ ...form, units: next });
                          }}
                          placeholder={`Topic ${t.topicNumber} Title`}
                          className="sm:col-span-5 px-2.5 py-1.5 rounded border border-slate-300 bg-white"
                        />
                        <input
                          type="text"
                          value={t.subtopicsText}
                          onChange={(e) => {
                            const next = [...form.units];
                            next[mIdx].topics[tIdx].subtopicsText = e.target.value;
                            setForm({ ...form, units: next });
                          }}
                          placeholder="Subtopics (comma-separated)"
                          className="sm:col-span-6 px-2.5 py-1.5 rounded border border-slate-300 bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => removeTopicFromModule(mIdx, tIdx)}
                          className="sm:col-span-1 p-1 text-rose-600 hover:bg-rose-50 rounded justify-self-end"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-lg bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800 disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Syllabus'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Compare Syllabus Versions Modal */}
      <Modal
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        title="Compare Syllabus Versions"
        maxWidth="max-w-3xl"
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Subject</label>
              <select
                value={compareSubjectId}
                onChange={(e) => {
                  const sid = e.target.value;
                  setCompareSubjectId(sid);
                  const list = syllabi.filter((s) => (s.subjectId?._id || s.subjectId) === sid);
                  setBaseId(list[1]?._id || list[0]?._id || '');
                  setTargetId(list[0]?._id || '');
                  setCompareResult(null);
                }}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
              >
                {subjects.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.code} - {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Base Version</label>
              <select
                value={baseId}
                onChange={(e) => setBaseId(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
              >
                {compareVersions.map((v) => (
                  <option key={v._id} value={v._id}>
                    v{v.version} ({v.status})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Target Version</label>
              <select
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
              >
                {compareVersions.map((v) => (
                  <option key={v._id} value={v._id}>
                    v{v.version} ({v.status})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={!baseId || !targetId || comparing}
              onClick={runComparison}
              className="px-4 py-2 rounded-lg bg-blue-900 text-white font-semibold disabled:opacity-50"
            >
              {comparing ? 'Comparing...' : 'Compare'}
            </button>
          </div>

          {compareResult && (
            <div className="space-y-3 pt-3 border-t border-slate-200">
              <p className="text-slate-600">
                Comparing <strong>v{compareResult.base.version}</strong> →{' '}
                <strong>v{compareResult.target.version}</strong>
              </p>

              {compareResult.diff.addedModules.length === 0 &&
                compareResult.diff.removedModules.length === 0 &&
                compareResult.diff.modifiedModules.length === 0 ? (
                <p className="p-3 rounded-lg bg-slate-50 text-slate-500">No module or topic differences found.</p>
              ) : (
                <div className="space-y-2">
                  {compareResult.diff.addedModules.map((m) => (
                    <div key={m.unitNumber} className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                      <span className="font-bold text-emerald-800">
                        + Added Module {m.unitNumber}: {m.title}
                      </span>
                    </div>
                  ))}
                  {compareResult.diff.removedModules.map((m) => (
                    <div key={m.unitNumber} className="p-2.5 rounded-lg bg-rose-50 border border-rose-200">
                      <span className="font-bold text-rose-800">
                        - Removed Module {m.unitNumber}: {m.title}
                      </span>
                    </div>
                  ))}
                  {compareResult.diff.modifiedModules.map((m) => (
                    <div key={m.unitNumber} className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 space-y-1">
                      <p className="font-bold text-amber-900">
                        ~ Modified Module {m.unitNumber}: {m.title}
                      </p>
                      {m.changedFields.map((cf, i) => (
                        <p key={i} className="text-amber-800">• {cf}</p>
                      ))}
                      {m.addedTopics.map((t, i) => (
                        <p key={i} className="text-emerald-700">+ Topic: {t}</p>
                      ))}
                      {m.removedTopics.map((t, i) => (
                        <p key={i} className="text-rose-700">- Topic: {t}</p>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </Modal>

      <SyllabusAiImportModal
        key={activeDraft?._id || 'new-import'}
        open={aiImportOpen}
        initialDraft={activeDraft}
        onClose={() => {
          setAiImportOpen(false);
          setActiveDraft(null);
        }}
        onImported={load}
        defaultAcademicYear={config.academicYear || '2025-26'}
        defaultCourseName={config.defaultCourseProgram || ''}
      />

      <Modal open={bulkDeleteOpen} onClose={() => !bulkDeleting && setBulkDeleteOpen(false)} title="Delete Selected Syllabi">
        <div className="space-y-4 text-sm">
          <p className="text-slate-700">
            Are you sure you want to delete <strong>{selectedIds.length}</strong> selected syllabus record(s)?
            Syllabi referenced by patterns or generated papers will be skipped safely.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={bulkDeleting}
              onClick={() => setBulkDeleteOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={bulkDeleting}
              onClick={handleBulkDeleteSyllabi}
              className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 disabled:opacity-50"
            >
              {bulkDeleting ? 'Deleting...' : `Delete ${selectedIds.length} Syllabus`}
            </button>
          </div>
        </div>
      </Modal>
        </>
      )}
    </div>
  );
}
