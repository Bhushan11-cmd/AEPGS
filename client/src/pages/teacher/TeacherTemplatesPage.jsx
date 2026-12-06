import { useState, useEffect } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import api, { buildApiUrl } from '../../services/api';
import { PageHeader, LoadingSpinner, EmptyState } from '../../components/UI';

export default function TeacherTemplatesPage() {
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/templates')
      .then(({ data }) => setTemplates(data.templates || []))
      .finally(() => setLoading(false));
  }, []);

  const downloadFile = (id, format) => {
    const token = sessionStorage.getItem('aepgs_token');
    window.open(buildApiUrl(`/templates/${id}/download?format=${format}&token=${token}`), '_blank');
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div>
      <PageHeader title="Question Bank Templates" subtitle="Download department-approved Excel or CSV templates before uploading questions" />

      {templates.length === 0 ? (
        <EmptyState icon={FileSpreadsheet} title="No templates assigned" description="Your department has not assigned any question bank templates yet." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {templates.map((t) => (
            <div key={t._id} className="bg-white rounded-xl border border-slate-200 p-5">
              <h3 className="font-bold text-slate-900">{t.name}</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                v{t.version} • {t.subjectId ? `${t.subjectId.code} - ${t.subjectId.name}` : 'All Assigned Subjects'}
              </p>
              <div className="text-xs text-slate-600 space-y-1 my-3">
                <p>Permitted Marks: <strong>{(t.allowedMarks || []).join(', ')}</strong></p>
                <p>Question Types: <strong>{(t.permittedQuestionTypes || []).join(', ')}</strong></p>
                {t.instructions && <p className="text-slate-500 italic">{t.instructions}</p>}
              </div>
              <div className="flex gap-2 pt-3 border-t border-slate-100">
                <button
                  onClick={() => downloadFile(t._id, 'xlsx')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-900 text-white text-xs font-semibold hover:bg-blue-800"
                >
                  <Download className="w-3.5 h-3.5" /> Download Excel
                </button>
                <button
                  onClick={() => downloadFile(t._id, 'csv')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" /> Download CSV
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
