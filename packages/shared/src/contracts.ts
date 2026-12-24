import {
  AccountStatus,
  AlertRecipientStatus,
  ConsentType,
  ContactVerificationStatus,
  DeliveryAttemptStatus,
  NotificationCategory,
  NotificationChannel,
  SosAlertStatus,
  SosSource,
  SosTriggerMode,
  SupportedLocale,
} from './enums';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
  requestId: string;
}

export interface ApiErrorDetail {
  field?: string;
  message: string;
}

export interface ApiErrorPayload {
  code: string;
  message: string;
  details?: ApiErrorDetail[];
}

export interface ApiErrorResponse {
  success: false;
  error: ApiErrorPayload;
  requestId: string;
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export const ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  TOKEN_REUSE_DETECTED: 'TOKEN_REUSE_DETECTED',
  CONSENT_REQUIRED: 'CONSENT_REQUIRED',
  INVALID_STATE_TRANSITION: 'INVALID_STATE_TRANSITION',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  EMAIL_NOT_VERIFIED: 'EMAIL_NOT_VERIFIED',
  PHONE_NOT_VERIFIED: 'PHONE_NOT_VERIFIED',
  ACCOUNT_SUSPENDED: 'ACCOUNT_SUSPENDED',
  EMAIL_ALREADY_REGISTERED: 'EMAIL_ALREADY_REGISTERED',
  PHONE_ALREADY_REGISTERED: 'PHONE_ALREADY_REGISTERED',
  ADULT_AGE_REQUIRED: 'ADULT_AGE_REQUIRED',
  INVALID_OR_EXPIRED_TOKEN: 'INVALID_OR_EXPIRED_TOKEN',
  CSRF_VALIDATION_FAILED: 'CSRF_VALIDATION_FAILED',
  CONTACT_LIMIT_REACHED: 'CONTACT_LIMIT_REACHED',
  DUPLICATE_TRUSTED_CONTACT: 'DUPLICATE_TRUSTED_CONTACT',
  SELF_CONTACT_NOT_ALLOWED: 'SELF_CONTACT_NOT_ALLOWED',
  CONTACT_OPTED_OUT: 'CONTACT_OPTED_OUT',
  NO_ELIGIBLE_SOS_RECIPIENTS: 'NO_ELIGIBLE_SOS_RECIPIENTS',
  SOS_IDEMPOTENCY_CONFLICT: 'SOS_IDEMPOTENCY_CONFLICT',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export const USER_CATEGORIES = ['UNIVERSITY_STUDENT', 'COLLEGE_STUDENT', 'EMPLOYED', 'SELF_EMPLOYED', 'ENTREPRENEUR', 'JOB_SEEKER', 'OTHER'] as const;
export type UserCategory = (typeof USER_CATEGORIES)[number];
export interface CategoryDetails {
  institution?: string; fieldOfStudy?: string; studyLevel?: string; campusArea?: string;
  organization?: string; jobCategory?: string; workplaceArea?: string;
  businessName?: string; businessCategory?: string;
}

export interface UserProfileDto {
  userCategory: UserCategory | null;
  categoryDetails: CategoryDetails | null;
  displayName: string | null;
  city: string | null;
  subCity: string | null;
  emergencyNote: string | null;
}

export interface PrivacySettingsDto {
  allowLocationInSos: boolean;
  allowLocationInJourney: boolean;
  discreetModeEnabled: boolean;
  locationRetentionHours: number;
}

export interface UserConsentRecordDto {
  id: string;
  consentType: ConsentType;
  policyVersion: string;
  granted: boolean;
  grantedAt: string;
  revokedAt: string | null;
}

export interface AuthenticatedUserDto {
  id: string;
  email: string | null;
  phone: string | null;
  isEmailVerified: boolean;
  isPhoneVerified: boolean;
  isAdultConfirmed: boolean;
  accountStatus: AccountStatus;
  preferredLocale: SupportedLocale;
  createdAt: string;
  profile: UserProfileDto;
  privacySettings: PrivacySettingsDto;
  activePlanCode: string;
}

export interface LoginResponseDto {
  user: AuthenticatedUserDto;
  accessToken?: string;
  refreshToken?: string;
  expiresInSeconds: number;
}

export interface TrustedContactDto {
  id: string;
  name: string;
  relationship: string;
  phone: string | null;
  email: string | null;
  preferredChannel: NotificationChannel;
  verificationStatus: ContactVerificationStatus;
  canReceiveSos: boolean;
  canReceiveJourney: boolean;
  optedOut: boolean;
  priorityOrder: number;
  lastDeliveryStatus: AlertRecipientStatus | null;
  lastDeliveryAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TrustedContactsListDto {
  contacts: TrustedContactDto[];
  maxContacts: number;
  currentCount: number;
}

export interface NotificationDto {
  id: string;
  category: NotificationCategory;
  channel: NotificationChannel;
  status: string;
  titleKey: string;
  bodyKey: string;
  templateParams: Record<string, unknown> | null;
  providerName: string | null;
  failureReason: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPreferenceDto {
  category: NotificationCategory;
  inAppEnabled: boolean;
  emailEnabled: boolean;
  smsEnabled: boolean;
  pushEnabled: boolean;
  neutralPreviewOnly: boolean;
}

export interface AlertDeliveryAttemptDto {
  id: string;
  attemptNumber: number;
  providerName: string;
  providerMessageId: string | null;
  status: DeliveryAttemptStatus;
  failureCode: string | null;
  failureReason: string | null;
  attemptedAt: string;
  providerAckAt: string | null;
}

export interface AlertRecipientDto {
  id: string;
  trustedContactId: string | null;
  recipientLabelSnapshot: string;
  channel: NotificationChannel;
  deliveryStatus: AlertRecipientStatus;
  attemptCount: number;
  lastAttemptAt: string | null;
  deliveredAt: string | null;
  deliveryAttempts: AlertDeliveryAttemptDto[];
}

export interface SosStateEventDto {
  id: string;
  fromStatus: SosAlertStatus | null;
  toStatus: SosAlertStatus;
  reason: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface SosAlertSummaryDto {
  id: string;
  clientAlertUuid: string;
  journeyId: string | null;
  source: SosSource;
  currentStatus: SosAlertStatus;
  triggerMode: SosTriggerMode;
  locationAttached: boolean;
  accuracyMeters: number | null;
  triggeredAt: string;
  cancelledAt: string | null;
  resolvedAt: string | null;
  recipientCount: number;
}

export interface SosAlertDetailDto extends SosAlertSummaryDto {
  location: { latitude: number; longitude: number } | null;
  note: string | null;
  recipients: AlertRecipientDto[];
  stateEvents: SosStateEventDto[];
}
