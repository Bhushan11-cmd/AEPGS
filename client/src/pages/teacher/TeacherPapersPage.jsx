import { useState, useEffect } from 'react';
import { Eye, Send, Download, Trash2 } from 'lucide-react';
import api, { buildApiUrl } from '../../services/api';
import { PageHeader, StatusBadge, Modal, LoadingSpinner, AlertBanner } from '../../components/UI';

export default function TeacherPapersPage() {
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [inspectData, setInspectData] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = async () => {
    try {
      const { data } = await api.get('/papers');
      setBatches(data.batches || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openInspect = async (id) => {
    const { data } = await api.get(`/papers/${id}`);
    setInspectData(data);
  };

  const submitBatch = async (id) => {
    setErr('');
    try {
      const { data } = await api.post(`/papers/${id}/submit`);
      setMsg(data.message);
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Submission failed.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setErr('');
    try {
      const { data } = await api.delete(`/papers/${deleteTarget._id}`);
      setMsg(data.message);
      setDeleteTarget(null);
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Delete failed.');
      setDeleteTarget(null);
    }
  };

  const downloadPdf = (setId) => {
    const token = sessionStorage.getItem('aepgs_token');
    window.open(buildApiUrl(`/papers/sets/${setId}/pdf?token=${token}`), '_blank');
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div>
      <PageHeader title="My Generated Papers" subtitle="Track paper batches, preview sets, download PDFs, submit for approval, or delete drafts" />
      <AlertBanner type="error" message={err} onClose={() => setErr('')} />
      <AlertBanner type="success" message={msg} onClose={() => setMsg('')} />

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3">Batch Code</th>
                <th className="px-5 py-3">Subject</th>
                <th className="px-5 py-3">Sets</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Department Comments</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {batches.map((b) => (
                <tr key={b._id}>
                  <td className="px-5 py-3 font-bold text-blue-900">{b.batchCode}</td>
                  <td className="px-5 py-3">{b.subjectId?.code} - {b.subjectId?.name}</td>
                  <td className="px-5 py-3">{b.numSets}</td>
                  <td className="px-5 py-3"><StatusBadge status={b.status} /></td>
                  <td className="px-5 py-3 text-xs text-slate-600">{b.revisionComments || '-'}</td>
                  <td className="px-5 py-3 text-right space-x-2 whitespace-nowrap">
                    <button
                      onClick={() => openInspect(b._id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                    >
                      <Eye className="w-3.5 h-3.5" /> Preview
                    </button>
                    {['Draft', 'Needs Revision'].includes(b.status) && (
                      <button
                        onClick={() => submitBatch(b._id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-900 text-white text-xs font-semibold hover:bg-blue-800"
                      >
                        <Send className="w-3.5 h-3.5" /> Submit
                      </button>
                    )}
                    {b.status !== 'Approved' && (
                      <button
                        onClick={() => setDeleteTarget(b)}
                        title="Delete Paper Batch"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {batches.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-slate-400">
                    No generated paper batches yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={!!inspectData} onClose={() => setInspectData(null)} title={`Paper Batch: ${inspectData?.batch?.batchCode}`} maxWidth="max-w-4xl">
        {inspectData && (
          <div className="space-y-4">
            {inspectData.sets.map((s) => (
              <div key={s._id} className="border border-slate-200 rounded-xl p-4">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="font-bold text-blue-900">{s.setName} ({s.totalMarks} Marks)</h4>
                  <button
                    onClick={() => downloadPdf(s._id)}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700"
                  >
                    <Download className="w-3.5 h-3.5" /> Download PDF
                  </button>
                </div>
                {s.sections.map((sec) => (
                  <div key={sec.sectionName} className="mb-2">
                    <p className="text-xs font-bold text-slate-700">{sec.title}</p>
                    <ul className="space-y-1 text-xs text-slate-700 mt-1">
                      {sec.questions.map((q) => (
                        <li key={q.questionId} className="flex justify-between bg-slate-50 px-2.5 py-1 rounded">
                          <span><strong>{q.questionNumber}.</strong> {q.questionText}</span>
                          <span>[{q.marks}m]</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </Modal>

      <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="Delete Paper Batch" maxWidth="max-w-md">
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-sm text-slate-700">
              Are you sure you want to delete paper batch <strong>{deleteTarget.batchCode}</strong> ({deleteTarget.subjectId?.code}) and its generated PDFs?
            </p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setDeleteTarget(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">
                Cancel
              </button>
              <button onClick={handleDelete} className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700">
                Delete Batch
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
