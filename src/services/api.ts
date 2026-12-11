import axios from 'axios';

let inMemoryCsrfToken: string | null = null;

export function setCsrfToken(token: string | null) {
  inMemoryCsrfToken = token;
}

export const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  },
});

api.interceptors.request.use((config) => {
  const method = (config.method || 'get').toLowerCase();
  if (inMemoryCsrfToken && ['post', 'put', 'patch', 'delete'].includes(method)) {
    config.headers.set('X-CSRF-Token', inMemoryCsrfToken);
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const reqUrl: string = error?.config?.url || '';
    if (
      status === 401 &&
      !reqUrl.includes('/auth/login') &&
      !reqUrl.includes('/auth/me') &&
      !reqUrl.includes('/auth/demo-login') &&
      !reqUrl.includes('/auth/register') &&
      !reqUrl.includes('/auth/verify-otp')
    ) {
      inMemoryCsrfToken = null;
      window.dispatchEvent(new CustomEvent('portal-session-expired'));
    }
    return Promise.reject(error);
  },
);

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('en-IN').format(n);
}

export function formatStageLabel(stage: string): string {
  return stage
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
