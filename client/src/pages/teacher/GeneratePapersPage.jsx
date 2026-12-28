import { useState, useEffect, useCallback, Fragment } from 'react';
import { Sparkles, CheckCircle2, AlertTriangle, Download, Send, Scale, RefreshCw } from 'lucide-react';
import api, { buildApiUrl } from '../../services/api';
import { useSystemConfig } from '../../hooks/useSystemConfig';
import { PageHeader, LoadingSpinner, AlertBanner } from '../../components/UI';

export default function GeneratePapersPage() {
  const { config } = useSystemConfig();
  const languages = config.languages || [];
  const [subjects, setSubjects] = useState([]);
  const [syllabi, setSyllabi] = useState([]);
  const [patterns, setPatterns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  const [form, setForm] = useState({
    title: '',
    examType: 'End Semester Examination',
    examDate: '',
    subjectId: '',
    syllabusId: '',
    patternId: '',
    language: 'English',
    numSets: 3,
    useWeightage: false,
  });

  const [availability, setAvailability] = useState(null);
  const [checkingAvailability, setCheckingAvailability] = useState(false);
  const [availabilityErr, setAvailabilityErr] = useState('');

  const [result, setResult] = useState(null);
  const [activeSetIdx, setActiveSetIdx] = useState(0);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    Promise.all([api.get('/teacher/subjects'), api.get('/syllabi'), api.get('/patterns')])
      .then(([subRes, sylRes, patRes]) => {
        const subs = subRes.data.subjects || [];
        const syls = sylRes.data.syllabi || [];
        const pats = patRes.data.patterns || [];
        setSubjects(subs);
        setSyllabi(syls);
        setPatterns(pats);
        if (subs.length > 0) {
          const sid = subs[0]._id;
          const syl = syls.find((x) => (x.subjectId?._id || x.subjectId) === sid);
          const pat = pats.find((x) => (x.subjectId?._id || x.subjectId) === sid);
          setForm((f) => ({
            ...f,
            subjectId: sid,
            syllabusId: syl?._id || '',
            patternId: pat?._id || '',
            title: `${subs[0].name} Examination`,
            useWeightage: Boolean(pat?.weightageConfig?.enabled),
          }));
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const checkAvailability = useCallback(async () => {
    if (!form.subjectId || !form.syllabusId || !form.patternId) {
      setAvailability(null);
      return;
    }
    setCheckingAvailability(true);
    setAvailabilityErr('');
    try {
      const { data } = await api.post('/papers/preview-availability', {
        subjectId: form.subjectId,
        syllabusId: form.syllabusId,
        patternId: form.patternId,
        language: form.language,
        numSets: form.numSets,
        useWeightage: form.useWeightage,
      });
      setAvailability(data.availability);
    } catch (error) {
      setAvailability(null);
      setAvailabilityErr(error.response?.data?.message || 'Could not validate question bank availability.');
    } finally {
      setCheckingAvailability(false);
    }
  }, [form.subjectId, form.syllabusId, form.patternId, form.language, form.numSets, form.useWeightage]);

  useEffect(() => {
    if (!loading && form.subjectId && form.syllabusId && form.patternId) {
      checkAvailability();
    }
  }, [loading, form.subjectId, form.syllabusId, form.patternId, form.language, form.numSets, form.useWeightage, checkAvailability]);

  const handleGenerate = async (e) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    setGenerating(true);
    try {
      const { data } = await api.post('/papers/generate', form);
      setResult(data);
      setActiveSetIdx(0);
      setMsg(data.message);
      if (data.availability) setAvailability(data.availability);
    } catch (error) {
      const resp = error.response?.data;
      setErr(resp?.message || 'Paper generation failed.');
      if (resp?.availability) setAvailability(resp.availability);
    } finally {
      setGenerating(false);
    }
  };

  const handleSubmitForApproval = async () => {
    if (!result?.batch?._id) return;
    try {
      const { data } = await api.post(`/papers/${result.batch._id}/submit`);
      setMsg(data.message);
      setResult((prev) => ({ ...prev, batch: data.batch }));
    } catch (error) {
      setErr(error.response?.data?.message || 'Submission failed.');
    }
  };

  const downloadPdf = (setId) => {
    const token = sessionStorage.getItem('aepgs_token');
    window.open(buildApiUrl(`/papers/sets/${setId}/pdf?token=${token}`), '_blank');
  };

  const filteredSyllabi = syllabi.filter((sy) => (sy.subjectId?._id || sy.subjectId) === form.subjectId);
  const filteredPatterns = patterns.filter((p) => (p.subjectId?._id || p.subjectId) === form.subjectId);
  const selectedPattern = filteredPatterns.find((p) => p._id === form.patternId);
  const patternHasWeightage = Boolean(
    selectedPattern?.weightageConfig?.enabled && selectedPattern?.unitDistribution?.length > 0
  );

  if (loading) return <LoadingSpinner />;

  const activeSet = result?.sets?.[activeSetIdx];
  const activeWeightageSummary =
    activeSet?.weightageSummary || result?.weightageSummary?.[activeSetIdx] || null;
  const isBlockedByAvailability = availability && !availability.isReady;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Generate Examination Papers"
        subtitle="Automatically generate Set A, Set B, and Set C using approved questions, pattern rules, and optional unit-wise weightage"
      />

      <AlertBanner type="error" message={err} onClose={() => setErr('')} />
      <AlertBanner type="success" message={msg} onClose={() => setMsg('')} />

      <form onSubmit={handleGenerate} className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Assigned Subject</label>
            <select
              required
              value={form.subjectId}
              onChange={(e) => {
                const sid = e.target.value;
                const sub = subjects.find((x) => x._id === sid);
                const syl = syllabi.find((x) => (x.subjectId?._id || x.subjectId) === sid);
                const pat = patterns.find((x) => (x.subjectId?._id || x.subjectId) === sid);
                setForm({
                  ...form,
                  subjectId: sid,
                  syllabusId: syl?._id || '',
                  patternId: pat?._id || '',
                  title: sub ? `${sub.name} Examination` : form.title,
                  useWeightage: Boolean(pat?.weightageConfig?.enabled),
                });
                setResult(null);
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              {subjects.map((s) => (
                <option key={s._id} value={s._id}>{s.code} - {s.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Approved Syllabus Version</label>
            <select
              required
              value={form.syllabusId}
              onChange={(e) => setForm({ ...form, syllabusId: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              {filteredSyllabi.length === 0 && <option value="">No syllabus available</option>}
              {filteredSyllabi.map((sy) => (
                <option key={sy._id} value={sy._id}>v{sy.version} - {sy.title}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Approved Paper Pattern</label>
            <select
              required
              value={form.patternId}
              onChange={(e) => {
                const pid = e.target.value;
                const pat = filteredPatterns.find((p) => p._id === pid);
                setForm({
                  ...form,
                  patternId: pid,
                  useWeightage: Boolean(pat?.weightageConfig?.enabled),
                });
                setResult(null);
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              {filteredPatterns.length === 0 && <option value="">No approved pattern</option>}
              {filteredPatterns.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name} ({p.totalMarks}m){p.weightageConfig?.enabled ? ' • Weighted' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Examination Title</label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Language</label>
            <select
              value={form.language}
              onChange={(e) => setForm({ ...form, language: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              {(languages.length > 0 ? languages : ['English']).map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Number of Sets (Min 3)</label>
            <input
              type="number"
              min={3}
              max={6}
              value={form.numSets}
              onChange={(e) => setForm({ ...form, numSets: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
        </div>

        {/* Weightage Mode Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-lg bg-indigo-50/60 border border-indigo-100">
          <label
            className={`inline-flex items-center gap-2 text-xs font-semibold ${
              patternHasWeightage ? 'text-indigo-950 cursor-pointer' : 'text-slate-400 cursor-not-allowed'
            }`}
          >
            <input
              type="checkbox"
              disabled={!patternHasWeightage}
              checked={Boolean(patternHasWeightage && form.useWeightage)}
              onChange={(e) => setForm({ ...form, useWeightage: e.target.checked })}
            />
            <Scale className="w-4 h-4 text-indigo-700" />
            Use Department-Approved Unit-wise Weightage
          </label>
          <span className="text-[11px] font-medium text-indigo-800">
            {patternHasWeightage
              ? `Configured: ${selectedPattern.unitDistribution.length} unit(s) • ${
                  selectedPattern.weightageConfig.mode === 'marks' ? 'Marks Mode' : 'Percentage Mode'
                }`
              : 'No unit-wise weightage configured for this pattern'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={generating || checkingAvailability || !form.patternId || !form.syllabusId || Boolean(isBlockedByAvailability)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800 disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            {generating ? 'Generating Sets...' : `Generate ${form.numSets} Distinct Paper Sets`}
          </button>

          <button
            type="button"
            onClick={checkAvailability}
            disabled={checkingAvailability || !form.patternId || !form.syllabusId}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingAvailability ? 'animate-spin' : ''}`} />
            {checkingAvailability ? 'Checking Availability...' : 'Re-check Question Availability'}
          </button>

          {isBlockedByAvailability && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700">
              <AlertTriangle className="w-4 h-4" />
              Generation blocked: insufficient approved questions
            </span>
          )}
        </div>

        {selectedPattern && (
          <div className="mt-4 pt-4 border-t border-slate-100 space-y-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                Department-Approved Pattern Structure (Locked: v{selectedPattern.version || '1.0'} • {selectedPattern.totalMarks} Marks)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {selectedPattern.sections.map((sec) => (
                  <div key={sec.sectionName} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                    <p className="font-bold text-blue-900">Section {sec.sectionName} ({sec.questionType})</p>
                    <p className="text-slate-600 mt-0.5">
                      Attempt {sec.compulsoryCount}/{sec.numQuestions} × {sec.marksPerQuestion}m = <strong>{sec.totalSectionMarks}m</strong>
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Configured Unit-wise & Topic-wise Weightage Preview */}
            {patternHasWeightage && (
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-indigo-800 mb-2">
                  Configured Unit-wise & Topic-wise Weightage (Total: {selectedPattern.totalMarks} Marks)
                </p>
                <div className="overflow-x-auto border border-indigo-100 rounded-lg">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-indigo-50/70 text-indigo-900 uppercase">
                      <tr>
                        <th className="px-3 py-2">Unit</th>
                        <th className="px-3 py-2">Target %</th>
                        <th className="px-3 py-2">Target Marks / Set</th>
                        <th className="px-3 py-2">Topic-wise Breakdown</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {selectedPattern.unitDistribution.map((u) => (
                        <tr key={u.unitNumber}>
                          <td className="px-3 py-2 font-semibold text-slate-900">
                            Unit {u.unitNumber}{u.unitTitle ? `: ${u.unitTitle}` : ''}
                          </td>
                          <td className="px-3 py-2">{u.percentage}%</td>
                          <td className="px-3 py-2 font-bold text-blue-900">{u.targetMarks}m</td>
                          <td className="px-3 py-2 text-slate-600">
                            {u.topics?.length > 0
                              ? u.topics.map((t) => `${t.topic} (${t.percentage}% / ${t.targetMarks}m)`).join(', ')
                              : 'All topics'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </form>

      {/* Pre-Generation Availability Validation & Target Summary Panel */}
      {availabilityErr && <AlertBanner type="error" message={availabilityErr} onClose={() => setAvailabilityErr('')} />}

      {availability && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Pre-Generation Availability Validation ({availability.numSets} Set{availability.numSets > 1 ? 's' : ''})
              </h3>
              <p className="text-xs text-slate-500">
                Total Paper Marks: <strong>{availability.totalPaperMarks}m</strong>
                {availability.totalPrintedMarksPerSet > availability.totalPaperMarks && (
                  <> • Printed Question Marks (incl. optional): <strong>{availability.totalPrintedMarksPerSet}m</strong></>
                )}
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
                availability.isReady
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-rose-100 text-rose-800'
              }`}
            >
              {availability.isReady ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" /> Ready to Generate
                </>
              ) : (
                <>
                  <AlertTriangle className="w-3.5 h-3.5" /> Insufficient Questions
                </>
              )}
            </span>
          </div>

          {/* Section Checks */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {(availability.sectionChecks || []).map((sc) => (
              <div
                key={sc.section}
                className={`p-2.5 rounded-lg border text-xs ${
                  sc.sufficient
                    ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                <p className="font-bold">Section {sc.section} ({sc.marksPerQuestion}m)</p>
                <p className="mt-0.5">
                  Have <strong>{sc.available}</strong> / Need <strong>{sc.needed}</strong>
                  {!sc.sufficient && <span className="font-bold"> (missing {sc.deficit})</span>}
                </p>
              </div>
            ))}
          </div>

          {/* Unit-wise & Topic-wise Availability Table */}
          {availability.weightageEnabled && availability.unitChecks?.length > 0 && (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 uppercase">
                  <tr>
                    <th className="px-3 py-2">Unit / Topic</th>
                    <th className="px-3 py-2">Target / Set</th>
                    <th className="px-3 py-2">Required ({availability.preventRepeatAcrossSets ? `${availability.numSets} Sets` : '1 Set'})</th>
                    <th className="px-3 py-2">Available Approved</th>
                    <th className="px-3 py-2">Status / Missing</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {availability.unitChecks.map((uc) => (
                    <Fragment key={`u-group-${uc.unitNumber}`}>
                      <tr className={uc.sufficient ? '' : 'bg-rose-50/60'}>
                        <td className="px-3 py-2 font-semibold text-slate-900">
                          Unit {uc.unitNumber}: {uc.unitTitle}
                        </td>
                        <td className="px-3 py-2">
                          {uc.targetMarks}m ({uc.percentage}%)
                        </td>
                        <td className="px-3 py-2 font-medium">{uc.requiredMarksTotal}m</td>
                        <td className="px-3 py-2">
                          {uc.availableMarks}m ({uc.availableQuestions} Q)
                        </td>
                        <td className="px-3 py-2 font-semibold">
                          {uc.sufficient ? (
                            <span className="text-emerald-700">Sufficient</span>
                          ) : (
                            <span className="text-rose-700">
                              Missing ~{uc.missingQuestions} Q ({uc.missingMarks}m)
                            </span>
                          )}
                        </td>
                      </tr>
                      {(uc.topicChecks || []).map((tc) => (
                        <tr
                          key={`u-${uc.unitNumber}-t-${tc.topic}`}
                          className={tc.sufficient ? 'bg-slate-50/50' : 'bg-rose-50'}
                        >
                          <td className="px-3 py-1.5 pl-7 text-slate-700">↳ {tc.topic}</td>
                          <td className="px-3 py-1.5 text-slate-600">
                            {tc.targetMarks}m ({tc.percentage}%)
                          </td>
                          <td className="px-3 py-1.5 text-slate-600">{tc.requiredMarksTotal}m</td>
                          <td className="px-3 py-1.5 text-slate-600">
                            {tc.availableMarks}m ({tc.availableQuestions} Q)
                          </td>
                          <td className="px-3 py-1.5 font-semibold">
                            {tc.sufficient ? (
                              <span className="text-emerald-700">Sufficient</span>
                            ) : (
                              <span className="text-rose-700">
                                Missing ~{tc.missingQuestions} Q ({tc.missingMarks}m)
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {!availability.isReady && availability.shortfalls?.length > 0 && (
            <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-1">
              <p className="font-bold">Please add/approve the missing questions before generating:</p>
              <ul className="list-disc pl-5 space-y-0.5">
                {availability.shortfalls.map((sf, i) => (
                  <li key={i}>{sf.message}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Generated Paper Sets & Generation Summary */}
      {result && activeSet && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Batch {result.batch.batchCode} — {result.batch.status}
              </h2>
              <p className="text-xs text-slate-500">All {result.sets.length} sets passed validation rules.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => downloadPdf(activeSet._id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="w-4 h-4" /> Download {activeSet.setName} PDF
              </button>
              {result.batch.status === 'Draft' && (
                <button
                  onClick={handleSubmitForApproval}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                >
                  <Send className="w-4 h-4" /> Submit Batch for Department Approval
                </button>
              )}
            </div>
          </div>

          <div className="flex gap-2">
            {result.sets.map((s, idx) => (
              <button
                key={s._id}
                onClick={() => setActiveSetIdx(idx)}
                className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  activeSetIdx === idx ? 'bg-blue-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {s.setName}
              </button>
            ))}
          </div>

          {/* Generation Summary for Active Set */}
          {activeWeightageSummary && (
            <div className="border border-indigo-200 rounded-xl p-4 bg-indigo-50/40 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-900">
                  Generation Summary — {activeSet.setName}
                </h3>
                <div className="flex items-center gap-3 text-xs">
                  <span>
                    Total Paper Marks: <strong>{activeWeightageSummary.totalPaperMarks}m</strong>
                    {activeWeightageSummary.hasOptionalMarks && (
                      <> (Printed: {activeWeightageSummary.totalPrintedMarks}m)</>
                    )}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full font-bold ${
                      activeWeightageSummary.isCompliant
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {activeWeightageSummary.complianceStatus}
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto bg-white rounded-lg border border-indigo-100">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-500 uppercase">
                    <tr>
                      <th className="px-3 py-2">Unit</th>
                      <th className="px-3 py-2">Target Marks</th>
                      <th className="px-3 py-2">Actual Allocated</th>
                      <th className="px-3 py-2">Questions</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeWeightageSummary.units.map((u) => (
                      <tr key={u.unitNumber}>
                        <td className="px-3 py-2 font-semibold text-slate-900">
                          Unit {u.unitNumber}{u.unitTitle ? `: ${u.unitTitle}` : ''}
                        </td>
                        <td className="px-3 py-2">
                          {activeWeightageSummary.weightageEnabled
                            ? `${u.targetMarks}m (${u.targetPercentage}%)`
                            : '—'}
                        </td>
                        <td className="px-3 py-2 font-bold text-blue-900">
                          {u.actualMarks}m ({u.actualPercentage}%)
                        </td>
                        <td className="px-3 py-2">{u.questionCount}</td>
                        <td className="px-3 py-2 font-semibold">
                          {!activeWeightageSummary.weightageEnabled ? (
                            <span className="text-slate-500">Unweighted</span>
                          ) : u.compliant ? (
                            <span className="text-emerald-700">Compliant</span>
                          ) : (
                            <span className="text-rose-700">Diff: {u.difference > 0 ? `+${u.difference}` : u.difference}m</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {activeWeightageSummary.topicDistribution?.length > 0 && (
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Topic-wise Distribution
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {activeWeightageSummary.topicDistribution.map((t, idx) => (
                      <span
                        key={idx}
                        className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-[11px] text-slate-700"
                      >
                        <strong>U{t.unitNumber}:</strong> {t.topic} ({t.questionCount} Q, {t.marks}m)
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(activeSet.validationReport?.checks || []).map((c, i) => (
              <div
                key={i}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs ${
                  c.passed
                    ? 'bg-emerald-50/70 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span><strong>{c.name}:</strong> {c.detail}</span>
              </div>
            ))}
          </div>

          <div className="border border-slate-200 rounded-xl p-6 space-y-5 bg-slate-50/50">
            <div className="text-center border-b border-slate-200 pb-3">
              <p className="text-sm font-bold text-slate-900">{result.batch.institutionName}</p>
              <p className="text-base font-bold text-blue-900 mt-1">{result.batch.title} — {activeSet.setName}</p>
              <p className="text-xs text-slate-600 mt-1">
                Max Marks: {activeSet.totalMarks} • Duration: {activeSet.durationMinutes} Minutes • Syllabus v{result.batch.syllabusVersion}
              </p>
            </div>

            {activeSet.sections.map((sec) => (
              <div key={sec.sectionName} className="space-y-2">
                <div className="flex justify-between items-center">
                  <h4 className="text-sm font-bold text-blue-900">{sec.title}</h4>
                  <span className="text-xs font-semibold text-slate-700">[{sec.totalSectionMarks} Marks]</span>
                </div>
                {sec.instructions && <p className="text-xs italic text-slate-500">{sec.instructions}</p>}
                <div className="space-y-2">
                  {sec.questions.map((q) => (
                    <div key={q.questionId} className="flex justify-between gap-4 bg-white p-3 rounded-lg border border-slate-200 text-sm">
                      <div>
                        <span className="font-bold mr-2">{q.questionNumber}.</span>
                        <span>{q.questionText}</span>
                        <span className="ml-2 text-[11px] text-slate-400">(Unit {q.unitNumber}, {q.topic}, {q.difficulty})</span>
                      </div>
                      <span className="font-bold text-slate-800 shrink-0">[{q.marks}]</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
