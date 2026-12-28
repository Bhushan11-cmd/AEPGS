import { useState, useEffect } from 'react';
import {
  Plus,
  Power,
  KeyRound,
  Eye,
  Edit3,
  Trash2,
  GraduationCap,
  Briefcase,
  BookOpen,
  User,
  Lock,
  Wand2,
} from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useSystemConfig } from '../../hooks/useSystemConfig';
import { PageHeader, StatusBadge, Modal, LoadingSpinner, AlertBanner } from '../../components/UI';
import {
  validateFullNameClient,
  validateEmailClient,
  validateMobileClient,
  validateEmployeeIdClient,
  validateSubjectCodeClient,
  validateStrongPasswordClient,
} from '../../utils/validators';

const TABS = [
  { id: 'personal', label: '1. Personal Info', icon: User },
  { id: 'education', label: '2. Educational Details', icon: GraduationCap },
  { id: 'professional', label: '3. Professional Info', icon: Briefcase },
  { id: 'subjects', label: '4. Subject Assignment', icon: BookOpen },
  { id: 'credentials', label: '5. Login Credentials', icon: Lock },
];

const createEmptyQual = (config = {}) => ({
  highestQualification: config.qualificationLevels?.[2] || config.qualificationLevels?.[0] || 'MCA',
  degreeName: '',
  specialization: '',
  university: '',
  passingYear: new Date().getFullYear() - 4,
  additionalQualifications: '',
  certifications: '',
});

const createEmptyManualSub = (config = {}) => ({
  code: '',
  name: '',
  courseProgram: config.defaultCourseProgram || '',
  semester: config.defaultSemester || '',
  subjectType: config.subjectTypes?.[0] || 'Theory',
  credits: 4,
});

const createInitialForm = (config = {}) => ({
  name: '',
  employeeId: '',
  email: '',
  phone: '',
  dateOfBirth: '',
  gender: '',
  residentialAddress: '',
  designation: config.defaultDesignation || '',
  teachingExperienceYears: 0,
  previousInstitution: '',
  areasOfExpertise: '',
  employmentType: config.defaultEmploymentType || 'Permanent',
  qualifications: [],
  subjectIds: [],
  manualSubjects: [],
  password: '',
  confirmPassword: '',
  accountStatus: 'active',
});

