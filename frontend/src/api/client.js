import axios from 'axios';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') || 'http://localhost:5000/api';

let unauthorizedHandler = null;

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

export const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true, // Uses backend HTTP-only JWT cookie automatically
  timeout: 20000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const url = error.config?.url || '';

    // Trigger global logout callback on 401 for authenticated API calls
    // (skip login, forgot/reset password, public parent endpoints, and initial /auth/me probe)
    const isAuthProbe = url.includes('/auth/me');
    const isPublicAuth =
      url.includes('/auth/login') ||
      url.includes('/auth/forgot-password') ||
      url.includes('/auth/reset-password') ||
      url.includes('/parent/respond');

    if (status === 401 && !isAuthProbe && !isPublicAuth && typeof unauthorizedHandler === 'function') {
      unauthorizedHandler();
    }

    return Promise.reject(error);
  }
);

/**
 * Extracts a clean, user-friendly error message and field errors from an Axios error.
 */
export function extractApiError(error, fallback = 'Something went wrong. Please try again.') {
  if (!error) return { message: fallback, fieldErrors: [] };
  if (error.code === 'ECONNABORTED') {
    return { message: 'Request timed out. Please check your connection.', fieldErrors: [] };
  }
  if (!error.response) {
    return {
      message: 'Cannot reach the AttendAlert server. Make sure the backend is running on port 5000.',
      fieldErrors: [],
    };
  }
  const data = error.response.data;
  const fieldErrors = Array.isArray(data?.errors) ? data.errors : [];
  let message = data?.message || fallback;

  if (fieldErrors.length > 0 && typeof fieldErrors[0] === 'object' && fieldErrors[0]?.message) {
    message = fieldErrors[0].message;
  } else if (fieldErrors.length > 0 && typeof fieldErrors[0] === 'string') {
    message = fieldErrors[0];
  }

  return { message, fieldErrors, status: error.response.status };
}

/**
 * Downloads a CSV blob returned from authenticated backend report endpoints.
 */
export async function downloadCsvReport(path, params = {}, fallbackFilename = 'report.csv') {
  const response = await api.get(path, {
    params: { ...params, format: 'csv' },
    responseType: 'blob',
  });

  const disposition = response.headers['content-disposition'] || '';
  const match = disposition.match(/filename="([^"]+)"/i);
  const filename = match?.[1] || fallbackFilename;

  const blob = new Blob([response.data], { type: 'text/csv;charset=utf-8;' });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
  return filename;
}

export default api;
