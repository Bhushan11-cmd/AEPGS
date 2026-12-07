import { useState, useEffect, useCallback } from 'react';
import {
  Check,
  X,
  AlertTriangle,
  CheckCheck,
  RotateCcw,
  BookOpen,
  ArrowLeft,
  Eye,
  Layers,
  CheckCircle2,
  Clock,
  XCircle,
  Search,
  Trash2,
} from 'lucide-react';
import api from '../../services/api';
import { PageHeader, StatusBadge, Modal, LoadingSpinner, EmptyState, AlertBanner } from '../../components/UI';

export default function QuestionReviewPage() {
  const [subjects, setSubjects] = useState([]);
  const [subjectsLoading, setSubjectsLoading] = useState(true);

  const [selectedSubject, setSelectedSubject] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [questionsLoading, setQuestionsLoading] = useState(false);

  const [filterStatus, setFilterStatus] = useState('Pending');
  const [filterUnit, setFilterUnit] = useState('');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);

  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [clearBankOpen, setClearBankOpen] = useState(false);
  const [clearingBank, setClearingBank] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadSubjects = useCallback(async () => {
    setSubjectsLoading(true);
    try {
      const { data } = await api.get('/department/subjects');
      const active = (data.subjects || []).filter((s) => s.status !== 'archived');
      setSubjects(active);
      setSelectedSubject((prev) => {
        if (!prev) return null;
        return active.find((s) => s._id === prev._id) || prev;
      });
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to load department subjects.');
    } finally {
      setSubjectsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSubjects();
  }, [loadSubjects]);

  const loadQuestions = useCallback(async () => {
    if (!selectedSubject?._id) return;
    setQuestionsLoading(true);
    try {
      const { data } = await api.get('/questions', {
        params: {
          subjectId: selectedSubject._id,
          ...(filterStatus ? { approvalStatus: filterStatus } : {}),
          ...(filterUnit ? { unitNumber: filterUnit } : {}),
          ...(search.trim() ? { search: search.trim() } : {}),
        },
      });
      setQuestions(data.questions || []);
      setSelectedIds([]);
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to load questions.');
    } finally {
      setQuestionsLoading(false);
    }
  }, [selectedSubject?._id, filterStatus, filterUnit, search]);

  useEffect(() => {
    if (selectedSubject?._id) {
      loadQuestions();
    }
  }, [selectedSubject?._id, loadQuestions]);

  const openSubjectReview = (sub) => {
    setErr('');
    setMsg('');
    const pendingCount = (sub.questionStats?.pending || 0) + (sub.questionStats?.needsRevision || 0);
    setFilterStatus(pendingCount > 0 ? 'Pending' : '');
    setFilterUnit('');
    setSearch('');
    setSelectedIds([]);
    setQuestions([]);
    setSelectedSubject(sub);
  };

  const handleBackToSubjects = () => {
    setSelectedSubject(null);
    setQuestions([]);
    setSelectedIds([]);
  };

  const reviewOne = async (id, approvalStatus) => {
    const reviewComment =
      approvalStatus !== 'Approved' ? prompt(`Enter comment for ${approvalStatus}:`) || '' : '';
    setErr('');
    try {
      const { data } = await api.patch(`/questions/${id}/review`, { approvalStatus, reviewComment });
      setMsg(data.message);
      await Promise.all([loadSubjects(), loadQuestions()]);
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to review question.');
    }
  };

  const bulkReview = async (approvalStatus) => {
    if (selectedIds.length === 0) return;
    const reviewComment =
      approvalStatus !== 'Approved'
        ? prompt(`Enter review comment for ${selectedIds.length} selected question(s):`) || ''
        : '';
    setErr('');
    try {
      const { data } = await api.post('/questions/bulk-review', {
        questionIds: selectedIds,
        approvalStatus,
        reviewComment,
      });
      setMsg(data.message);
      await Promise.all([loadSubjects(), loadQuestions()]);
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to perform bulk review.');
    }
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const confirmSingleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setErr('');
    try {
      const { data } = await api.delete(`/questions/${deleteTarget._id}`);
      setMsg(data.message || 'Question deleted.');
      setDeleteTarget(null);
      await Promise.all([loadSubjects(), loadQuestions()]);
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to delete question.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const confirmBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    setBulkDeleting(true);
    setErr('');
    try {
      const { data } = await api.post('/questions/bulk-delete', { questionIds: selectedIds });
      setMsg(data.message || `${data.deletedCount || selectedIds.length} question(s) deleted.`);
      setBulkDeleteOpen(false);
      setSelectedIds([]);
      await Promise.all([loadSubjects(), loadQuestions()]);
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to delete selected questions.');
      setBulkDeleteOpen(false);
    } finally {
      setBulkDeleting(false);
    }
  };

  const hasAnyDepartmentQuestions = subjects.some((s) => (s.questionStats?.total || 0) > 0);
  const hasSelectedSubjectQuestions =
    selectedSubject && ((selectedSubject.questionStats?.total || 0) > 0 || questions.length > 0);

  const confirmClearQuestionBank = async () => {
    setClearingBank(true);
    setErr('');
    setMsg('');
    try {
      const payload = selectedSubject ? { subjectId: selectedSubject._id } : {};
      const { data } = await api.post('/questions/clear', payload);
      setMsg(data.message || 'Question bank cleared.');
      setClearBankOpen(false);
      setSelectedIds([]);
      await loadSubjects();
      if (selectedSubject) await loadQuestions();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to clear question bank.');
      setClearBankOpen(false);
    } finally {
      setClearingBank(false);
    }
  };

  const allSelected = questions.length > 0 && selectedIds.length === questions.length;
  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(questions.map((q) => q._id));
    }
  };

  if (subjectsLoading) return <LoadingSpinner label="Loading department subjects..." />;

  return (
    <div>
      <PageHeader
        title={
          selectedSubject
            ? `${selectedSubject.code} — ${selectedSubject.name}`
            : 'Department Question Bank Review'
        }
        subtitle={
          selectedSubject
            ? 'Review teacher-submitted questions, check similarity warnings, and approve into the shared bank'
            : 'Select a subject below to review its submitted questions and approval status'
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
            {selectedSubject && selectedIds.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => bulkReview('Approved')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                >
                  <CheckCheck className="w-4 h-4" /> Approve Selected ({selectedIds.length})
                </button>
                <button
                  type="button"
                  onClick={() => bulkReview('Needs Revision')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Revise ({selectedIds.length})
                </button>
                <button
                  type="button"
                  onClick={() => bulkReview('Rejected')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                >
                  <X className="w-4 h-4" /> Reject ({selectedIds.length})
                </button>
                <button
                  type="button"
                  onClick={() => setBulkDeleteOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-rose-300 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100"
                >
                  <Trash2 className="w-4 h-4" /> Delete Selected ({selectedIds.length})
                </button>
              </>
            )}
            {(selectedSubject ? hasSelectedSubjectQuestions : hasAnyDepartmentQuestions) && (
              <button
                type="button"
                onClick={() => setClearBankOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-rose-300 bg-white text-rose-700 text-xs font-semibold hover:bg-rose-50"
              >
                <Trash2 className="w-4 h-4" />
                {selectedSubject ? 'Clear Subject Bank' : 'Clear All Question Review'}
              </button>
            )}
          </div>
        }
      />

      <AlertBanner type="error" message={err} onClose={() => setErr('')} />
      <AlertBanner type="success" message={msg} onClose={() => setMsg('')} />

      {/* VIEW 1: SUBJECT-WISE CARDS */}
      {!selectedSubject ? (
        subjects.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="No subjects found"
            description="Create subjects in your department first so teachers can submit questions for review."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {subjects.map((sub) => {
              const stats = sub.questionStats || {};
              const pendingTotal = (stats.pending ?? 0) + (stats.needsRevision ?? 0);
              return (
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
                        {(sub.courseProgram || sub.semester) && (
                          <span className="ml-2 text-xs text-slate-500">
                            {[sub.courseProgram, sub.semester].filter(Boolean).join(' • ')}
                          </span>
                        )}
                        <h3 className="text-base font-bold text-slate-900 mt-2">{sub.name}</h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {sub.assignedTeachers?.length || 0} assigned teacher
                          {(sub.assignedTeachers?.length || 0) === 1 ? '' : 's'}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 my-4 text-xs">
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                        <div className="flex items-center gap-1.5 text-slate-500 mb-0.5">
                          <Layers className="w-3.5 h-3.5 text-blue-700" />
                          <span>Total</span>
                        </div>
                        <p className="text-lg font-bold text-slate-900">{stats.total ?? 0}</p>
                      </div>
                      <div className="p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-100">
                        <div className="flex items-center gap-1.5 text-emerald-700 mb-0.5">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approved</span>
                        </div>
                        <p className="text-lg font-bold text-emerald-800">{stats.approved ?? 0}</p>
                      </div>
                      <div className="p-2.5 rounded-lg bg-amber-50/70 border border-amber-100">
                        <div className="flex items-center gap-1.5 text-amber-700 mb-0.5">
                          <Clock className="w-3.5 h-3.5" />
                          <span>Pending Review</span>
                        </div>
                        <p className="text-lg font-bold text-amber-800">{pendingTotal}</p>
                      </div>
                      <div className="p-2.5 rounded-lg bg-rose-50/70 border border-rose-100">
                        <div className="flex items-center gap-1.5 text-rose-700 mb-0.5">
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Rejected</span>
                        </div>
                        <p className="text-lg font-bold text-rose-800">{stats.rejected ?? 0}</p>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openSubjectReview(sub)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800 transition-colors"
                  >
                    <Eye className="w-4 h-4" />
                    {pendingTotal > 0 ? `Review Questions (${pendingTotal} Pending)` : 'View Questions'}
                  </button>
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* VIEW 2: SELECTED SUBJECT QUESTIONS */
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5 bg-white p-4 rounded-xl border border-slate-200">
            <div className="flex flex-wrap items-center gap-3 flex-1">
              {questions.length > 0 && (
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer hover:bg-slate-100">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleSelectAll}
                    className="w-4 h-4 rounded text-blue-900"
                  />
                  {allSelected ? 'Deselect All' : `Select All (${questions.length})`}
                </label>
              )}

              <div className="relative min-w-[200px] flex-1 max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search ID, topic, or text..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="">All Statuses</option>
                <option value="Pending">Pending</option>
                <option value="Approved">Approved</option>
                <option value="Needs Revision">Needs Revision</option>
                <option value="Rejected">Rejected</option>
              </select>

              <select
                value={filterUnit}
                onChange={(e) => setFilterUnit(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="">All Units</option>
                {[1, 2, 3, 4, 5, 6, 7, 8].map((u) => (
                  <option key={u} value={u}>
                    Unit {u}
                  </option>
                ))}
              </select>
            </div>

            {selectedIds.length > 0 && (
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <span className="font-semibold text-blue-900">
                  {selectedIds.length} of {questions.length} selected
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="text-slate-500 hover:text-slate-800 underline"
                >
                  Clear
                </button>
              </div>
            )}
          </div>

          {questionsLoading ? (
            <LoadingSpinner label="Loading subject questions..." />
          ) : (
            <div className="space-y-3">
              {questions.map((q) => {
                const isSelected = selectedIds.includes(q._id);
                return (
                  <div
                    key={q._id}
                    className={`rounded-xl border p-4 transition-colors ${
                      isSelected ? 'bg-blue-50/40 border-blue-400 ring-1 ring-blue-400/40' : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelect(q._id)}
                          className="mt-1 w-4 h-4 rounded text-blue-900 cursor-pointer"
                        />
                        <div>
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <span className="text-xs font-bold text-blue-800">{q.questionCode}</span>
                            <span className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                              {q.subjectId?.code || selectedSubject.code} • Unit {q.unitNumber} • {q.topic}
                            </span>
                            <span className="text-xs px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 font-medium">
                              {q.questionType} • {q.marks}m • {q.difficulty} • {q.bloomLevel}
                            </span>
                            <StatusBadge status={q.approvalStatus} />
                            {q.similarityStatus !== 'Unique' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-orange-50 text-orange-700 border border-orange-200">
                                <AlertTriangle className="w-3 h-3" /> {q.similarityStatus}
                              </span>
                            )}
                          </div>
                          <p className="text-sm font-medium text-slate-900">{q.questionText}</p>
                          <p className="text-xs text-slate-500 mt-1">
                            Submitted by: {q.createdBy?.name} ({q.language})
                          </p>
                          {q.reviewComment && (
                            <p className="text-xs text-amber-700 mt-1">Note: {q.reviewComment}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {q.approvalStatus !== 'Approved' && (
                          <button
                            type="button"
                            onClick={() => reviewOne(q._id, 'Approved')}
                            className="p-2 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            title="Approve"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => reviewOne(q._id, 'Needs Revision')}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-700 text-xs font-semibold hover:bg-amber-100"
                        >
                          Revise
                        </button>
                        <button
                          type="button"
                          onClick={() => reviewOne(q._id, 'Rejected')}
                          className="p-2 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100"
                          title="Reject"
                        >
                          <X className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(q)}
                          className="p-2 rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50"
                          title="Delete Question"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
              {questions.length === 0 && (
                <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
                  No questions match the current filters for this subject.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Single Delete Question Modal */}
      <Modal
        open={!!deleteTarget}
        onClose={() => !deleting && setDeleteTarget(null)}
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
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmSingleDelete}
                className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 disabled:opacity-60"
              >
                {deleting ? 'Deleting...' : 'Delete Question'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Bulk Delete Questions Modal */}
      <Modal
        open={bulkDeleteOpen}
        onClose={() => !bulkDeleting && setBulkDeleteOpen(false)}
        title="Confirm Bulk Question Deletion"
        maxWidth="max-w-md"
      >
        <div className="space-y-4 text-sm">
          <p className="text-slate-700">
            Are you sure you want to delete <strong>{selectedIds.length}</strong> selected question
            {selectedIds.length === 1 ? '' : 's'}? Questions already used in generated exam papers will be skipped
            safely.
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
              onClick={confirmBulkDelete}
              className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 disabled:opacity-60"
            >
              {bulkDeleting
                ? 'Deleting...'
                : `Delete ${selectedIds.length} Question${selectedIds.length === 1 ? '' : 's'}`}
            </button>
          </div>
        </div>
      </Modal>

      {/* Clear Question Bank Modal */}
      <Modal
        open={clearBankOpen}
        onClose={() => !clearingBank && setClearBankOpen(false)}
        title={selectedSubject ? `Clear ${selectedSubject.code} Question Bank` : 'Clear Question Bank Review'}
        maxWidth="max-w-md"
      >
        <div className="space-y-4 text-sm">
          <p className="text-slate-700">
            Are you sure you want to permanently clear{' '}
            <strong>
              {selectedSubject ? `all questions in ${selectedSubject.name}` : 'all question bank review records across your department'}
            </strong>
            ? Questions already referenced in generated exam papers will be preserved safely.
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
              onClick={confirmClearQuestionBank}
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
