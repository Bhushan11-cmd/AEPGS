import { useState, useEffect } from 'react';
import { Sparkles, CheckCircle2, Download, Send } from 'lucide-react';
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
  });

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
          }));
        }
      })
      .finally(() => setLoading(false));
  }, []);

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
    } catch (error) {
      setErr(error.response?.data?.message || 'Paper generation failed.');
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

  if (loading) return <LoadingSpinner />;

  const activeSet = result?.sets?.[activeSetIdx];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Generate Examination Papers"
        subtitle="Automatically generate Set A, Set B, and Set C using approved questions and strict pattern rules"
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
                });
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
            <select required value={form.syllabusId} onChange={(e) => setForm({ ...form, syllabusId: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
              {filteredSyllabi.length === 0 && <option value="">No syllabus available</option>}
              {filteredSyllabi.map((sy) => (
                <option key={sy._id} value={sy._id}>v{sy.version} - {sy.title}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Approved Paper Pattern</label>
            <select required value={form.patternId} onChange={(e) => setForm({ ...form, patternId: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
              {filteredPatterns.length === 0 && <option value="">No approved pattern</option>}
              {filteredPatterns.map((p) => (
                <option key={p._id} value={p._id}>{p.name} ({p.totalMarks}m)</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Examination Title</label>
            <input type="text" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Language</label>
            <select value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
              {languages.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Number of Sets (Min 3)</label>
            <input type="number" min={3} max={6} value={form.numSets} onChange={(e) => setForm({ ...form, numSets: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
        </div>

        <button
          type="submit"
          disabled={generating || !form.patternId || !form.syllabusId}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800 disabled:opacity-50"
        >
          <Sparkles className="w-4 h-4" />
          {generating ? 'Generating Sets...' : `Generate ${form.numSets} Distinct Paper Sets`}
        </button>

        {selectedPattern && (
          <div className="mt-4 pt-4 border-t border-slate-100">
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
        )}
      </form>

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

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(activeSet.validationReport?.checks || []).map((c, i) => (
              <div key={i} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-800">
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
                        <span className="ml-2 text-[11px] text-slate-400">(Unit {q.unitNumber}, {q.difficulty})</span>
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
