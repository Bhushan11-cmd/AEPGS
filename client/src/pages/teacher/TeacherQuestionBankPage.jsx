import { useState, useEffect, useCallback } from 'react';
import {
  Plus,
  AlertTriangle,
  BookOpen,
  ArrowLeft,
  Eye,
  Edit3,
  Trash2,
  Search,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Clock,
  XCircle,
  Layers,
} from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useSystemConfig } from '../../hooks/useSystemConfig';
import { PageHeader, StatusBadge, Modal, LoadingSpinner, EmptyState, AlertBanner } from '../../components/UI';

const PAGE_SIZE = 10;

const createEmptyForm = (subjectId = '', syllabi = []) => {
  const syl = syllabi.find((x) => (x.subjectId?._id || x.subjectId) === subjectId);
  return {
    subjectId,
    syllabusId: syl?._id || '',
    syllabusVersion: syl?.version || '1.0',
    unitNumber: 1,
    topic: '',
    questionText: '',
    questionType: 'Short Answer',
    language: 'English',
    marks: 5,
    difficulty: 'Medium',
    bloomLevel: 'Understand',
    answer: '',
    markingRubric: '',
  };
};

export default function TeacherQuestionBankPage() {
  const { user } = useAuth();
  const { config } = useSystemConfig();
  const questionTypes = Array.from(new Set([...(config.questionTypes || []), 'Descriptive']));
  const difficultyLevels = config.difficultyLevels || [];
  const bloomLevels = config.bloomLevels || [];
  const languages = config.languages || [];
  const currentUserId = user?._id || user?.id;

  const [subjectSummaries, setSubjectSummaries] = useState([]);
  const [syllabi, setSyllabi] = useState([]);
  const [summaryLoading, setSummaryLoading] = useState(true);

  const [selectedSubject, setSelectedSubject] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [questionsLoading, setQuestionsLoading] = useState(false);
  const [pagination, setPagination] = useState({ total: 0, page: 1, totalPages: 1 });

  // Filters for selected subject view
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterUnit, setFilterUnit] = useState('');
  const [filterMarks, setFilterMarks] = useState('');
  const [filterDifficulty, setFilterDifficulty] = useState('');
  const [page, setPage] = useState(1);

  // Modals
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState(null);
  const [form, setForm] = useState(() => createEmptyForm());
  const [saving, setSaving] = useState(false);

  const [viewQuestion, setViewQuestion] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [clearBankOpen, setClearBankOpen] = useState(false);
  const [clearingBank, setClearingBank] = useState(false);

  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadSummaries = useCallback(async () => {
    setSummaryLoading(true);
    try {
      const [sumRes, sylRes] = await Promise.all([
        api.get('/teacher/question-bank-summary'),
        api.get('/syllabi'),
      ]);
      const subs = sumRes.data.subjects || [];
      setSubjectSummaries(subs);
      setSyllabi(sylRes.data.syllabi || []);
      // Sync selectedSubject stats if currently viewing one
      setSelectedSubject((prev) => {
        if (!prev) return null;
        return subs.find((s) => s._id === prev._id) || prev;
      });
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to load assigned subjects.');
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSummaries();
  }, [loadSummaries]);

  const loadQuestions = useCallback(async () => {
    if (!selectedSubject?._id) return;
    setQuestionsLoading(true);
    try {
      const { data } = await api.get('/questions', {
        params: {
          subjectId: selectedSubject._id,
          page,
          limit: PAGE_SIZE,
          ...(search.trim() ? { search: search.trim() } : {}),
          ...(filterStatus ? { approvalStatus: filterStatus } : {}),
          ...(filterUnit ? { unitNumber: filterUnit } : {}),
          ...(filterMarks ? { marks: filterMarks } : {}),
          ...(filterDifficulty ? { difficulty: filterDifficulty } : {}),
        },
      });
      setQuestions(data.questions || []);
      setPagination(data.pagination || { total: (data.questions || []).length, page: 1, totalPages: 1 });
      setSelectedIds([]);
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to load subject questions.');
    } finally {
      setQuestionsLoading(false);
    }
  }, [selectedSubject?._id, page, search, filterStatus, filterUnit, filterMarks, filterDifficulty]);

  useEffect(() => {
    if (selectedSubject?._id) {
      loadQuestions();
    }
  }, [selectedSubject?._id, loadQuestions]);

  const openSubjectQuestions = (subject) => {
    setErr('');
    setSearch('');
    setFilterStatus('');
    setFilterUnit('');
    setFilterMarks('');
    setFilterDifficulty('');
    setPage(1);
    setQuestions([]);
    setSelectedIds([]);
    setSelectedSubject(subject);
  };

  const handleBackToSubjects = () => {
    setSelectedSubject(null);
    setQuestions([]);
    setSelectedIds([]);
    setPage(1);
  };

  const openAddModal = () => {
    setErr('');
    setEditingQuestionId(null);
    const defaultSubId = selectedSubject?._id || subjectSummaries[0]?._id || '';
    setForm(createEmptyForm(defaultSubId, syllabi));
    setFormModalOpen(true);
  };

  const openEditModal = (q) => {
    setErr('');
    setEditingQuestionId(q._id);
    setForm({
      subjectId: q.subjectId?._id || q.subjectId || selectedSubject?._id || '',
      syllabusId: q.syllabusId || '',
      syllabusVersion: q.syllabusVersion || '1.0',
      unitNumber: q.unitNumber || 1,
      topic: q.topic || '',
      questionText: q.questionText || '',
      questionType: q.questionType || 'Short Answer',
      language: q.language || 'English',
      marks: q.marks || 5,
      difficulty: q.difficulty || 'Medium',
      bloomLevel: q.bloomLevel || 'Understand',
      answer: q.answer === '[Restricted]' ? '' : q.answer || '',
      markingRubric: q.markingRubric === '[Restricted]' ? '' : q.markingRubric || '',
    });
    setFormModalOpen(true);
  };

  const handleSaveQuestion = async (e) => {
    e.preventDefault();
    setErr('');
    if (!form.questionText.trim() || form.questionText.trim().length < 5) {
      setErr('Question Text is required (minimum 5 characters).');
      return;
    }
    if (!form.topic.trim()) {
      setErr('Topic is required.');
      return;
    }
    if (Number(form.marks) < 1 || Number(form.marks) > 100) {
      setErr('Marks must be a positive number between 1 and 100.');
      return;
    }

    setSaving(true);
    try {
      if (editingQuestionId) {
        const { data } = await api.put(`/questions/${editingQuestionId}`, form);
        setMsg(data.message || 'Question updated.');
      } else {
        const { data } = await api.post('/questions', form);
        setMsg(data.message || 'Question submitted.');
      }
      setFormModalOpen(false);
      await loadSummaries();
      if (selectedSubject?._id) {
        await loadQuestions();
      }
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to save question.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDeleteQuestion = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setErr('');
    try {
      const { data } = await api.delete(`/questions/${deleteTarget._id}`);
      setMsg(data.message || 'Question deleted.');
      setDeleteTarget(null);
      await loadSummaries();
      await loadQuestions();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to delete question.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const isOwnQuestion = (q) => String(q.createdBy?._id || q.createdBy) === String(currentUserId);
  const isDeletableQuestion = (q) => isOwnQuestion(q) && q.approvalStatus !== 'Approved';

  const deletableQuestions = questions.filter(isDeletableQuestion);
  const allDeletableSelected =
    deletableQuestions.length > 0 && deletableQuestions.every((q) => selectedIds.includes(q._id));

  const toggleSelect = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    if (allDeletableSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(deletableQuestions.map((q) => q._id));
    }
  };

  const confirmBulkDeleteQuestions = async () => {
    if (selectedIds.length === 0) return;
    setBulkDeleting(true);
    setErr('');
    try {
      const { data } = await api.post('/questions/bulk-delete', { questionIds: selectedIds });
      setMsg(data.message || `${data.deletedCount || selectedIds.length} question(s) deleted.`);
      setBulkDeleteOpen(false);
      const deletingEntirePage = selectedIds.length >= questions.length && page > 1;
      setSelectedIds([]);
      await loadSummaries();
      if (deletingEntirePage) {
        setPage((p) => Math.max(1, p - 1));
      } else {
        await loadQuestions();
      }
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to delete selected questions.');
      setBulkDeleteOpen(false);
    } finally {
      setBulkDeleting(false);
    }
  };

  const hasAnyTeacherQuestions = subjectSummaries.some((s) => (s.stats?.total || 0) > 0);
  const hasSelectedSubjectQuestions =
    selectedSubject && ((selectedSubject.stats?.total || 0) > 0 || questions.length > 0);

  const confirmClearTeacherQuestions = async () => {
    setClearingBank(true);
    setErr('');
    setMsg('');
    try {
      const payload = selectedSubject ? { subjectId: selectedSubject._id } : {};
      const { data } = await api.post('/questions/clear', payload);
      setMsg(data.message || 'Question bank cleared.');
      setClearBankOpen(false);
      setSelectedIds([]);
      setPage(1);
      await loadSummaries();
      if (selectedSubject) await loadQuestions();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to clear question bank.');
      setClearBankOpen(false);
    } finally {
      setClearingBank(false);
    }
  };

  if (summaryLoading) return <LoadingSpinner label="Loading assigned subjects..." />;

  return (
    <div>
      <PageHeader
        title={selectedSubject ? `${selectedSubject.code} — ${selectedSubject.name}` : 'Question Bank'}
        subtitle={
          selectedSubject
            ? 'Browse, filter, add, edit, and manage questions for this subject'
            : 'Select an assigned subject below to view or manage its question bank'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {selectedSubject && (
              <button
                type="button"
                onClick={handleBackToSubjects}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50"
              >
                <ArrowLeft className="w-4 h-4" /> Back to Subjects
              </button>
            )}
            {subjectSummaries.length > 0 && (
              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800"
              >
                <Plus className="w-4 h-4" /> Add Question
              </button>
            )}
            {(selectedSubject ? hasSelectedSubjectQuestions : hasAnyTeacherQuestions) && (
              <button
                type="button"
                onClick={() => setClearBankOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-rose-300 bg-rose-50 text-rose-700 text-sm font-semibold hover:bg-rose-100"
              >
                <Trash2 className="w-4 h-4" />
                {selectedSubject ? 'Clear Subject Questions' : 'Clear Question Bank'}
              </button>
            )}
          </div>
        }
      />

      <AlertBanner type="error" message={err} onClose={() => setErr('')} />
      <AlertBanner type="success" message={msg} onClose={() => setMsg('')} />

      {/* VIEW 1: SUBJECT-WISE QUESTION BANK DASHBOARD (Initial Page) */}
      {!selectedSubject ? (
        subjectSummaries.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="No assigned subjects"
            description="Ask your Department coordinator to assign subjects to your account before adding or viewing questions."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {subjectSummaries.map((sub) => (
              <div
                key={sub._id}
                className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs hover:shadow-sm transition-shadow flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div>
                      <span className="inline-block px-2.5 py-0.5 rounded-md bg-blue-50 text-blue-800 text-xs font-bold tracking-wide">
                        {sub.code}
                      </span>
                      {(sub.semester || sub.courseProgram) && (
                        <span className="ml-2 text-xs text-slate-500">
                          {[sub.courseProgram, sub.semester].filter(Boolean).join(' • ')}
                        </span>
                      )}
                      <h3 className="text-base font-bold text-slate-900 mt-2">{sub.name}</h3>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 my-4 text-xs">
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                      <div className="flex items-center gap-1.5 text-slate-500 mb-0.5">
                        <Layers className="w-3.5 h-3.5 text-blue-700" />
                        <span>Total</span>
                      </div>
                      <p className="text-lg font-bold text-slate-900">{sub.stats?.total ?? 0}</p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-100">
                      <div className="flex items-center gap-1.5 text-emerald-700 mb-0.5">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Approved</span>
                      </div>
                      <p className="text-lg font-bold text-emerald-800">{sub.stats?.approved ?? 0}</p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-amber-50/70 border border-amber-100">
                      <div className="flex items-center gap-1.5 text-amber-700 mb-0.5">
                        <Clock className="w-3.5 h-3.5" />
                        <span>Pending</span>
                      </div>
                      <p className="text-lg font-bold text-amber-800">
                        {(sub.stats?.pending ?? 0) + (sub.stats?.needsRevision ?? 0)}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-rose-50/70 border border-rose-100">
                      <div className="flex items-center gap-1.5 text-rose-700 mb-0.5">
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Rejected</span>
                      </div>
                      <p className="text-lg font-bold text-rose-800">{sub.stats?.rejected ?? 0}</p>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => openSubjectQuestions(sub)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800 transition-colors"
                >
                  <Eye className="w-4 h-4" />
                  View Questions
                </button>
              </div>
            ))}
          </div>
        )
      ) : (
        /* VIEW 2: SELECTED SUBJECT QUESTION BANK */
        <div className="space-y-4">
          {/* Search & Filters */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="lg:col-span-2 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search question ID, topic, or text..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <select
              value={filterStatus}
              onChange={(e) => {
                setFilterStatus(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="">All Statuses</option>
              <option value="Approved">Approved</option>
              <option value="Pending">Pending</option>
              <option value="Needs Revision">Needs Revision</option>
              <option value="Rejected">Rejected</option>
            </select>

            <select
              value={filterUnit}
              onChange={(e) => {
                setFilterUnit(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="">All Units</option>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((u) => (
                <option key={u} value={u}>
                  Unit {u}
                </option>
              ))}
            </select>

            <input
              type="number"
              min={1}
              max={100}
              value={filterMarks}
              onChange={(e) => {
                setFilterMarks(e.target.value);
                setPage(1);
              }}
              placeholder="Marks (e.g. 5)"
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />

            <select
              value={filterDifficulty}
              onChange={(e) => {
                setFilterDifficulty(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="">All Difficulties</option>
              <option value="Easy">Easy</option>
              <option value="Medium">Medium</option>
              <option value="Hard">Hard</option>
            </select>
          </div>

          {questionsLoading ? (
            <LoadingSpinner label="Loading questions..." />
          ) : questions.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="No matching questions found"
              description="Try clearing your filters or click Add Question to submit a new question for this subject."
            />
          ) : (
            <div className="space-y-3">
              {selectedIds.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-blue-50 border border-blue-200">
                  <div className="flex items-center gap-3 text-sm">
                    <span className="font-semibold text-blue-900">
                      {selectedIds.length} question{selectedIds.length === 1 ? '' : 's'} selected
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedIds([])}
                      className="text-xs font-medium text-blue-800 hover:underline"
                    >
                      Clear selection
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBulkDeleteOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Selected ({selectedIds.length})
                  </button>
                </div>
              )}

              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-3 w-10">
                          <input
                            type="checkbox"
                            checked={allDeletableSelected}
                            disabled={deletableQuestions.length === 0}
                            onChange={toggleSelectAll}
                            title={
                              deletableQuestions.length === 0
                                ? 'No deletable questions on this page'
                                : 'Select all deletable questions on this page'
                            }
                            className="w-4 h-4 rounded text-blue-900 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          />
                        </th>
                        <th className="px-4 py-3">Question ID</th>
                        <th className="px-4 py-3">Unit & Topic</th>
                        <th className="px-4 py-3">Question</th>
                        <th className="px-4 py-3">Type</th>
                        <th className="px-4 py-3">Marks</th>
                        <th className="px-4 py-3">Difficulty</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {questions.map((q) => {
                        const canModify = isDeletableQuestion(q);
                        const isSelected = selectedIds.includes(q._id);
                        return (
                          <tr key={q._id} className={isSelected ? 'bg-blue-50/40' : 'hover:bg-slate-50/70'}>
                            <td className="px-4 py-3">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                disabled={!canModify}
                                onChange={() => toggleSelect(q._id)}
                                title={
                                  canModify
                                    ? 'Select question'
                                    : isOwnQuestion(q)
                                      ? 'Approved questions cannot be deleted'
                                      : 'You can only delete your own questions'
                                }
                                className="w-4 h-4 rounded text-blue-900 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                              />
                            </td>
                            <td className="px-4 py-3 font-bold text-blue-900 whitespace-nowrap">
                            {q.questionCode}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className="font-medium text-slate-800">Unit {q.unitNumber}</span>
                            <p className="text-xs text-slate-500 truncate max-w-[160px]">{q.topic}</p>
                          </td>
                          <td className="px-4 py-3 max-w-md">
                            <p className="text-slate-900 line-clamp-2">{q.questionText}</p>
                            {q.similarityStatus !== 'Unique' && (
                              <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-orange-50 text-orange-700 border border-orange-200">
                                <AlertTriangle className="w-3 h-3" /> {q.similarityStatus}
                              </span>
                            )}
                            {q.reviewComment && (
                              <p className="text-xs text-amber-700 mt-1">Note: {q.reviewComment}</p>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-700">
                            {q.questionType}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap font-semibold text-slate-800">
                            {q.marks}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-700">
                            {q.difficulty}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <StatusBadge status={q.approvalStatus} />
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setViewQuestion(q)}
                                title="View Details"
                                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              {canModify && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(q)}
                                    title="Edit Question"
                                    className="p-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeleteTarget(q)}
                                    title="Delete Question"
                                    className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-slate-100 bg-slate-50/50 text-xs text-slate-600">
                <span>
                  Showing page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong> (
                  {pagination.total} total)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={pagination.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white disabled:opacity-50 hover:bg-slate-50"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> Previous
                  </button>
                  <button
                    type="button"
                    disabled={pagination.page >= pagination.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white disabled:opacity-50 hover:bg-slate-50"
                  >
                    Next <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Question Modal */}
      <Modal
        open={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        title={editingQuestionId ? 'Edit Question' : 'Add Individual Question'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveQuestion} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Subject</label>
              <select
                required
                disabled={!!editingQuestionId}
                value={form.subjectId}
                onChange={(e) => {
                  const sid = e.target.value;
                  const syl = syllabi.find((x) => (x.subjectId?._id || x.subjectId) === sid);
                  setForm({
                    ...form,
                    subjectId: sid,
                    syllabusId: syl?._id || '',
                    syllabusVersion: syl?.version || '1.0',
                  });
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white disabled:bg-slate-50"
              >
                {subjectSummaries.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.code} - {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Topic *</label>
              <input
                type="text"
                required
                value={form.topic}
                onChange={(e) => setForm({ ...form, topic: e.target.value })}
                placeholder="Normalization"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Question Text *</label>
            <textarea
              required
              rows={3}
              value={form.questionText}
              onChange={(e) => setForm({ ...form, questionText: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Unit</label>
              <input
                type="number"
                min={1}
                max={20}
                value={form.unitNumber}
                onChange={(e) => setForm({ ...form, unitNumber: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Marks</label>
              <input
                type="number"
                min={1}
                max={100}
                value={form.marks}
                onChange={(e) => setForm({ ...form, marks: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Type</label>
              <select
                value={form.questionType}
                onChange={(e) => {
                  if (e.target.value === '__custom__') {
                    const custom = window.prompt('Enter custom Question Type:', form.questionType || '');
                    if (custom && custom.trim()) {
                      setForm({ ...form, questionType: custom.trim() });
                    }
                  } else {
                    setForm({ ...form, questionType: e.target.value });
                  }
                }}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
              >
                {questionTypes.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
                {!questionTypes.includes(form.questionType) && form.questionType && (
                  <option value={form.questionType}>{form.questionType}</option>
                )}
                <option value="__custom__">+ Custom...</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Difficulty</label>
              <select
                value={form.difficulty}
                onChange={(e) => setForm({ ...form, difficulty: e.target.value })}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
              >
                {difficultyLevels.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Bloom</label>
              <select
                value={form.bloomLevel}
                onChange={(e) => setForm({ ...form, bloomLevel: e.target.value })}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
              >
                {bloomLevels.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Language</label>
              <select
                value={form.language}
                onChange={(e) => setForm({ ...form, language: e.target.value })}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
              >
                {languages.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Model Answer (Restricted)</label>
            <textarea
              rows={2}
              value={form.answer}
              onChange={(e) => setForm({ ...form, answer: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-blue-900 text-white text-sm font-semibold disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingQuestionId ? 'Save Changes' : 'Submit Question'}
            </button>
          </div>
        </form>
      </Modal>

      {/* View Question Details Modal */}
      <Modal
        open={!!viewQuestion}
        onClose={() => setViewQuestion(null)}
        title={`Question Details: ${viewQuestion?.questionCode || ''}`}
        maxWidth="max-w-2xl"
      >
        {viewQuestion && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <p>Subject: <strong>{viewQuestion.subjectId?.code || selectedSubject?.code}</strong></p>
              <p>Unit: <strong>Unit {viewQuestion.unitNumber}</strong></p>
              <p>Topic: <strong>{viewQuestion.topic}</strong></p>
              <p>Type: <strong>{viewQuestion.questionType}</strong></p>
              <p>Marks: <strong>{viewQuestion.marks}</strong></p>
              <p>Difficulty: <strong>{viewQuestion.difficulty}</strong></p>
              <p>Bloom Level: <strong>{viewQuestion.bloomLevel}</strong></p>
              <p>Language: <strong>{viewQuestion.language}</strong></p>
              <p>Status: <StatusBadge status={viewQuestion.approvalStatus} /></p>
            </div>

            <div>
              <h4 className="font-bold text-slate-800 mb-1">Question Text</h4>
              <p className="p-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 whitespace-pre-wrap">
                {viewQuestion.questionText}
              </p>
            </div>

            {viewQuestion.options?.length > 0 && (
              <div>
                <h4 className="font-bold text-slate-800 mb-1">Options</h4>
                <ul className="list-disc pl-5 space-y-1 text-slate-700">
                  {viewQuestion.options.map((opt, i) => (
                    <li key={i}>{opt}</li>
                  ))}
                </ul>
              </div>
            )}

            {viewQuestion.answer && (
              <div>
                <h4 className="font-bold text-slate-800 mb-1">Model Answer</h4>
                <p className="p-3 rounded-lg border border-slate-200 bg-slate-50 text-slate-800 whitespace-pre-wrap">
                  {viewQuestion.answer}
                </p>
              </div>
            )}

            {viewQuestion.reviewComment && (
              <div>
                <h4 className="font-bold text-amber-800 mb-1">Department Review Note</h4>
                <p className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-amber-900">
                  {viewQuestion.reviewComment}
                </p>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Confirm Question Deletion"
        maxWidth="max-w-md"
      >
        {deleteTarget && (
          <div className="space-y-4 text-sm">
            <p className="text-slate-700">
              Are you sure you want to delete question <strong>{deleteTarget.questionCode}</strong>? This action cannot
              be undone.
            </p>
            <p className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 line-clamp-3">
              {deleteTarget.questionText}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDeleteQuestion}
                className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 disabled:opacity-60"
              >
                {deleting ? 'Deleting...' : 'Delete Question'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Bulk Delete Confirmation Modal */}
      <Modal
        open={bulkDeleteOpen}
        onClose={() => !bulkDeleting && setBulkDeleteOpen(false)}
        title="Confirm Bulk Question Deletion"
        maxWidth="max-w-md"
      >
        <div className="space-y-4 text-sm">
          <p className="text-slate-700">
            Are you sure you want to delete <strong>{selectedIds.length}</strong> selected question
            {selectedIds.length === 1 ? '' : 's'}? This action cannot be undone.
          </p>
          <div className="flex flex-wrap gap-1.5 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
            {questions
              .filter((q) => selectedIds.includes(q._id))
              .slice(0, 8)
              .map((q) => (
                <span key={q._id} className="px-2 py-0.5 rounded bg-white border border-slate-200 font-semibold text-slate-700">
                  {q.questionCode}
                </span>
              ))}
            {selectedIds.length > 8 && (
              <span className="px-2 py-0.5 text-slate-500">+{selectedIds.length - 8} more</span>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={bulkDeleting}
              onClick={() => setBulkDeleteOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={bulkDeleting}
              onClick={confirmBulkDeleteQuestions}
              className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 disabled:opacity-60"
            >
              {bulkDeleting ? 'Deleting...' : `Delete ${selectedIds.length} Question${selectedIds.length === 1 ? '' : 's'}`}
            </button>
          </div>
        </div>
      </Modal>

      {/* Clear Question Bank Modal */}
      <Modal
        open={clearBankOpen}
        onClose={() => !clearingBank && setClearBankOpen(false)}
        title={selectedSubject ? `Clear ${selectedSubject.code} Questions` : 'Clear My Question Bank'}
        maxWidth="max-w-md"
      >
        <div className="space-y-4 text-sm">
          <p className="text-slate-700">
            Are you sure you want to delete{' '}
            <strong>
              {selectedSubject ? `your non-approved questions in ${selectedSubject.name}` : 'all your non-approved questions across assigned subjects'}
            </strong>
            ? Approved questions or questions used in generated papers are preserved safely.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={clearingBank}
              onClick={() => setClearBankOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={clearingBank}
              onClick={confirmClearTeacherQuestions}
              className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 disabled:opacity-60"
            >
              {clearingBank ? 'Clearing...' : 'Clear Question Bank'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
