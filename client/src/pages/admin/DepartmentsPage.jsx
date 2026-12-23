import { useState, useEffect } from 'react';
import { Plus, Building2, KeyRound, Power, Edit3 } from 'lucide-react';
import api from '../../services/api';
import { PageHeader, StatusBadge, Modal, LoadingSpinner, AlertBanner } from '../../components/UI';

export default function DepartmentsPage() {
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [resetModal, setResetModal] = useState(null);
  const [editing, setEditing] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  const [form, setForm] = useState({
    name: '',
    code: '',
    headName: '',
    contactEmail: '',
    contactPhone: '',
    description: '',
    accountName: '',
    accountEmail: '',
    accountPassword: '',
  });

  const load = async () => {
    try {
      const { data } = await api.get('/admin/departments');
      setDepartments(data.departments || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '',
      code: '',
      headName: '',
      contactEmail: '',
      contactPhone: '',
      description: '',
      accountName: '',
      accountEmail: '',
      accountPassword: '',
    });
    setModalOpen(true);
  };

  const openEdit = (dept) => {
    setEditing(dept);
    setForm({
      name: dept.name,
      code: dept.code,
      headName: dept.headName || '',
      contactEmail: dept.contactEmail || '',
      contactPhone: dept.contactPhone || '',
      description: dept.description || '',
      accountName: '',
      accountEmail: '',
      accountPassword: '',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      if (editing) {
        await api.put(`/admin/departments/${editing._id}`, form);
        setMsg('Department updated successfully.');
      } else {
        await api.post('/admin/departments', form);
        setMsg('Department and department coordinator account created.');
      }
      setModalOpen(false);
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Operation failed.');
    }
  };

  const toggleStatus = async (id) => {
    try {
      const { data } = await api.patch(`/admin/departments/${id}/toggle-status`);
      setMsg(data.message);
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to update status.');
    }
  };

  const handleResetAccess = async (e) => {
    e.preventDefault();
    try {
      const { data } = await api.post(`/admin/departments/${resetModal._id}/reset-access`, { newPassword });
      setMsg(data.message);
      setResetModal(null);
      setNewPassword('');
    } catch (error) {
      setErr(error.response?.data?.message || 'Reset failed.');
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div>
      <PageHeader
        title="Department Management"
        subtitle="Create, configure, and manage academic departments and their coordinator accounts"
        actions={
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800"
          >
            <Plus className="w-4 h-4" />
            Create Department
          </button>
        }
      />

      <AlertBanner type="error" message={err} onClose={() => setErr('')} />
      <AlertBanner type="success" message={msg} onClose={() => setMsg('')} />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {departments.map((d) => (
          <div key={d._id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-start justify-between gap-2 mb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-blue-50 text-blue-900">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-base">{d.name}</h3>
                    <span className="text-xs font-semibold text-blue-700">{d.code}</span>
                  </div>
                </div>
                <StatusBadge status={d.isActive ? 'Active' : 'Inactive'} />
              </div>

              <div className="text-xs text-slate-600 space-y-1.5 mb-4">
                <p>HOD / Coordinator: <span className="font-medium text-slate-800">{d.headName || '-'}</span></p>
                <p>Account Email: <span className="font-medium text-slate-800">{d.departmentAccount?.email || '-'}</span></p>
                <div className="flex gap-4 pt-1">
                  <span>Teachers: <strong>{d.teacherCount}</strong></span>
                  <span>Subjects: <strong>{d.subjectCount}</strong></span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
              <button
                onClick={() => openEdit(d)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Edit
              </button>
              <button
                onClick={() => setResetModal(d)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <KeyRound className="w-3.5 h-3.5" />
                Reset
              </button>
              <button
                onClick={() => toggleStatus(d._id)}
                className={`inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold ${
                  d.isActive
                    ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                    : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                {d.isActive ? 'Disable' : 'Enable'}
              </button>
            </div>
          </div>
        ))}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Department' : 'Create Department'}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Department Name</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Computer Science"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Code</label>
              <input
                type="text"
                required
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                placeholder="CS"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm uppercase"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Head / Coordinator</label>
              <input
                type="text"
                value={form.headName}
                onChange={(e) => setForm({ ...form, headName: e.target.value })}
                placeholder="Dr. R. K. Patil"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Contact Phone</label>
              <input
                type="text"
                value={form.contactPhone}
                onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>

          {!editing && (
            <div className="pt-3 border-t border-slate-100 space-y-3">
              <p className="text-xs font-bold text-blue-900 uppercase tracking-wide">Department Login Credentials</p>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Coordinator Account Name</label>
                <input
                  type="text"
                  value={form.accountName}
                  onChange={(e) => setForm({ ...form, accountName: e.target.value })}
                  placeholder="CS Department Coordinator"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Login Email</label>
                  <input
                    type="email"
                    required
                    value={form.accountEmail}
                    onChange={(e) => setForm({ ...form, accountEmail: e.target.value })}
                    placeholder="cs.dept@examgen.edu"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={form.accountPassword}
                    onChange={(e) => setForm({ ...form, accountPassword: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800">
              {editing ? 'Update' : 'Create Department'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={!!resetModal} onClose={() => setResetModal(null)} title={`Reset Access: ${resetModal?.name}`}>
        <form onSubmit={handleResetAccess} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">New Department Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setResetModal(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-900 text-white text-sm font-semibold">
              Reset Password
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
