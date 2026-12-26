import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { ProtectedRoute } from './components/ProtectedRoute.jsx';
import { Layout } from './components/Layout.jsx';

import { Login } from './pages/Login.jsx';
import { ForgotPassword } from './pages/ForgotPassword.jsx';
import { ResetPassword } from './pages/ResetPassword.jsx';
import { ParentRespondPublic } from './pages/ParentRespondPublic.jsx';

import { Dashboard } from './pages/Dashboard.jsx';
import { Students } from './pages/Students.jsx';
import { Teachers } from './pages/Teachers.jsx';
import { Batches } from './pages/Batches.jsx';
import { Attendance } from './pages/Attendance.jsx';
import { Notifications } from './pages/Notifications.jsx';
import { ParentResponses } from './pages/ParentResponses.jsx';
import { Reports } from './pages/Reports.jsx';
import { Settings } from './pages/Settings.jsx';

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            {/* Public routes */}
            <Route path="/login" element={<Login />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/reset-password/:token" element={<ResetPassword />} />
            <Route path="/parent/respond" element={<ParentRespondPublic />} />

            {/* Protected workspace routes */}
            <Route
              element={
                <ProtectedRoute allowedRoles={['ADMIN', 'TEACHER']}>
                  <Layout />
                </ProtectedRoute>
              }
            >
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/attendance" element={<Attendance />} />
              <Route path="/students" element={<Students />} />
              <Route path="/batches" element={<Batches />} />
              <Route
                path="/teachers"
                element={
                  <ProtectedRoute allowedRoles={['ADMIN']}>
                    <Teachers />
                  </ProtectedRoute>
                }
              />
              <Route path="/notifications" element={<Notifications />} />
              <Route path="/parent-responses" element={<ParentResponses />} />
              <Route path="/reports" element={<Reports />} />
              <Route
                path="/settings"
                element={
                  <ProtectedRoute allowedRoles={['ADMIN']}>
                    <Settings />
                  </ProtectedRoute>
                }
              />
            </Route>

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
