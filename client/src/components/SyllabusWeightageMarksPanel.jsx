import { useState, useEffect, useCallback, Fragment } from 'react';
import {
  Save,
  Sparkles,
  CheckCircle2,
  Send,
  History,
  RotateCcw,
  ChevronDown,
  ChevronRight,
  AlertTriangle,
  ArrowRight,
} from 'lucide-react';
import api from '../services/api';
import { StatusBadge, Modal, AlertBanner, LoadingSpinner } from './UI';

const CHART_COLORS = [
  '#1e3a8a',
  '#2563eb',
  '#0d9488',
  '#d97706',
  '#7c3aed',
  '#dc2626',
  '#0891b2',
  '#4f46e5',
];

const SOURCE_BADGES = {
  official_pdf: { label: 'Official PDF', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  ai_suggested: { label: 'AI Recommended', cls: 'bg-purple-100 text-purple-800 border-purple-200' },
  manual: { label: 'Manual', cls: 'bg-blue-50 text-blue-800 border-blue-200' },
  none: { label: 'Not Set', cls: 'bg-slate-100 text-slate-500 border-slate-200' },
};

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

function SourceBadge({ source }) {
  const meta = SOURCE_BADGES[source] || SOURCE_BADGES.none;
  return (
    <span className={`inline-block px-1.5 py-0.5 rounded border text-[9px] font-bold ${meta.cls}`}>
      {meta.label}
    </span>
  );
}

/** Pure SVG Donut Chart for Unit-wise Syllabus Weightage (%) */
function WeightageDonutChart({ units = [] }) {
  const data = units
    .map((u, idx) => ({
      label: `U${u.unitNumber}`,
      value: Math.max(0, Number(u.weightagePercentage) || 0),
      color: CHART_COLORS[idx % CHART_COLORS.length],
    }))
    .filter((d) => d.value > 0);
  const total = round2(data.reduce((s, d) => s + d.value, 0));

  if (total === 0) {
    return (
      <div className="h-44 flex items-center justify-center text-xs text-slate-400">
        Enter unit weightage (%) to preview chart
      </div>
    );
  }

  const r = 56;
  const c = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 140 140" className="w-36 h-36 shrink-0 -rotate-90">
        <circle cx="70" cy="70" r={r} fill="none" stroke="#e2e8f0" strokeWidth="18" />
        {data.map((d) => {
          const pct = d.value / Math.max(100, total);
          const dash = pct * c;
          const el = (
            <circle
              key={d.label}
              cx="70"
              cy="70"
              r={r}
              fill="none"
              stroke={d.color}
              strokeWidth="18"
              strokeDasharray={`${dash} ${c - dash}`}
              strokeDashoffset={-offset}
            />
          );
          offset += dash;
          return el;
        })}
        <text
          x="70"
          y="74"
          textAnchor="middle"
          className="fill-slate-900 font-bold text-sm rotate-90 origin-center"
        >
          {total}%
        </text>
      </svg>
      <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs">
        {data.map((d) => (
          <span key={d.label} className="inline-flex items-center gap-1.5 text-slate-700">
            <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: d.color }} />
            <strong>{d.label}:</strong> {d.value}%
          </span>
        ))}
      </div>
    </div>
  );
}

