import { useState, useEffect } from 'react';
import {
  Plus,
  Eye,
  Edit3,
  Copy,
  Trash2,
  AlertTriangle,
  History,
  Power,
  Send,
} from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useSystemConfig } from '../../hooks/useSystemConfig';
import { PageHeader, StatusBadge, Modal, LoadingSpinner, AlertBanner } from '../../components/UI';
import QuestionPatternCard, { createDefaultAdvancedSettings } from '../../components/QuestionPatternCard';

const DEFAULT_SECTIONS = [
  {
    sectionName: 'A',
    title: 'Question A (Short Answer)',
    questionType: 'Short Answer',
    selectionType: 'Compulsory',
    numQuestions: 5,
    compulsoryCount: 5,
    marksPerQuestion: 2,
    instructions: 'Attempt all 5 questions.',
    internalChoices: '',
    advancedSettings: createDefaultAdvancedSettings(),
  },
  {
    sectionName: 'B',
    title: 'Question B (Medium Answer)',
    questionType: 'Short Answer',
    selectionType: 'Compulsory',
    numQuestions: 4,
    compulsoryCount: 4,
    marksPerQuestion: 5,
    instructions: 'Attempt all 4 questions.',
    internalChoices: '',
    advancedSettings: createDefaultAdvancedSettings(),
  },
  {
    sectionName: 'C',
    title: 'Question C (Long Answer)',
    questionType: 'Long Answer',
    selectionType: 'Compulsory',
    numQuestions: 3,
    compulsoryCount: 3,
    marksPerQuestion: 10,
    instructions: 'Attempt all 3 questions.',
    internalChoices: '',
    advancedSettings: createDefaultAdvancedSettings(),
  },
];

