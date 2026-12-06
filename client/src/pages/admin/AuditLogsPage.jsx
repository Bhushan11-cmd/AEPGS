import { useState, useEffect } from 'react';
import api from '../../services/api';
import { PageHeader, LoadingSpinner } from '../../components/UI';

export default function AuditLogsPage() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/admin/audit-logs', { params: { action: actionFilter } });
      setLogs(data.logs || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div>
      <PageHeader
        title="System Audit Logs"
        subtitle="Immutable record of authentication, department, question bank, and paper actions"
        actions={
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="Filter by action..."
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            />
            <button onClick={load} className="px-4 py-2 rounded-lg bg-blue-900 text-white text-sm font-semibold">
              Search
            </button>
          </div>
        }
      />

      {loading ? (
        <LoadingSpinner />
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Timestamp</th>
                  <th className="px-5 py-3">Action</th>
                  <th className="px-5 py-3">User</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3">Record</th>
                  <th className="px-5 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((l) => (
                  <tr key={l._id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 text-xs text-slate-500 whitespace-nowrap">
                      {new Date(l.createdAt).toLocaleString()}
                    </td>
                    <td className="px-5 py-3 font-semibold text-slate-800">{l.action}</td>
                    <td className="px-5 py-3 text-slate-700">{l.userName}</td>
                    <td className="px-5 py-3 capitalize text-slate-600">{l.role}</td>
                    <td className="px-5 py-3 text-slate-500">{l.recordType || '-'}</td>
                    <td className="px-5 py-3 text-xs text-slate-500 max-w-xs truncate">
                      {JSON.stringify(l.details || {})}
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
}
