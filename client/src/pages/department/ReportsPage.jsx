import { useState, useEffect } from 'react';
import api from '../../services/api';
import { PageHeader, LoadingSpinner } from '../../components/UI';

export default function ReportsPage() {
  const [reports, setReports] = useState(null);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([api.get('/department/reports'), api.get('/department/audit-logs')])
      .then(([rRes, lRes]) => {
        setReports(rRes.data);
        setLogs(lRes.data.logs || []);
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <PageHeader title="Department Reports & Audit History" subtitle="Teacher-wise contributions, subject-wise question banks, and department audit logs" />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 font-semibold text-sm text-slate-800">Teacher-wise Contributions</div>
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Teacher</th>
                <th className="px-4 py-2.5">Total</th>
                <th className="px-4 py-2.5">Approved</th>
                <th className="px-4 py-2.5">Pending</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(reports?.teacherStats || []).map((t, i) => (
                <tr key={i}>
                  <td className="px-4 py-2.5 font-medium">{t.teacherName || 'Unknown'}</td>
                  <td className="px-4 py-2.5">{t.totalQuestions}</td>
                  <td className="px-4 py-2.5 text-emerald-700 font-semibold">{t.approved}</td>
                  <td className="px-4 py-2.5 text-amber-700">{t.pending}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 font-semibold text-sm text-slate-800">Subject-wise Question Bank</div>
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Subject</th>
                <th className="px-4 py-2.5">Total</th>
                <th className="px-4 py-2.5">Approved</th>
                <th className="px-4 py-2.5">Pending</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(reports?.subjectStats || []).map((s, i) => (
                <tr key={i}>
                  <td className="px-4 py-2.5 font-medium">{s.subjectCode} - {s.subjectName}</td>
                  <td className="px-4 py-2.5">{s.totalQuestions}</td>
                  <td className="px-4 py-2.5 text-emerald-700 font-semibold">{s.approved}</td>
                  <td className="px-4 py-2.5 text-amber-700">{s.pending}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 font-semibold text-sm text-slate-800">Department Audit History</div>
        <div className="overflow-x-auto max-h-96">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Time</th>
                <th className="px-4 py-2.5">Action</th>
                <th className="px-4 py-2.5">User</th>
                <th className="px-4 py-2.5">Record</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => (
                <tr key={l._id}>
                  <td className="px-4 py-2.5 text-xs text-slate-500">{new Date(l.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-2.5 font-semibold">{l.action}</td>
                  <td className="px-4 py-2.5">{l.userName}</td>
                  <td className="px-4 py-2.5 text-slate-500">{l.recordType}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
