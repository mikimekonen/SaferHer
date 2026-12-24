import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, SupportCategory, VerificationStatus } from '../src/generated/prisma/client';
import { AdminPermission, AdminRoleCode, SubscriptionPlanCode } from '@safeher/shared';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL is required to run database seed');
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

const PERMISSION_CATALOG: Array<{ code: AdminPermission; module: string; description: string }> = [
  { code: AdminPermission.DIRECTORY_READ, module: 'directory', description: 'View directory records and verification history' },
  { code: AdminPermission.DIRECTORY_WRITE, module: 'directory', description: 'Create and update support directory organizations' },
  { code: AdminPermission.DIRECTORY_VERIFY, module: 'directory', description: 'Verify or revoke verification on directory entries' },
  { code: AdminPermission.DIRECTORY_SUSPEND, module: 'directory', description: 'Suspend inaccurate or unsafe directory entries' },
  { code: AdminPermission.CONTENT_MANAGE, module: 'content', description: 'Manage public multilingual informational copy' },
  { code: AdminPermission.SUPPORT_READ_USER_META, module: 'support', description: 'View non-private user metadata (no private safety records)' },
  { code: AdminPermission.SUPPORT_MANAGE_ACCOUNT, module: 'support', description: 'Suspend or restore abusive user accounts' },
  { code: AdminPermission.ANALYTICS_READ_AGGREGATED, module: 'analytics', description: 'View anonymized operational metrics' },
  { code: AdminPermission.ADMIN_MANAGE_STAFF, module: 'admin', description: 'Create and manage administrator accounts' },
  { code: AdminPermission.ADMIN_MANAGE_ROLES, module: 'admin', description: 'Manage roles and granular permissions' },
  { code: AdminPermission.AUDIT_READ, module: 'audit', description: 'Inspect immutable administrative audit logs' },
  { code: AdminPermission.PLATFORM_CONFIGURE, module: 'platform', description: 'Configure system-level platform settings' },
];

const ROLE_DEFINITIONS: Array<{
  code: AdminRoleCode;
  description: string;
  permissions: AdminPermission[];
}> = [
  {
    code: AdminRoleCode.SUPER_ADMIN,
    description: 'Full administrative governance without access to private user journeys or SOS locations',
    permissions: Object.values(AdminPermission),
  },
  {
    code: AdminRoleCode.DIRECTORY_MODERATOR,
    description: 'Manages and verifies support organizations in Addis Ababa and Ethiopia',
    permissions: [
      AdminPermission.DIRECTORY_READ,
      AdminPermission.DIRECTORY_WRITE,
      AdminPermission.DIRECTORY_VERIFY,
      AdminPermission.DIRECTORY_SUSPEND,
    ],
  },
  {
    code: AdminRoleCode.SUPPORT_AGENT,
    description: 'Handles user account status inquiries without viewing private contacts or coordinates',
    permissions: [
      AdminPermission.DIRECTORY_READ,
      AdminPermission.SUPPORT_READ_USER_META,
      AdminPermission.SUPPORT_MANAGE_ACCOUNT,
    ],
  },
  {
    code: AdminRoleCode.OPERATIONS_ANALYST,
    description: 'Reviews aggregated k-anonymized operational metrics',
    permissions: [AdminPermission.DIRECTORY_READ, AdminPermission.ANALYTICS_READ_AGGREGATED],
  },
  {
    code: AdminRoleCode.CONTENT_EDITOR,
    description: 'Maintains multilingual informational content',
    permissions: [AdminPermission.DIRECTORY_READ, AdminPermission.CONTENT_MANAGE],
  },
];

async function seedRbac(): Promise<void> {
  const permissionIdsByCode = new Map<string, string>();
  for (const perm of PERMISSION_CATALOG) {
    const upserted = await prisma.permission.upsert({
      where: { code: perm.code },
      update: { module: perm.module, description: perm.description },
      create: perm,
    });
    permissionIdsByCode.set(upserted.code, upserted.id);
  }

  for (const roleDef of ROLE_DEFINITIONS) {
    const role = await prisma.role.upsert({
      where: { code: roleDef.code },
      update: { description: roleDef.description, isSystemRole: true },
      create: {
        code: roleDef.code,
        description: roleDef.description,
        isSystemRole: true,
      },
    });

    for (const permCode of roleDef.permissions) {
      const permissionId = permissionIdsByCode.get(permCode);
      if (!permissionId) continue;
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId } },
        update: {},
        create: { roleId: role.id, permissionId },
      });
    }
  }
}

