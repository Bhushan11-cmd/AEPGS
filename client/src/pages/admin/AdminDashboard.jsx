import { useState, useEffect } from 'react';
import { Building2, Users, BookOpen, Database, FileText, CheckCircle2, Activity } from 'lucide-react';
import api from '../../services/api';
import { PageHeader, StatCard, LoadingSpinner } from '../../components/UI';

export default function AdminDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/admin/dashboard')
      .then((res) => setData(res.data))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingSpinner />;

  const s = data?.stats || {};

  return (
    <div>
      <PageHeader
        title="System Administrator Dashboard"
        subtitle="Institution-wide overview of departments, faculty, question banks, and generated papers"
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard title="Total Departments" value={s.totalDepartments} icon={Building2} accent="navy" />
        <StatCard title="Active Departments" value={s.activeDepartments} icon={CheckCircle2} accent="emerald" />
        <StatCard title="Total Teachers" value={s.totalTeachers} icon={Users} accent="blue" />
        <StatCard title="Active Teachers" value={s.activeTeachers} icon={Users} accent="emerald" />
        <StatCard title="Total Subjects" value={s.totalSubjects} icon={BookOpen} accent="blue" />
        <StatCard title="Total Questions" value={s.totalQuestions} icon={Database} accent="amber" />
        <StatCard title="Generated Paper Batches" value={s.totalGeneratedPapers} icon={FileText} accent="navy" />
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-2">
          <Activity className="w-4 h-4 text-blue-700" />
          <h2 className="text-sm font-semibold text-slate-900">Recent System Activity</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-6 py-3">Action</th>
                <th className="px-6 py-3">User</th>
                <th className="px-6 py-3">Role</th>
                <th className="px-6 py-3">Record</th>
                <th className="px-6 py-3">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.recentLogs || []).map((log) => (
                <tr key={log._id} className="hover:bg-slate-50/70">
                  <td className="px-6 py-3 font-medium text-slate-800">{log.action}</td>
                  <td className="px-6 py-3 text-slate-600">{log.userName}</td>
                  <td className="px-6 py-3 capitalize text-slate-600">{log.role}</td>
                  <td className="px-6 py-3 text-slate-500">{log.recordType || '-'}</td>
                  <td className="px-6 py-3 text-slate-500">{new Date(log.createdAt).toLocaleString()}</td>
                </tr>
              ))}
              {(!data?.recentLogs || data.recentLogs.length === 0) && (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-slate-400">
                    No activity logged yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
