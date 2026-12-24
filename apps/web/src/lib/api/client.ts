import type {
  CategoryDetails,
  UserCategory,
  ApiErrorResponse,
  ApiResponse,
  AuthenticatedUserDto,
  LoginResponseDto,
  NotificationCategory,
  NotificationChannel,
  NotificationDto,
  NotificationPreferenceDto,
  PaginationMeta,
  PrivacySettingsDto,
  SosAlertDetailDto,
  SosAlertSummaryDto,
  SosSource,
  SosTriggerMode,
  TrustedContactDto,
  TrustedContactsListDto,
  UserConsentRecordDto,
} from '@safeher/shared';

export class ApiNetworkError extends Error {
  constructor(message = 'Network connection unavailable.') {
    super(message);
    this.name = 'ApiNetworkError';
  }
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;
  readonly details?: Array<{ field?: string; message: string }>;

  constructor(params: {
    status: number;
    code: string;
    message: string;
    requestId?: string;
    details?: Array<{ field?: string; message: string }>;
  }) {
    super(params.message);
    this.name = 'ApiClientError';
    this.status = params.status;
    this.code = params.code;
    this.requestId = params.requestId;
    this.details = params.details;
  }
}

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1';

let refreshInFlight: Promise<boolean> | null = null;

async function attemptSessionRefresh(): Promise<boolean> {
  if (refreshInFlight) {
    return refreshInFlight;
  }

  refreshInFlight = fetch(`${API_BASE}/auth/refresh`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Client-Platform': 'web',
      'X-Requested-With': 'SafeHerWeb',
    },
    body: JSON.stringify({}),
  })
    .then((res) => res.ok)
    .catch(() => false)
    .finally(() => {
      refreshInFlight = null;
    });

  return refreshInFlight;
}

export async function apiRequestWithMeta<T>(
  path: string,
  options: RequestInit & { skipAutoRefresh?: boolean } = {},
): Promise<{ data: T; meta?: PaginationMeta }> {
  const { skipAutoRefresh, headers, ...rest } = options;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  const perform = async () => {
    try {
      return await fetch(`${API_BASE}${normalizedPath}`, {
        ...rest,
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-Platform': 'web',
          'X-Requested-With': 'SafeHerWeb',
          ...headers,
        },
      });
    } catch {
      throw new ApiNetworkError('Unable to reach the SafeHer server. Check your connectivity.');
    }
  };

  let response = await perform();

  if (
    response.status === 401 &&
    !skipAutoRefresh &&
    !normalizedPath.startsWith('/auth/login') &&
    !normalizedPath.startsWith('/auth/refresh')
  ) {
    const refreshed = await attemptSessionRefresh();
    if (refreshed) {
      response = await perform();
    }
  }

  let parsed: ApiResponse<T> | null = null;
  try {
    parsed = (await response.json()) as ApiResponse<T>;
  } catch {
    throw new ApiClientError({
      status: response.status,
      code: 'NETWORK_PARSE_ERROR',
      message: 'Unable to read server response.',
    });
  }

  if (!response.ok || !parsed.success) {
    const errPayload = parsed as ApiErrorResponse;
    throw new ApiClientError({
      status: response.status,
      code: errPayload?.error?.code ?? 'UNKNOWN_ERROR',
      message: errPayload?.error?.message ?? 'Request failed',
      requestId: errPayload?.requestId,
      details: errPayload?.error?.details,
    });
  }

  return { data: parsed.data, meta: parsed.meta };
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAutoRefresh?: boolean } = {},
): Promise<T> {
  const res = await apiRequestWithMeta<T>(path, options);
  return res.data;
}

