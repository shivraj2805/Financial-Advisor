import axios from 'axios';

// Create axios instance with base configuration
const api = axios.create({
  baseURL: (process.env.REACT_APP_BACKEND_URL || 'http://localhost:8080') + '/api',
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor to add auth token if available
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

const PUBLIC_PATHS = [
  '/',
  '/login',
  '/register',
  '/success-login',
  '/ppf',
  '/sip',
  '/retirement',
  '/goals',
  '/mutual-funds',
  '/chatbot',
  '/dairy',
  '/stories'
];

function isPublicPath(pathname) {
  if (!pathname) return true;
  if (PUBLIC_PATHS.includes(pathname)) return true;
  return pathname.startsWith('/mutual-funds/');
}

// Response interceptor to handle auth errors without evicting guests on public pages
api.interceptors.response.use(
  (response) => {
    return response;
  },
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('user');
      localStorage.removeItem('token');
      window.dispatchEvent(new Event('finadvise:auth-cleared'));

      if (!isPublicPath(window.location.pathname)) {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;