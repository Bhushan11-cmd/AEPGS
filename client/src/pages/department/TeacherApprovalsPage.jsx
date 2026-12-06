import { useState, useEffect } from 'react';
import { Check, X, UserCheck } from 'lucide-react';
import api from '../../services/api';
import { PageHeader, StatusBadge, LoadingSpinner, EmptyState, AlertBanner } from '../../components/UI';

export default function TeacherApprovalsPage() {
  const [approvals, setApprovals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');

  const load = async () => {
    try {
      const { data } = await api.get('/department/teacher-approvals');
      setApprovals(data.approvals || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleReview = async (id, status) => {
    const remarks = status === 'rejected' ? prompt('Optional rejection reason:') || '' : 'Approved by Department';
    const { data } = await api.patch(`/department/teacher-approvals/${id}`, { status, remarks });
    setMsg(data.message);
    load();
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div>
      <PageHeader title="Teacher Registration Approvals" subtitle="Review and approve self-registered faculty members" />
      <AlertBanner type="success" message={msg} onClose={() => setMsg('')} />

      {approvals.length === 0 ? (
        <EmptyState icon={UserCheck} title="No registration requests" description="Pending teacher registrations will appear here." />
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3">Applicant</th>
                <th className="px-5 py-3">Email</th>
                <th className="px-5 py-3">Designation</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {approvals.map((a) => (
                <tr key={a._id}>
                  <td className="px-5 py-3 font-semibold text-slate-900">{a.teacherId?.name}</td>
                  <td className="px-5 py-3 text-slate-600">{a.teacherId?.email}</td>
                  <td className="px-5 py-3 text-slate-600">{a.teacherId?.designation || '-'}</td>
                  <td className="px-5 py-3"><StatusBadge status={a.status} /></td>
                  <td className="px-5 py-3 text-right space-x-2">
                    {a.status === 'pending' && (
                      <>
                        <button
                          onClick={() => handleReview(a._id, 'approved')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                        >
                          <Check className="w-3.5 h-3.5" /> Approve
                        </button>
                        <button
                          onClick={() => handleReview(a._id, 'rejected')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                        >
                          <X className="w-3.5 h-3.5" /> Reject
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
