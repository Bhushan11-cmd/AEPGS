import { useState, useEffect } from 'react';
import {
  Plus,
  Download,
  Users,
  Edit3,
  X,
  Eye,
  Copy,
  History,
  Power,
  Trash2,
  ArrowUp,
  ArrowDown,
  Table2,
} from 'lucide-react';
import api, { buildApiUrl } from '../../services/api';
import { useSystemConfig } from '../../hooks/useSystemConfig';
import { PageHeader, StatusBadge, Modal, LoadingSpinner, AlertBanner } from '../../components/UI';
import TemplateSyllabusConfigSection from '../../components/TemplateSyllabusConfigSection';

const ALL_BLOOMS = ['Remember', 'Understand', 'Apply', 'Analyze', 'Evaluate', 'Create'];
const ALL_DIFFS = ['Easy', 'Medium', 'Hard'];
const ALL_LANGS = ['English', 'Marathi', 'Mixed'];

const DEFAULT_FIELDS = [
  { key: 'questionCode', label: 'Question ID', enabled: true, required: true, order: 1, isCustom: false, validationNote: 'Unique ID per question (e.g., Q-001)' },
  { key: 'questionText', label: 'Question Text', enabled: true, required: true, order: 2, isCustom: false, validationNote: 'Min 5 characters' },
  { key: 'subject', label: 'Subject', enabled: true, required: true, order: 3, isCustom: false, validationNote: 'Name and code, e.g., DBMS (CS301)' },
  { key: 'unitNumber', label: 'Unit', enabled: true, required: true, order: 4, isCustom: false, validationNote: 'Syllabus unit number' },
  { key: 'topic', label: 'Topic', enabled: true, required: true, order: 5, isCustom: false, validationNote: 'Topic from selected unit syllabus' },
  { key: 'questionType', label: 'Question Type', enabled: true, required: true, order: 6, isCustom: false, validationNote: 'Must match Permitted Types' },
  { key: 'language', label: 'Language', enabled: true, required: true, order: 7, isCustom: false, validationNote: 'English, Marathi, or Mixed' },
  { key: 'marks', label: 'Marks', enabled: true, required: true, order: 8, isCustom: false, validationNote: 'Must match Allowed Marks' },
  { key: 'difficulty', label: 'Difficulty', enabled: true, required: true, order: 9, isCustom: false, validationNote: 'Easy, Medium, or Hard' },
  { key: 'bloomLevel', label: 'Bloom Level', enabled: true, required: true, order: 10, isCustom: false, validationNote: 'Configured Bloom level' },
  { key: 'answer', label: 'Answer', enabled: true, required: false, order: 11, isCustom: false, validationNote: 'Optional model answer' },
  { key: 'markingRubric', label: 'Marking Rubric', enabled: true, required: false, order: 12, isCustom: false, validationNote: 'Optional mark split' },
];

const EMPTY_SUBJECT_INFO = {
  courseName: '',
  academicYear: '',
  yearLevel: '',
  semester: '',
  subjectName: '',
  subjectCode: '',
  description: '',
};

const EMPTY_SYLLABUS_CONFIG = {
  syllabusId: null,
  syllabusVersion: '',
  syllabusStatus: '',
  includeEntireSyllabus: true,
  selectedUnits: [],
};

const DEFAULT_FORM = {
  name: '',
  version: '1.0',
  subjectId: '',
  syllabusConfig: EMPTY_SYLLABUS_CONFIG,
  subjectInfo: EMPTY_SUBJECT_INFO,
  permittedQuestionTypes: [],
  allowedMarks: '1,2,5,10',
  allowedLanguages: [...ALL_LANGS],
  allowedDifficulties: [...ALL_DIFFS],
  allowedBloomLevels: [...ALL_BLOOMS],
  questionFields: DEFAULT_FIELDS.map((f) => ({ ...f })),
  instructions: 'Fill all required columns without altering header names.',
  status: 'active',
};

