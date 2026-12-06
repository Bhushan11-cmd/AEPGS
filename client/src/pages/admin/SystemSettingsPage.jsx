import { useState, useEffect } from 'react';
import { Save } from 'lucide-react';
import api from '../../services/api';
import { PageHeader, LoadingSpinner, AlertBanner } from '../../components/UI';

export default function SystemSettingsPage() {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    api
      .get('/admin/settings')
      .then(({ data }) => setSettings(data.settings))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    try {
      const { data } = await api.put('/admin/settings', settings);
      setSettings(data.settings);
      setMsg('Global settings saved successfully.');
    } catch (error) {
      setErr(error.response?.data?.message || 'Failed to save settings.');
    }
  };

  if (loading || !settings) return <LoadingSpinner />;

  return (
    <div className="max-w-2xl">
      <PageHeader title="Global System Settings" subtitle="Configure institution defaults, PDF permissions, and similarity thresholds" />
      <AlertBanner type="error" message={err} onClose={() => setErr('')} />
      <AlertBanner type="success" message={msg} onClose={() => setMsg('')} />

      <form onSubmit={handleSave} className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Institution Name (Appears on Exam PDFs)</label>
          <input
            type="text"
            value={settings.institutionName || ''}
            onChange={(e) => setSettings({ ...settings, institutionName: e.target.value })}
            className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Academic Year</label>
            <input
              type="text"
              value={settings.academicYear || ''}
              onChange={(e) => setSettings({ ...settings, academicYear: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Similarity Threshold (0.3 - 1.0)</label>
            <input
              type="number"
              step="0.05"
              min="0.3"
              max="1"
              value={settings.similarityThreshold ?? 0.75}
              onChange={(e) => setSettings({ ...settings, similarityThreshold: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Default Sets Count</label>
            <input
              type="number"
              min="3"
              max="6"
              value={settings.defaultSetCount ?? 3}
              onChange={(e) => setSettings({ ...settings, defaultSetCount: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Default Course / Program</label>
            <input
              type="text"
              value={settings.defaultCourseProgram || ''}
              onChange={(e) => setSettings({ ...settings, defaultCourseProgram: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Default Semester</label>
            <input
              type="text"
              value={settings.defaultSemester || ''}
              onChange={(e) => setSettings({ ...settings, defaultSemester: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Default Faculty Designation</label>
            <input
              type="text"
              value={settings.defaultDesignation || ''}
              onChange={(e) => setSettings({ ...settings, defaultDesignation: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Default Pattern Duration (mins)</label>
            <input
              type="number"
              min="15"
              max="360"
              value={settings.defaultDurationMinutes ?? 120}
              onChange={(e) => setSettings({ ...settings, defaultDurationMinutes: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Qualification Levels (comma-separated)</label>
            <input
              type="text"
              value={(settings.qualificationLevels || []).join(', ')}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  qualificationLevels: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Subject Types (comma-separated)</label>
            <input
              type="text"
              value={(settings.subjectTypes || []).join(', ')}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  subjectTypes: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Question Types (comma-separated)</label>
            <input
              type="text"
              value={(settings.questionTypes || []).join(', ')}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  questionTypes: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Languages (comma-separated)</label>
            <input
              type="text"
              value={(settings.languages || []).join(', ')}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  languages: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
        </div>

        <div className="space-y-3 pt-2">
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={!!settings.allowTeacherSelfRegistration}
              onChange={(e) => setSettings({ ...settings, allowTeacherSelfRegistration: e.target.checked })}
              className="w-4 h-4 rounded text-blue-900"
            />
            <span className="text-sm text-slate-700">Allow Teacher Self-Registration (requires Department approval)</span>
          </label>

          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={!!settings.allowTeacherDraftPdfDownload}
              onChange={(e) => setSettings({ ...settings, allowTeacherDraftPdfDownload: e.target.checked })}
              className="w-4 h-4 rounded text-blue-900"
            />
            <span className="text-sm text-slate-700">Allow Teachers to Download Draft Paper PDFs before Approval</span>
          </label>

          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.emailNotificationsEnabled !== false}
              onChange={(e) => setSettings({ ...settings, emailNotificationsEnabled: e.target.checked })}
              className="w-4 h-4 rounded text-blue-900"
            />
            <span className="text-sm text-slate-700">Enable Automatic Email Notifications (SMTP)</span>
          </label>
        </div>

        <button
          type="submit"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-900 text-white text-sm font-semibold hover:bg-blue-800"
        >
          <Save className="w-4 h-4" />
          Save Settings
        </button>
      </form>
    </div>
  );
}
