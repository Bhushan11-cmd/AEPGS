import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Users, UserCheck, BookOpen, Database, FileText, Clock, CheckCircle2, Upload } from 'lucide-react';
import api from '../../services/api';
import { PageHeader, StatCard, StatusBadge, LoadingSpinner } from '../../components/UI';

export default function DepartmentDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/department/dashboard')
      .then((res) => setData(res.data))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingSpinner />;
  const s = data?.stats || {};

  return (
    <div>
      <PageHeader
        title="Department Dashboard"
        subtitle="Manage faculty, subjects, syllabus versions, question banks, and examination paper approvals"
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard title="Active Teachers" value={`${s.activeTeachers || 0} / ${s.totalTeachers || 0}`} icon={Users} accent="blue" />
        <StatCard title="Pending Teacher Approvals" value={s.pendingApprovals} icon={UserCheck} accent="amber" />
        <StatCard title="Active Subjects" value={s.totalSubjects} icon={BookOpen} accent="navy" />
        <StatCard title="Approved Questions" value={`${s.approvedQuestions || 0} / ${s.totalQuestions || 0}`} icon={Database} accent="emerald" />
        <StatCard title="Pending Question Review" value={s.pendingQuestions} icon={Clock} accent="amber" />
        <StatCard title="Total Paper Batches" value={s.totalPapers} icon={FileText} accent="navy" />
        <StatCard title="Papers Awaiting Approval" value={s.submittedPapers} icon={CheckCircle2} accent="rose" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Upload className="w-4 h-4 text-blue-700" />
              <h2 className="text-sm font-semibold text-slate-900">Recent Question Bank Uploads</h2>
            </div>
            <Link to="/department/questions" className="text-xs font-semibold text-blue-700 hover:underline">
              Review Questions
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Teacher</th>
                  <th className="px-5 py-3">Subject</th>
                  <th className="px-5 py-3">File</th>
                  <th className="px-5 py-3">Imported</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.recentUploads || []).map((u) => (
                  <tr key={u._id}>
                    <td className="px-5 py-3 font-medium text-slate-800">{u.teacherId?.name}</td>
                    <td className="px-5 py-3 text-slate-600">{u.subjectId?.code}</td>
                    <td className="px-5 py-3 text-slate-600 truncate max-w-[160px]">{u.originalName}</td>
                    <td className="px-5 py-3 text-slate-700">{u.importedCount} / {u.totalRows}</td>
                    <td className="px-5 py-3"><StatusBadge status={u.status} /></td>
                  </tr>
                ))}
                {(!data?.recentUploads || data.recentUploads.length === 0) && (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center text-slate-400">
                      No uploads recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-3">Quick Actions</h2>
          <Link to="/department/approvals" className="block p-3 rounded-lg bg-slate-50 hover:bg-blue-50 text-sm font-medium text-slate-800 transition-colors">
            Review Teacher Registrations ({s.pendingApprovals || 0})
          </Link>
          <Link to="/department/subjects" className="block p-3 rounded-lg bg-slate-50 hover:bg-blue-50 text-sm font-medium text-slate-800 transition-colors">
            Manage Subjects & Assignments
          </Link>
          <Link to="/department/templates" className="block p-3 rounded-lg bg-slate-50 hover:bg-blue-50 text-sm font-medium text-slate-800 transition-colors">
            Create & Assign Bank Templates
          </Link>
          <Link to="/department/papers" className="block p-3 rounded-lg bg-slate-50 hover:bg-blue-50 text-sm font-medium text-slate-800 transition-colors">
            Approve Submitted Papers ({s.submittedPapers || 0})
          </Link>
        </div>
      </div>
    </div>
  );
}