export default function TeachersPage() {
  const { user } = useAuth();
  const { config } = useSystemConfig();
  const qualLevels = config.qualificationLevels || [];
  const employmentTypes = config.employmentTypes || [];
  const subjectTypes = config.subjectTypes || [];
  const [teachers, setTeachers] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [activeTab, setActiveTab] = useState('personal');
  const [saving, setSaving] = useState(false);

  const [viewTeacher, setViewTeacher] = useState(null);
  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const [err, setErr] = useState('');
  const [modalErr, setModalErr] = useState('');
  const [msg, setMsg] = useState('');

  const [form, setForm] = useState(createInitialForm);

  // Inline Qualification editor state
  const [qualDraft, setQualDraft] = useState(() => createEmptyQual());
  const [editingQualIdx, setEditingQualIdx] = useState(null);
  const [showQualForm, setShowQualForm] = useState(false);

  // Inline Manual Subject editor state
  const [subDraft, setSubDraft] = useState(() => createEmptyManualSub());
  const [editingSubIdx, setEditingSubIdx] = useState(null);
  const [showManualSubForm, setShowManualSubForm] = useState(false);

  const load = async () => {
    try {
      const [tRes, sRes] = await Promise.all([api.get('/department/teachers'), api.get('/department/subjects')]);
      setTeachers(tRes.data.teachers || []);
      setSubjects((sRes.data.subjects || []).filter((s) => s.status === 'active'));
      setSelectedIds([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const autoGenerateEmpId = () => {
    const prefix = user?.departmentCode || 'FAC';
    const rand = Math.floor(1000 + Math.random() * 9000);
    setForm((f) => ({ ...f, employeeId: `${prefix}-${rand}` }));
  };

  const openCreateModal = () => {
    setEditingId(null);
    setForm(createInitialForm(config));
    setActiveTab('personal');
    setModalErr('');
    setShowQualForm(false);
    setShowManualSubForm(false);
    setModalOpen(true);
  };

  const openEditModal = async (teacherId) => {
    setErr('');
    setModalErr('');
    try {
      const { data } = await api.get(`/department/teachers/${teacherId}`);
      const t = data.teacher;
      setEditingId(t._id);
      setForm({
        name: t.name || '',
        employeeId: t.employeeId || '',
        email: t.email || '',
        phone: t.phone || '',
        dateOfBirth: t.dateOfBirth ? String(t.dateOfBirth).slice(0, 10) : '',
        gender: t.gender || '',
        residentialAddress: t.residentialAddress || '',
        designation: t.designation || 'Assistant Professor',
        teachingExperienceYears: t.teachingExperienceYears || 0,
        previousInstitution: t.previousInstitution || '',
        areasOfExpertise: Array.isArray(t.areasOfExpertise) ? t.areasOfExpertise.join(', ') : '',
        employmentType: t.employmentType || 'Permanent',
        qualifications: (t.qualifications || []).map((q) => ({
          highestQualification: q.highestQualification,
          degreeName: q.degreeName,
          specialization: q.specialization || '',
          university: q.university,
          passingYear: q.passingYear,
          additionalQualifications: q.additionalQualifications || '',
          certifications: q.certifications || '',
        })),
        subjectIds: (t.assignedSubjects || []).map((s) => s._id),
        manualSubjects: [],
        password: '',
        confirmPassword: '',
        accountStatus: t.accountStatus || 'active',
      });
      setActiveTab('personal');
      setShowQualForm(false);
      setShowManualSubForm(false);
      setModalOpen(true);
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to load teacher details.');
    }
  };

  const saveQualificationDraft = () => {
    const year = Number(qualDraft.passingYear);
    if (!qualDraft.degreeName.trim() || !qualDraft.university.trim() || !qualDraft.passingYear) {
      setModalErr('Qualification requires Degree Name, University/College, and Passing Year.');
      return;
    }
    if (Number.isNaN(year) || year < 1960 || year > 2035) {
      setModalErr('Passing Year must be between 1960 and 2035.');
      return;
    }
    setModalErr('');
    setForm((f) => {
      const next = [...f.qualifications];
      if (editingQualIdx !== null) next[editingQualIdx] = { ...qualDraft, passingYear: year };
      else next.push({ ...qualDraft, passingYear: year });
      return { ...f, qualifications: next };
    });
    setQualDraft(createEmptyQual(config));
    setEditingQualIdx(null);
    setShowQualForm(false);
  };

  const saveManualSubjectDraft = () => {
    const code = subDraft.code.toUpperCase().trim();
    const name = subDraft.name.trim();
    const codeErr = validateSubjectCodeClient(code);
    if (codeErr) {
      setModalErr(codeErr);
      return;
    }
    if (!name || name.length < 2) {
      setModalErr('Manual Subject requires a valid Subject Name (min 2 characters).');
      return;
    }
    const existsInDb = subjects.some((s) => s.code.toUpperCase() === code);
    if (existsInDb) {
      setModalErr(`Subject code "${code}" already exists in your department. Select it from Option A instead.`);
      return;
    }
    const existsInDraft = form.manualSubjects.some(
      (ms, idx) => idx !== editingSubIdx && ms.code.toUpperCase() === code
    );
    if (existsInDraft) {
      setModalErr(`Subject code "${code}" is already in your manual subjects list.`);
      return;
    }

    setModalErr('');
    setForm((f) => {
      const next = [...f.manualSubjects];
      const item = { ...subDraft, code, name, credits: Number(subDraft.credits) || 4 };
      if (editingSubIdx !== null) next[editingSubIdx] = item;
      else next.push(item);
      return { ...f, manualSubjects: next };
    });
    setSubDraft(createEmptyManualSub(config));
    setEditingSubIdx(null);
    setShowManualSubForm(false);
  };

  const handleSaveTeacher = async (e) => {
    e.preventDefault();
    setModalErr('');
    setMsg('');

    const nameErr = validateFullNameClient(form.name, 'Full Name');
    if (nameErr) {
      setModalErr(nameErr);
      setActiveTab('personal');
      return;
    }
    const emailErr = validateEmailClient(form.email);
    if (emailErr) {
      setModalErr(emailErr);
      setActiveTab('personal');
      return;
    }
    const phoneErr = validateMobileClient(form.phone);
    if (phoneErr) {
      setModalErr(phoneErr);
      setActiveTab('personal');
      return;
    }
    const empErr = validateEmployeeIdClient(form.employeeId);
    if (empErr) {
      setModalErr(empErr);
      setActiveTab('personal');
      return;
    }
    if (showQualForm) {
      setModalErr('You have an open Educational Qualification form. Click "Add to List" / "Update Qualification" or "Cancel" first.');
      setActiveTab('education');
      return;
    }
    if (showManualSubForm) {
      setModalErr('You have an open Manual Subject form. Click "Queue Subject" / "Update Subject" or "Cancel" first.');
      setActiveTab('subjects');
      return;
    }
    if (!editingId) {
      const pwdErr = validateStrongPasswordClient(form.password, 'Initial Password');
      if (pwdErr) {
        setModalErr(pwdErr);
        setActiveTab('credentials');
        return;
      }
      if (form.password !== form.confirmPassword) {
        setModalErr('Password and Confirm Password do not match.');
        setActiveTab('credentials');
        return;
      }
    }

    setSaving(true);
    try {
      if (editingId) {
        const { data } = await api.put(`/department/teachers/${editingId}`, form);
        setMsg(data.message || 'Teacher profile updated.');
      } else {
        const { data } = await api.post('/department/teachers', form);
        setMsg(data.message || 'Teacher account created successfully.');
      }
      setModalOpen(false);
      load();
    } catch (error) {
      setModalErr(error.response?.data?.message || 'Failed to save teacher account.');
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (id) => {
    setErr('');
    try {
      const { data } = await api.patch(`/department/teachers/${id}/toggle-status`);
      setMsg(data.message);
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to update teacher status.');
    }
  };

  const handleResetPwd = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      const { data } = await api.post(`/department/teachers/${resetTarget._id}/reset-password`, { newPassword });
      setMsg(data.message);
      setResetTarget(null);
      setNewPassword('');
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to reset password.');
    }
  };

  const toggleSubjectPick = (id) => {
    setForm((f) => ({
      ...f,
      subjectIds: f.subjectIds.includes(id) ? f.subjectIds.filter((x) => x !== id) : [...f.subjectIds, id],
    }));
  };

  const allSelected = teachers.length > 0 && selectedIds.length === teachers.length;
  const toggleSelectAll = () => {
    setSelectedIds(allSelected ? [] : teachers.map((t) => t._id));
  };
  const toggleSelectOne = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleDeleteTeacher = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setErr('');
    setMsg('');
    try {
      const { data } = await api.delete(`/department/teachers/${deleteTarget._id}`);
      setMsg(data.message || 'Teacher deleted.');
      setDeleteTarget(null);
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to delete teacher.');
    } finally {
      setDeleting(false);
    }
  };

  const handleBulkDeleteTeachers = async () => {
    if (selectedIds.length === 0) return;
    setBulkDeleting(true);
    setErr('');
    setMsg('');
    try {
      const { data } = await api.post('/department/teachers/bulk-delete', { teacherIds: selectedIds });
      setMsg(data.message || 'Selected teachers deleted.');
      setBulkDeleteOpen(false);
      load();
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to delete selected teachers.');
    } finally {
      setBulkDeleting(false);
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div>
      <PageHeader
        title="Faculty & Teacher Accounts"
        subtitle="Create individual teacher profiles, manage qualifications, assign or add subjects, and control access"
        actions={
          <div className="flex flex-wrap gap-2">
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setBulkDeleteOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700"
              >
                <Trash2 className="w-4 h-4" />
                Delete Selected ({selectedIds.length})
              </button>
            )}
            <button
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800"
            >
              <Plus className="w-4 h-4" />
              Create Teacher
            </button>
          </div>
        }
      />

      <AlertBanner type="error" message={err} onClose={() => setErr('')} />
      <AlertBanner type="success" message={msg} onClose={() => setMsg('')} />

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 w-10">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleSelectAll}
                    className="rounded border-slate-300"
                  />
                </th>
                <th className="px-5 py-3">Teacher</th>
                <th className="px-5 py-3">Email & Mobile</th>
                <th className="px-5 py-3">Qualification</th>
                <th className="px-5 py-3">Assigned Subjects</th>
                <th className="px-5 py-3">Approval</th>
                <th className="px-5 py-3">Account</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {teachers.map((t) => (
                <tr key={t._id} className={`hover:bg-slate-50/70 ${selectedIds.includes(t._id) ? 'bg-rose-50/40' : ''}`}>
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(t._id)}
                      onChange={() => toggleSelectOne(t._id)}
                      className="rounded border-slate-300"
                    />
                  </td>
                  <td className="px-5 py-3">
                    <p className="font-semibold text-slate-900">{t.name}</p>
                    <p className="text-xs text-slate-500">
                      {t.employeeId ? <span className="font-semibold text-blue-800">{t.employeeId}</span> : 'No ID'} •{' '}
                      {t.designation || 'Faculty'}
                    </p>
                  </td>
                  <td className="px-5 py-3 text-slate-600">
                    <p>{t.email}</p>
                    {t.phone && <p className="text-xs text-slate-400">{t.phone}</p>}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-700">
                    {t.highestQualificationSummary ||
                      (t.qualifications?.length
                        ? t.qualifications.map((q) => q.highestQualification).join(', ')
                        : '-')}
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      {t.assignedSubjects?.length ? (
                        t.assignedSubjects.map((s) => (
                          <span key={s._id} className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 text-xs font-medium">
                            {s.code}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-slate-400">None assigned</span>
                      )}
                    </div>
                  </td>
                  <td className="px-5 py-3"><StatusBadge status={t.approvalStatus} /></td>
                  <td className="px-5 py-3"><StatusBadge status={t.accountStatus} /></td>
                  <td className="px-5 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        onClick={() => setViewTeacher(t)}
                        title="View Profile"
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => openEditModal(t._id)}
                        title="Edit Teacher"
                        className="p-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setResetTarget(t)}
                        title="Reset Password"
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => toggleStatus(t._id)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold ${
                          t.accountStatus === 'active' ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        <Power className="w-3.5 h-3.5" />
                        {t.accountStatus === 'active' ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        onClick={() => setDeleteTarget(t)}
                        title="Delete Teacher"
                        className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Teacher 5-Tab Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? `Edit Teacher Account: ${form.name}` : 'Create Teacher Account'}
        maxWidth="max-w-4xl"
      >
        <form onSubmit={handleSaveTeacher} className="space-y-5">
          <AlertBanner type="error" message={modalErr} onClose={() => setModalErr('')} />

          {/* Section Tabs */}
          <div className="flex flex-wrap gap-1.5 p-1 bg-slate-100 rounded-xl">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex-1 min-w-[130px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
                    active ? 'bg-white text-blue-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* TAB 1: PERSONAL INFORMATION */}
          {activeTab === 'personal' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Prof. Anita Sharma"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Employee ID</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={form.employeeId}
                      onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
                      placeholder="Auto-generated if blank"
                      className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                    <button
                      type="button"
                      onClick={autoGenerateEmpId}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Wand2 className="w-3.5 h-3.5" /> Auto
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address *</label>
                  <input
                    type="email"
                    required
                    disabled={!!editingId}
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="teacher@college.edu"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile Number</label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="9876543210"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Date of Birth (Optional)</label>
                  <input
                    type="date"
                    value={form.dateOfBirth}
                    onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Gender (Optional)</label>
                  <select
                    value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="">Select Gender</option>
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Residential Address (Optional)</label>
                <textarea
                  rows={2}
                  value={form.residentialAddress}
                  onChange={(e) => setForm({ ...form, residentialAddress: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>
          )}

          {/* TAB 2: EDUCATIONAL DETAILS */}
          {activeTab === 'education' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-blue-900">Educational Details</h4>
                <button
                  type="button"
                  onClick={() => {
                    setQualDraft(createEmptyQual(config));
                    setEditingQualIdx(null);
                    setShowQualForm(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 text-blue-800 text-xs font-semibold hover:bg-blue-100"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Qualification
                </button>
              </div>

              {showQualForm && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Highest Qualification *</label>
                      <select
                        value={qualDraft.highestQualification}
                        onChange={(e) => setQualDraft({ ...qualDraft, highestQualification: e.target.value })}
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
                      >
                        {qualLevels.map((ql) => <option key={ql} value={ql}>{ql}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Degree Name *</label>
                      <input
                        type="text"
                        value={qualDraft.degreeName}
                        onChange={(e) => setQualDraft({ ...qualDraft, degreeName: e.target.value })}
                        placeholder="Master of Computer Applications"
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Specialization / Stream</label>
                      <input
                        type="text"
                        value={qualDraft.specialization}
                        onChange={(e) => setQualDraft({ ...qualDraft, specialization: e.target.value })}
                        placeholder="Computer Science"
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-700 mb-1">University / College Name *</label>
                      <input
                        type="text"
                        value={qualDraft.university}
                        onChange={(e) => setQualDraft({ ...qualDraft, university: e.target.value })}
                        placeholder="Savitribai Phule Pune University"
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Passing Year *</label>
                      <input
                        type="number"
                        min={1960}
                        max={2035}
                        value={qualDraft.passingYear}
                        onChange={(e) => setQualDraft({ ...qualDraft, passingYear: Number(e.target.value) })}
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Additional Qualifications (Optional)</label>
                      <input
                        type="text"
                        value={qualDraft.additionalQualifications}
                        onChange={(e) => setQualDraft({ ...qualDraft, additionalQualifications: e.target.value })}
                        placeholder="SET / NET Qualified"
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Professional Certifications (Optional)</label>
                      <input
                        type="text"
                        value={qualDraft.certifications}
                        onChange={(e) => setQualDraft({ ...qualDraft, certifications: e.target.value })}
                        placeholder="AWS Certified, Oracle Java"
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setShowQualForm(false)} className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs">
                      Cancel
                    </button>
                    <button type="button" onClick={saveQualificationDraft} className="px-3 py-1.5 rounded-lg bg-blue-900 text-white text-xs font-semibold">
                      {editingQualIdx !== null ? 'Update Qualification' : 'Add to List'}
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                {form.qualifications.map((q, idx) => (
                  <div key={idx} className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-white text-xs">
                    <div>
                      <p className="font-bold text-slate-900">
                        {q.highestQualification} — {q.degreeName} {q.specialization ? `(${q.specialization})` : ''}
                      </p>
                      <p className="text-slate-500">
                        {q.university} • {q.passingYear}
                        {q.additionalQualifications ? ` • ${q.additionalQualifications}` : ''}
                        {q.certifications ? ` • Cert: ${q.certifications}` : ''}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setQualDraft(q);
                          setEditingQualIdx(idx);
                          setShowQualForm(true);
                        }}
                        className="p-1.5 rounded text-blue-700 hover:bg-blue-50"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((f) => ({ ...f, qualifications: f.qualifications.filter((_, i) => i !== idx) }))
                        }
                        className="p-1.5 rounded text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
                {form.qualifications.length === 0 && !showQualForm && (
                  <p className="text-xs text-slate-400 text-center py-4 border border-dashed border-slate-200 rounded-xl">
                    No qualifications added yet. Click "Add Qualification" to add degrees or certifications.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: PROFESSIONAL INFORMATION */}
          {activeTab === 'professional' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Designation</label>
                  <input
                    type="text"
                    value={form.designation}
                    onChange={(e) => setForm({ ...form, designation: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Department</label>
                  <input
                    type="text"
                    disabled
                    value={user?.departmentName || 'Current Department'}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Teaching Experience (Years)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={form.teachingExperienceYears}
                    onChange={(e) => setForm({ ...form, teachingExperienceYears: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Employment Type</label>
                  <select
                    value={form.employmentType}
                    onChange={(e) => setForm({ ...form, employmentType: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    {employmentTypes.map((et) => <option key={et} value={et}>{et}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Previous Institution (Optional)</label>
                  <input
                    type="text"
                    value={form.previousInstitution}
                    onChange={(e) => setForm({ ...form, previousInstitution: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Areas of Expertise (comma-separated)</label>
                <input
                  type="text"
                  value={form.areasOfExpertise}
                  onChange={(e) => setForm({ ...form, areasOfExpertise: e.target.value })}
                  placeholder="DBMS, Machine Learning, Cloud Computing"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>
          )}

          {/* TAB 4: SUBJECT ASSIGNMENT (OPTION A + OPTION B) */}
          {activeTab === 'subjects' && (
            <div className="space-y-5">
              {/* Option A: Existing Subjects */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-blue-900 mb-2">
                  Option A: Select Existing Department Subjects
                </h4>
                {subjects.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto p-3 border border-slate-200 rounded-xl bg-slate-50/50">
                    {subjects.map((s) => (
                      <label key={s._id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.subjectIds.includes(s._id)}
                          onChange={() => toggleSubjectPick(s._id)}
                        />
                        <span className="font-semibold text-blue-900">{s.code}</span> - {s.name}
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">No existing subjects in department yet. Add one manually below.</p>
                )}
              </div>

              {/* Option B: Add New Subject Manually */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-blue-900">
                    Option B: Add New Subject Manually
                  </h4>
                  <button
                    type="button"
                    onClick={() => {
                      setSubDraft(createEmptyManualSub(config));
                      setEditingSubIdx(null);
                      setShowManualSubForm(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 text-blue-800 text-xs font-semibold hover:bg-blue-100"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Subject
                  </button>
                </div>

                {showManualSubForm && (
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Subject Code *</label>
                        <input
                          type="text"
                          value={subDraft.code}
                          onChange={(e) => setSubDraft({ ...subDraft, code: e.target.value.toUpperCase() })}
                          placeholder="CS306"
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white uppercase"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block font-semibold text-slate-700 mb-1">Subject Name *</label>
                        <input
                          type="text"
                          value={subDraft.name}
                          onChange={(e) => setSubDraft({ ...subDraft, name: e.target.value })}
                          placeholder="Artificial Intelligence"
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Course / Program</label>
                        <input
                          type="text"
                          value={subDraft.courseProgram}
                          onChange={(e) => setSubDraft({ ...subDraft, courseProgram: e.target.value })}
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Semester / Year</label>
                        <input
                          type="text"
                          value={subDraft.semester}
                          onChange={(e) => setSubDraft({ ...subDraft, semester: e.target.value })}
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Subject Type</label>
                        <select
                          value={subDraft.subjectType}
                          onChange={(e) => setSubDraft({ ...subDraft, subjectType: e.target.value })}
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
                        >
                          {subjectTypes.map((st) => <option key={st} value={st}>{st}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Credits</label>
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={subDraft.credits}
                          onChange={(e) => setSubDraft({ ...subDraft, credits: Number(e.target.value) })}
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setShowManualSubForm(false)} className="px-3 py-1.5 rounded-lg border border-slate-300">
                        Cancel
                      </button>
                      <button type="button" onClick={saveManualSubjectDraft} className="px-3 py-1.5 rounded-lg bg-blue-900 text-white font-semibold">
                        {editingSubIdx !== null ? 'Update Subject' : 'Queue Subject'}
                      </button>
                    </div>
                  </div>
                )}

                {form.manualSubjects.length > 0 && (
                  <div className="space-y-2">
                    {form.manualSubjects.map((ms, idx) => (
                      <div key={idx} className="flex items-center justify-between p-2.5 rounded-lg border border-emerald-200 bg-emerald-50/50 text-xs">
                        <div>
                          <span className="font-bold text-emerald-900">{ms.code}</span> — {ms.name}{' '}
                          <span className="text-slate-500">({ms.courseProgram} • {ms.semester} • {ms.subjectType} • {ms.credits} cr)</span>
                        </div>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setSubDraft(ms);
                              setEditingSubIdx(idx);
                              setShowManualSubForm(true);
                            }}
                            className="p-1 rounded text-blue-700 hover:bg-blue-100"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setForm((f) => ({ ...f, manualSubjects: f.manualSubjects.filter((_, i) => i !== idx) }))
                            }
                            className="p-1 rounded text-rose-600 hover:bg-rose-100"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: LOGIN CREDENTIALS */}
          {activeTab === 'credentials' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Employee ID / Username</label>
                  <input
                    type="text"
                    disabled
                    value={form.employeeId || 'Will be auto-generated on save'}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Login Email</label>
                  <input
                    type="text"
                    disabled
                    value={form.email || 'Enter email in Personal Info'}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-600"
                  />
                </div>
              </div>

              {!editingId ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Initial Password *</label>
                    <input
                      type="password"
                      minLength={6}
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      placeholder="Min 6 characters"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Confirm Password *</label>
                    <input
                      type="password"
                      minLength={6}
                      value={form.confirmPassword}
                      onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                      placeholder="Re-enter password"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500 bg-slate-50 p-3 rounded-lg border border-slate-200">
                  To change this teacher&apos;s password, use the <strong>Reset Password</strong> action in the Teachers List.
                </p>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Account Status</label>
                <select
                  value={form.accountStatus}
                  onChange={(e) => setForm({ ...form, accountStatus: e.target.value })}
                  className="w-full sm:w-48 px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-lg bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800 disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Save Teacher'}
            </button>
          </div>
        </form>
      </Modal>

      {/* View Teacher Profile Modal */}
      <Modal
        open={!!viewTeacher}
        onClose={() => setViewTeacher(null)}
        title={`Teacher Profile: ${viewTeacher?.name}`}
        maxWidth="max-w-2xl"
      >
        {viewTeacher && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <p>Employee ID: <strong>{viewTeacher.employeeId || '-'}</strong></p>
              <p>Designation: <strong>{viewTeacher.designation || '-'}</strong></p>
              <p>Email: <strong>{viewTeacher.email}</strong></p>
              <p>Mobile: <strong>{viewTeacher.phone || '-'}</strong></p>
              <p>Date of Birth: <strong>{viewTeacher.dateOfBirth ? String(viewTeacher.dateOfBirth).slice(0, 10) : '-'}</strong></p>
              <p>Gender: <strong>{viewTeacher.gender || '-'}</strong></p>
              <p>Experience: <strong>{viewTeacher.teachingExperienceYears || 0} years</strong></p>
              <p>Employment: <strong>{viewTeacher.employmentType || 'Permanent'}</strong></p>
              <p>Previous Institution: <strong>{viewTeacher.previousInstitution || '-'}</strong></p>
              <p>Account Status: <StatusBadge status={viewTeacher.accountStatus} /></p>
              {viewTeacher.residentialAddress && (
                <p className="sm:col-span-2">Address: <strong>{viewTeacher.residentialAddress}</strong></p>
              )}
              {viewTeacher.areasOfExpertise?.length > 0 && (
                <p className="sm:col-span-2">Expertise: <strong>{viewTeacher.areasOfExpertise.join(', ')}</strong></p>
              )}
            </div>

            <div>
              <h4 className="font-bold text-slate-800 mb-1.5">Educational Qualifications</h4>
              {viewTeacher.qualifications?.length ? (
                <div className="space-y-1.5">
                  {viewTeacher.qualifications.map((q, i) => (
                    <div key={i} className="p-2.5 rounded-lg border border-slate-200">
                      <p className="font-semibold text-slate-900">{q.highestQualification} — {q.degreeName}</p>
                      <p className="text-slate-500">{q.university} ({q.passingYear}) {q.specialization ? `• ${q.specialization}` : ''}</p>
                      {(q.additionalQualifications || q.certifications) && (
                        <p className="text-slate-500 mt-0.5">
                          {q.additionalQualifications ? `Additional: ${q.additionalQualifications}` : ''}
                          {q.additionalQualifications && q.certifications ? ' • ' : ''}
                          {q.certifications ? `Certifications: ${q.certifications}` : ''}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-slate-400">No qualifications recorded.</p>
              )}
            </div>

            <div>
              <h4 className="font-bold text-slate-800 mb-1.5">Assigned Subjects</h4>
              <div className="flex flex-wrap gap-1.5">
                {viewTeacher.assignedSubjects?.length ? (
                  viewTeacher.assignedSubjects.map((s) => (
                    <span key={s._id} className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 font-semibold">
                      {s.code} - {s.name}
                    </span>
                  ))
                ) : (
                  <span className="text-slate-400">None assigned</span>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!resetTarget} onClose={() => setResetTarget(null)} title={`Reset Password: ${resetTarget?.name}`}>
        <form onSubmit={handleResetPwd} className="space-y-4">
          <input
            type="password"
            required
            minLength={6}
            placeholder="New password (min 6 chars)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setResetTarget(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-900 text-white text-sm font-semibold">Reset</button>
          </div>
        </form>
      </Modal>

      <Modal open={!!deleteTarget} onClose={() => !deleting && setDeleteTarget(null)} title="Delete Teacher Account">
        <div className="space-y-4 text-sm">
          <p className="text-slate-700">
            Are you sure you want to permanently delete <strong>{deleteTarget?.name}</strong> ({deleteTarget?.email})?
            Their subject assignments, pattern assignments, and qualifications will also be removed.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleDeleteTeacher}
              className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 disabled:opacity-50"
            >
              {deleting ? 'Deleting...' : 'Delete Teacher'}
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={bulkDeleteOpen} onClose={() => !bulkDeleting && setBulkDeleteOpen(false)} title="Delete Selected Teachers">
        <div className="space-y-4 text-sm">
          <p className="text-slate-700">
            Are you sure you want to permanently delete <strong>{selectedIds.length}</strong> selected teacher account(s)?
            This cannot be undone.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={bulkDeleting}
              onClick={() => setBulkDeleteOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={bulkDeleting}
              onClick={handleBulkDeleteTeachers}
              className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 disabled:opacity-50"
            >
              {bulkDeleting ? 'Deleting...' : `Delete ${selectedIds.length} Teacher(s)`}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