export default function PatternsPage() {
  const { user } = useAuth();
  const { config } = useSystemConfig();
  const [patterns, setPatterns] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [syllabi, setSyllabi] = useState([]);
  const [loading, setLoading] = useState(true);

  // Modal state: 'create' | 'edit' | 'duplicate'
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState('create');
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);

  const [viewPattern, setViewPattern] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [versionsModal, setVersionsModal] = useState(null);
  const [versionsList, setVersionsList] = useState([]);

  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [modalErr, setModalErr] = useState('');

  const [form, setForm] = useState({
    name: '',
    subjectId: '',
    syllabusId: '',
    academicYear: '2025-26',
    semester: 'Sem V',
    examType: 'End Semester Examination',
    durationMinutes: 120,
    totalMarks: 60,
    preventRepeatAcrossSets: true,
    status: 'approved',
    isPublished: true,
    sections: DEFAULT_SECTIONS,
  });

  const load = async () => {
    try {
      const [pRes, subRes, sylRes] = await Promise.all([
        api.get('/patterns'),
        api.get('/department/subjects'),
        api.get('/syllabi'),
      ]);
      setPatterns(pRes.data.patterns || []);
      const activeSubs = (subRes.data.subjects || []).filter((s) => s.status === 'active');
      setSubjects(activeSubs);
      setSyllabi(sylRes.data.syllabi || []);
      if (activeSubs.length > 0 && !form.subjectId) {
        const firstSub = activeSubs[0]._id;
        const firstSyl = (sylRes.data.syllabi || []).find((x) => (x.subjectId?._id || x.subjectId) === firstSub);
        setForm((f) => ({ ...f, subjectId: firstSub, syllabusId: firstSyl?._id || '' }));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  // Dynamic marks calculation: ALWAYS Questions to Attempt * Marks Per Question
  const computedTotal = form.sections.reduce(
    (acc, s) => acc + Number(s.compulsoryCount || 0) * Number(s.marksPerQuestion || 0),
    0
  );

  const mapPatternToForm = (p, nameOverride = null) => ({
    name: nameOverride !== null ? nameOverride : p.name || '',
    subjectId: p.subjectId?._id || p.subjectId || '',
    syllabusId: p.syllabusId?._id || p.syllabusId || '',
    academicYear: p.academicYear || '2025-26',
    semester: p.semester || p.subjectId?.semester || 'Sem V',
    examType: p.examType || 'End Semester Examination',
    durationMinutes: p.durationMinutes || 120,
    totalMarks: p.totalMarks || 0,
    preventRepeatAcrossSets: p.preventRepeatAcrossSets !== false,
    status: p.status || 'approved',
    isPublished: p.isPublished !== undefined ? p.isPublished : p.status === 'approved',
    sections: (p.sections || []).map((s) => ({
      sectionName: s.sectionName || 'A',
      title: s.title || '',
      questionType: s.questionType || 'Short Answer',
      selectionType: s.selectionType || ((s.optionalCount || 0) > 0 ? 'Optional' : 'Compulsory'),
      numQuestions: Number(s.numQuestions || 1),
      compulsoryCount: Number(s.compulsoryCount || s.numQuestions || 1),
      marksPerQuestion: Number(s.marksPerQuestion || 1),
      instructions: s.instructions || '',
      internalChoices: s.internalChoices || '',
      advancedSettings: {
        ...createDefaultAdvancedSettings(),
        ...(s.advancedSettings || {}),
      },
    })),
  });

  const openCreateModal = () => {
    setModalMode('create');
    setEditingId(null);
    setModalErr('');
    const firstSub = subjects[0]?._id || '';
    const firstSyl = syllabi.find((x) => (x.subjectId?._id || x.subjectId) === firstSub);
    setForm({
      name: '',
      subjectId: firstSub,
      syllabusId: firstSyl?._id || '',
      academicYear: config.academicYear || '',
      semester: subjects[0]?.semester || config.defaultSemester || '',
      examType: 'End Semester Examination',
      durationMinutes: config.defaultDurationMinutes || 120,
      totalMarks: 60,
      preventRepeatAcrossSets: true,
      status: 'approved',
      isPublished: true,
      sections: DEFAULT_SECTIONS.map((s) => ({ ...s })),
    });
    setModalOpen(true);
  };

  const openEditModal = async (patternId) => {
    setModalErr('');
    setErr('');
    try {
      const { data } = await api.get(`/patterns/${patternId}`);
      const p = data.pattern;
      setModalMode('edit');
      setEditingId(p._id);
      setForm(mapPatternToForm(p));
      setModalOpen(true);
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to load pattern details.');
    }
  };

  const openDuplicateModal = async (patternId) => {
    setModalErr('');
    setErr('');
    try {
      const { data } = await api.get(`/patterns/${patternId}`);
      const p = data.pattern;
      setModalMode('duplicate');
      setEditingId(null);
      setForm(mapPatternToForm(p, `${p.name} (Copy)`));
      setModalOpen(true);
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to duplicate pattern.');
    }
  };

  const updateSection = (idx, patch) => {
    setForm((f) => {
      const next = [...f.sections];
      const updated = { ...next[idx], ...patch };

      if (updated.selectionType === 'Compulsory') {
        updated.compulsoryCount = Number(updated.numQuestions || 1);
      } else if (Number(updated.compulsoryCount) > Number(updated.numQuestions)) {
        updated.compulsoryCount = Number(updated.numQuestions || 1);
      }

      next[idx] = updated;
      return { ...f, sections: next };
    });
  };

  const moveSection = (idx, dir) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= form.sections.length) return;
    setForm((f) => {
      const next = [...f.sections];
      [next[idx], next[targetIdx]] = [next[targetIdx], next[idx]];
      return { ...f, sections: next };
    });
  };

  const deleteSection = (idx) => {
    if (form.sections.length <= 1) {
      setModalErr('A paper pattern must have at least one question group.');
      return;
    }
    setForm((f) => ({
      ...f,
      sections: f.sections.filter((_, i) => i !== idx),
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setModalErr('');
    setMsg('');

    if (!form.name.trim()) {
      setModalErr('Pattern Name is required.');
      return;
    }
    for (let i = 0; i < form.sections.length; i++) {
      const sec = form.sections[i];
      const qName = String(sec.sectionName || '').trim();
      if (!qName) {
        setModalErr(`Question ${i + 1}: Question Name must not be empty.`);
        return;
      }
      if (!String(sec.questionType || '').trim()) {
        setModalErr(`Question ${qName}: Question Type must not be empty.`);
        return;
      }
      if (Number(sec.numQuestions) < 1 || Number(sec.compulsoryCount) < 1) {
        setModalErr(`Question ${qName}: question counts must be at least 1.`);
        return;
      }
      if (Number(sec.compulsoryCount) > Number(sec.numQuestions)) {
        setModalErr(`Question ${qName}: Questions to Attempt cannot exceed Available Questions.`);
        return;
      }
      if (Number(sec.marksPerQuestion) <= 0) {
        setModalErr(`Question ${qName}: Marks Per Question must be greater than zero.`);
        return;
      }
      const adv = sec.advancedSettings || {};
      if (adv.difficultyDistribution?.enabled) {
        const dSum =
          Number(adv.difficultyDistribution.Easy || 0) +
          Number(adv.difficultyDistribution.Medium || 0) +
          Number(adv.difficultyDistribution.Hard || 0);
        if (dSum !== Number(sec.compulsoryCount)) {
          setModalErr(
            `Question ${qName}: Difficulty distribution total (${dSum}) must match Questions to Attempt (${sec.compulsoryCount}).`
          );
          return;
        }
      }
      if (adv.unitDistribution?.enabled) {
        const uSum = (adv.unitDistribution.units || []).reduce((s, u) => s + Number(u.count || 0), 0);
        if (uSum !== Number(sec.numQuestions)) {
          setModalErr(
            `Question ${qName}: Unit-wise distribution total (${uSum}) must match Available Questions (${sec.numQuestions}).`
          );
          return;
        }
      }
    }
    if (computedTotal !== Number(form.totalMarks)) {
      setModalErr(
        `Declared Total Marks (${form.totalMarks}) must match Calculated Paper Total (${computedTotal}).`
      );
      return;
    }

    setSaving(true);
    try {
      if (modalMode === 'edit' && editingId) {
        const { data } = await api.put(`/patterns/${editingId}`, form);
        setMsg(data.message || 'Paper pattern updated successfully.');
      } else {
        const { data } = await api.post('/patterns', form);
        setMsg(data.message || 'Paper pattern created successfully.');
      }
      setModalOpen(false);
      load();
    } catch (error) {
      setModalErr(error.response?.data?.message || 'Failed to save paper pattern.');
    } finally {
      setSaving(false);
    }
  };

  const approvePattern = async (id) => {
    try {
      const { data } = await api.patch(`/patterns/${id}/publish`);
      setMsg(data.message || 'Pattern published to teachers.');
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Publish failed.');
    }
  };

  const toggleActive = async (id) => {
    try {
      const { data } = await api.patch(`/patterns/${id}/toggle-active`);
      setMsg(data.message);
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Status toggle failed.');
    }
  };

  const openVersions = async (p) => {
    setVersionsModal(p);
    const { data } = await api.get(`/patterns/${p._id}/versions`);
    setVersionsList(data.versions || []);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setErr('');
    try {
      const { data } = await api.delete(`/patterns/${deleteTarget._id}`);
      setMsg(data.message);
      setDeleteTarget(null);
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Delete failed.');
      setDeleteTarget(null);
    }
  };

  const filteredSyllabi = syllabi.filter((s) => (s.subjectId?._id || s.subjectId) === form.subjectId);

  const getSelectionSummary = (sections = []) => {
    const types = new Set(
      sections.map((s) => s.selectionType || ((s.optionalCount || 0) > 0 ? 'Optional' : 'Compulsory'))
    );
    return Array.from(types).join(', ');
  };

  if (loading) return <LoadingSpinner />;

  const modalTitle =
    modalMode === 'edit'
      ? 'Edit Paper Pattern'
      : modalMode === 'duplicate'
      ? 'Duplicate Paper Pattern (Create New)'
      : 'Create Paper Pattern';

  return (
    <div>
      <PageHeader
        title="Examination Paper Patterns"
        subtitle="Configure, edit, duplicate, and manage question structures, optional choices, and marks distribution"
        actions={
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800"
          >
            <Plus className="w-4 h-4" /> Create Pattern
          </button>
        }
      />

      <AlertBanner type="error" message={err} onClose={() => setErr('')} />
      <AlertBanner type="success" message={msg} onClose={() => setMsg('')} />

      {/* Professional Pattern List Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Pattern Name</th>
                <th className="px-4 py-3">Subject</th>
                <th className="px-4 py-3">Syllabus</th>
                <th className="px-4 py-3">Duration</th>
                <th className="px-4 py-3">Total Marks</th>
                <th className="px-4 py-3">Questions</th>
                <th className="px-4 py-3">Selection Types</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {patterns.map((p) => (
                <tr key={p._id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-semibold text-slate-900">
                    {p.name}
                    {p.paperUsageCount > 0 && (
                      <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-medium">
                        {p.paperUsageCount} paper(s)
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {p.subjectId?.code} - {p.subjectId?.name}
                  </td>
                  <td className="px-4 py-3 text-slate-600">v{p.syllabusVersion}</td>
                  <td className="px-4 py-3 text-slate-600">{p.durationMinutes} mins</td>
                  <td className="px-4 py-3 font-bold text-blue-900">{p.totalMarks}</td>
                  <td className="px-4 py-3 text-slate-700">{p.sections?.length || 0}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">{getSelectionSummary(p.sections)}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-col gap-1">
                      <StatusBadge status={p.isPublished ? 'Published' : p.status} />
                      <span className={`text-[10px] font-semibold ${p.isActive !== false ? 'text-emerald-700' : 'text-rose-600'}`}>
                        v{p.version || '1.0'} • {p.isActive !== false ? 'Active' : 'Inactive'} • {p.assignedTeacherCount || 0} teacher(s)
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                    {new Date(p.createdAt).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      {!p.isPublished && (
                        <button
                          onClick={() => approvePattern(p._id)}
                          title="Publish Pattern to Teachers"
                          className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-50"
                        >
                          <Send className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        onClick={() => toggleActive(p._id)}
                        title={p.isActive !== false ? 'Deactivate Pattern' : 'Activate Pattern'}
                        className={`p-1.5 rounded-lg ${p.isActive !== false ? 'text-amber-600 hover:bg-amber-50' : 'text-emerald-600 hover:bg-emerald-50'}`}
                      >
                        <Power className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => openVersions(p)}
                        title="Version History"
                        className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
                      >
                        <History className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setViewPattern(p)}
                        title="View Pattern"
                        className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => openEditModal(p._id)}
                        title="Edit Pattern"
                        className="p-1.5 rounded-lg text-blue-700 hover:bg-blue-50"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => openDuplicateModal(p._id)}
                        title="Duplicate Pattern"
                        className="p-1.5 rounded-lg text-indigo-700 hover:bg-indigo-50"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setDeleteTarget(p)}
                        title="Delete / Archive Pattern"
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {patterns.length === 0 && (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-slate-500">
                    No paper patterns created yet. Click "Create Pattern" to get started.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit / Duplicate Pattern Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={modalTitle} maxWidth="max-w-4xl">
        <form onSubmit={handleSubmit} className="space-y-5">
          <AlertBanner type="error" message={modalErr} onClose={() => setModalErr('')} />

          {/* GENERAL SETTINGS */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-blue-900 border-b border-slate-100 pb-1.5">
              General Settings
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Pattern Name</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="End Semester 60M Pattern"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Subject</label>
                <select
                  required
                  value={form.subjectId}
                  onChange={(e) => {
                    const subId = e.target.value;
                    const syl = syllabi.find((x) => (x.subjectId?._id || x.subjectId) === subId);
                    setForm({ ...form, subjectId: subId, syllabusId: syl?._id || '' });
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  {subjects.map((s) => (
                    <option key={s._id} value={s._id}>{s.code} - {s.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Academic Year</label>
                <input
                  type="text"
                  value={form.academicYear}
                  onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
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
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Exam Type</label>
                <input
                  type="text"
                  value={form.examType}
                  onChange={(e) => setForm({ ...form, examType: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Department</label>
                <input
                  type="text"
                  disabled
                  value={user?.departmentName || 'Current Department'}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Syllabus Version</label>
                <select
                  required
                  value={form.syllabusId}
                  onChange={(e) => setForm({ ...form, syllabusId: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  {filteredSyllabi.length === 0 && <option value="">No syllabus</option>}
                  {filteredSyllabi.map((sy) => (
                    <option key={sy._id} value={sy._id}>v{sy.version} - {sy.title}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Duration (mins)</label>
                <input
                  type="number"
                  min={15}
                  required
                  value={form.durationMinutes}
                  onChange={(e) => setForm({ ...form, durationMinutes: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Declared Total Marks</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={form.totalMarks}
                  onChange={(e) => setForm({ ...form, totalMarks: Number(e.target.value) })}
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
                  <option value="approved">Approved</option>
                  <option value="draft">Draft</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={!!form.preventRepeatAcrossSets}
                onChange={(e) => setForm({ ...form, preventRepeatAcrossSets: e.target.checked })}
              />
              Prevent repeated questions across Set A, Set B, and Set C
            </label>
          </div>

          {/* QUESTION SETTINGS */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-blue-900">
                  Question Settings
                </h4>
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 mt-1">
                  <span>
                    Declared Marks: <strong>{Number(form.totalMarks || 0)}</strong>
                  </span>
                  <span>
                    Calculated Paper Total:{' '}
                    <strong className={computedTotal === Number(form.totalMarks) ? 'text-emerald-700' : 'text-rose-600'}>
                      {computedTotal} Marks
                    </strong>
                  </span>
                  <span>
                    Difference:{' '}
                    <strong
                      className={
                        Number(form.totalMarks || 0) - computedTotal === 0 ? 'text-emerald-700' : 'text-rose-600'
                      }
                    >
                      {Number(form.totalMarks || 0) - computedTotal}
                    </strong>
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setForm((f) => ({
                    ...f,
                    sections: [
                      ...f.sections,
                      {
                        sectionName: String.fromCharCode(65 + f.sections.length),
                        title: `Question ${String.fromCharCode(65 + f.sections.length)}`,
                        questionType: 'Short Answer',
                        selectionType: 'Compulsory',
                        numQuestions: 2,
                        compulsoryCount: 2,
                        marksPerQuestion: 5,
                        instructions: '',
                        internalChoices: '',
                        advancedSettings: createDefaultAdvancedSettings(),
                      },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-50 text-blue-800 text-xs font-semibold hover:bg-blue-100"
              >
                <Plus className="w-3.5 h-3.5" /> Add Question
              </button>
            </div>

            <div className="space-y-3">
              {form.sections.map((sec, idx) => (
                <QuestionPatternCard
                  key={idx}
                  sec={sec}
                  idx={idx}
                  totalCount={form.sections.length}
                  syllabusUnits={filteredSyllabi.find((s) => s._id === form.syllabusId)?.units || []}
                  questionTypes={config.questionTypes || []}
                  onUpdate={updateSection}
                  onMove={moveSection}
                  onDelete={deleteSection}
                />
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-lg bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800 disabled:opacity-60"
            >
              {saving
                ? 'Saving...'
                : modalMode === 'edit'
                ? 'Save Changes'
                : modalMode === 'duplicate'
                ? 'Create Duplicate Pattern'
                : 'Save Pattern'}
            </button>
          </div>
        </form>
      </Modal>

      {/* View Pattern Modal */}
      <Modal open={!!viewPattern} onClose={() => setViewPattern(null)} title={viewPattern?.name || 'Pattern Details'} maxWidth="max-w-2xl">
        {viewPattern && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              <p>Subject: <strong>{viewPattern.subjectId?.code} - {viewPattern.subjectId?.name}</strong></p>
              <p>Syllabus Version: <strong>v{viewPattern.syllabusVersion}</strong></p>
              <p>Duration: <strong>{viewPattern.durationMinutes} mins</strong></p>
              <p>Total Marks: <strong>{viewPattern.totalMarks}</strong></p>
            </div>
            <div className="space-y-2">
              {viewPattern.sections.map((s) => (
                <div key={s.sectionName} className="p-3 rounded-lg border border-slate-200 text-xs space-y-1">
                  <div className="flex justify-between font-bold text-slate-900">
                    <span>Question {s.sectionName} ({s.questionType}) • {s.selectionType || 'Compulsory'}</span>
                    <span className="text-blue-900">
                      Attempt {s.compulsoryCount} of {s.numQuestions} × {s.marksPerQuestion}m = {s.totalSectionMarks}m
                    </span>
                  </div>
                  {s.instructions && <p className="text-slate-600">Instructions: {s.instructions}</p>}
                  {s.internalChoices && <p className="text-indigo-700">Internal Choices: {s.internalChoices}</p>}
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>

      {/* Version History Modal */}
      <Modal
        open={!!versionsModal}
        onClose={() => setVersionsModal(null)}
        title={`Version History: ${versionsModal?.name}`}
        maxWidth="max-w-2xl"
      >
        <div className="space-y-3">
          {versionsList.map((v) => (
            <div key={v._id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 text-xs space-y-1">
              <div className="flex justify-between font-bold text-slate-900">
                <span>Version v{v.versionLabel} ({v.totalMarks} Marks • {v.durationMinutes} mins)</span>
                <span className="text-slate-500">{new Date(v.publishedAt).toLocaleString()}</span>
              </div>
              <p className="text-slate-600">{v.changeNote || 'Published version'} • {v.sections?.length || 0} question group(s)</p>
            </div>
          ))}
          {versionsList.length === 0 && (
            <p className="text-sm text-slate-500 text-center py-4">No version snapshots recorded yet.</p>
          )}
        </div>
      </Modal>

      {/* Delete / Safe Archive Confirmation Modal */}
      <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="Delete Paper Pattern" maxWidth="max-w-md">
        {deleteTarget && (
          <div className="space-y-4">
            {deleteTarget.paperUsageCount > 0 ? (
              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                <AlertTriangle className="w-5 h-5 shrink-0 text-amber-600" />
                <div>
                  <p className="font-bold">Pattern is in use by {deleteTarget.paperUsageCount} generated paper(s)</p>
                  <p className="mt-1">
                    To preserve historical examination records, confirming will safely <strong>archive</strong> "{deleteTarget.name}" instead of permanently deleting it.
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-700">
                Are you sure you want to permanently delete the paper pattern <strong>"{deleteTarget.name}"</strong>? This action cannot be undone.
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm"
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700"
              >
                {deleteTarget.paperUsageCount > 0 ? 'Archive Pattern' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
