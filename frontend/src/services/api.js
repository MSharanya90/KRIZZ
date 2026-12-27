import axios from 'axios';

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const TOKEN_KEY = 'krikbuzz_token';

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export const api = axios.create({
  baseURL: API_BASE,
  timeout: 12000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export function extractErrorMessage(err, fallback = 'Something went wrong. Please try again.') {
  return err?.response?.data?.error || err?.message || fallback;
}

export const apiClient = {
  health: () => api.get('/api/health').then((r) => r.data),
  signup: (payload) => api.post('/api/auth/signup', payload).then((r) => r.data),
  login: (payload) => api.post('/api/auth/login', payload).then((r) => r.data),
  me: () => api.get('/api/auth/me').then((r) => r.data),
  getMatches: () => api.get('/api/matches').then((r) => r.data),
  getMatch: (id) => api.get(`/api/matches/${encodeURIComponent(id)}`).then((r) => r.data),
  getBallsSince: (id, since = 0) =>
    api
      .get(`/api/matches/${encodeURIComponent(id)}/balls`, { params: { since } })
      .then((r) => r.data),
  getPredictions: (id) =>
    api.get(`/api/matches/${encodeURIComponent(id)}/predictions`).then((r) => r.data),
  submitPrediction: (id, payload) =>
    api.post(`/api/matches/${encodeURIComponent(id)}/predictions`, payload).then((r) => r.data),
  getLeaderboard: (id) =>
    api.get(`/api/matches/${encodeURIComponent(id)}/leaderboard`).then((r) => r.data),
  getChat: (id) =>
    api.get(`/api/matches/${encodeURIComponent(id)}/chat`).then((r) => r.data),
  postChat: (id, text) =>
    api.post(`/api/matches/${encodeURIComponent(id)}/chat`, { text }).then((r) => r.data),
  askMatch: (id, question) =>
    api.post(`/api/matches/${encodeURIComponent(id)}/ask`, { question }).then((r) => r.data),
  simulate: (id, payload) =>
    api.post(`/api/matches/${encodeURIComponent(id)}/simulate`, payload).then((r) => r.data),
};
