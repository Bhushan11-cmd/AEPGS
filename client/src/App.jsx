import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import DashboardLayout from './layouts/DashboardLayout';
import { LoadingSpinner } from './components/UI';

import LoginPage from './pages/auth/LoginPage';
import SetupAdminPage from './pages/auth/SetupAdminPage';
import RegisterTeacherPage from './pages/auth/RegisterTeacherPage';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage';

import NotificationsPage from './pages/shared/NotificationsPage';
import EmailNotificationsPage from './pages/shared/EmailNotificationsPage';
import ProfilePage from './pages/shared/ProfilePage';

import AdminDashboard from './pages/admin/AdminDashboard';
import DepartmentsPage from './pages/admin/DepartmentsPage';
import SystemSettingsPage from './pages/admin/SystemSettingsPage';
import AuditLogsPage from './pages/admin/AuditLogsPage';

import DepartmentDashboard from './pages/department/DepartmentDashboard';
import TeachersPage from './pages/department/TeachersPage';
import TeacherApprovalsPage from './pages/department/TeacherApprovalsPage';
import SubjectsPage from './pages/department/SubjectsPage';
import SyllabusPage from './pages/department/SyllabusPage';
import TemplatesPage from './pages/department/TemplatesPage';
import QuestionReviewPage from './pages/department/QuestionReviewPage';
import PatternsPage from './pages/department/PatternsPage';
import PaperApprovalPage from './pages/department/PaperApprovalPage';
import ReportsPage from './pages/department/ReportsPage';

import TeacherDashboard from './pages/teacher/TeacherDashboard';
import MySubjectsPage from './pages/teacher/MySubjectsPage';
import MyPatternsPage from './pages/teacher/MyPatternsPage';
import TeacherTemplatesPage from './pages/teacher/TeacherTemplatesPage';
import UploadQuestionBankPage from './pages/teacher/UploadQuestionBankPage';
import TeacherQuestionBankPage from './pages/teacher/TeacherQuestionBankPage';
import GeneratePapersPage from './pages/teacher/GeneratePapersPage';
import TeacherPapersPage from './pages/teacher/TeacherPapersPage';

const ProtectedRoute = ({ allowedRoles, children }) => {
  const { user, loading } = useAuth();
  if (loading) return <LoadingSpinner label="Verifying session..." />;
  if (!user) return <Navigate to="/login" replace />;
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={`/${user.role}`} replace />;
  }
  return children;
};

const RootRedirect = () => {
  const { user, loading } = useAuth();
  if (loading) return <LoadingSpinner />;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={`/${user.role}`} replace />;
};

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<RootRedirect />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/setup-admin" element={<SetupAdminPage />} />
          <Route path="/register-teacher" element={<RegisterTeacherPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />

          {/* Admin Routes */}
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <DashboardLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<AdminDashboard />} />
            <Route path="departments" element={<DepartmentsPage />} />
            <Route path="settings" element={<SystemSettingsPage />} />
            <Route path="audit-logs" element={<AuditLogsPage />} />
            <Route path="emails" element={<EmailNotificationsPage />} />
            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="profile" element={<ProfilePage />} />
          </Route>

          {/* Department Routes */}
          <Route
            path="/department"
            element={
              <ProtectedRoute allowedRoles={['department']}>
                <DashboardLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<DepartmentDashboard />} />
            <Route path="teachers" element={<TeachersPage />} />
            <Route path="approvals" element={<TeacherApprovalsPage />} />
            <Route path="subjects" element={<SubjectsPage />} />
            <Route path="syllabus" element={<SyllabusPage />} />
            <Route path="templates" element={<TemplatesPage />} />
            <Route path="questions" element={<QuestionReviewPage />} />
            <Route path="patterns" element={<PatternsPage />} />
            <Route path="papers" element={<PaperApprovalPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="emails" element={<EmailNotificationsPage />} />
            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="profile" element={<ProfilePage />} />
          </Route>

          {/* Teacher Routes */}
          <Route
            path="/teacher"
            element={
              <ProtectedRoute allowedRoles={['teacher']}>
                <DashboardLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<TeacherDashboard />} />
            <Route path="subjects" element={<MySubjectsPage />} />
            <Route path="patterns" element={<MyPatternsPage />} />
            <Route path="templates" element={<TeacherTemplatesPage />} />
            <Route path="upload" element={<UploadQuestionBankPage />} />
            <Route path="questions" element={<TeacherQuestionBankPage />} />
            <Route path="generate" element={<GeneratePapersPage />} />
            <Route path="papers" element={<TeacherPapersPage />} />
            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="profile" element={<ProfilePage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
