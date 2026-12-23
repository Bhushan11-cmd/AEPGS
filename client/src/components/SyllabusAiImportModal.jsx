import { useState, useEffect, Fragment } from 'react';
import {
  FileUp,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Plus,
  Trash2,
  ExternalLink,
  Save,
  CheckSquare,
  Square,
  XCircle,
} from 'lucide-react';
import api from '../services/api';
import { Modal, AlertBanner } from './UI';

const YEAR_OPTIONS = ['', 'FY', 'SY', 'TY', 'Other'];
const TYPE_OPTIONS = ['Theory', 'Practical', 'Project', 'Elective'];

const firstPageNumber = (pageRef = '') => {
  const m = String(pageRef).match(/(\d+)/);
  return m ? m[1] : '';
};

const isAlreadyImported = (sub) =>
  sub.importStatus === 'imported' || sub.importStatus === 'updated';

export default function SyllabusAiImportModal({
  open,
  onClose,
  onImported,
  defaultAcademicYear = '2025-26',
  defaultCourseName = '',
  initialDraft = null,
}) {
  const [step, setStep] = useState(
    initialDraft
      ? initialDraft.jobStatus === 'processing'
        ? 'processing'
        : 'review'
      : 'upload'
  );
  const [file, setFile] = useState(null);
  const [courseName, setCourseName] = useState(initialDraft?.courseName || defaultCourseName || '');
  const [academicYear, setAcademicYear] = useState(initialDraft?.academicYear || defaultAcademicYear || '2025-26');
  const [syllabusVersion, setSyllabusVersion] = useState(initialDraft?.syllabusVersion || '1.0');

  const [draft, setDraft] = useState(initialDraft || null);
  const [subjects, setSubjects] = useState(
    (initialDraft?.subjects || []).map((s) => ({
      ...s,
      selected: isAlreadyImported(s) ? false : Boolean(s.selected),
    }))
  );
  const [warnings, setWarnings] = useState(initialDraft?.extractionWarnings || []);
  const [expandedUnits, setExpandedUnits] = useState({});
  const [filterYear, setFilterYear] = useState('');
  const [filterSem, setFilterSem] = useState('');
  const [showConfirmBox, setShowConfirmBox] = useState(false);

  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [summary, setSummary] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  const resetAndClose = () => {
    setStep('upload');
    setFile(null);
    setDraft(null);
    setSubjects([]);
    setWarnings([]);
    setSummary(null);
    setShowConfirmBox(false);
    setErr('');
    setMsg('');
    onClose();
  };

  const handleExtract = async (e) => {
    e.preventDefault();
    if (!file) {
      setErr('Please choose a syllabus PDF file.');
      return;
    }
    setErr('');
    setMsg('');
    setExtracting(true);
    try {
      const fd = new FormData();
      fd.append('pdf', file);
      if (courseName.trim()) fd.append('courseName', courseName.trim());
      if (academicYear.trim()) fd.append('academicYear', academicYear.trim());
      if (syllabusVersion.trim()) fd.append('syllabusVersion', syllabusVersion.trim());

      const { data } = await api.post('/syllabi/ai-import/extract', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setDraft(data.draft);
      setWarnings(data.warnings || data.draft.extractionWarnings || []);
      if (data.draft.courseName) setCourseName(data.draft.courseName);
      if (data.draft.academicYear) setAcademicYear(data.draft.academicYear);
      setMsg(data.message);
      if (data.draft.jobStatus === 'processing') {
        setStep('processing');
      } else {
        setSubjects((data.draft.subjects || []).map((s) => ({ ...s, selected: false })));
        setStep('review');
      }
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to analyze syllabus PDF.');
    } finally {
      setExtracting(false);
    }
  };

  // Poll background batch extraction progress
  useEffect(() => {
    if (!open || step !== 'processing' || !draft?._id) return;
    const timer = setInterval(async () => {
      try {
        const { data } = await api.get(`/syllabi/ai-import/drafts/${draft._id}`);
        const d = data.draft;
        setDraft(d);
        setWarnings(d.extractionWarnings || []);
        if (d.jobStatus !== 'processing') {
          setSubjects((d.subjects || []).map((s) => ({ ...s, selected: false })));
          if (d.courseName) setCourseName(d.courseName);
          if (d.academicYear) setAcademicYear(d.academicYear);
          setStep('review');
          if (onImported) onImported();
        }
      } catch {
        // transient poll error — keep retrying
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [open, step, draft?._id, onImported]);

  const handleRetryBatches = async () => {
    if (!draft?._id) return;
    setErr('');
    setMsg('');
    try {
      const { data } = await api.post(`/syllabi/ai-import/drafts/${draft._id}/retry-failed`, {
        includeFallback: true,
      });
      setDraft(data.draft);
      setMsg(data.message);
      if (data.draft.jobStatus === 'processing') setStep('processing');
    } catch (error) {
      setErr(error.response?.data?.message || 'Could not retry batches.');
    }
  };

  const updateSubjectField = (tempId, patch) => {
    setSubjects((prev) =>
      prev.map((s) => (s.tempId === tempId ? { ...s, ...patch } : s))
    );
  };

  const addManualSubject = () => {
    const tempId = `manual-${Date.now()}`;
    setSubjects((prev) => [
      {
        tempId,
        selected: true,
        name: '',
        code: '',
        isCodeSystemGenerated: false,
        courseProgram: courseName || '',
        academicYear: academicYear || '',
        yearLevel: '',
        semester: '',
        subjectType: 'Theory',
        credits: 4,
        totalMarks: 0,
        examPatternNote: '',
        pageRef: '',
        units: [],
        duplicateStatus: 'new',
        conflictAction: 'create',
        importStatus: 'draft',
      },
      ...prev,
    ]);
    setExpandedUnits((prev) => ({ ...prev, [tempId]: true }));
  };

  const removeSubject = (tempId) => {
    setSubjects((prev) => prev.filter((s) => s.tempId !== tempId));
  };

  const addUnit = (tempId) => {
    setSubjects((prev) =>
      prev.map((s) => {
        if (s.tempId !== tempId) return s;
        const nextNum = (s.units?.length || 0) + 1;
        return {
          ...s,
          units: [...(s.units || []), { unitNumber: nextNum, title: `Unit ${nextNum}`, hours: 0, marksWeightage: 0, topics: [] }],
        };
      })
    );
  };

  const updateUnitTitle = (tempId, uIdx, title) => {
    setSubjects((prev) =>
      prev.map((s) => {
        if (s.tempId !== tempId) return s;
        const units = [...(s.units || [])];
        units[uIdx] = { ...units[uIdx], title };
        return { ...s, units };
      })
    );
  };

  const removeUnit = (tempId, uIdx) => {
    setSubjects((prev) =>
      prev.map((s) => {
        if (s.tempId !== tempId) return s;
        const units = (s.units || []).filter((_, i) => i !== uIdx).map((u, idx) => ({ ...u, unitNumber: idx + 1 }));
        return { ...s, units };
      })
    );
  };

  const addTopic = (tempId, uIdx) => {
    setSubjects((prev) =>
      prev.map((s) => {
        if (s.tempId !== tempId) return s;
        const units = [...(s.units || [])];
        const u = units[uIdx];
        units[uIdx] = {
          ...u,
          topics: [...(u.topics || []), { topicNumber: `${u.unitNumber}.${(u.topics?.length || 0) + 1}`, title: '', subtopics: [] }],
        };
        return { ...s, units };
      })
    );
  };

  const updateTopicTitle = (tempId, uIdx, tIdx, title) => {
    setSubjects((prev) =>
      prev.map((s) => {
        if (s.tempId !== tempId) return s;
        const units = [...(s.units || [])];
        const topics = [...(units[uIdx].topics || [])];
        topics[tIdx] = { ...topics[tIdx], title };
        units[uIdx] = { ...units[uIdx], topics };
        return { ...s, units };
      })
    );
  };

  const removeTopic = (tempId, uIdx, tIdx) => {
    setSubjects((prev) =>
      prev.map((s) => {
        if (s.tempId !== tempId) return s;
        const units = [...(s.units || [])];
        units[uIdx] = { ...units[uIdx], topics: (units[uIdx].topics || []).filter((_, i) => i !== tIdx) };
        return { ...s, units };
      })
    );
  };

  const filteredSubjects = subjects.filter((s) => {
    if (filterYear && s.yearLevel !== filterYear) return false;
    if (filterSem && !String(s.semester || '').toLowerCase().includes(filterSem.toLowerCase())) return false;
    return true;
  });

  const handleSelectAllVisible = (checked) => {
    const visibleIds = new Set(filteredSubjects.map((s) => s.tempId));
    setSubjects((prev) =>
      prev.map((s) => {
        if (!visibleIds.has(s.tempId) || isAlreadyImported(s)) return s;
        if (checked && s.duplicateStatus === 'duplicate' && s.conflictAction === 'skip') {
          return { ...s, selected: false };
        }
        return { ...s, selected: checked };
      })
    );
  };

  const generateInternalCodeForSubject = (sub, existingCodesSet) => {
    const yr = sub.yearLevel || 'XX';
    const semDigits = String(sub.semester || '').match(/(\d+|I|II|III|IV|V|VI)/i)?.[1] || '0';
    const semMap = { I: '1', II: '2', III: '3', IV: '4', V: '5', VI: '6' };
    const semNum = semMap[semDigits.toUpperCase()] || semDigits;
    const initials =
      String(sub.name || 'SUB')
        .replace(/[^A-Za-z0-9\s]/g, '')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 3)
        .map((w) => w[0].toUpperCase())
        .join('') || 'SUB';
    let idx = 1;
    let candidate = `INT-${yr}${semNum}-${initials}`;
    while (existingCodesSet.has(candidate)) {
      idx += 1;
      candidate = `INT-${yr}${semNum}-${initials}${idx}`;
    }
    existingCodesSet.add(candidate);
    return candidate;
  };

  const handleAssignInternalCodes = () => {
    const used = new Set(subjects.map((s) => String(s.code || '').toUpperCase().trim()).filter(Boolean));
    setSubjects((prev) =>
      prev.map((s) => {
        if (isAlreadyImported(s) || (s.code && String(s.code).trim())) return s;
        const internalCode = generateInternalCodeForSubject(s, used);
        return { ...s, code: internalCode, isCodeSystemGenerated: true };
      })
    );
    setMsg('Generated internal placeholder codes for subjects missing official codes (marked System-Generated).');
  };

  const handleSaveDraft = async () => {
    if (!draft?._id) return;
    setSaving(true);
    setErr('');
    setMsg('');
    try {
      const { data } = await api.put(`/syllabi/ai-import/drafts/${draft._id}`, {
        courseName,
        academicYear,
        syllabusVersion,
        subjects,
      });
      setDraft(data.draft);
      setSubjects(data.draft.subjects || []);
      setMsg('Draft saved. Unselected subjects remain safely in Draft.');
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to save draft.');
    } finally {
      setSaving(false);
    }
  };

  const requestConfirm = () => {
    setErr('');
    const toProcess = subjects.filter(
      (s) => !isAlreadyImported(s) && s.selected && s.conflictAction !== 'skip' && s.conflictAction !== 'review'
    );
    if (toProcess.length === 0) {
      setErr('Please select at least one unimported subject to add.');
      return;
    }
    const incomplete = toProcess.find((s) => !s.name?.trim());
    if (incomplete) {
      setErr('All selected subjects must have a Subject Name. (Subject Code is optional.)');
      return;
    }
    setShowConfirmBox(true);
  };

  const handleConfirmSelected = async () => {
    if (!draft?._id) return;
    setConfirming(true);
    setShowConfirmBox(false);
    setErr('');
    setMsg('');
    try {
      const { data } = await api.post(`/syllabi/ai-import/drafts/${draft._id}/confirm`, {
        courseName,
        academicYear,
        syllabusVersion,
        subjects,
      });
      setDraft(data.draft);
      setSubjects(data.draft.subjects || []);
      setSummary(data.summary);
      setMsg(data.message);
      setStep('done');
      if (onImported) onImported();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to add selected subjects.');
    } finally {
      setConfirming(false);
    }
  };

  const openPdfPage = (pageRef) => {
    if (!draft?._id) return;
    const token = sessionStorage.getItem('aepgs_token');
    const pNum = firstPageNumber(pageRef);
    window.open(
      `/api/syllabi/ai-import/drafts/${draft._id}/pdf?token=${token}${pNum ? `#page=${pNum}` : ''}`,
      '_blank'
    );
  };

  const draftRemainingCount = subjects.filter((s) => !isAlreadyImported(s)).length;
  const importedCount = subjects.filter(isAlreadyImported).length;
  const dupCount = subjects.filter((s) => !isAlreadyImported(s) && s.duplicateStatus === 'duplicate').length;
  const missingCodeCount = subjects.filter((s) => !isAlreadyImported(s) && (!s.code || !String(s.code).trim())).length;
  const selectedSubjects = subjects.filter(
    (s) => !isAlreadyImported(s) && s.selected && s.conflictAction !== 'skip' && s.conflictAction !== 'review'
  );
  const selectedCount = selectedSubjects.length;

  return (
    <Modal
      open={open}
      onClose={resetAndClose}
      title="AI Syllabus PDF Import — Selective Subject Creation"
      maxWidth="max-w-6xl"
    >
      <div className="space-y-4">
        <AlertBanner type="error" message={err} onClose={() => setErr('')} />
        <AlertBanner type="success" message={msg} onClose={() => setMsg('')} />

        {step === 'upload' && (
          <form onSubmit={handleExtract} className="space-y-4">
            <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-100 text-xs text-blue-900 space-y-1">
              <p className="font-bold flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" /> Full Control Before Creation
              </p>
              <p>
                Extracted subjects are placed in <strong>Draft</strong> and are <strong>NOT</strong> automatically added to Subject Management.
                Use checkboxes to select only the subjects you want — unselected subjects stay safely in Draft so you can import them later.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">University Syllabus PDF *</label>
              <div className="border-2 border-dashed border-slate-300 rounded-xl p-6 text-center bg-slate-50 hover:border-blue-400 transition-colors">
                <FileUp className="w-8 h-8 text-blue-800 mx-auto mb-2" />
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  className="text-xs text-slate-700"
                />
                {file && (
                  <p className="text-xs font-semibold text-emerald-700 mt-2">
                    Selected: {file.name} ({Math.round(file.size / 1024)} KB)
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Course Name (optional hint)</label>
                <input
                  type="text"
                  value={courseName}
                  onChange={(e) => setCourseName(e.target.value)}
                  placeholder="B.Sc. Computer Science"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Academic Year (optional hint)</label>
                <input
                  type="text"
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  placeholder="2025-26"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Syllabus Version Label</label>
                <input
                  type="text"
                  value={syllabusVersion}
                  onChange={(e) => setSyllabusVersion(e.target.value)}
                  placeholder="1.0"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={resetAndClose}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={extracting || !file}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800 disabled:opacity-60"
              >
                <Sparkles className="w-4 h-4" />
                {extracting ? 'Analyzing PDF...' : 'Extract Subjects to Draft'}
              </button>
            </div>
          </form>
        )}

        {step === 'processing' && draft && (
          <div className="space-y-4 py-4">
            <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 space-y-2">
              <div className="flex items-center justify-between text-sm font-bold text-blue-950">
                <span className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 animate-pulse text-blue-700" />
                  {draft.progress?.stage || 'Processing syllabus PDF batches...'}
                </span>
                <span>{draft.progress?.percent || 0}%</span>
              </div>
              <div className="w-full h-3 rounded-full bg-blue-100 overflow-hidden">
                <div
                  className="h-full bg-blue-700 transition-all duration-500"
                  style={{ width: `${Math.min(100, draft.progress?.percent || 5)}%` }}
                />
              </div>
              <p className="text-xs text-blue-800">
                {draft.progress?.currentBatchLabel} • Completed {draft.progress?.completedBatches || 0} of {draft.progress?.totalBatches || 0} batch(es).
                You may close this modal and return later via <strong>Resume Draft</strong>.
              </p>
            </div>

            {(draft.batches || []).length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-48 overflow-y-auto text-[11px]">
                {draft.batches.map((b) => (
                  <div
                    key={b.batchIndex}
                    className={`p-2 rounded-lg border ${
                      b.status === 'completed'
                        ? b.method === 'gemini_ai'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-blue-50 border-blue-200 text-blue-900'
                        : b.status === 'processing'
                        ? 'bg-amber-50 border-amber-300 text-amber-900'
                        : 'bg-slate-50 border-slate-200 text-slate-500'
                    }`}
                  >
                    <p className="font-bold">Batch {b.batchIndex + 1} (p.{b.startPage}-{b.endPage})</p>
                    <p>
                      {b.status === 'completed'
                        ? `${b.method === 'gemini_ai' ? 'Gemini AI' : 'Parser'} • ${b.subjectsCount} subj`
                        : b.status === 'processing'
                        ? 'Processing...'
                        : 'Queued'}
                    </p>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={resetAndClose}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Run in Background &amp; Close
              </button>
            </div>
          </div>
        )}

        {step === 'review' && (
          <div className="space-y-3">
            {/* Summary Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              <div>
                <p className="font-bold text-slate-900">
                  {draft?.originalFileName} ({draft?.totalPages || 0} pages)
                </p>
                <p className="text-slate-600">
                  Method:{' '}
                  <strong>
                    {draft?.extractionMethod === 'gemini_ai'
                      ? 'Gemini AI'
                      : draft?.extractionMethod === 'mixed'
                      ? 'Gemini AI + Built-in Parser (Mixed)'
                      : draft?.extractionMethod === 'ocr_needed'
                      ? 'OCR Required'
                      : 'Built-in Structured PDF Parser'}
                  </strong>
                  {(draft?.batches || []).some((b) => b.status === 'failed' || (b.method === 'structured_parser' && b.error)) && (
                    <>
                      {' • '}
                      <button
                        type="button"
                        onClick={handleRetryBatches}
                        className="text-amber-800 font-semibold hover:underline"
                      >
                        Retry Failed/Fallback Batches
                      </button>
                    </>
                  )}
                  {' • '}
                  <button
                    type="button"
                    onClick={() => openPdfPage('')}
                    className="text-blue-700 font-semibold hover:underline inline-flex items-center gap-1"
                  >
                    <ExternalLink className="w-3 h-3" /> View Source PDF
                  </button>
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <span className="px-2.5 py-1 rounded-full bg-slate-200 text-slate-800 font-semibold">
                  Total: {subjects.length}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                  Imported: {importedCount}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 font-semibold">
                  In Draft: {draftRemainingCount}
                </span>
                {dupCount > 0 && (
                  <span className="px-2.5 py-1 rounded-full bg-orange-100 text-orange-800 font-semibold">
                    Duplicates: {dupCount}
                  </span>
                )}
                <span className="px-2.5 py-1 rounded-full bg-blue-900 text-white font-bold">
                  Selected: {selectedCount}
                </span>
              </div>
            </div>

            {warnings.length > 0 && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                {warnings.map((w, i) => (
                  <p key={i} className="flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </p>
                ))}
              </div>
            )}

            {/* Toolbar & Filters */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSelectAllVisible(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <CheckSquare className="w-3.5 h-3.5" /> Select All
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectAllVisible(false)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Square className="w-3.5 h-3.5" /> Deselect All
                </button>
                <button
                  type="button"
                  onClick={addManualSubject}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-800 text-xs font-semibold hover:bg-blue-100"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Subject
                </button>
                {missingCodeCount > 0 && (
                  <button
                    type="button"
                    onClick={handleAssignInternalCodes}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold hover:bg-amber-100"
                  >
                    Gen Internal Codes ({missingCodeCount})
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={filterYear}
                  onChange={(e) => setFilterYear(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                >
                  <option value="">All Years</option>
                  <option value="FY">FY</option>
                  <option value="SY">SY</option>
                  <option value="TY">TY</option>
                </select>
                <input
                  type="text"
                  value={filterSem}
                  onChange={(e) => setFilterSem(e.target.value)}
                  placeholder="Filter Sem (e.g. Sem V)"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs w-36"
                />
              </div>
            </div>

            {/* Selective Review Table */}
            <div className="border border-slate-200 rounded-xl overflow-hidden max-h-[50vh] overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-600 uppercase sticky top-0 z-10 border-b border-slate-200">
                  <tr>
                    <th className="px-2.5 py-2.5 w-9 text-center">Sel</th>
                    <th className="px-2.5 py-2.5 w-32">Code (Opt)</th>
                    <th className="px-2.5 py-2.5">Subject Name *</th>
                    <th className="px-2.5 py-2.5 w-20">Year</th>
                    <th className="px-2.5 py-2.5 w-24">Semester</th>
                    <th className="px-2.5 py-2.5 w-24">Type</th>
                    <th className="px-2.5 py-2.5 w-28">Status</th>
                    <th className="px-2.5 py-2.5 w-20 text-center">Ref</th>
                    <th className="px-2.5 py-2.5 w-20 text-right">Units</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filteredSubjects.map((sub) => {
                    const imported = isAlreadyImported(sub);
                    const isDup = !imported && sub.duplicateStatus === 'duplicate';
                    const isExpanded = Boolean(expandedUnits[sub.tempId]);

                    return (
                      <Fragment key={sub.tempId}>
                        <tr
                          className={
                            imported
                              ? 'bg-emerald-50/40 text-slate-500'
                              : sub.selected
                              ? 'bg-blue-50/50'
                              : isDup
                              ? 'bg-amber-50/40'
                              : 'hover:bg-slate-50'
                          }
                        >
                          <td className="px-2.5 py-2 text-center">
                            <input
                              type="checkbox"
                              disabled={imported}
                              checked={!imported && Boolean(sub.selected)}
                              onChange={(e) =>
                                updateSubjectField(sub.tempId, {
                                  selected: e.target.checked,
                                  conflictAction:
                                    isDup && e.target.checked && sub.conflictAction === 'skip'
                                      ? 'update'
                                      : sub.conflictAction,
                                })
                              }
                            />
                          </td>

                          <td className="px-2.5 py-2">
                            <input
                              type="text"
                              disabled={imported}
                              placeholder="Optional"
                              value={sub.code}
                              onChange={(e) =>
                                updateSubjectField(sub.tempId, {
                                  code: e.target.value.toUpperCase(),
                                  isCodeSystemGenerated: false,
                                })
                              }
                              className="w-full px-1.5 py-1 rounded border border-slate-300 bg-white text-[11px] font-semibold uppercase disabled:bg-slate-100"
                            />
                            {!sub.code && !imported && (
                              <span className="text-[9px] text-rose-700 font-bold">Missing</span>
                            )}
                            {sub.code && sub.isCodeSystemGenerated && (
                              <span className="text-[9px] text-amber-800 font-bold">Sys-Gen</span>
                            )}
                          </td>

                          <td className="px-2.5 py-2">
                            <input
                              type="text"
                              disabled={imported}
                              value={sub.name}
                              onChange={(e) => updateSubjectField(sub.tempId, { name: e.target.value })}
                              className="w-full px-1.5 py-1 rounded border border-slate-300 bg-white text-xs font-medium disabled:bg-slate-100"
                            />
                          </td>

                          <td className="px-2.5 py-2">
                            <select
                              disabled={imported}
                              value={sub.yearLevel || ''}
                              onChange={(e) => updateSubjectField(sub.tempId, { yearLevel: e.target.value })}
                              className="w-full px-1 py-1 rounded border border-slate-300 bg-white text-[11px] disabled:bg-slate-100"
                            >
                              {YEAR_OPTIONS.map((y) => (
                                <option key={y} value={y}>{y || '—'}</option>
                              ))}
                            </select>
                          </td>

                          <td className="px-2.5 py-2">
                            <input
                              type="text"
                              disabled={imported}
                              value={sub.semester}
                              placeholder="Sem I"
                              onChange={(e) => updateSubjectField(sub.tempId, { semester: e.target.value })}
                              className="w-full px-1.5 py-1 rounded border border-slate-300 bg-white text-[11px] disabled:bg-slate-100"
                            />
                          </td>

                          <td className="px-2.5 py-2">
                            <select
                              disabled={imported}
                              value={sub.subjectType || 'Theory'}
                              onChange={(e) => updateSubjectField(sub.tempId, { subjectType: e.target.value })}
                              className="w-full px-1 py-1 rounded border border-slate-300 bg-white text-[11px] disabled:bg-slate-100"
                            >
                              {TYPE_OPTIONS.map((t) => (
                                <option key={t} value={t}>{t}</option>
                              ))}
                            </select>
                          </td>

                          <td className="px-2.5 py-2">
                            {imported ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                <CheckCircle2 className="w-3 h-3" /> {sub.importStatus === 'updated' ? 'Updated' : 'Imported'}
                              </span>
                            ) : isDup ? (
                              <select
                                value={sub.conflictAction || 'skip'}
                                onChange={(e) => {
                                  const action = e.target.value;
                                  updateSubjectField(sub.tempId, {
                                    conflictAction: action,
                                    selected: action === 'update',
                                  });
                                }}
                                className="px-1 py-0.5 rounded border border-amber-300 bg-amber-50 text-[10px] font-bold text-amber-900"
                              >
                                <option value="skip">Exists: Skip</option>
                                <option value="update">Exists: Update</option>
                                <option value="review">Review Later</option>
                              </select>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold">
                                In Draft
                              </span>
                            )}
                          </td>

                          <td className="px-2.5 py-2 text-center">
                            <div className="flex flex-col items-center gap-0.5">
                              {sub.pageRef && (
                                <button
                                  type="button"
                                  onClick={() => openPdfPage(sub.pageRef)}
                                  className="text-blue-700 font-semibold text-[10px] hover:underline"
                                >
                                  {sub.pageRef}
                                </button>
                              )}
                              {sub.confidence && (
                                <span
                                  className={`text-[9px] font-bold ${
                                    sub.confidence === 'high'
                                      ? 'text-emerald-700'
                                      : sub.confidence === 'medium'
                                      ? 'text-blue-700'
                                      : 'text-rose-700'
                                  }`}
                                >
                                  {sub.confidenceScore || 0}%
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="px-2.5 py-2 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedUnits((prev) => ({
                                  ...prev,
                                  [sub.tempId]: !prev[sub.tempId],
                                }))
                              }
                              className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-blue-800 hover:underline mr-1"
                            >
                              {isExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                              {sub.units?.length || 0}u
                            </button>
                            {!imported && (
                              <button
                                type="button"
                                onClick={() => removeSubject(sub.tempId)}
                                className="text-rose-500 hover:text-rose-700 align-middle"
                                title="Remove from draft"
                              >
                                <Trash2 className="w-3.5 h-3.5 inline" />
                              </button>
                            )}
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-slate-50/70">
                            <td colSpan={9} className="px-6 py-3">
                              <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                  <span className="text-[11px] font-bold text-slate-700">
                                    Units & Topics for {sub.name || sub.code}
                                  </span>
                                  {!imported && (
                                    <button
                                      type="button"
                                      onClick={() => addUnit(sub.tempId)}
                                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
                                    >
                                      <Plus className="w-3 h-3" /> Add Unit
                                    </button>
                                  )}
                                </div>
                                {(sub.units || []).map((u, uIdx) => (
                                  <div key={uIdx} className="bg-white border border-slate-200 rounded-lg p-2 space-y-1">
                                    <div className="flex items-center gap-2">
                                      <span className="text-[11px] font-bold text-slate-500">U{u.unitNumber}:</span>
                                      <input
                                        type="text"
                                        disabled={imported}
                                        value={u.title}
                                        onChange={(e) => updateUnitTitle(sub.tempId, uIdx, e.target.value)}
                                        className="flex-1 px-2 py-0.5 rounded border border-slate-300 text-xs"
                                      />
                                      {!imported && (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() => addTopic(sub.tempId, uIdx)}
                                            className="text-[10px] font-semibold text-blue-700 hover:underline"
                                          >
                                            + Topic
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => removeUnit(sub.tempId, uIdx)}
                                            className="text-rose-500"
                                          >
                                            <Trash2 className="w-3 h-3" />
                                          </button>
                                        </>
                                      )}
                                    </div>
                                    {(u.topics || []).map((t, tIdx) => (
                                      <div key={tIdx} className="flex items-center gap-2 pl-5">
                                        <input
                                          type="text"
                                          disabled={imported}
                                          value={t.title}
                                          onChange={(e) => updateTopicTitle(sub.tempId, uIdx, tIdx, e.target.value)}
                                          className="flex-1 px-2 py-0.5 rounded border border-slate-200 text-[11px]"
                                        />
                                        {!imported && (
                                          <button
                                            type="button"
                                            onClick={() => removeTopic(sub.tempId, uIdx, tIdx)}
                                            className="text-slate-400 hover:text-rose-500"
                                          >
                                            <Trash2 className="w-3 h-3" />
                                          </button>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                ))}
                                {(sub.units || []).length === 0 && (
                                  <p className="text-[11px] text-slate-400 italic">No units extracted for this subject.</p>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                  {filteredSubjects.length === 0 && (
                    <tr>
                      <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                        No subjects match your filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Confirmation Panel Before Saving */}
            {showConfirmBox && (
              <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 space-y-2 text-xs">
                <p className="font-bold text-blue-950">
                  Confirm: Add {selectedCount} selected subject(s) to Subject Management?
                </p>
                <p className="text-blue-900">
                  <strong>{draftRemainingCount - selectedCount}</strong> unselected subject(s) will remain safely in{' '}
                  <strong>Draft</strong> so you can review and add them later.
                </p>
                <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto">
                  {selectedSubjects.map((s) => (
                    <span key={s.tempId} className="px-2 py-0.5 rounded bg-white border border-blue-200 text-[11px] text-blue-900">
                      {s.code ? `${s.code} — ` : ''}{s.name}
                    </span>
                  ))}
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowConfirmBox(false)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmSelected}
                    disabled={confirming}
                    className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {confirming ? 'Saving...' : `Yes, Add ${selectedCount} Subject(s)`}
                  </button>
                </div>
              </div>
            )}

            {/* Footer Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={handleSaveDraft}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save Draft'}
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={confirming || selectedCount === 0}
                  onClick={requestConfirm}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Add Selected Subjects ({selectedCount})
                </button>
              </div>
            </div>
          </div>
        )}

        {step === 'done' && summary && (
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                <p className="text-2xl font-bold text-emerald-700">{summary.createdCount}</p>
                <p className="text-xs font-semibold text-emerald-800">Created</p>
              </div>
              <div className="p-3 rounded-xl bg-blue-50 border border-blue-200">
                <p className="text-2xl font-bold text-blue-700">{summary.updatedCount}</p>
                <p className="text-xs font-semibold text-blue-800">Updated</p>
              </div>
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200">
                <p className="text-2xl font-bold text-rose-700">{summary.errorCount || 0}</p>
                <p className="text-xs font-semibold text-rose-800">Failed</p>
              </div>
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                <p className="text-2xl font-bold text-amber-700">{summary.remainingDraftCount ?? 0}</p>
                <p className="text-xs font-semibold text-amber-800">Remaining in Draft</p>
              </div>
            </div>

            {/* Separate Success Results */}
            {(summary.created?.length > 0 || summary.updated?.length > 0) && (
              <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs space-y-1 max-h-36 overflow-y-auto">
                <p className="font-bold text-emerald-900 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" /> Successfully Added / Updated
                </p>
                {[...(summary.created || []), ...(summary.updated || [])].map((item, i) => (
                  <p key={i} className="text-emerald-800 pl-5">
                    • {item.code ? `${item.code} — ` : '(No Official Code) — '}{item.name}
                  </p>
                ))}
              </div>
            )}

            {/* Separate Failure Results */}
            {summary.errors?.length > 0 && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs space-y-1 max-h-36 overflow-y-auto">
                <p className="font-bold text-rose-900 flex items-center gap-1.5">
                  <XCircle className="w-4 h-4" /> Failed Subjects
                </p>
                {summary.errors.map((item, i) => (
                  <p key={i} className="text-rose-800 pl-5">
                    • {item.code || '(no code)'} — {item.name}: {item.reason}
                  </p>
                ))}
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              {(summary.remainingDraftCount ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSummary(null);
                    setStep('review');
                  }}
                  className="px-4 py-2 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-sm font-semibold hover:bg-amber-100"
                >
                  Continue Reviewing Draft ({summary.remainingDraftCount})
                </button>
              )}
              <button
                type="button"
                onClick={resetAndClose}
                className="px-5 py-2 rounded-lg bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
