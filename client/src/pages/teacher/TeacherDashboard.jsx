import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Database, CheckCircle2, Clock, Upload, Sparkles } from 'lucide-react';
import api from '../../services/api';
import { PageHeader, StatCard, LoadingSpinner } from '../../components/UI';

export default function TeacherDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/teacher/dashboard')
      .then((res) => setData(res.data))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingSpinner />;
  const s = data?.stats || {};

  return (
    <div>
      <PageHeader title="Teacher Dashboard" subtitle="Manage your assigned subjects, question banks, and automated paper generation" />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard title="Assigned Subjects" value={s.assignedSubjectsCount} icon={BookOpen} accent="navy" />
        <StatCard title="Approved Questions" value={s.approvedQuestions} icon={CheckCircle2} accent="emerald" />
        <StatCard title="Pending Review" value={s.pendingQuestions} icon={Clock} accent="amber" />
        <StatCard title="Generated Paper Batches" value={s.myBatches} icon={Sparkles} accent="blue" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">My Assigned Subjects</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(data?.assignedSubjects || []).map((sub) => (
              <div key={sub._id} className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-xs font-bold text-blue-700">{sub.code}</span>
                <p className="font-semibold text-slate-900 mt-0.5">{sub.name}</p>
                <p className="text-xs text-slate-500 mt-1">{sub.semester} • {sub.credits} Credits</p>
              </div>
            ))}
            {(!data?.assignedSubjects || data.assignedSubjects.length === 0) && (
              <p className="text-sm text-slate-500">No subjects assigned yet. Contact your Department coordinator.</p>
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-3">Workflow Shortcuts</h2>
          <Link to="/teacher/templates" className="flex items-center gap-2 p-3 rounded-lg bg-slate-50 hover:bg-blue-50 text-sm font-medium text-slate-800">
            <BookOpen className="w-4 h-4 text-blue-700" /> Download Question Bank Templates
          </Link>
          <Link to="/teacher/upload" className="flex items-center gap-2 p-3 rounded-lg bg-slate-50 hover:bg-blue-50 text-sm font-medium text-slate-800">
            <Upload className="w-4 h-4 text-blue-700" /> Bulk Upload Questions
          </Link>
          <Link to="/teacher/questions" className="flex items-center gap-2 p-3 rounded-lg bg-slate-50 hover:bg-blue-50 text-sm font-medium text-slate-800">
            <Database className="w-4 h-4 text-blue-700" /> View Question Bank
          </Link>
          <Link to="/teacher/generate" className="flex items-center gap-2 p-3 rounded-lg bg-blue-900 text-white hover:bg-blue-800 text-sm font-semibold">
            <Sparkles className="w-4 h-4" /> Generate 3-Set Exam Papers
          </Link>
        </div>
      </div>
    </div>
  );
}
