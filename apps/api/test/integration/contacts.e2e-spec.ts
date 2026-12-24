import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { MailService } from '../../src/common/mail/mail.service';
import { PrismaService } from '../../src/prisma/prisma.service';

const RUN_DB_INTEGRATION = Boolean(process.env.DATABASE_URL && process.env.REDIS_URL);

(RUN_DB_INTEGRATION ? describe : describe.skip)(
  'Trusted Contacts CRUD, Consent Opt-In/Out & Cross-User IDOR Prevention (Integration)',
  () => {
    let app: INestApplication;
    let prisma: PrismaService;
    let mailService: MailService;

    let tokenA = '';
    let tokenB = '';
    const password = 'SafeHerContactTest2026!';
    const emailA = `owner.a.${Date.now()}@example.com`;
    const emailB = `owner.b.${Date.now()}@example.com`;

    async function registerVerifyAndLogin(email: string): Promise<string> {
      mailService.clearSandboxOutbox();
      await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email,
          password,
          isAdultConfirmed: true,
          acceptedTermsAndPrivacy: true,
        })
        .expect(201);

      const invite = mailService.getSandboxOutbox().find((m) => m.to === email.toLowerCase());
      const verifyToken = new URL(invite!.actionUrl!).searchParams.get('token')!;

      await request(app.getHttpServer())
        .post('/api/v1/auth/verify-email')
        .send({ token: verifyToken })
        .expect(200);

      const loginRes = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .set('X-Client-Platform', 'mobile')
        .send({ identifier: email, password })
        .expect(200);

      return loginRes.body.data.accessToken as string;
    }

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();

      app = moduleRef.createNestApplication();
      configureApp(app);
      await app.init();

      prisma = app.get(PrismaService);
      mailService = app.get(MailService);

      tokenA = await registerVerifyAndLogin(emailA);
      tokenB = await registerVerifyAndLogin(emailB);
    });

    afterAll(async () => {
      if (app) {
        await app.close();
      }
    });

    it('creates encrypted contacts, verifies opt-in/opt-out, enforces Free quota, and blocks cross-user IDOR', async () => {
      mailService.clearSandboxOutbox();
      const contactEmail = `selam.contact.${Date.now()}@example.com`;

      // 1. User A creates a trusted contact
      const createRes = await request(app.getHttpServer())
        .post('/api/v1/contacts')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Selamawit Test',
          relationship: 'Sister',
          email: contactEmail,
          phone: '0911223355',
          preferredChannel: 'EMAIL',
          priorityOrder: 1,
        })
        .expect(201);

      const contactId = createRes.body.data.id as string;
      expect(createRes.body.data.verificationStatus).toBe('PENDING_VERIFICATION');

      // Ensure PII is encrypted at rest in DB
      const dbRow = await prisma.trustedContact.findUnique({ where: { id: contactId } });
      expect(dbRow?.nameEncrypted).not.toContain('Selamawit');
      expect(dbRow?.emailEncrypted).not.toContain(contactEmail);

      // 2. Contact accepts verification via public token
      const invite = mailService
        .getSandboxOutbox()
        .find((m) => m.to === contactEmail.toLowerCase());
      const inviteToken = new URL(invite!.actionUrl!).searchParams.get('token')!;

      await request(app.getHttpServer())
        .post('/api/v1/contacts/verify-public')
        .send({ token: inviteToken, decision: 'ACCEPT' })
        .expect(200);

      const verifiedRead = await request(app.getHttpServer())
        .get(`/api/v1/contacts/${contactId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      expect(verifiedRead.body.data.verificationStatus).toBe('VERIFIED');

      // 3. User B attempts cross-user IDOR on every endpoint -> all must return 404
      await request(app.getHttpServer())
        .get(`/api/v1/contacts/${contactId}`)
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(404);

      await request(app.getHttpServer())
        .patch(`/api/v1/contacts/${contactId}`)
        .set('Authorization', `Bearer ${tokenB}`)
        .send({ name: 'Hijacked' })
        .expect(404);

      await request(app.getHttpServer())
        .post(`/api/v1/contacts/${contactId}/send-verification`)
        .set('Authorization', `Bearer ${tokenB}`)
        .send({})
        .expect(404);

      await request(app.getHttpServer())
        .delete(`/api/v1/contacts/${contactId}`)
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(404);

      // 4. Duplicate email for User A rejected
      await request(app.getHttpServer())
        .post('/api/v1/contacts')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Duplicate',
          relationship: 'Friend',
          email: contactEmail,
          preferredChannel: 'EMAIL',
        })
        .expect(409);

      // 5. Opt-out flow
      mailService.clearSandboxOutbox();
      const optOutEmail = `optout.contact.${Date.now()}@example.com`;
      const secondRes = await request(app.getHttpServer())
        .post('/api/v1/contacts')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Meron Test',
          relationship: 'Colleague',
          email: optOutEmail,
          preferredChannel: 'EMAIL',
        })
        .expect(201);

      const secondId = secondRes.body.data.id as string;
      const optInvite = mailService
        .getSandboxOutbox()
        .find((m) => m.to === optOutEmail.toLowerCase());
      const optToken = new URL(optInvite!.actionUrl!).searchParams.get('token')!;

      await request(app.getHttpServer())
        .post('/api/v1/contacts/verify-public')
        .send({ token: optToken, decision: 'OPT_OUT' })
        .expect(200);

      await request(app.getHttpServer())
        .post(`/api/v1/contacts/${secondId}/send-verification`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({})
        .expect(403);

      // 6. Enforce Free tier quota (max 5 trusted contacts)
      for (let i = 3; i <= 5; i += 1) {
        await request(app.getHttpServer())
          .post('/api/v1/contacts')
          .set('Authorization', `Bearer ${tokenA}`)
          .send({
            name: `Contact ${i}`,
            relationship: 'Friend',
            email: `c${i}.${Date.now()}@example.com`,
            preferredChannel: 'EMAIL',
          })
          .expect(201);
      }

      await request(app.getHttpServer())
        .post('/api/v1/contacts')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Over Quota',
          relationship: 'Friend',
          email: `over.${Date.now()}@example.com`,
          preferredChannel: 'EMAIL',
        })
        .expect(403);
    });
  },
);
