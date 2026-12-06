import { useState, useEffect, useRef } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Building2,
  Settings,
  ScrollText,
  Users,
  UserCheck,
  BookOpen,
  FileSpreadsheet,
  FileText,
  Upload,
  Database,
  Layers,
  Sparkles,
  CheckSquare,
  BarChart3,
  Bell,
  Mail,
  UserCircle,
  LogOut,
  Menu,
  X,
  GraduationCap,
  CheckCheck,
  Trash2,
} from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';

const NAV_BY_ROLE = {
  admin: [
    { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/admin/departments', label: 'Departments', icon: Building2 },
    { to: '/admin/settings', label: 'System Settings', icon: Settings },
    { to: '/admin/audit-logs', label: 'Audit Logs', icon: ScrollText },
    { to: '/admin/emails', label: 'Email Notifications', icon: Mail },
    { to: '/admin/notifications', label: 'Notifications', icon: Bell },
    { to: '/admin/profile', label: 'Profile', icon: UserCircle },
  ],
  department: [
    { to: '/department', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/department/teachers', label: 'Teachers', icon: Users },
    { to: '/department/approvals', label: 'Teacher Approvals', icon: UserCheck },
    { to: '/department/subjects', label: 'Subjects & Assignments', icon: BookOpen },
    { to: '/department/syllabus', label: 'Syllabus', icon: Layers },
    { to: '/department/templates', label: 'Question Bank Templates', icon: FileSpreadsheet },
    { to: '/department/questions', label: 'Question Bank Review', icon: Database },
    { to: '/department/patterns', label: 'Paper Pattern Management', icon: FileText },
    { to: '/department/papers', label: 'Paper Approvals', icon: CheckSquare },
    { to: '/department/reports', label: 'Reports & Logs', icon: BarChart3 },
    { to: '/department/emails', label: 'Email Notifications', icon: Mail },
    { to: '/department/notifications', label: 'Notifications', icon: Bell },
    { to: '/department/profile', label: 'Profile', icon: UserCircle },
  ],
  teacher: [
    { to: '/teacher', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/teacher/subjects', label: 'My Subjects', icon: BookOpen },
    { to: '/teacher/patterns', label: 'My Subject Paper Patterns', icon: FileText },
    { to: '/teacher/templates', label: 'Templates', icon: FileSpreadsheet },
    { to: '/teacher/upload', label: 'Upload Question Bank', icon: Upload },
    { to: '/teacher/questions', label: 'Question Bank', icon: Database },
    { to: '/teacher/generate', label: 'Generate Papers', icon: Sparkles },
    { to: '/teacher/papers', label: 'Paper History', icon: FileText },
    { to: '/teacher/notifications', label: 'Notifications', icon: Bell },
    { to: '/teacher/profile', label: 'Profile', icon: UserCircle },
  ],
};

export default function DashboardLayout() {
  const { user, logout, unreadCount, refreshUnreadCount } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [recentNotifs, setRecentNotifs] = useState([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const [notifError, setNotifError] = useState('');
  const [confirmClearDropdown, setConfirmClearDropdown] = useState(false);
  const bellRef = useRef(null);

  const navItems = NAV_BY_ROLE[user?.role] || [];

  useEffect(() => {
    const onDocClick = (e) => {
      if (bellRef.current && !bellRef.current.contains(e.target)) {
        setBellOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const toggleBell = async () => {
    const next = !bellOpen;
    setBellOpen(next);
    if (next) {
      setNotifLoading(true);
      setNotifError('');
      try {
        const { data } = await api.get('/notifications');
        setRecentNotifs((data.notifications || []).slice(0, 8));
      } catch {
        setNotifError('Failed to load notifications.');
      } finally {
        setNotifLoading(false);
      }
    }
  };

  const handleMarkRead = async (n) => {
    if (!n.isRead) {
      try {
        await api.patch(`/notifications/${n._id}/read`);
        setRecentNotifs((prev) => prev.map((x) => (x._id === n._id ? { ...x, isRead: true } : x)));
        await refreshUnreadCount();
      } catch {
        // ignore
      }
    }
    setBellOpen(false);
    navigate(n.actionUrl || `/${user?.role}/notifications`);
  };

  const handleMarkAllRead = async () => {
    try {
      await api.patch('/notifications/read-all');
      setRecentNotifs((prev) => prev.map((x) => ({ ...x, isRead: true })));
      await refreshUnreadCount();
    } catch {
      setNotifError('Failed to mark notifications as read.');
    }
  };

  const handleDeleteDropdown = async (e, id) => {
    e.stopPropagation();
    try {
      await api.delete(`/notifications/${id}`);
      setRecentNotifs((prev) => prev.filter((x) => x._id !== id));
      await refreshUnreadCount();
    } catch {
      setNotifError('Failed to remove notification.');
    }
  };

  const handleClearAllDropdown = async () => {
    try {
      await api.delete('/notifications/clear-all');
      setRecentNotifs([]);
      setConfirmClearDropdown(false);
      await refreshUnreadCount();
    } catch {
      setNotifError('Failed to clear notifications.');
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-64 bg-slate-900 text-slate-100 flex flex-col transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-blue-600 text-white">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold leading-tight text-white">ExamGen Pro</p>
              <p className="text-[11px] text-slate-400 capitalize">{user?.role} Portal</p>
            </div>
          </div>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`
                }
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </span>
                {item.label === 'Notifications' && unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-rose-500 text-white">
                    {unreadCount}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800">
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-slate-300 hover:bg-rose-600/20 hover:text-rose-300 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <h2 className="text-sm font-semibold text-slate-800">
                Automated Exam Paper Generation System
              </h2>
              {user?.departmentName && (
                <p className="text-xs text-slate-500">
                  Department: <span className="font-medium text-blue-700">{user.departmentName}</span>
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative" ref={bellRef}>
              <button
                type="button"
                onClick={toggleBell}
                aria-label="Notifications"
                className="relative p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700"
              >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full bg-rose-500 text-white text-[10px] font-bold">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>

              {bellOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-xl shadow-xl border border-slate-200 z-50 overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50">
                    <span className="text-xs font-bold text-slate-800">
                      Notifications {unreadCount > 0 ? `(${unreadCount} unread)` : ''}
                    </span>
                    <div className="flex items-center gap-2.5">
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={handleMarkAllRead}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
                        >
                          <CheckCheck className="w-3.5 h-3.5" /> Mark all read
                        </button>
                      )}
                      {recentNotifs.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setConfirmClearDropdown(true)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:underline"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Clear all
                        </button>
                      )}
                    </div>
                  </div>

                  {confirmClearDropdown && (
                    <div className="px-4 py-2.5 bg-rose-50 border-b border-rose-200 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-rose-800">
                        Clear all your notifications?
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmClearDropdown(false)}
                          className="px-2 py-1 rounded border border-slate-300 bg-white text-[11px] font-semibold text-slate-700"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleClearAllDropdown}
                          className="px-2 py-1 rounded bg-rose-600 text-white text-[11px] font-semibold hover:bg-rose-700"
                        >
                          Confirm
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {notifLoading ? (
                      <p className="p-4 text-xs text-slate-500 text-center">Loading notifications...</p>
                    ) : notifError ? (
                      <p className="p-4 text-xs text-rose-600 text-center">{notifError}</p>
                    ) : recentNotifs.length === 0 ? (
                      <p className="p-5 text-xs text-slate-500 text-center">No notifications available.</p>
                    ) : (
                      recentNotifs.map((n) => (
                        <div
                          key={n._id}
                          onClick={() => handleMarkRead(n)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => e.key === 'Enter' && handleMarkRead(n)}
                          className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                            n.isRead ? 'bg-white' : 'bg-blue-50/60'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              {!n.isRead && <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />}
                              <p className="text-xs font-semibold text-slate-900 truncate">{n.title}</p>
                            </div>
                            <p className="text-xs text-slate-600 line-clamp-2 mt-0.5">{n.message}</p>
                            <p className="text-[10px] text-slate-400 mt-1">
                              {new Date(n.createdAt).toLocaleString()}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => handleDeleteDropdown(e, n._id)}
                            className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 shrink-0"
                            title="Delete notification"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50 text-center">
                    <NavLink
                      to={`/${user?.role}/notifications`}
                      onClick={() => setBellOpen(false)}
                      className="text-xs font-semibold text-blue-700 hover:underline"
                    >
                      View Notification History
                    </NavLink>
                  </div>
                </div>
              )}
            </div>
            <div className="flex items-center gap-2.5 pl-3 border-l border-slate-200">
              <div className="w-8 h-8 rounded-full bg-blue-900 text-white flex items-center justify-center text-xs font-bold">
                {user?.name?.charAt(0)?.toUpperCase() || 'U'}
              </div>
              <div className="hidden sm:block text-right">
                <p className="text-xs font-semibold text-slate-800">{user?.name}</p>
                <p className="text-[11px] text-slate-500 capitalize">{user?.role}</p>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
