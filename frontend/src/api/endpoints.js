import api, { downloadCsvReport } from './client.js';

export const healthApi = {
  check: () => api.get('/health'),
};

export const authApi = {
  login: (payload) => api.post('/auth/login', payload),
  logout: (allDevices = false) => api.post('/auth/logout', { allDevices }),
  me: () => api.get('/auth/me'),
  changePassword: (payload) => api.post('/auth/change-password', payload),
  forgotPassword: (payload) => api.post('/auth/forgot-password', payload),
  resetPassword: (payload) => api.post('/auth/reset-password', payload),
};

export const usersApi = {
  list: (params) => api.get('/users', { params }),
  getById: (id) => api.get(`/users/${id}`),
  create: (payload) => api.post('/users', payload),
  update: (id, payload) => api.put(`/users/${id}`, payload),
  deactivate: (id) => api.delete(`/users/${id}`),
};

export const studentsApi = {
  list: (params) => api.get('/students', { params }),
  getById: (id) => api.get(`/students/${id}`),
  create: (payload) => api.post('/students', payload),
  update: (id, payload) => api.put(`/students/${id}`, payload),
  remove: (id, permanent = false) =>
    api.delete(`/students/${id}`, { params: permanent ? { permanent: 'true' } : undefined }),
};

export const batchesApi = {
  list: (params) => api.get('/batches', { params }),
  getById: (id) => api.get(`/batches/${id}`),
  create: (payload) => api.post('/batches', payload),
  update: (id, payload) => api.put(`/batches/${id}`, payload),
  deactivate: (id) => api.delete(`/batches/${id}`),
  assignStudents: (id, studentIds) => api.post(`/batches/${id}/students`, { studentIds }),
  removeStudent: (id, studentId) => api.delete(`/batches/${id}/students/${studentId}`),
};

export const attendanceApi = {
  list: (params) => api.get('/attendance', { params }),
  getBatchSheet: (batchId, date) => api.get(`/attendance/batch/${batchId}`, { params: { date } }),
  markBulk: (payload) => api.post('/attendance/mark', payload),
  update: (id, payload) => api.put(`/attendance/${id}`, payload),
  getStudentHistory: (studentId, params) => api.get(`/attendance/student/${studentId}`, { params }),
  getTimeline: (id) => api.get(`/attendance/timeline/${id}`),
};

export const notificationsApi = {
  list: (params) => api.get('/notifications', { params }),
  getById: (id) => api.get(`/notifications/${id}`),
  sendManual: (payload) => api.post('/notifications/send', payload),
  retry: (id) => api.post(`/notifications/${id}/retry`),
  getProviderStatus: () => api.get('/notifications/provider-status'),
  sendTestEmail: (payload) => api.post('/notifications/test-email', payload),
};

export const parentApi = {
  // Public token-gated parent endpoints
  getContext: (token) => api.get(`/parent/respond/${encodeURIComponent(token)}`),
  submitResponse: (payload) => api.post('/parent/respond', payload),
  // Protected endpoints
  listResponses: (params) => api.get('/parent/responses', { params }),
  updateResponse: (id, payload) => api.put(`/parent/responses/${id}`, payload),
};

export const reportsApi = {
  daily: (params) => api.get('/reports/daily', { params }),
  weekly: (params) => api.get('/reports/weekly', { params }),
  monthly: (params) => api.get('/reports/monthly', { params }),
  student: (studentId, params) => api.get(`/reports/student/${studentId}`, { params }),
  exportDailyCsv: (params) => downloadCsvReport('/reports/daily', params, 'attendance-daily.csv'),
  exportWeeklyCsv: (params) => downloadCsvReport('/reports/weekly', params, 'attendance-weekly.csv'),
  exportMonthlyCsv: (params) => downloadCsvReport('/reports/monthly', params, 'attendance-monthly.csv'),
};

export const settingsApi = {
  get: (batchId) => api.get('/settings', { params: batchId ? { batchId } : undefined }),
  updateCentre: (payload) => api.put('/settings', payload),
  updateBatch: (batchId, payload) => api.put(`/settings/batch/${batchId}`, payload),
  removeBatchOverride: (batchId) => api.delete(`/settings/batch/${batchId}`),
};
