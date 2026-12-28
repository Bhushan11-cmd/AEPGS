import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { FileText, CheckCircle2, AlertTriangle, Sparkles, Upload } from 'lucide-react';
import api from '../../services/api';
import { PageHeader, StatusBadge, LoadingSpinner, EmptyState } from '../../components/UI';

export default function MyPatternsPage() {
  const [patterns, setPatterns] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/patterns/my-patterns')
      .then(({ data }) => setPatterns(data.patterns || []))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Subject Paper Patterns"
        subtitle="Department-published examination structures and real-time question bank readiness for your assigned subjects"
      />

      {patterns.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No published paper patterns assigned"
          description="Published examination paper patterns for your assigned subjects will appear here automatically."
        />
      ) : (
        <div className="space-y-5">
          {patterns.map((p) => {
            const r = p.readiness || {};
            return (
              <div key={p._id} className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-blue-700">
                        {p.subjectId?.code} - {p.subjectId?.name}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-xs font-semibold text-slate-700">
                        v{p.version || `${p.versionNumber || 1}.0`}
                      </span>
                      <StatusBadge status="Published" />
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 mt-1">{p.name}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Academic Year: <strong>{p.academicYear || '2025-26'}</strong> • Semester:{' '}
                      <strong>{p.semester || p.subjectId?.semester || '-'}</strong> • Exam Type:{' '}
                      <strong>{p.examType || 'End Semester Examination'}</strong> • Updated:{' '}
                      {new Date(p.updatedAt).toLocaleDateString()}
                    </p>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <p className="text-xs text-slate-500">Total Marks / Duration</p>
                      <p className="text-base font-bold text-blue-900">
                        {p.totalMarks} Marks • {p.durationMinutes} Mins
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Link
                        to="/teacher/upload"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Upload className="w-3.5 h-3.5" /> Upload Qs
                      </Link>
                      <Link
                        to="/teacher/generate"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-900 text-white text-xs font-semibold hover:bg-blue-800"
                      >
                        <Sparkles className="w-3.5 h-3.5" /> Generate
                      </Link>
                    </div>
                  </div>
                </div>

                {/* Question-wise Examination Structure */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                    Question-Wise Marks & Attempt Structure
                  </h4>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left border border-slate-200 rounded-lg overflow-hidden">
                      <thead className="bg-slate-50 uppercase text-slate-500">
                        <tr>
                          <th className="px-3 py-2">Question</th>
                          <th className="px-3 py-2">Question Type</th>
                          <th className="px-3 py-2">Marks / Q</th>
                          <th className="px-3 py-2">Question Count</th>
                          <th className="px-3 py-2">Attempt</th>
                          <th className="px-3 py-2">Question Total</th>
                          <th className="px-3 py-2">Bank Readiness (3 Sets)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {p.sections.map((s, idx) => {
                          const sr = r.sectionReadiness?.[idx];
                          return (
                            <tr key={s.sectionName}>
                              <td className="px-3 py-2 font-bold text-slate-900">Question {s.sectionName}</td>
                              <td className="px-3 py-2">{s.questionType}</td>
                              <td className="px-3 py-2">{s.marksPerQuestion}</td>
                              <td className="px-3 py-2">{s.numQuestions}</td>
                              <td className="px-3 py-2">
                                {s.compulsoryCount === s.numQuestions
                                  ? `All (${s.compulsoryCount})`
                                  : `Any ${s.compulsoryCount} of ${s.numQuestions}`}
                              </td>
                              <td className="px-3 py-2 font-bold text-blue-900">{s.totalSectionMarks}</td>
                              <td className="px-3 py-2">
                                {sr ? (
                                  sr.isReadyFor3Sets ? (
                                    <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                                      <CheckCircle2 className="w-3.5 h-3.5" /> {sr.approvedAvailable} / {sr.requiredThreeSets} Ready
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                                      <AlertTriangle className="w-3.5 h-3.5" /> {sr.approvedAvailable} / {sr.requiredThreeSets} Approved
                                      {sr.pendingCount > 0 ? ` (${sr.pendingCount} pending)` : ''}
                                    </span>
                                  )
                                ) : (
                                  '-'
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Marks Category Availability */}
                {r.marksSummary?.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {r.marksSummary.map((m) => (
                      <div
                        key={m.marks}
                        className={`px-3 py-1.5 rounded-lg border text-xs ${
                          m.approvedAvailable >= m.requiredThreeSets
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-amber-50 border-amber-200 text-amber-800'
                        }`}
                      >
                        <strong>{m.marks}-Mark Qs:</strong> {m.requiredSingleSet} per set ({m.requiredThreeSets} for 3 sets) •{' '}
                        <strong>{m.approvedAvailable}</strong> approved
                      </div>
                    ))}
                  </div>
                )}

                {/* Department-Approved Unit-wise & Topic-wise Weightage */}
                {p.weightageConfig?.enabled && p.unitDistribution?.length > 0 && (
                  <div className="pt-2 border-t border-slate-100">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-800 mb-2">
                      Unit-wise Weightage ({p.weightageConfig.mode === 'marks' ? 'Marks Mode' : 'Percentage Mode'})
                    </h4>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left border border-indigo-100 rounded-lg overflow-hidden">
                        <thead className="bg-indigo-50/70 uppercase text-indigo-900">
                          <tr>
                            <th className="px-3 py-2">Unit</th>
                            <th className="px-3 py-2">Weightage (%)</th>
                            <th className="px-3 py-2">Target Marks</th>
                            <th className="px-3 py-2">Topic-wise Weightage</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {p.unitDistribution.map((u) => (
                            <tr key={u.unitNumber}>
                              <td className="px-3 py-2 font-semibold text-slate-900">
                                Unit {u.unitNumber}{u.unitTitle ? `: ${u.unitTitle}` : ''}
                              </td>
                              <td className="px-3 py-2">{u.percentage}%</td>
                              <td className="px-3 py-2 font-bold text-blue-900">{u.targetMarks}m</td>
                              <td className="px-3 py-2 text-slate-600">
                                {u.topics?.length > 0
                                  ? u.topics.map((t) => `${t.topic} (${t.percentage}% / ${t.targetMarks}m)`).join(', ')
                                  : 'Balanced across unit topics'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