/** Pure SVG Bar Chart for Unit-wise Examination Marks */
function ExamMarksBarChart({ units = [], totalExamMarks = 0 }) {
  const maxVal = Math.max(
    1,
    ...units.map((u) => Math.max(0, Number(u.examMarks) || 0))
  );
  const sum = round2(units.reduce((s, u) => s + (Math.max(0, Number(u.examMarks) || 0)), 0));

  if (sum === 0) {
    return (
      <div className="h-44 flex items-center justify-center text-xs text-slate-400">
        Enter unit examination marks to preview chart
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-end gap-2 h-36 px-2 border-b border-slate-200">
        {units.map((u, idx) => {
          const val = Math.max(0, Number(u.examMarks) || 0);
          const pctH = Math.round((val / maxVal) * 100);
          return (
            <div key={u.unitNumber} className="flex-1 flex flex-col items-center justify-end h-full">
              <span className="text-[10px] font-bold text-slate-700 mb-0.5">{val}</span>
              <div
                className="w-full max-w-[38px] rounded-t-md transition-all"
                style={{
                  height: `${Math.max(val > 0 ? 6 : 0, pctH)}%`,
                  backgroundColor: CHART_COLORS[idx % CHART_COLORS.length],
                }}
              />
              <span className="text-[10px] font-semibold text-slate-600 mt-1">U{u.unitNumber}</span>
            </div>
          );
        })}
      </div>
      <p className="text-[11px] text-slate-500 text-right">
        Allocated: <strong>{sum}</strong>
        {totalExamMarks ? ` / ${totalExamMarks} marks` : ' marks'}
      </p>
    </div>
  );
}

export default function SyllabusWeightageMarksPanel() {
  const [items, setItems] = useState([]);
  const [loadingList, setLoadingList] = useState(true);

  // Filters
  const [filterCourse, setFilterCourse] = useState('');
  const [filterAY, setFilterAY] = useState('');
  const [filterYear, setFilterYear] = useState('');
  const [filterSem, setFilterSem] = useState('');
  const [selectedId, setSelectedId] = useState('');

  // Active syllabus distribution state
  const [originalSyllabus, setOriginalSyllabus] = useState(null);
  const [editUnits, setEditUnits] = useState([]);
  const [examType, setExamType] = useState('');
  const [totalExamMarks, setTotalExamMarks] = useState('');
  const [examSchemeNote, setExamSchemeNote] = useState('');
  const [expandedUnits, setExpandedUnits] = useState({});
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [saving, setSaving] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadList = useCallback(async () => {
    setLoadingList(true);
    try {
      const { data } = await api.get('/syllabi/distributions', {
        params: {
          ...(filterCourse ? { courseProgram: filterCourse } : {}),
          ...(filterAY ? { academicYear: filterAY } : {}),
          ...(filterYear ? { yearLevel: filterYear } : {}),
          ...(filterSem ? { semester: filterSem } : {}),
        },
      });
      const list = data.items || [];
      setItems(list);
      if (list.length > 0 && !list.some((x) => x._id === selectedId)) {
        setSelectedId(list[0]._id);
      } else if (list.length === 0) {
        setSelectedId('');
        setOriginalSyllabus(null);
        setEditUnits([]);
      }
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to load syllabus distributions.');
    } finally {
      setLoadingList(false);
    }
  }, [filterCourse, filterAY, filterYear, filterSem, selectedId]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const loadDetail = useCallback(async (id) => {
    if (!id) return;
    setLoadingDetail(true);
    setErr('');
    try {
      const { data } = await api.get(`/syllabi/${id}/distribution`);
      const sy = data.syllabus;
      setOriginalSyllabus(sy);
      setEditUnits(JSON.parse(JSON.stringify(sy.units || [])));
      setExamType(sy.examType || '');
      setTotalExamMarks(
        sy.totalExamMarks !== null && sy.totalExamMarks !== undefined
          ? sy.totalExamMarks
          : sy.subjectId?.totalMarks > 0
          ? sy.subjectId.totalMarks
          : ''
      );
      setExamSchemeNote(sy.examSchemeNote || '');
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to load distribution details.');
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    if (selectedId) loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  const isPublishedLocked =
    originalSyllabus?.weightageApprovalStatus === 'published' &&
    originalSyllabus?.marksApprovalStatus === 'published';

  const updateUnitField = (uIdx, field, rawValue, sourceField) => {
    setEditUnits((prev) => {
      const next = [...prev];
      const u = { ...next[uIdx] };
      u[field] = rawValue === '' ? null : Number(rawValue);
      if (sourceField) {
        u[sourceField] = rawValue === '' ? 'none' : 'manual';
      }
      next[uIdx] = u;
      return next;
    });
  };

  const updateTopicField = (uIdx, tIdx, field, rawValue, sourceField) => {
    setEditUnits((prev) => {
      const next = [...prev];
      const u = { ...next[uIdx] };
      const topics = [...(u.topics || [])];
      topics[tIdx] = {
        ...topics[tIdx],
        [field]: rawValue === '' ? null : Number(rawValue),
        ...(sourceField ? { [sourceField]: rawValue === '' ? 'none' : 'manual' } : {}),
      };
      u.topics = topics;
      next[uIdx] = u;
      return next;
    });
  };

  const handleSaveDraft = async () => {
    if (!selectedId) return;
    setSaving(true);
    setErr('');
    setMsg('');
    try {
      const { data } = await api.put(`/syllabi/${selectedId}/distribution`, {
        examType,
        totalExamMarks: totalExamMarks === '' ? null : Number(totalExamMarks),
        examSchemeNote,
        units: editUnits,
      });
      setOriginalSyllabus(data.syllabus);
      setEditUnits(JSON.parse(JSON.stringify(data.syllabus.units || [])));
      setMsg(data.message);
      loadList();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to save draft.');
    } finally {
      setSaving(false);
    }
  };

  const handleAiSuggest = async () => {
    if (!selectedId) return;
    setAiLoading(true);
    setErr('');
    setMsg('');
    try {
      const { data } = await api.post(`/syllabi/${selectedId}/distribution/ai-suggest`, {
        totalExamMarks: totalExamMarks === '' ? null : Number(totalExamMarks),
        target: 'both',
      });
      const sugMap = new Map((data.suggestions || []).map((s) => [Number(s.unitNumber), s]));
      setEditUnits((prev) =>
        prev.map((u) => {
          const s = sugMap.get(Number(u.unitNumber));
          if (!s) return u;
          return {
            ...u,
            weightagePercentage: s.weightagePercentage ?? u.weightagePercentage,
            weightageSource: s.weightagePercentage !== null ? 'ai_suggested' : u.weightageSource,
            examMarks: s.examMarks !== null && s.examMarks !== undefined ? s.examMarks : u.examMarks,
            marksSource: s.examMarks !== null && s.examMarks !== undefined ? 'ai_suggested' : u.marksSource,
          };
        })
      );
      setMsg(`${data.note} (Marked as AI Recommended — review and click Save Draft / Approve.)`);
    } catch (error) {
      setErr(error.response?.data?.message || 'AI recommendation failed.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleExplicitCalcMarks = async () => {
    if (!selectedId) return;
    setErr('');
    setMsg('');
    try {
      // Save draft first so backend uses current edited weightage
      await api.put(`/syllabi/${selectedId}/distribution`, {
        examType,
        totalExamMarks: totalExamMarks === '' ? null : Number(totalExamMarks),
        examSchemeNote,
        units: editUnits,
      });
      const { data } = await api.post(
        `/syllabi/${selectedId}/distribution/calculate-marks-from-weightage`,
        { totalExamMarks: Number(totalExamMarks) }
      );
      const calcMap = new Map((data.calculated || []).map((c) => [Number(c.unitNumber), c]));
      setEditUnits((prev) =>
        prev.map((u) => {
          const c = calcMap.get(Number(u.unitNumber));
          return c ? { ...u, examMarks: c.examMarks, marksSource: 'manual' } : u;
        })
      );
      setMsg(data.message);
    } catch (error) {
      setErr(error.response?.data?.message || 'Could not calculate marks from weightage.');
    }
  };

  const handleApprove = async (section) => {
    if (!selectedId) return;
    setErr('');
    setMsg('');
    try {
      // Persist latest edits before validation/approval
      await api.put(`/syllabi/${selectedId}/distribution`, {
        examType,
        totalExamMarks: totalExamMarks === '' ? null : Number(totalExamMarks),
        examSchemeNote,
        units: editUnits,
      });
      const { data } = await api.patch(`/syllabi/${selectedId}/distribution/approve`, { section });
      setMsg(data.message);
      loadDetail(selectedId);
      loadList();
    } catch (error) {
      setErr(error.response?.data?.message || 'Approval validation failed.');
    }
  };

  const handlePublish = async () => {
    if (!selectedId) return;
    setErr('');
    setMsg('');
    try {
      const { data } = await api.patch(`/syllabi/${selectedId}/distribution/publish`, { section: 'both' });
      setMsg(data.message);
      loadDetail(selectedId);
      loadList();
    } catch (error) {
      setErr(error.response?.data?.message || 'Publish failed.');
    }
  };

  const handleResetDraft = () => {
    if (!originalSyllabus) return;
    setEditUnits(JSON.parse(JSON.stringify(originalSyllabus.units || [])));
    setExamType(originalSyllabus.examType || '');
    setTotalExamMarks(
      originalSyllabus.totalExamMarks !== null && originalSyllabus.totalExamMarks !== undefined
        ? originalSyllabus.totalExamMarks
        : ''
    );
    setExamSchemeNote(originalSyllabus.examSchemeNote || '');
    setMsg('Unsaved changes reset.');
  };

  const liveTotalWeightage = round2(
    editUnits.reduce((s, u) => s + (Number(u.weightagePercentage) || 0), 0)
  );
  const liveTotalMarks = round2(
    editUnits.reduce((s, u) => s + (Number(u.examMarks) || 0), 0)
  );
  const weightageValid = Math.abs(liveTotalWeightage - 100) <= 0.05;
  const marksTarget = Number(totalExamMarks) || 0;
  const marksValid = marksTarget > 0 && Math.abs(liveTotalMarks - marksTarget) <= 0.05;

  return (
    <div className="space-y-5">
      <AlertBanner type="error" message={err} onClose={() => setErr('')} />
      <AlertBanner type="success" message={msg} onClose={() => setMsg('')} />

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <input
          type="text"
          value={filterCourse}
          onChange={(e) => setFilterCourse(e.target.value)}
          placeholder="Filter Course (e.g. B.Sc)"
          className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
        />
        <input
          type="text"
          value={filterAY}
          onChange={(e) => setFilterAY(e.target.value)}
          placeholder="Academic Year (2025-26)"
          className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
        />
        <select
          value={filterYear}
          onChange={(e) => setFilterYear(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white font-semibold"
        >
          <option value="">All Years (FY/SY/TY)</option>
          <option value="FY">FY</option>
          <option value="SY">SY</option>
          <option value="TY">TY</option>
        </select>
        <input
          type="text"
          value={filterSem}
          onChange={(e) => setFilterSem(e.target.value)}
          placeholder="Semester (e.g. Sem V)"
          className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
        />
        <select
          value={selectedId}
          onChange={(e) => setSelectedId(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white font-semibold"
        >
          {items.length === 0 && <option value="">No matching syllabi</option>}
          {items.map((it) => (
            <option key={it._id} value={it._id}>
              {it.subject?.code ? `${it.subject.code} — ` : ''}{it.subject?.name || it.title} (v{it.version})
            </option>
          ))}
        </select>
      </div>

      {loadingList || loadingDetail ? (
        <LoadingSpinner />
      ) : !originalSyllabus ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          Select a subject syllabus above to manage its separate <strong>Syllabus Weightage (%)</strong> and{' '}
          <strong>Examination Marks</strong>.
        </div>
      ) : (
        <>
          {/* Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <p className="text-[11px] font-semibold text-slate-500 uppercase">Total Units</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">{editUnits.length}</p>
            </div>
            <div className={`rounded-xl border p-4 ${weightageValid ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'}`}>
              <p className="text-[11px] font-semibold text-slate-600 uppercase">Syllabus Weightage</p>
              <p className={`text-2xl font-bold mt-1 ${weightageValid ? 'text-emerald-700' : 'text-amber-700'}`}>
                {liveTotalWeightage}%
              </p>
              <p className="text-[10px] text-slate-600">Target: 100%</p>
            </div>
            <div className={`rounded-xl border p-4 ${marksValid ? 'bg-emerald-50 border-emerald-200' : 'bg-blue-50 border-blue-200'}`}>
              <p className="text-[11px] font-semibold text-slate-600 uppercase">Examination Marks</p>
              <p className={`text-2xl font-bold mt-1 ${marksValid ? 'text-emerald-700' : 'text-blue-900'}`}>
                {liveTotalMarks}{marksTarget > 0 ? ` / ${marksTarget}` : ''}
              </p>
              <p className="text-[10px] text-slate-600">Allocated / Total</p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <p className="text-[11px] font-semibold text-slate-500 uppercase">Weightage Status</p>
              <div className="mt-2">
                <StatusBadge status={originalSyllabus.weightageApprovalStatus || 'draft'} />
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <p className="text-[11px] font-semibold text-slate-500 uppercase">Marks Scheme Status</p>
              <div className="mt-2">
                <StatusBadge status={originalSyllabus.marksApprovalStatus || 'draft'} />
              </div>
            </div>
          </div>

          {/* Examination Scheme Config Bar */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Total Examination Marks (e.g. 25, 30, 50, 60, 70, 100)
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={isPublishedLocked}
                  value={totalExamMarks}
                  onChange={(e) => setTotalExamMarks(e.target.value)}
                  placeholder="e.g. 50"
                  className="w-44 px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-bold disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Examination Type</label>
                <input
                  type="text"
                  disabled={isPublishedLocked}
                  value={examType}
                  onChange={(e) => setExamType(e.target.value)}
                  placeholder="End Semester Examination"
                  className="w-56 px-3 py-1.5 rounded-lg border border-slate-300 text-sm disabled:bg-slate-100"
                />
              </div>
            </div>

            {!isPublishedLocked && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleAiSuggest}
                  disabled={aiLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-purple-700 text-white text-xs font-semibold hover:bg-purple-800 disabled:opacity-60"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {aiLoading ? 'Generating...' : 'AI Suggest'}
                </button>
                <button
                  type="button"
                  onClick={handleExplicitCalcMarks}
                  disabled={!weightageValid || !marksTarget}
                  title="Explicitly compute examination marks from syllabus weightage %"
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-blue-200 bg-blue-50 text-blue-800 text-xs font-semibold hover:bg-blue-100 disabled:opacity-40"
                >
                  Weightage <ArrowRight className="w-3 h-3" /> Marks
                </button>
              </div>
            )}
          </div>

          {isPublishedLocked && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              This syllabus version&apos;s weightage &amp; examination marks are <strong>Published</strong> and locked for teachers/paper generation. Create a new syllabus version to modify them.
            </div>
          )}

          {/* Unit-wise Table (Weightage % and Examination Marks Strictly Separate — No Teaching Hours) */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Unit</th>
                    <th className="px-4 py-3 w-20 text-center">Topics</th>
                    <th className="px-4 py-3 w-40">Weightage (%)</th>
                    <th className="px-4 py-3 w-40">Examination Marks</th>
                    <th className="px-4 py-3 w-24 text-center">PDF Ref</th>
                    <th className="px-4 py-3 w-28">Verification</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {editUnits.map((u, uIdx) => {
                    const isExpanded = Boolean(expandedUnits[u.unitNumber]);
                    return (
                      <Fragment key={u.unitNumber}>
                        <tr className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedUnits((prev) => ({
                                  ...prev,
                                  [u.unitNumber]: !prev[u.unitNumber],
                                }))
                              }
                              className="inline-flex items-center gap-1.5 font-semibold text-slate-900 text-left"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4 text-blue-700 shrink-0" />
                              ) : (
                                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                              )}
                              <span>
                                Unit {u.unitNumber}: {u.title}
                              </span>
                            </button>
                          </td>
                          <td className="px-4 py-3 text-center font-semibold text-slate-600">
                            {u.topics?.length || 0}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                step="0.5"
                                disabled={isPublishedLocked}
                                value={u.weightagePercentage ?? ''}
                                onChange={(e) =>
                                  updateUnitField(uIdx, 'weightagePercentage', e.target.value, 'weightageSource')
                                }
                                placeholder="%"
                                className="w-20 px-2 py-1 rounded border border-slate-300 bg-white text-right font-semibold disabled:bg-slate-100"
                              />
                              <SourceBadge source={u.weightageSource} />
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                min={0}
                                step="0.5"
                                disabled={isPublishedLocked}
                                value={u.examMarks ?? ''}
                                onChange={(e) =>
                                  updateUnitField(uIdx, 'examMarks', e.target.value, 'marksSource')
                                }
                                placeholder="Marks"
                                className="w-20 px-2 py-1 rounded border border-slate-300 bg-white text-right font-semibold disabled:bg-slate-100"
                              />
                              <SourceBadge source={u.marksSource} />
                            </div>
                          </td>
                          <td className="px-4 py-3 text-center text-slate-500">
                            {u.pageRef || '—'}
                          </td>
                          <td className="px-4 py-3">
                            <select
                              disabled={isPublishedLocked}
                              value={u.verificationStatus || 'pending'}
                              onChange={(e) => {
                                const val = e.target.value;
                                setEditUnits((prev) => {
                                  const next = [...prev];
                                  next[uIdx] = { ...next[uIdx], verificationStatus: val };
                                  return next;
                                });
                              }}
                              className="px-2 py-1 rounded border border-slate-300 bg-white text-[11px] font-semibold disabled:bg-slate-100"
                            >
                              <option value="pending">Pending</option>
                              <option value="verified">Verified</option>
                              <option value="needs_review">Needs Review</option>
                            </select>
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-slate-50/70">
                            <td colSpan={6} className="px-8 py-3">
                              <div className="space-y-1.5">
                                <p className="text-[11px] font-bold text-slate-600 uppercase">
                                  Topic-wise Distribution — Unit {u.unitNumber}
                                </p>
                                {(u.topics || []).length === 0 ? (
                                  <p className="text-xs text-slate-400 italic">No topics listed for this unit.</p>
                                ) : (
                                  (u.topics || []).map((t, tIdx) => (
                                    <div
                                      key={t._id || tIdx}
                                      className="grid grid-cols-[1fr_10rem_10rem] gap-3 items-center bg-white px-3 py-1.5 rounded border border-slate-200"
                                    >
                                      <span className="text-xs text-slate-800 truncate">
                                        {t.topicNumber ? `${t.topicNumber} ` : ''}{t.title}
                                      </span>
                                      <div className="flex items-center gap-1.5">
                                        <input
                                          type="number"
                                          min={0}
                                          max={100}
                                          step="0.5"
                                          disabled={isPublishedLocked}
                                          value={t.weightagePercentage ?? ''}
                                          onChange={(e) =>
                                            updateTopicField(uIdx, tIdx, 'weightagePercentage', e.target.value, 'weightageSource')
                                          }
                                          placeholder="%"
                                          className="w-16 px-1.5 py-0.5 rounded border border-slate-300 text-right text-[11px]"
                                        />
                                        <SourceBadge source={t.weightageSource} />
                                      </div>
                                      <div className="flex items-center gap-1.5">
                                        <input
                                          type="number"
                                          min={0}
                                          step="0.5"
                                          disabled={isPublishedLocked}
                                          value={t.examMarks ?? ''}
                                          onChange={(e) =>
                                            updateTopicField(uIdx, tIdx, 'examMarks', e.target.value, 'marksSource')
                                          }
                                          placeholder="Marks"
                                          className="w-16 px-1.5 py-0.5 rounded border border-slate-300 text-right text-[11px]"
                                        />
                                        <SourceBadge source={t.marksSource} />
                                      </div>
                                    </div>
                                  ))
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Live Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Unit-wise Syllabus Weightage (%)
              </h4>
              <WeightageDonutChart units={editUnits} />
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Unit-wise Examination Marks
              </h4>
              <ExamMarksBarChart units={editUnits} totalExamMarks={marksTarget} />
            </div>
          </div>

          {/* Actions Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-xl border border-slate-200 p-4">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setHistoryOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <History className="w-3.5 h-3.5" /> View History
              </button>
              {!isPublishedLocked && (
                <button
                  type="button"
                  onClick={handleResetDraft}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset Draft Changes
                </button>
              )}
            </div>

            {!isPublishedLocked && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleSaveDraft}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-blue-300 bg-blue-50 text-blue-900 text-xs font-semibold hover:bg-blue-100 disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save Draft'}
                </button>
                <button
                  type="button"
                  onClick={() => handleApprove('weightage')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-700 text-white text-xs font-semibold hover:bg-indigo-800"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Approve Weightage
                </button>
                <button
                  type="button"
                  onClick={() => handleApprove('marks')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-900 text-white text-xs font-semibold hover:bg-blue-800"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Approve Marks
                </button>
                <button
                  type="button"
                  onClick={handlePublish}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                >
                  <Send className="w-3.5 h-3.5" /> Publish
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {/* History Modal */}
      <Modal
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title="Distribution Change History"
        maxWidth="max-w-lg"
      >
        <div className="space-y-2 max-h-96 overflow-y-auto text-xs">
          {(originalSyllabus?.distributionHistory || []).length === 0 ? (
            <p className="text-slate-500 text-center py-4">No distribution history recorded yet.</p>
          ) : (
            [...(originalSyllabus.distributionHistory || [])].reverse().map((h, i) => (
              <div key={i} className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                <div className="flex justify-between font-bold text-slate-900">
                  <span>{h.action} ({h.section})</span>
                  <span className="text-slate-500 font-normal">
                    {new Date(h.timestamp).toLocaleString()}
                  </span>
                </div>
                <p className="text-slate-600 mt-0.5">{h.note}</p>
              </div>
            ))
          )}
        </div>
      </Modal>
    </div>
  );
}