export default function TemplatesPage() {
  const { config } = useSystemConfig();
  const allQuestionTypes = config.questionTypes || [];
  const [templates, setTemplates] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [syllabi, setSyllabi] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [showPreview, setShowPreview] = useState(false);

  const [viewModal, setViewModal] = useState(null);
  const [historyModal, setHistoryModal] = useState(null);
  const [historyList, setHistoryList] = useState([]);
  const [assignModal, setAssignModal] = useState(null);
  const [selectedTeachers, setSelectedTeachers] = useState([]);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const [form, setForm] = useState(DEFAULT_FORM);
  const [customQuestionType, setCustomQuestionType] = useState('');
  const [customFieldLabel, setCustomFieldLabel] = useState('');
  const [loadingSyllabus, setLoadingSyllabus] = useState(false);
  const [activeSubjectSyllabus, setActiveSubjectSyllabus] = useState(null);

  const load = async () => {
    try {
      const [tplRes, subRes, tRes, sylRes] = await Promise.all([
        api.get('/templates'),
        api.get('/department/subjects'),
        api.get('/department/teachers'),
        api.get('/syllabi').catch(() => ({ data: { syllabi: [] } })),
      ]);
      setTemplates(tplRes.data.templates || []);
      setSubjects((subRes.data.subjects || []).filter((s) => s.status === 'active'));
      setTeachers((tRes.data.teachers || []).filter((t) => t.approvalStatus === 'approved'));
      setSyllabi(sylRes.data.syllabi || []);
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
    setForm({
      ...DEFAULT_FORM,
      permittedQuestionTypes: [...allQuestionTypes],
      questionFields: DEFAULT_FIELDS.map((f) => ({ ...f })),
      subjectInfo: { ...EMPTY_SUBJECT_INFO },
      syllabusConfig: { ...EMPTY_SYLLABUS_CONFIG },
    });
    setActiveSubjectSyllabus(null);
    setCustomQuestionType('');
    setCustomFieldLabel('');
    setShowPreview(false);
    setErr('');
    setModalOpen(true);
  };

  const fetchSyllabusForSubject = async (sid) => {
    if (!sid) {
      setActiveSubjectSyllabus(null);
      return null;
    }
    setLoadingSyllabus(true);
    try {
      const { data } = await api.get('/syllabi', { params: { subjectId: sid } });
      const list = data.syllabi || [];
      const best =
        list.find((x) => ['active', 'approved'].includes(x.status) && x.isActive !== false) ||
        list.find((x) => ['active', 'approved'].includes(x.status)) ||
        list[0] ||
        null;
      setActiveSubjectSyllabus(best);
      return best;
    } catch {
      setActiveSubjectSyllabus(null);
      return null;
    } finally {
      setLoadingSyllabus(false);
    }
  };

  const openEditModal = async (t) => {
    setEditingId(t._id);
    const sObj = t.subjectId && typeof t.subjectId === 'object' ? t.subjectId : null;
    const sid = sObj?._id || t.subjectId || '';
    setForm({
      name: t.name || '',
      version: t.version || '1.0',
      subjectId: sid,
      syllabusConfig: {
        ...EMPTY_SYLLABUS_CONFIG,
        ...(t.syllabusConfig || {}),
      },
      subjectInfo: {
        courseName: t.subjectInfo?.courseName || sObj?.courseProgram || '',
        academicYear: t.subjectInfo?.academicYear || sObj?.academicYear || '',
        yearLevel: t.subjectInfo?.yearLevel || sObj?.yearLevel || '',
        semester: t.subjectInfo?.semester || sObj?.semester || '',
        subjectName: t.subjectInfo?.subjectName || sObj?.name || '',
        subjectCode: t.subjectInfo?.subjectCode || sObj?.code || '',
        description: t.subjectInfo?.description || sObj?.description || '',
      },
      permittedQuestionTypes: t.permittedQuestionTypes?.length ? t.permittedQuestionTypes : [...allQuestionTypes],
      allowedMarks: (t.allowedMarks || [1, 2, 5, 10]).join(', '),
      allowedLanguages: t.allowedLanguages?.length ? t.allowedLanguages : [...ALL_LANGS],
      allowedDifficulties: t.allowedDifficulties?.length ? t.allowedDifficulties : [...ALL_DIFFS],
      allowedBloomLevels: t.allowedBloomLevels?.length ? t.allowedBloomLevels : [...ALL_BLOOMS],
      questionFields:
        Array.isArray(t.questionFields) && t.questionFields.length > 0
          ? [...t.questionFields].sort((a, b) => Number(a.order || 0) - Number(b.order || 0))
          : DEFAULT_FIELDS.map((f) => ({ ...f })),
      instructions: t.instructions || '',
      status: t.status || 'active',
    });
    setCustomQuestionType('');
    setCustomFieldLabel('');
    setShowPreview(false);
    setErr('');
    setModalOpen(true);
    if (sid) fetchSyllabusForSubject(sid);
    else setActiveSubjectSyllabus(null);
  };

  const handleSubjectSelect = async (sid) => {
    if (
      form.subjectId &&
      form.subjectId !== sid &&
      (form.syllabusConfig?.selectedUnits?.length > 0 || !form.syllabusConfig?.includeEntireSyllabus)
    ) {
      const ok = window.confirm(
        'Changing the selected subject will clear your previous unit/topic selections and load the new subject syllabus. Continue?'
      );
      if (!ok) return;
    }

    if (!sid) {
      setActiveSubjectSyllabus(null);
      setForm((f) => ({
        ...f,
        subjectId: '',
        subjectInfo: { ...EMPTY_SUBJECT_INFO },
        syllabusConfig: { ...EMPTY_SYLLABUS_CONFIG },
      }));
      return;
    }
    const sub = subjects.find((s) => s._id === sid);
    const syl = await fetchSyllabusForSubject(sid);
    setForm((f) => ({
      ...f,
      subjectId: sid,
      subjectInfo: {
        courseName: sub?.courseProgram || syl?.courseProgram || '',
        academicYear: sub?.academicYear || syl?.academicYear || config.academicYear || '',
        yearLevel: sub?.yearLevel || syl?.yearLevel || '',
        semester: sub?.semester || syl?.semester || '',
        subjectName: sub?.name || '',
        subjectCode: sub?.code || '',
        description: sub?.description || '',
      },
      syllabusConfig: {
        syllabusId: syl?._id || null,
        syllabusVersion: syl?.version || '',
        syllabusStatus: syl?.status || '',
        includeEntireSyllabus: true,
        selectedUnits: [],
      },
    }));
  };

  const addCustomQuestionType = () => {
    const val = customQuestionType.trim();
    if (!val) return;
    setForm((f) => {
      if (f.permittedQuestionTypes.some((t) => t.toLowerCase() === val.toLowerCase())) return f;
      return { ...f, permittedQuestionTypes: [...f.permittedQuestionTypes, val] };
    });
    setCustomQuestionType('');
  };

  const toggleItem = (field, item) => {
    setForm((f) => {
      const list = f[field] || [];
      const next = list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
      return { ...f, [field]: next };
    });
  };

  const moveField = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= form.questionFields.length) return;
    setForm((f) => {
      const next = [...f.questionFields];
      [next[idx], next[target]] = [next[target], next[idx]];
      return {
        ...f,
        questionFields: next.map((x, i) => ({ ...x, order: i + 1 })),
      };
    });
  };

  const updateFieldProp = (idx, patch) => {
    setForm((f) => {
      const next = [...f.questionFields];
      next[idx] = { ...next[idx], ...patch };
      return { ...f, questionFields: next };
    });
  };

  const addCustomField = () => {
    const label = customFieldLabel.trim();
    if (!label) return;
    setForm((f) => {
      if (f.questionFields.some((x) => x.label.toLowerCase() === label.toLowerCase())) return f;
      const key = `custom_${label.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
      return {
        ...f,
        questionFields: [
          ...f.questionFields,
          {
            key,
            label,
            enabled: true,
            required: false,
            order: f.questionFields.length + 1,
            isCustom: true,
            validationNote: 'Custom question bank field',
          },
        ],
      };
    });
    setCustomFieldLabel('');
  };

  const removeCustomField = (idx) => {
    setForm((f) => ({
      ...f,
      questionFields: f.questionFields
        .filter((_, i) => i !== idx)
        .map((x, i) => ({ ...x, order: i + 1 })),
    }));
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

  const handleDuplicate = async (id) => {
    try {
      const { data } = await api.post(`/templates/${id}/duplicate`);
      setMsg(data.message || 'Template duplicated.');
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Duplicate failed.');
    }
  };

  const handleToggleStatus = async (id) => {
    try {
      const { data } = await api.patch(`/templates/${id}/toggle-status`);
      setMsg(data.message);
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Status update failed.');
    }
  };

  const openHistory = async (t) => {
    setHistoryModal(t);
    try {
      const { data } = await api.get(`/templates/${t._id}/versions`);
      setHistoryList(data.versions || []);
    } catch {
      setHistoryList([]);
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
      setSelectedIds([]);
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to delete template.');
    } finally {
      setDeleting(false);
    }
  };

  const allSelected = templates.length > 0 && selectedIds.length === templates.length;
  const toggleSelectAll = () => {
    setSelectedIds(allSelected ? [] : templates.map((t) => t._id));
  };
  const toggleSelectOne = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleBulkDeleteTemplates = async () => {
    if (selectedIds.length === 0) return;
    setErr('');
    setMsg('');
    setBulkDeleting(true);
    try {
      const { data } = await api.post('/templates/bulk-delete', { templateIds: selectedIds });
      setMsg(data.message || 'Selected templates deleted.');
      setBulkDeleteOpen(false);
      setSelectedIds([]);
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to delete selected templates.');
    } finally {
      setBulkDeleting(false);
    }
  };

  const selectedSubjectSyllabus = form.subjectId
    ? syllabi.find((sy) => (sy.subjectId?._id || sy.subjectId) === form.subjectId)
    : null;
  const enabledPreviewCols = form.questionFields.filter((f) => f.enabled);
  const previewSubjectLabel = form.subjectInfo.subjectName
    ? `${form.subjectInfo.subjectName}${form.subjectInfo.subjectCode ? ` (${form.subjectInfo.subjectCode})` : ''}`
    : 'Subject Name (Code)';

  if (loading) return <LoadingSpinner />;

  return (
    <div>
      <PageHeader
        title="Question Bank Templates"
        subtitle="Create, configure, preview, duplicate, and distribute standardized Excel/CSV templates connected to Subject & Syllabus Management"
        actions={
          <div className="flex flex-wrap gap-2">
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setBulkDeleteOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700"
              >
                <Trash2 className="w-4 h-4" /> Delete Selected ({selectedIds.length})
              </button>
            )}
            <button
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800"
            >
              <Plus className="w-4 h-4" /> Create Template
            </button>
          </div>
        }
      />

      <AlertBanner type="error" message={err} onClose={() => setErr('')} />
      <AlertBanner type="success" message={msg} onClose={() => setMsg('')} />

      {templates.length > 0 && (
        <div className="flex items-center justify-between mb-3 px-1">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={toggleSelectAll}
              className="rounded border-slate-300"
            />
            Select All ({templates.length})
          </label>
          {selectedIds.length > 0 && (
            <span className="text-xs font-semibold text-rose-700">{selectedIds.length} selected</span>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {templates.map((t) => (
          <div key={t._id} className={`bg-white rounded-xl border p-5 shadow-xs ${selectedIds.includes(t._id) ? 'border-rose-300 bg-rose-50/20' : 'border-slate-200'}`}>
            <div className="flex items-start justify-between mb-2">
              <div className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={selectedIds.includes(t._id)}
                  onChange={() => toggleSelectOne(t._id)}
                  className="mt-1 rounded border-slate-300"
                />
                <div>
                <h3 className="font-bold text-slate-900">{t.name}</h3>
                <p className="text-xs text-slate-500">
                  v{t.version} •{' '}
                  {t.subjectId
                    ? `${t.subjectId.name}${t.subjectId.code ? ` (${t.subjectId.code})` : ''}`
                    : 'All Department Subjects'}
                </p>
                {(t.subjectInfo?.courseName || t.subjectInfo?.yearLevel || t.subjectInfo?.semester) && (
                  <p className="text-[11px] text-blue-700 mt-0.5">
                    {[t.subjectInfo.courseName, t.subjectInfo.academicYear, t.subjectInfo.yearLevel, t.subjectInfo.semester]
                      .filter(Boolean)
                      .join(' • ')}
                  </p>
                )}
                {t.newerSyllabusAvailable && (
                  <p className="inline-block mt-1 px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                    Newer syllabus v{t.latestSyllabusVersion} available (pinned: v{t.syllabusConfig?.syllabusVersion})
                  </p>
                )}
                </div>
              </div>
              <StatusBadge status={t.status} />
            </div>

            <div className="text-xs text-slate-600 space-y-1 my-3">
              <p>Allowed Marks: <strong>{(t.allowedMarks || []).join(', ')}</strong></p>
              <p>Types: <strong>{(t.permittedQuestionTypes || []).join(', ')}</strong></p>
              <p>
                Columns: <strong>{t.questionFields?.filter((f) => f.enabled !== false).length || 12}</strong> •
                Assigned: <strong>{t.assignedTeachers?.length || 0}</strong> •
                Downloads: <strong>{t.downloadCount || 0}</strong>
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-3 border-t border-slate-100">
              <button
                onClick={() => setViewModal(t)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Eye className="w-3.5 h-3.5" /> View
              </button>
              <button
                onClick={() => openEditModal(t)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50/60 text-xs font-semibold text-blue-800 hover:bg-blue-100"
              >
                <Edit3 className="w-3.5 h-3.5" /> Edit
              </button>
              <button
                onClick={() => handleDuplicate(t._id)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50/60 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
              >
                <Copy className="w-3.5 h-3.5" /> Duplicate
              </button>
              <button
                onClick={() => downloadFile(t._id, 'xlsx')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50/60 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                <Download className="w-3.5 h-3.5" /> Excel
              </button>
              <button
                onClick={() => downloadFile(t._id, 'csv')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5" /> CSV
              </button>
              <button
                onClick={() => openHistory(t)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <History className="w-3.5 h-3.5" /> History
              </button>
              <button
                onClick={() => handleToggleStatus(t._id)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${
                  t.status === 'active'
                    ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                }`}
              >
                <Power className="w-3.5 h-3.5" /> {t.status === 'active' ? 'Deactivate' : 'Activate'}
              </button>
              <button
                onClick={() => {
                  setAssignModal(t);
                  setSelectedTeachers((t.assignedTeachers || []).map((x) => x._id || x));
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-800 text-xs font-semibold hover:bg-slate-200"
              >
                <Users className="w-3.5 h-3.5" /> Assign
              </button>
              <button
                onClick={() => setDeleteTarget(t)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Create / Edit Template Modal (7 Sections) */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Question Bank Template' : 'Create Question Bank Template'}
        maxWidth="max-w-4xl"
      >
        <form onSubmit={handleSaveTemplate} className="space-y-5">
          {/* 1. Basic Template Information */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-blue-900 border-b border-slate-100 pb-1">
              1. Basic Template Information
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Template Name *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Standard DBMS Question Bank Template"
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
          </div>

          {/* 2. Subject Information */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-blue-900 border-b border-slate-100 pb-1">
              2. Subject Information
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Select Subject (from Subject Management)</label>
                <select
                  value={form.subjectId}
                  onChange={(e) => handleSubjectSelect(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="">All Department Subjects</option>
                  {subjects.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.code ? `${s.code} - ` : ''}{s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Course Name</label>
                <input
                  type="text"
                  value={form.subjectInfo.courseName}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, subjectInfo: { ...f.subjectInfo, courseName: e.target.value } }))
                  }
                  placeholder="B.Sc. Computer Science"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Academic Year</label>
                <input
                  type="text"
                  value={form.subjectInfo.academicYear}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, subjectInfo: { ...f.subjectInfo, academicYear: e.target.value } }))
                  }
                  placeholder="2025-26"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Year (FY/SY/TY)</label>
                <select
                  value={form.subjectInfo.yearLevel}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, subjectInfo: { ...f.subjectInfo, yearLevel: e.target.value } }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="">All / Optional</option>
                  <option value="FY">FY</option>
                  <option value="SY">SY</option>
                  <option value="TY">TY</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Semester</label>
                <input
                  type="text"
                  value={form.subjectInfo.semester}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, subjectInfo: { ...f.subjectInfo, semester: e.target.value } }))
                  }
                  placeholder="Sem V"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Subject Code</label>
                <input
                  type="text"
                  value={form.subjectInfo.subjectCode}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      subjectInfo: { ...f.subjectInfo, subjectCode: e.target.value.toUpperCase() },
                    }))
                  }
                  placeholder="CS301"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm uppercase"
                />
              </div>
            </div>
            <TemplateSyllabusConfigSection
              subjectId={form.subjectId}
              syllabus={activeSubjectSyllabus}
              loadingSyllabus={loadingSyllabus}
              syllabusConfig={form.syllabusConfig}
              onChangeSyllabusConfig={(sc) => setForm((f) => ({ ...f, syllabusConfig: sc }))}
            />
          </div>

          {/* 3. Permitted Question Types */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-blue-900 border-b border-slate-100 pb-1">
              3. Permitted Question Types
            </h4>
            <div className="flex flex-wrap gap-2">
              {allQuestionTypes.map((qt) => (
                <label key={qt} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.permittedQuestionTypes.includes(qt)}
                    onChange={() => toggleItem('permittedQuestionTypes', qt)}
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
                    <button type="button" onClick={() => toggleItem('permittedQuestionTypes', qt)} className="text-blue-600 hover:text-rose-600">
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
                placeholder="Add custom question type (e.g., Case Study)"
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

          {/* 4. Allowed Marks & Validation Values */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-blue-900 border-b border-slate-100 pb-1">
              4. Allowed Marks &amp; Taxonomy Validation
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                <label className="block text-xs font-semibold text-slate-700 mb-1">Allowed Difficulty Levels</label>
                <div className="flex gap-2 pt-1.5">
                  {ALL_DIFFS.map((d) => (
                    <label key={d} className="inline-flex items-center gap-1 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.allowedDifficulties.includes(d)}
                        onChange={() => toggleItem('allowedDifficulties', d)}
                      />
                      {d}
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Bloom&apos;s Taxonomy Levels</label>
                <div className="flex flex-wrap gap-2">
                  {ALL_BLOOMS.map((b) => (
                    <label key={b} className="inline-flex items-center gap-1 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.allowedBloomLevels.includes(b)}
                        onChange={() => toggleItem('allowedBloomLevels', b)}
                      />
                      {b}
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Allowed Languages</label>
                <div className="flex flex-wrap gap-2">
                  {ALL_LANGS.map((l) => (
                    <label key={l} className="inline-flex items-center gap-1 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.allowedLanguages.includes(l)}
                        onChange={() => toggleItem('allowedLanguages', l)}
                      />
                      {l}
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 5. Question Fields Configuration */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-blue-900 border-b border-slate-100 pb-1">
              5. Question Fields Configuration (Excel Columns &amp; Order)
            </h4>
            <div className="border border-slate-200 rounded-lg overflow-hidden max-h-60 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 uppercase sticky top-0">
                  <tr>
                    <th className="px-3 py-2 w-12">Use</th>
                    <th className="px-3 py-2">Excel Header Name</th>
                    <th className="px-3 py-2 w-24 text-center">Required</th>
                    <th className="px-3 py-2 w-24 text-right">Order</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {form.questionFields.map((f, idx) => (
                    <tr key={f.key} className={f.enabled ? '' : 'bg-slate-50 text-slate-400'}>
                      <td className="px-3 py-1.5">
                        <input
                          type="checkbox"
                          checked={Boolean(f.enabled)}
                          onChange={(e) => updateFieldProp(idx, { enabled: e.target.checked })}
                        />
                      </td>
                      <td className="px-3 py-1.5 font-semibold">
                        {f.label}
                        {f.isCustom && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[9px] font-bold">
                            Custom
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-1.5 text-center">
                        <input
                          type="checkbox"
                          disabled={!f.enabled}
                          checked={Boolean(f.required)}
                          onChange={(e) => updateFieldProp(idx, { required: e.target.checked })}
                        />
                      </td>
                      <td className="px-3 py-1.5 text-right whitespace-nowrap">
                        <button type="button" onClick={() => moveField(idx, -1)} className="p-0.5 hover:bg-slate-200 rounded">
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button type="button" onClick={() => moveField(idx, 1)} className="p-0.5 hover:bg-slate-200 rounded ml-1">
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        {f.isCustom && (
                          <button type="button" onClick={() => removeCustomField(idx)} className="p-0.5 text-rose-500 ml-1">
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={customFieldLabel}
                onChange={(e) => setCustomFieldLabel(e.target.value)}
                placeholder="Add custom Excel column (e.g., Course Outcome)"
                className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
              />
              <button
                type="button"
                onClick={addCustomField}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-semibold hover:bg-slate-700"
              >
                <Plus className="w-3.5 h-3.5" /> Add Field
              </button>
            </div>
          </div>

          {/* 6. Instructions */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-blue-900 border-b border-slate-100 pb-1 mb-2">
              6. Instructions
            </h4>
            <textarea
              rows={2}
              value={form.instructions}
              onChange={(e) => setForm({ ...form, instructions: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          {/* 7. Preview Excel Template */}
          {showPreview && (
            <div className="space-y-2 border border-blue-200 rounded-xl p-3 bg-blue-50/40">
              <p className="text-xs font-bold text-blue-900">
                7. Excel Template Preview ({enabledPreviewCols.length} columns)
              </p>
              <div className="overflow-x-auto bg-white rounded-lg border border-slate-200">
                <table className="w-full text-[11px] text-left">
                  <thead className="bg-blue-900 text-white">
                    <tr>
                      {enabledPreviewCols.map((c) => (
                        <th key={c.key} className="px-2.5 py-2 whitespace-nowrap">
                          {c.label}{c.required ? ' *' : ''}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="text-slate-600">
                      {enabledPreviewCols.map((c) => (
                        <td key={c.key} className="px-2.5 py-2 whitespace-nowrap border-r border-slate-100">
                          {c.label === 'Subject'
                            ? previewSubjectLabel
                            : c.label === 'Unit'
                            ? selectedSubjectSyllabus?.units?.[0]?.unitNumber || '1'
                            : c.label === 'Topic'
                            ? selectedSubjectSyllabus?.units?.[0]?.topics?.[0]?.title || 'Sample Topic'
                            : c.label === 'Question Type'
                            ? form.permittedQuestionTypes[0] || 'Short Answer'
                            : c.label === 'Marks'
                            ? form.allowedMarks.split(',')[0]?.trim() || '5'
                            : c.label === 'Question ID'
                            ? 'Q-001'
                            : c.label === 'Language'
                            ? form.allowedLanguages[0] || 'English'
                            : c.label === 'Difficulty'
                            ? form.allowedDifficulties[0] || 'Medium'
                            : c.label === 'Bloom Level'
                            ? form.allowedBloomLevels[0] || 'Understand'
                            : 'Sample text...'}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex flex-wrap justify-between gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowPreview((p) => !p)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-blue-200 bg-blue-50 text-blue-900 text-sm font-semibold hover:bg-blue-100"
            >
              <Table2 className="w-4 h-4" />
              {showPreview ? 'Hide Preview' : 'Preview Template'}
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800"
              >
                {editingId ? 'Save Changes' : 'Create Template'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* View Template Modal */}
      <Modal open={!!viewModal} onClose={() => setViewModal(null)} title={`Template: ${viewModal?.name || ''}`} maxWidth="max-w-2xl">
        {viewModal && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
              <p>Version: <strong>v{viewModal.version}</strong></p>
              <p>Status: <strong>{viewModal.status}</strong></p>
              <p>Course: <strong>{viewModal.subjectInfo?.courseName || '—'}</strong></p>
              <p>Academic Year: <strong>{viewModal.subjectInfo?.academicYear || '—'}</strong></p>
              <p>Year / Sem: <strong>{[viewModal.subjectInfo?.yearLevel, viewModal.subjectInfo?.semester].filter(Boolean).join(' • ') || '—'}</strong></p>
              <p>Allowed Marks: <strong>{(viewModal.allowedMarks || []).join(', ')}</strong></p>
            </div>
            <div>
              <p className="font-bold text-slate-700 mb-1">Permitted Question Types</p>
              <p className="text-slate-600">{(viewModal.permittedQuestionTypes || []).join(', ')}</p>
            </div>
            <div>
              <p className="font-bold text-slate-700 mb-1">Configured Excel Columns</p>
              <div className="flex flex-wrap gap-1.5">
                {(viewModal.questionFields?.length ? viewModal.questionFields.filter((f) => f.enabled !== false) : DEFAULT_FIELDS).map((f) => (
                  <span key={f.key} className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-900 font-medium">
                    {f.label}{f.required ? ' *' : ''}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Version History Modal */}
      <Modal open={!!historyModal} onClose={() => setHistoryModal(null)} title={`Version History: ${historyModal?.name || ''}`} maxWidth="max-w-lg">
        <div className="space-y-2 text-xs max-h-80 overflow-y-auto">
          {historyList.length === 0 ? (
            <p className="text-slate-500 text-center py-4">No version history recorded yet.</p>
          ) : (
            [...historyList].reverse().map((v, i) => (
              <div key={i} className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="flex justify-between font-bold text-slate-900">
                  <span>v{v.version}</span>
                  <span className="font-normal text-slate-500">{new Date(v.updatedAt).toLocaleString()}</span>
                </div>
                <p className="text-slate-600 mt-0.5">{v.changeNote || 'Updated'}</p>
              </div>
            ))
          )}
        </div>
      </Modal>

      {/* Assign Teachers Modal */}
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

      <Modal
        open={bulkDeleteOpen}
        onClose={() => !bulkDeleting && setBulkDeleteOpen(false)}
        title="Delete Selected Templates"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-700">
            Are you sure you want to permanently delete <strong>{selectedIds.length}</strong> selected template(s)?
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
              onClick={handleBulkDeleteTemplates}
              className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 disabled:opacity-50"
            >
              {bulkDeleting ? 'Deleting...' : `Delete ${selectedIds.length} Template(s)`}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
