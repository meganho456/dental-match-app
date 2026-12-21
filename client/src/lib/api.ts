import axios from 'axios';

// Web dev uses the Vite proxy ('/api'); the iOS app sets VITE_API_URL to the
// hosted API origin at build time, e.g. https://api.dentalmatch.app/api
const api = axios.create({ baseURL: import.meta.env.VITE_API_URL ?? '/api' });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export default api;
