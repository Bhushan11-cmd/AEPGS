import { useState, useEffect } from 'react';
import { Check, X, AlertTriangle, CheckCheck, RotateCcw } from 'lucide-react';
import api from '../../services/api';
import { PageHeader, StatusBadge, LoadingSpinner, AlertBanner } from '../../components/UI';

export default function QuestionReviewPage() {
  const [questions, setQuestions] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState('Pending');
  const [filterSubject, setFilterSubject] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [msg, setMsg] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const [qRes, sRes] = await Promise.all([
        api.get('/questions', {
          params: {
            ...(filterStatus ? { approvalStatus: filterStatus } : {}),
            ...(filterSubject ? { subjectId: filterSubject } : {}),
          },
        }),
        api.get('/department/subjects'),
      ]);
      setQuestions(qRes.data.questions || []);
      setSubjects(sRes.data.subjects || []);
      setSelectedIds([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [filterStatus, filterSubject]);

  const reviewOne = async (id, approvalStatus) => {
    const reviewComment =
      approvalStatus !== 'Approved' ? prompt(`Enter comment for ${approvalStatus}:`) || '' : '';
    const { data } = await api.patch(`/questions/${id}/review`, { approvalStatus, reviewComment });
    setMsg(data.message);
    load();
  };

  const bulkReview = async (approvalStatus) => {
    if (selectedIds.length === 0) return;
    const reviewComment =
      approvalStatus !== 'Approved'
        ? prompt(`Enter review comment for ${selectedIds.length} selected question(s):`) || ''
        : '';
    const { data } = await api.post('/questions/bulk-review', {
      questionIds: selectedIds,
      approvalStatus,
      reviewComment,
    });
    setMsg(data.message);
    load();
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const allSelected = questions.length > 0 && selectedIds.length === questions.length;
  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(questions.map((q) => q._id));
    }
  };

  return (
    <div>
      <PageHeader
        title="Department Question Bank Review"
        subtitle="Review teacher-submitted questions, check similarity warnings, and approve into the shared bank"
        actions={
          selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => bulkReview('Approved')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
              >
                <CheckCheck className="w-4 h-4" /> Approve Selected ({selectedIds.length})
              </button>
              <button
                onClick={() => bulkReview('Needs Revision')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Revise ({selectedIds.length})
              </button>
              <button
                onClick={() => bulkReview('Rejected')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
              >
                <X className="w-4 h-4" /> Reject ({selectedIds.length})
              </button>
            </div>
          )
        }
      />

      <AlertBanner type="success" message={msg} onClose={() => setMsg('')} />

      <div className="flex flex-wrap items-center justify-between gap-3 mb-5 bg-white p-4 rounded-xl border border-slate-200">
        <div className="flex flex-wrap items-center gap-3">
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
            value={filterSubject}
            onChange={(e) => setFilterSubject(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
          >
            <option value="">All Subjects</option>
            {subjects.map((s) => (
              <option key={s._id} value={s._id}>{s.code} - {s.name}</option>
            ))}
          </select>
        </div>

        {selectedIds.length > 0 && (
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span className="font-semibold text-blue-900">{selectedIds.length} of {questions.length} selected</span>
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

      {loading ? (
        <LoadingSpinner />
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
                        {q.subjectId?.code} • Unit {q.unitNumber} • {q.topic}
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
                    <p className="text-xs text-slate-500 mt-1">Submitted by: {q.createdBy?.name} ({q.language})</p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {q.approvalStatus !== 'Approved' && (
                    <button
                      onClick={() => reviewOne(q._id, 'Approved')}
                      className="p-2 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                      title="Approve"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    onClick={() => reviewOne(q._id, 'Needs Revision')}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-700 text-xs font-semibold hover:bg-amber-100"
                  >
                    Revise
                  </button>
                  <button
                    onClick={() => reviewOne(q._id, 'Rejected')}
                    className="p-2 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100"
                    title="Reject"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
            );
          })}
          {questions.length === 0 && (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
              No questions match the current filters.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
