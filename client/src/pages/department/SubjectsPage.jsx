import { useState, useEffect } from 'react';
import { Plus, UserPlus, Trash2, Edit3 } from 'lucide-react';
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
  const [editModal, setEditModal] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', code: '', semester: '', yearLevel: '', academicYear: '', credits: 4, subjectType: 'Theory' });
  const [form, setForm] = useState({ name: '', code: '', semester: '', credits: 4, description: '' });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [filterYearLevel, setFilterYearLevel] = useState('');
  const [filterSemester, setFilterSemester] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);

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
    const ok = window.confirm('Remove this teacher assignment from the subject?');
    if (!ok) return;
    await api.delete(`/department/assignments/${assignmentId}`);
    setMsg('Teacher assignment removed.');
    load();
  };

  const deleteSubject = async (s) => {
    const ok = window.confirm(
      `Permanently delete subject "${s.name}"${s.code ? ` (${s.code})` : ''}?\n\nIts teacher assignments and draft syllabi will also be removed. Subjects with existing questions, patterns, or papers cannot be deleted.`
    );
    if (!ok) return;
    setErr('');
    setMsg('');
    try {
      const { data } = await api.delete(`/department/subjects/${s._id}`);
      setMsg(data.message);
      setSelectedIds((prev) => prev.filter((id) => id !== s._id));
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to delete subject.');
    }
  };

  const toggleSelectSubject = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const filteredSubjects = subjects
    .filter((s) => !filterYearLevel || s.yearLevel === filterYearLevel)
    .filter((s) => !filterSemester || String(s.semester || '').toLowerCase().includes(filterSemester.toLowerCase()));

  const allFilteredSelected =
    filteredSubjects.length > 0 && filteredSubjects.every((s) => selectedIds.includes(s._id));

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      const fSet = new Set(filteredSubjects.map((s) => s._id));
      setSelectedIds((prev) => prev.filter((id) => !fSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...filteredSubjects.map((s) => s._id)])));
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    const ok = window.confirm(
      `Permanently delete ${selectedIds.length} selected subject(s)?\n\nSubjects linked to existing questions, patterns, or papers will be safely skipped.`
    );
    if (!ok) return;
    setErr('');
    setMsg('');
    try {
      const { data } = await api.post('/department/subjects/bulk-delete', { subjectIds: selectedIds });
      setMsg(data.message);
      setSelectedIds([]);
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Bulk delete failed.');
    }
  };

  const openEditSubject = (s) => {
    setEditModal(s);
    setEditForm({
      name: s.name || '',
      code: s.code || '',
      semester: s.semester || '',
      yearLevel: s.yearLevel || '',
      academicYear: s.academicYear || '',
      credits: s.credits || 0,
      subjectType: s.subjectType || 'Theory',
    });
  };

  const saveEditSubject = async (e) => {
    e.preventDefault();
    if (!editModal) return;
    setErr('');
    try {
      await api.put(`/department/subjects/${editModal._id}`, {
        ...editForm,
        isCodeSystemGenerated: false,
      });
      setMsg('Subject updated.');
      setEditModal(null);
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to update subject.');
    }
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

      {/* Hierarchy Filters (Year Level / Semester) & Bulk Delete */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex flex-wrap gap-3">
          <select
            value={filterYearLevel}
            onChange={(e) => setFilterYearLevel(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
          >
            <option value="">All Year Levels (FY / SY / TY)</option>
            <option value="FY">FY</option>
            <option value="SY">SY</option>
            <option value="TY">TY</option>
            <option value="Other">Other</option>
          </select>
          <input
            type="text"
            value={filterSemester}
            onChange={(e) => setFilterSemester(e.target.value)}
            placeholder="Filter by Semester (e.g., Sem I)"
            className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white w-52"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleSelectAllFiltered}
            disabled={filteredSubjects.length === 0}
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {allFilteredSelected ? 'Deselect All' : `Select All (${filteredSubjects.length})`}
          </button>
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={handleBulkDelete}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete Selected ({selectedIds.length})
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {filteredSubjects.map((s) => (
          <div
            key={s._id}
            className={`bg-white rounded-xl border p-5 shadow-xs transition-colors ${
              selectedIds.includes(s._id) ? 'border-rose-300 bg-rose-50/20' : 'border-slate-200'
            }`}
          >
            <div className="flex items-start justify-between mb-3 gap-2">
              <div className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={selectedIds.includes(s._id)}
                  onChange={() => toggleSelectSubject(s._id)}
                  className="mt-1 rounded border-slate-300"
                />
                <div>
                <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                  <span className="text-xs font-bold text-blue-700">
                    {s.code || '(No Official Code)'} • {s.semester || 'No Sem'}
                  </span>
                  {!s.code && (
                    <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold">
                      Code Missing
                    </span>
                  )}
                  {s.code && s.isCodeSystemGenerated && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                      System-Generated
                    </span>
                  )}
                  {s.yearLevel && (
                    <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-bold">
                      {s.yearLevel}
                    </span>
                  )}
                  {s.academicYear && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                      {s.academicYear}
                    </span>
                  )}
                  {s.subjectType && (
                    <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 text-[10px] font-semibold">
                      {s.subjectType}
                    </span>
                  )}
                </div>
                <h3 className="text-base font-bold text-slate-900">{s.name}</h3>
                <p className="text-[11px] text-slate-500">
                  {s.courseProgram || 'BCS'} • {s.credits || 0} Credits
                  {s.totalMarks > 0 ? ` • ${s.totalMarks} Marks` : ''}
                </p>
              </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => openEditSubject(s)}
                  title="Edit subject / assign official code"
                  className="p-1.5 rounded-lg text-slate-500 hover:text-blue-700 hover:bg-blue-50"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteSubject(s)}
                  title="Delete subject"
                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
                <StatusBadge status={s.status} />
              </div>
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

      <Modal open={!!editModal} onClose={() => setEditModal(null)} title={`Edit Subject: ${editModal?.name || ''}`}>
        <form onSubmit={saveEditSubject} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Subject Name *</label>
              <input
                type="text"
                required
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Subject Code (optional)</label>
              <input
                type="text"
                value={editForm.code}
                onChange={(e) => setEditForm({ ...editForm, code: e.target.value.toUpperCase() })}
                placeholder="Enter official code"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm uppercase"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Year Level</label>
              <select
                value={editForm.yearLevel}
                onChange={(e) => setEditForm({ ...editForm, yearLevel: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="">Unspecified</option>
                <option value="FY">FY</option>
                <option value="SY">SY</option>
                <option value="TY">TY</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Semester</label>
              <input
                type="text"
                value={editForm.semester}
                onChange={(e) => setEditForm({ ...editForm, semester: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Credits</label>
              <input
                type="number"
                min={0}
                value={editForm.credits}
                onChange={(e) => setEditForm({ ...editForm, credits: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditModal(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-900 text-white text-sm font-semibold">Save Changes</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
