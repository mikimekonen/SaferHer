import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import * as argon2 from 'argon2';
import { PrismaClient, ActorType } from '../src/generated/prisma/client';
import { AdminRoleCode } from '@safeher/shared';

async function main() {
  const { DATABASE_URL, ADMIN_BOOTSTRAP_EMAIL, ADMIN_BOOTSTRAP_PASSWORD, ADMIN_BOOTSTRAP_NAME } = process.env;
  if (!DATABASE_URL || !ADMIN_BOOTSTRAP_EMAIL || !ADMIN_BOOTSTRAP_NAME ||
    !ADMIN_BOOTSTRAP_PASSWORD || ADMIN_BOOTSTRAP_PASSWORD.length < 12 ||
    !/[a-z]/.test(ADMIN_BOOTSTRAP_PASSWORD) || !/[A-Z]/.test(ADMIN_BOOTSTRAP_PASSWORD) || !/[0-9]/.test(ADMIN_BOOTSTRAP_PASSWORD) ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ADMIN_BOOTSTRAP_EMAIL)) {
    throw new Error('Set the database URL and valid bootstrap email, name and strong password in the environment.');
  }
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL }) });
  try {
    const passwordHash = await argon2.hash(ADMIN_BOOTSTRAP_PASSWORD, { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1 });
    await prisma.$transaction(async (tx) => {
      if (await tx.administrator.count()) throw new Error('Bootstrap is only available before any administrator exists.');
      const role = await tx.role.findUnique({ where: { code: AdminRoleCode.SUPER_ADMIN } });
      if (!role) throw new Error('Seed the role catalog first.');
      const admin = await tx.administrator.create({ data: {
        email: ADMIN_BOOTSTRAP_EMAIL.trim().toLowerCase(), fullName: ADMIN_BOOTSTRAP_NAME.trim(), passwordHash,
        roles: { create: { roleId: role.id } },
      } });
      await tx.auditLog.create({ data: { actorType: ActorType.SYSTEM, action: 'ADMIN_BOOTSTRAPPED', targetType: 'ADMINISTRATOR', targetId: admin.id } });
    }, { isolationLevel: 'Serializable' });
    console.log('Initial administrator created.');
  } finally { await prisma.$disconnect(); }
}
main().catch(() => { console.error('Administrator bootstrap failed. Check configuration, role seed and existing administrators.'); process.exitCode = 1; });
