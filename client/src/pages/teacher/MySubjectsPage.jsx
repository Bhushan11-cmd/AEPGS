import { useState, useEffect } from 'react';
import { BookOpen } from 'lucide-react';
import api from '../../services/api';
import { PageHeader, LoadingSpinner, EmptyState } from '../../components/UI';

export default function MySubjectsPage() {
  const [subjects, setSubjects] = useState([]);
  const [syllabi, setSyllabi] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([api.get('/teacher/subjects'), api.get('/syllabi')])
      .then(([subRes, sylRes]) => {
        setSubjects(subRes.data.subjects || []);
        setSyllabi(sylRes.data.syllabi || []);
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingSpinner />;

  return (
    <div>
      <PageHeader title="My Assigned Subjects" subtitle="Subjects assigned to you by your Department along with active syllabus units" />

      {subjects.length === 0 ? (
        <EmptyState icon={BookOpen} title="No assigned subjects" description="Ask your Department coordinator to assign subjects to your account." />
      ) : (
        <div className="space-y-5">
          {subjects.map((sub) => {
            const subSyllabi = syllabi.filter((sy) => (sy.subjectId?._id || sy.subjectId) === sub._id);
            return (
              <div key={sub._id} className="bg-white rounded-xl border border-slate-200 p-5">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <span className="text-xs font-bold text-blue-700">{sub.code} • {sub.semester}</span>
                    <h3 className="text-lg font-bold text-slate-900">{sub.name}</h3>
                  </div>
                </div>
                {subSyllabi.map((sy) => (
                  <div key={sy._id} className="mt-3 pt-3 border-t border-slate-100">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <p className="text-xs font-semibold text-slate-700">
                        Active Syllabus v{sy.version}: {sy.title}
                      </p>
                      <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-medium">
                        AY {sy.academicYear}
                        {sy.effectiveDate ? ` • Effective ${String(sy.effectiveDate).slice(0, 10)}` : ''}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {(sy.units || []).map((u) => (
                        <div key={u.unitNumber} className="p-2.5 rounded-lg bg-slate-50 border border-slate-100 text-xs">
                          <div className="flex items-start justify-between gap-1">
                            <p className="font-bold text-slate-800">Module {u.unitNumber}: {u.title}</p>
                            {(u.hours > 0 || u.marksWeightage > 0) && (
                              <span className="text-[10px] text-slate-500 whitespace-nowrap">
                                {u.hours || 0}h • {u.marksWeightage || 0}m
                              </span>
                            )}
                          </div>
                          {u.description && <p className="text-[11px] text-slate-500 mt-0.5">{u.description}</p>}
                          {(u.topics || []).map((t, i) => (
                            <div key={i} className="mt-1">
                              <p className="text-slate-700 font-medium">• {t.title}</p>
                              {t.subtopics?.length > 0 && (
                                <p className="text-[11px] text-slate-500 pl-3">{t.subtopics.join(', ')}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
