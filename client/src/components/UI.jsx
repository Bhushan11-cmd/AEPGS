import { X, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react';

export const PageHeader = ({ title, subtitle, actions }) => (
  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
    <div>
      <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{title}</h1>
      {subtitle && <p className="text-sm text-slate-500 mt-1">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
  </div>
);

export const StatCard = ({ title, value, subtitle, icon: Icon, accent = 'blue' }) => {
  const colors = {
    blue: 'bg-blue-50 text-blue-700 border-blue-100',
    navy: 'bg-indigo-50 text-indigo-800 border-indigo-100',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    amber: 'bg-amber-50 text-amber-700 border-amber-100',
    rose: 'bg-rose-50 text-rose-700 border-rose-100',
    slate: 'bg-slate-100 text-slate-700 border-slate-200',
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-xs hover:shadow-sm transition-shadow">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{title}</p>
          <p className="text-2xl font-bold text-slate-900 mt-1.5">{value ?? 0}</p>
          {subtitle && <p className="text-xs text-slate-500 mt-1">{subtitle}</p>}
        </div>
        {Icon && (
          <div className={`p-2.5 rounded-lg border ${colors[accent] || colors.blue}`}>
            <Icon className="w-5 h-5" />
          </div>
        )}
      </div>
    </div>
  );
};

export const StatusBadge = ({ status }) => {
  const normalized = String(status || '').toLowerCase();
  let cls = 'bg-slate-100 text-slate-700 border-slate-200';

  if (['approved', 'active', 'completed', 'unique', 'reviewed - kept', 'sent'].includes(normalized)) {
    cls = 'bg-emerald-50 text-emerald-700 border-emerald-200';
  } else if (['pending', 'submitted', 'draft', 'preview', 'logged_dev'].includes(normalized)) {
    cls = 'bg-amber-50 text-amber-700 border-amber-200';
  } else if (['needs revision', 'possible duplicate'].includes(normalized)) {
    cls = 'bg-orange-50 text-orange-700 border-orange-200';
  } else if (['rejected', 'inactive', 'archived', 'suspended', 'failed', 'confirmed duplicate'].includes(normalized)) {
    cls = 'bg-rose-50 text-rose-700 border-rose-200';
  }

  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${cls}`}>
      {status}
    </span>
  );
};

export const Modal = ({ open, onClose, title, children, maxWidth = 'max-w-lg' }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
      <div className={`bg-white rounded-2xl shadow-xl border border-slate-200 w-full ${maxWidth} max-h-[90vh] flex flex-col`}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
};

export const LoadingSpinner = ({ label = 'Loading...' }) => (
  <div className="flex flex-col items-center justify-center py-16 text-slate-500">
    <Loader2 className="w-8 h-8 animate-spin text-blue-700 mb-3" />
    <p className="text-sm font-medium">{label}</p>
  </div>
);

export const EmptyState = ({ icon: Icon, title, description, action }) => (
  <div className="bg-white rounded-xl border border-dashed border-slate-300 p-10 text-center">
    {Icon && <Icon className="w-10 h-10 text-slate-400 mx-auto mb-3" />}
    <h3 className="text-base font-semibold text-slate-800">{title}</h3>
    {description && <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">{description}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const AlertBanner = ({ type = 'error', message, onClose }) => {
  if (!message) return null;
  const isErr = type === 'error';
  return (
    <div
      className={`flex items-start gap-3 p-3.5 rounded-xl border mb-4 text-sm ${
        isErr ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
      }`}
    >
      {isErr ? <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" /> : <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />}
      <div className="flex-1">{message}</div>
      {onClose && (
        <button onClick={onClose} className="text-current opacity-60 hover:opacity-100">
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};