export const apiAuth = {
  register(payload: {
    email?: string;
    password: string;
    phone?: string;
    displayName?: string;
    preferredLocale: 'en' | 'am' | 'om';
    isAdultConfirmed: boolean;
    acceptedTermsAndPrivacy: boolean;
    allowLocationInSos?: boolean;
    allowLocationInJourney?: boolean;
  }) {
    return apiRequest<{ requiresEmailVerification: boolean; verificationMethod?: 'phone'; developmentCode?: string; message: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  login(payload: { identifier: string; password: string }) {
    return apiRequest<LoginResponseDto>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  logout() {
    return apiRequest<{ ok: true }>('/auth/logout', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  logoutAll() {
    return apiRequest<{ ok: true }>('/auth/logout-all', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  forgotPhonePassword(phone: string) {
    return apiRequest<{ developmentCode?: string; message: string }>('/auth/forgot-phone-password', { method: 'POST', body: JSON.stringify({ phone }) });
  },
  resetPhonePassword(phone: string, code: string, newPassword: string) {
    return apiRequest<{ reset: true }>('/auth/reset-phone-password', { method: 'POST', body: JSON.stringify({ phone, code, newPassword }) });
  },
  verifyPhone(phone: string, code: string) {
    return apiRequest<{ verified: true }>('/auth/verify-phone', { method: 'POST', body: JSON.stringify({ phone, code }) });
  },
  resendPhone(phone: string) {
    return apiRequest<{ developmentCode?: string; message: string }>('/auth/resend-phone', { method: 'POST', body: JSON.stringify({ phone }) });
  },
  verifyEmail(token: string) {
    return apiRequest<{ verified: true }>('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
  },

  resendVerification(email: string) {
    return apiRequest<{ message: string }>('/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  forgotPassword(email: string) {
    return apiRequest<{ message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  resetPassword(payload: { token: string; newPassword: string }) {
    return apiRequest<{ reset: true }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};

export const apiUsers = {
  getMe() {
    return apiRequest<AuthenticatedUserDto>('/users/me', { method: 'GET' });
  },

  updateProfile(payload: {
    userCategory?: UserCategory | null;
    categoryDetails?: CategoryDetails | null;
    displayName?: string | null;
    city?: string | null;
    subCity?: string | null;
    emergencyNote?: string | null;
    preferredLocale?: 'en' | 'am' | 'om';
    phone?: string | null;
  }) {
    return apiRequest<AuthenticatedUserDto>('/users/me/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  changePassword(payload: { currentPassword: string; newPassword: string }) {
    return apiRequest<{ changed: true }>('/users/me/password', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  deleteAccount(payload: { password: string; reason?: string }) {
    return apiRequest<{ deleted: true }>('/users/me', {
      method: 'DELETE',
      body: JSON.stringify(payload),
    });
  },
};

export const apiPrivacy = {
  getSettings() {
    return apiRequest<PrivacySettingsDto>('/privacy/settings', { method: 'GET' });
  },

  updateSettings(payload: Partial<PrivacySettingsDto>) {
    return apiRequest<PrivacySettingsDto>('/privacy/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  listConsents() {
    return apiRequest<UserConsentRecordDto[]>('/privacy/consents', { method: 'GET' });
  },

  recordConsent(payload: { consentType: string; granted: boolean }) {
    return apiRequest<UserConsentRecordDto>('/privacy/consents', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};

export const apiContacts = {
  list() {
    return apiRequest<TrustedContactsListDto>('/contacts', { method: 'GET' });
  },

  create(payload: {
    name: string;
    relationship: string;
    phone?: string;
    email?: string;
    preferredChannel: NotificationChannel;
    canReceiveSos?: boolean;
    canReceiveJourney?: boolean;
    priorityOrder?: number;
  }) {
    return apiRequest<TrustedContactDto>('/contacts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  update(
    id: string,
    payload: {
      name?: string;
      relationship?: string;
      phone?: string | null;
      email?: string | null;
      preferredChannel?: NotificationChannel;
      canReceiveSos?: boolean;
      canReceiveJourney?: boolean;
      priorityOrder?: number;
    },
  ) {
    return apiRequest<TrustedContactDto>(`/contacts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  remove(id: string) {
    return apiRequest<{ deleted: true }>(`/contacts/${id}`, {
      method: 'DELETE',
    });
  },

  sendVerification(id: string) {
    return apiRequest<{ sent: true; channel: NotificationChannel }>(
      `/contacts/${id}/send-verification`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      },
    );
  },

  sandboxSimulate(id: string, decision: 'ACCEPT' | 'OPT_OUT') {
    return apiRequest<TrustedContactDto>(`/contacts/${id}/sandbox-simulate`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    });
  },

  verifyPublic(payload: { token: string; decision: 'ACCEPT' | 'OPT_OUT' }) {
    return apiRequest<{ status: string }>('/contacts/verify-public', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};

export const apiSos = {
  create(payload: {
    clientAlertUuid: string;
    triggerMode: SosTriggerMode;
    source: SosSource;
    armOnly?: boolean;
    recipientIds?: string[];
    latitude?: number;
    longitude?: number;
    accuracyMeters?: number;
    note?: string;
  }) {
    return apiRequest<SosAlertDetailDto>('/sos', {
      method: 'POST',
      headers: {
        'Idempotency-Key': payload.clientAlertUuid,
      },
      body: JSON.stringify(payload),
    });
  },

  confirm(alertId: string) {
    return apiRequest<SosAlertDetailDto>(`/sos/${alertId}/confirm`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  cancel(alertId: string, reason?: string) {
    return apiRequest<SosAlertDetailDto>(`/sos/${alertId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },

  resolve(alertId: string) {
    return apiRequest<SosAlertDetailDto>(`/sos/${alertId}/resolve`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  list(page = 1, limit = 15) {
    return apiRequest<SosAlertSummaryDto[]>(`/sos?page=${page}&limit=${limit}`, {
      method: 'GET',
    });
  },

  getDetail(alertId: string) {
    return apiRequest<SosAlertDetailDto>(`/sos/${alertId}`, { method: 'GET' });
  },

  sandboxDlr(
    alertId: string,
    payload: {
      recipientId: string;
      outcome: 'DELIVERED' | 'FAILED';
      failureCode?: string;
      failureReason?: string;
    },
  ) {
    return apiRequest<SosAlertDetailDto>(`/sos/${alertId}/sandbox-dlr`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};

export const apiNotifications = {
  async list(page = 1, limit = 25): Promise<{ items: NotificationDto[]; meta?: PaginationMeta }> {
    const res = await apiRequestWithMeta<NotificationDto[]>(
      `/notifications?page=${page}&limit=${limit}`,
      { method: 'GET' },
    );
    return { items: res.data, meta: res.meta };
  },

  markRead(id: string) {
    return apiRequest<NotificationDto>(`/notifications/${id}/read`, {
      method: 'PATCH',
      body: JSON.stringify({}),
    });
  },

  markAllRead() {
    return apiRequest<{ updatedCount: number }>('/notifications/read-all', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  getPreferences() {
    return apiRequest<NotificationPreferenceDto[]>('/notifications/preferences', {
      method: 'GET',
    });
  },

  updatePreference(payload: {
    category: NotificationCategory;
    inAppEnabled?: boolean;
    emailEnabled?: boolean;
    smsEnabled?: boolean;
    neutralPreviewOnly?: boolean;
  }) {
    return apiRequest<NotificationPreferenceDto>('/notifications/preferences', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
};