async function seedPlans(): Promise<void> {
  const plans = [
    {
      code: SubscriptionPlanCode.FREE,
      nameEn: 'Essential Safety (Free)',
      nameAm: 'መሰረታዊ ደህንነት (ነፃ)',
      nameOm: 'Nageenya Bu’uuraa (Bilisa)',
      priceEtb: 0,
      durationDays: null,
      featureLimits: { maxTrustedContacts: 5, sosIncluded: true, journeysIncluded: true },
    },
    {
      code: SubscriptionPlanCode.PREMIUM_MONTHLY,
      nameEn: 'Monthly Premium',
      nameAm: 'ወርሃዊ ፕሪሚየም',
      nameOm: 'Piriimiyeemii Ji’aa',
      priceEtb: 100,
      durationDays: 30,
      featureLimits: { maxTrustedContacts: 15, sosIncluded: true, journeysIncluded: true, prioritySupport: true },
    },
    {
      code: SubscriptionPlanCode.PREMIUM_SIX_MONTH,
      nameEn: 'Six-Month Premium',
      nameAm: 'የ6 ወር ፕሪሚየም',
      nameOm: 'Piriimiyeemii Ji’a 6',
      priceEtb: 500,
      durationDays: 180,
      featureLimits: { maxTrustedContacts: 15, sosIncluded: true, journeysIncluded: true, prioritySupport: true },
    },
    {
      code: SubscriptionPlanCode.PREMIUM_ANNUAL,
      nameEn: 'Annual Premium',
      nameAm: 'ዓመታዊ ፕሪሚየም',
      nameOm: 'Piriimiyeemii Waggaa',
      priceEtb: 1000,
      durationDays: 365,
      featureLimits: { maxTrustedContacts: 20, sosIncluded: true, journeysIncluded: true, prioritySupport: true },
    },
  ];

  for (const plan of plans) {
    await prisma.subscriptionPlan.upsert({
      where: { code: plan.code },
      update: {
        nameEn: plan.nameEn,
        nameAm: plan.nameAm,
        nameOm: plan.nameOm,
        priceEtb: plan.priceEtb,
        durationDays: plan.durationDays,
        featureLimits: plan.featureLimits,
      },
      create: plan,
    });
  }
}

async function seedDemoDirectoryEntries(): Promise<void> {
  const existingCount = await prisma.supportOrganization.count({ where: { isDemoEntry: true } });
  if (existingCount > 0) {
    return;
  }

  // Strictly fictional sandbox placeholders so real organizations/numbers are never fabricated.
  const demoBoleId = '11111111-1111-4111-8111-111111111101';
  const demoKirkosId = '11111111-1111-4111-8111-111111111102';

  await prisma.supportOrganization.create({
    data: {
      id: demoBoleId,
      nameEn: '[DEMO] Bole Women Legal & Counseling Center (Placeholder)',
      nameAm: '[ሙከራ] ቦሌ የሴቶች የሕግ እና ምክር ማዕከል',
      nameOm: '[DEMO] Wiirtuu Gorsa Seeraa Dubartootaa Boolee',
      category: SupportCategory.LEGAL_AID,
      descriptionEn:
        'Fictional sandbox placeholder for testing support directory filters and verification workflows. Replace with verified partner organizations before launch.',
      city: 'Addis Ababa',
      subCity: 'Bole',
      addressText: 'Bole Sub-City Sample Street (Demo Entry)',
      phoneNumbers: ['+251900000101'],
      languagesSupported: ['am', 'om', 'en'],
      operatingHours: 'Mon-Fri 08:30-17:00 EAT (Sandbox Demo)',
      verificationStatus: VerificationStatus.UNVERIFIED,
      isDemoEntry: true,
      services: {
        create: [
          {
            serviceType: 'LEGAL_CONSULTATION',
            titleEn: 'Initial Legal Information Session (Demo)',
            isFree: true,
            requiresAppointment: true,
          },
        ],
      },
    },
  });

  await prisma.supportOrganization.create({
    data: {
      id: demoKirkosId,
      nameEn: '[DEMO] Kirkos Safe Referral Desk (Placeholder)',
      nameAm: '[ሙከራ] ቂርቆስ የድጋፍ ማስተላለፊያ ማዕከል',
      nameOm: '[DEMO] Bakka Deeggarsa Qirqoos',
      category: SupportCategory.COUNSELING,
      descriptionEn:
        'Fictional sandbox placeholder demonstrating PostGIS proximity search in Kirkos Sub-City.',
      city: 'Addis Ababa',
      subCity: 'Kirkos',
      addressText: 'Kirkos Sub-City Sample Avenue (Demo Entry)',
      phoneNumbers: ['+251900000102'],
      languagesSupported: ['am', 'en'],
      operatingHours: 'Mon-Sat 09:00-18:00 EAT (Sandbox Demo)',
      verificationStatus: VerificationStatus.UNVERIFIED,
      isDemoEntry: true,
      services: {
        create: [
          {
            serviceType: 'PSYCHOSOCIAL_SUPPORT',
            titleEn: 'Confidential Peer Support Intake (Demo)',
            isFree: true,
            requiresAppointment: false,
          },
        ],
      },
    },
  });

  // Populate PostGIS geography(Point, 4326) safely via parameterized SQL
  await prisma.$executeRaw`
    UPDATE support_organizations
    SET location = ST_SetSRID(ST_MakePoint(38.7892, 8.9974), 4326)::geography
    WHERE id = ${demoBoleId}::uuid
  `;
  await prisma.$executeRaw`
    UPDATE support_organizations
    SET location = ST_SetSRID(ST_MakePoint(38.7525, 9.0108), 4326)::geography
    WHERE id = ${demoKirkosId}::uuid
  `;
}

async function main(): Promise<void> {
  await seedRbac();
  await seedPlans();
  await seedDemoDirectoryEntries();
  console.log('SafeHer baseline seed completed (RBAC, ETB plans, fictional demo directory entries).');
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
