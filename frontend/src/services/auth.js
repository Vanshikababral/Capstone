import { apiRequest } from './api';

const TOKEN_KEYS = ['access', 'refresh'];

export function saveAuthTokens(tokens, rememberMe) {
  clearAuthTokens();
  const storage = rememberMe ? window.localStorage : window.sessionStorage;

  for (const key of TOKEN_KEYS) {
    if (tokens[key]) storage.setItem(`auth_${key}`, tokens[key]);
  }
}

export function getAccessToken() {
  return (
    window.sessionStorage.getItem('auth_access') ||
    window.localStorage.getItem('auth_access')
  );
}

export function clearAuthTokens() {
  for (const storage of [window.sessionStorage, window.localStorage]) {
    for (const key of TOKEN_KEYS) {
      storage.removeItem(`auth_${key}`);
    }
  }
}

export function registerUser(payload) {
  return apiRequest('/api/auth/register/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function loginUser(email, password) {
  return apiRequest('/api/auth/login/', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

function requireAccessToken() {
  const token = getAccessToken();
  if (!token) throw new Error('You are not signed in.');
  return token;
}

export function getCurrentUser() {
  return apiRequest('/api/auth/me/', { token: requireAccessToken() });
}

export function getPendingRoleRequests() {
  return apiRequest('/api/auth/role-requests/', { token: requireAccessToken() });
}

export function decideRoleRequest(userId, decision) {
  return apiRequest(`/api/auth/role-requests/${userId}/`, {
    method: 'POST',
    token: requireAccessToken(),
    body: JSON.stringify({ decision }),
  });
}

export function getAdminUsers() {
  return apiRequest('/api/auth/users/', { token: requireAccessToken() });
}

export function updateAdminUser(userId, payload) {
  return apiRequest(`/api/auth/users/${userId}/`, {
    method: 'PATCH',
    token: requireAccessToken(),
    body: JSON.stringify(payload),
  });
}

export function getProfile() {
  return apiRequest('/api/auth/profile/', { token: requireAccessToken() });
}

export function updateProfile(payload) {
  return apiRequest('/api/auth/profile/', {
    method: 'PATCH',
    token: requireAccessToken(),
    body: JSON.stringify(payload),
  });
}

export function getBidderProfile() {
  return apiRequest('/api/auth/bidder-profile/', {
    token: requireAccessToken(),
  });
}

export function updateBidderProfile(payload) {
  return apiRequest('/api/auth/bidder-profile/', {
    method: 'PATCH',
    token: requireAccessToken(),
    body: payload,
  });
}

export function deleteSupportingCertificate(documentId) {
  return apiRequest(
    `/api/auth/bidder-profile/supporting-documents/${encodeURIComponent(documentId)}/`,
    { method: 'DELETE', token: requireAccessToken() }
  );
}

export function changePassword(payload) {
  return apiRequest('/api/auth/change-password/', {
    method: 'POST',
    token: requireAccessToken(),
    body: JSON.stringify(payload),
  });
}

export function getNotifications() {
  return apiRequest('/api/auth/notifications/', { token: requireAccessToken() });
}

export function readSeenNotificationIds(userId) {
  if (!userId) return [];
  try {
    const raw = window.localStorage.getItem(`notifications_seen:${userId}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeSeenNotificationIds(userId, ids) {
  if (!userId) return;
  try {
    window.localStorage.setItem(
      `notifications_seen:${userId}`,
      JSON.stringify(ids.slice(-100))
    );
  } catch {
    // Ignore storage errors in restricted browsers.
  }
}
