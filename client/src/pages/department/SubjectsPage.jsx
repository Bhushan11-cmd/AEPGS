import { useState, useEffect } from 'react';
import { Plus, UserPlus, Trash2 } from 'lucide-react';
import api from '../../services/api';
import { useSystemConfig } from '../../hooks/useSystemConfig';
import { PageHeader, StatusBadge, Modal, LoadingSpinner, AlertBanner } from '../../components/UI';

export default function SubjectsPage() {
  const { config } = useSystemConfig();
  const [subjects, setSubjects] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [assignModal, setAssignModal] = useState(null);
  const [selectedTeacherId, setSelectedTeacherId] = useState('');
  const [form, setForm] = useState({ name: '', code: '', semester: '', credits: 4, description: '' });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = async () => {
    try {
      const [sRes, tRes] = await Promise.all([api.get('/department/subjects'), api.get('/department/teachers')]);
      setSubjects(sRes.data.subjects || []);
      setTeachers((tRes.data.teachers || []).filter((t) => t.approvalStatus === 'approved' && t.accountStatus === 'active'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const createSubject = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      await api.post('/department/subjects', form);
      setMsg('Subject created.');
      setModalOpen(false);
      setForm({ name: '', code: '', semester: config.defaultSemester || '', credits: 4, description: '' });
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to create subject.');
    }
  };

  const assignTeacher = async (e) => {
    e.preventDefault();
    if (!selectedTeacherId || !assignModal) return;
    try {
      await api.post('/department/assignments', { teacherId: selectedTeacherId, subjectId: assignModal._id });
      setMsg('Teacher assigned to subject.');
      setAssignModal(null);
      setSelectedTeacherId('');
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Assignment failed.');
    }
  };

  const removeAssignment = async (assignmentId) => {
    await api.delete(`/department/assignments/${assignmentId}`);
    setMsg('Teacher assignment removed.');
    load();
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div>
      <PageHeader
        title="Subjects & Teacher Assignments"
        subtitle="Manage department subjects and assign multiple teachers to each subject"
        actions={
          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800"
          >
            <Plus className="w-4 h-4" />
            Add Subject
          </button>
        }
      />

      <AlertBanner type="error" message={err} onClose={() => setErr('')} />
      <AlertBanner type="success" message={msg} onClose={() => setMsg('')} />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {subjects.map((s) => (
          <div key={s._id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
            <div className="flex items-start justify-between mb-3">
              <div>
                <span className="text-xs font-bold text-blue-700">{s.code} • {s.semester}</span>
                <h3 className="text-base font-bold text-slate-900">{s.name}</h3>
              </div>
              <StatusBadge status={s.status} />
            </div>

            <div className="flex gap-4 text-xs text-slate-600 mb-4">
              <span>Questions: <strong>{s.questionStats?.approved || 0}</strong> approved / {s.questionStats?.total || 0} total</span>
              <span>Papers: <strong>{s.paperCount || 0}</strong></span>
            </div>

            <div className="border-t border-slate-100 pt-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-700">Assigned Teachers ({s.assignedTeachers?.length || 0})</span>
                <button
                  onClick={() => {
                    setAssignModal(s);
                    setSelectedTeacherId(teachers[0]?._id || '');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
                >
                  <UserPlus className="w-3.5 h-3.5" /> Assign Teacher
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {(s.assignedTeachers || []).map((t) => (
                  <span key={t.assignmentId} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-xs font-medium text-slate-800">
                    {t.name}
                    <button onClick={() => removeAssignment(t.assignmentId)} className="text-slate-400 hover:text-rose-600">
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </span>
                ))}
                {(!s.assignedTeachers || s.assignedTeachers.length === 0) && (
                  <span className="text-xs text-slate-400">No teachers assigned yet.</span>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add New Subject">
        <form onSubmit={createSubject} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Subject Name</label>
              <input type="text" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Database Management Systems" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Subject Code</label>
              <input type="text" required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="CS301" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm uppercase" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Semester</label>
              <input type="text" value={form.semester} onChange={(e) => setForm({ ...form, semester: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Credits</label>
              <input type="number" value={form.credits} onChange={(e) => setForm({ ...form, credits: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-900 text-white text-sm font-semibold">Create Subject</button>
          </div>
        </form>
      </Modal>

      <Modal open={!!assignModal} onClose={() => setAssignModal(null)} title={`Assign Teacher to ${assignModal?.code}`}>
        <form onSubmit={assignTeacher} className="space-y-4">
          <select
            required
            value={selectedTeacherId}
            onChange={(e) => setSelectedTeacherId(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
          >
            {teachers.map((t) => (
              <option key={t._id} value={t._id}>{t.name} ({t.email})</option>
            ))}
          </select>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAssignModal(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-900 text-white text-sm font-semibold">Assign</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
