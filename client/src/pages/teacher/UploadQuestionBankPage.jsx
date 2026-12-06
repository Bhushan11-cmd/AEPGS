import { useState, useEffect } from 'react';
import { Upload, FileWarning, CheckCircle2, AlertTriangle, Download } from 'lucide-react';
import api, { buildApiUrl } from '../../services/api';
import { PageHeader, StatusBadge, LoadingSpinner, AlertBanner } from '../../components/UI';

export default function UploadQuestionBankPage() {
  const [subjects, setSubjects] = useState([]);
  const [syllabi, setSyllabi] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);

  const [subjectId, setSubjectId] = useState('');
  const [syllabusId, setSyllabusId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [file, setFile] = useState(null);
  const [allowReimport, setAllowReimport] = useState(false);

  const [preview, setPreview] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadMeta = async () => {
    try {
      const [subRes, sylRes, tplRes, histRes] = await Promise.all([
        api.get('/teacher/subjects'),
        api.get('/syllabi'),
        api.get('/templates'),
        api.get('/questions/uploads'),
      ]);
      const subs = subRes.data.subjects || [];
      setSubjects(subs);
      setSyllabi(sylRes.data.syllabi || []);
      setTemplates(tplRes.data.templates || []);
      setHistory(histRes.data.uploads || []);
      if (subs.length > 0 && !subjectId) {
        setSubjectId(subs[0]._id);
        const firstSyl = (sylRes.data.syllabi || []).find((x) => (x.subjectId?._id || x.subjectId) === subs[0]._id);
        if (firstSyl) setSyllabusId(firstSyl._id);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMeta();
  }, []);

  const handlePreview = async (e) => {
    e.preventDefault();
    if (!file || !subjectId) return;
    setErr('');
    setMsg('');
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('subjectId', subjectId);
      if (syllabusId) fd.append('syllabusId', syllabusId);
      if (templateId) fd.append('templateId', templateId);
      if (allowReimport) fd.append('allowReimport', 'true');

      const { data } = await api.post('/questions/upload-preview', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setPreview(data);
    } catch (error) {
      setErr(error.response?.data?.message || 'File upload/validation failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!preview) return;
    setErr('');
    setUploading(true);
    try {
      const { data } = await api.post(`/questions/upload-confirm/${preview.uploadId}`, {
        rows: preview.previewRows,
      });
      setMsg(data.message);
      setPreview(null);
      setFile(null);
      loadMeta();
    } catch (error) {
      setErr(error.response?.data?.message || 'Import failed.');
    } finally {
      setUploading(false);
    }
  };

  const downloadErrorReport = (uploadId) => {
    const token = sessionStorage.getItem('aepgs_token');
    window.open(buildApiUrl(`/questions/uploads/${uploadId}/error-report?token=${token}`), '_blank');
  };

  const filteredSyllabi = syllabi.filter((sy) => (sy.subjectId?._id || sy.subjectId) === subjectId);

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bulk Upload Question Bank"
        subtitle="Upload completed Excel (.xlsx), CSV (.csv), or structured Word (.docx) files with validation & duplicate preview"
      />

      <AlertBanner type="error" message={err} onClose={() => setErr('')} />
      <AlertBanner type="success" message={msg} onClose={() => setMsg('')} />

      {!preview ? (
        <form onSubmit={handlePreview} className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Assigned Subject</label>
              <select
                required
                value={subjectId}
                onChange={(e) => {
                  const sid = e.target.value;
                  setSubjectId(sid);
                  const syl = syllabi.find((x) => (x.subjectId?._id || x.subjectId) === sid);
                  setSyllabusId(syl?._id || '');
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {subjects.map((s) => (
                  <option key={s._id} value={s._id}>{s.code} - {s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Syllabus Version</label>
              <select value={syllabusId} onChange={(e) => setSyllabusId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                <option value="">Default (v1.0)</option>
                {filteredSyllabi.map((sy) => (
                  <option key={sy._id} value={sy._id}>v{sy.version} - {sy.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Template (Optional)</label>
              <select value={templateId} onChange={(e) => setTemplateId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                <option value="">Standard Validation</option>
                {templates.map((t) => (
                  <option key={t._id} value={t._id}>{t.name} (v{t.version})</option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 rounded-xl p-8 cursor-pointer hover:border-blue-600 hover:bg-blue-50/30 transition-colors">
            <Upload className="w-8 h-8 text-blue-700 mb-2" />
            <span className="text-sm font-semibold text-slate-800">
              {file ? file.name : 'Click to select .xlsx, .csv, or structured .docx file'}
            </span>
            <span className="text-xs text-slate-500 mt-1">Max file size: 10 MB • Duplicate files are automatically blocked</span>
            <input
              type="file"
              accept=".xlsx,.csv,.docx"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="hidden"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={allowReimport}
                onChange={(e) => setAllowReimport(e.target.checked)}
                className="w-4 h-4 rounded text-blue-900"
              />
              Allow re-importing even if this exact file still has active questions from an earlier upload
            </label>

            <button
              type="submit"
              disabled={!file || uploading}
              className="px-5 py-2.5 rounded-xl bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800 disabled:opacity-50"
            >
              {uploading ? 'Validating File...' : 'Validate & Preview Questions'}
            </button>
          </div>
        </form>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Upload Validation Preview</h2>
              <p className="text-xs text-slate-500">
                Total: <strong>{preview.summary.totalRows}</strong> • Valid:{' '}
                <strong className="text-emerald-700">{preview.summary.validCount}</strong> • Invalid:{' '}
                <strong className="text-rose-700">{preview.summary.invalidCount}</strong> • Similarity Warnings:{' '}
                <strong className="text-amber-700">{preview.summary.duplicateCount}</strong>
              </p>
            </div>
            <div className="flex gap-2">
              {preview.summary.invalidCount > 0 && (
                <button
                  onClick={() => downloadErrorReport(preview.uploadId)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold"
                >
                  <Download className="w-3.5 h-3.5" /> Error Report CSV
                </button>
              )}
              <button onClick={() => setPreview(null)} className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold">
                Cancel
              </button>
              <button
                onClick={handleConfirmImport}
                disabled={uploading || preview.summary.validCount === 0}
                className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
              >
                Import {preview.summary.validCount} Valid Row(s) as Pending
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-96">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Row</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Question Text</th>
                  <th className="px-3 py-2">Unit / Marks / Type</th>
                  <th className="px-3 py-2">Similarity / Errors</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {preview.previewRows.map((r) => (
                  <tr key={r.rowNumber} className={r.isValid ? '' : 'bg-rose-50/50'}>
                    <td className="px-3 py-2 font-semibold">{r.rowNumber}</td>
                    <td className="px-3 py-2">
                      {r.isValid ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Valid
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
                          <FileWarning className="w-3.5 h-3.5" /> Invalid
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 max-w-sm">{r.data.questionText || '-'}</td>
                    <td className="px-3 py-2">
                      U{r.data.unitNumber} • {r.data.marks}m • {r.data.questionType} • {r.data.difficulty}
                    </td>
                    <td className="px-3 py-2">
                      {r.errors.length > 0 && <p className="text-rose-700">{r.errors.join('; ')}</p>}
                      {r.similarityMatches?.length > 0 && (
                        <p className="text-amber-700 inline-flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" /> {Math.round(r.similarityMatches[0].score * 100)}% similar
                        </p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 font-semibold text-sm text-slate-800">Upload History</div>
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-2.5">File</th>
              <th className="px-4 py-2.5">Subject</th>
              <th className="px-4 py-2.5">Imported</th>
              <th className="px-4 py-2.5">Errors</th>
              <th className="px-4 py-2.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {history.map((h) => (
              <tr key={h._id}>
                <td className="px-4 py-2.5 font-medium">{h.originalName}</td>
                <td className="px-4 py-2.5">{h.subjectId?.code}</td>
                <td className="px-4 py-2.5">{h.importedCount} / {h.totalRows}</td>
                <td className="px-4 py-2.5">
                  {h.invalidCount > 0 ? (
                    <button onClick={() => downloadErrorReport(h._id)} className="text-xs font-semibold text-rose-700 hover:underline">
                      {h.invalidCount} error(s) (CSV)
                    </button>
                  ) : (
                    '0'
                  )}
                </td>
                <td className="px-4 py-2.5"><StatusBadge status={h.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
