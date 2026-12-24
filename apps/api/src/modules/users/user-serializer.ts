import { type CategoryDetails, type UserCategory, AccountStatus as SharedAccountStatus, AuthenticatedUserDto, SupportedLocale } from '@safeher/shared';
import { EncryptionService } from '../../common/crypto/encryption.service';
import {
  AccountStatus,
  PrivacySettings,
  Subscription,
  SubscriptionPlan,
  User,
  UserProfile,
} from '../../generated/prisma/client';

export type UserWithDetails = User & {
  profile: UserProfile | null;
  privacySettings: PrivacySettings | null;
  subscriptions: Array<Subscription & { plan: SubscriptionPlan }>;
};

function safeDecrypt(encryption: EncryptionService, value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  return encryption.decrypt(value);
}

export function serializeAuthenticatedUser(
  user: UserWithDetails,
  encryption: EncryptionService,
): AuthenticatedUserDto {
  return {
    id: user.id,
    email: safeDecrypt(encryption, user.emailEncrypted),
    phone: safeDecrypt(encryption, user.phoneEncrypted),
    isEmailVerified: user.isEmailVerified,
    isPhoneVerified: user.isPhoneVerified,
    isAdultConfirmed: user.isAdultConfirmed,
    accountStatus: user.accountStatus as unknown as SharedAccountStatus,
    preferredLocale: user.preferredLocale as unknown as SupportedLocale,
    createdAt: user.createdAt.toISOString(),
    profile: {
      userCategory: (user.profile?.userCategory as UserCategory | null | undefined) ?? null,
      categoryDetails: user.profile?.categoryDetailsEncrypted
        ? JSON.parse(encryption.decrypt(user.profile.categoryDetailsEncrypted)) as CategoryDetails : null,
      displayName: safeDecrypt(encryption, user.profile?.displayNameEncrypted),
      city: user.profile?.city ?? null,
      subCity: user.profile?.subCity ?? null,
      emergencyNote: safeDecrypt(encryption, user.profile?.emergencyNoteEncrypted),
    },
    privacySettings: {
      allowLocationInSos: user.privacySettings?.allowLocationInSos ?? false,
      allowLocationInJourney: user.privacySettings?.allowLocationInJourney ?? false,
      discreetModeEnabled: user.privacySettings?.discreetModeEnabled ?? false,
      locationRetentionHours: user.privacySettings?.locationRetentionHours ?? 24,
    },
    activePlanCode: user.subscriptions[0]?.plan.code ?? 'FREE',
  };
}

export const USER_DETAILS_INCLUDE = {
  profile: true,
  privacySettings: true,
  subscriptions: {
    where: { status: 'ACTIVE' as const },
    orderBy: { createdAt: 'desc' as const },
    take: 1,
    include: { plan: true },
  },
} as const;
