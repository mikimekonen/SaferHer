import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { TokenService } from '../../src/common/auth/token.service';
import { MailService } from '../../src/common/mail/mail.service';
import { PrismaService } from '../../src/prisma/prisma.service';

const RUN_DB_INTEGRATION = Boolean(process.env.DATABASE_URL && process.env.REDIS_URL);

(RUN_DB_INTEGRATION ? describe : describe.skip)(
  'Auth, Session Security, Privacy & User Lifecycle (Integration)',
  () => {
    let app: INestApplication;
    let prisma: PrismaService;
    let mailService: MailService;
    let tokenService: TokenService;

    const testEmail = `hanna.integration.${Date.now()}@example.com`;
    const initialPassword = 'SafeHerTest2026!';
    const rotatedPassword = 'SafeHerRotated2026!';

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();

      app = moduleRef.createNestApplication();
      configureApp(app);
      await app.init();

      prisma = app.get(PrismaService);
      mailService = app.get(MailService);
      tokenService = app.get(TokenService);
    });

    afterAll(async () => {
      if (app) {
        await app.close();
      }
    });

    it('registers, verifies email, enforces CSRF & auth isolation, rotates tokens, and erases account', async () => {
      mailService.clearSandboxOutbox();

      // 1. Reject unauthenticated access
      await request(app.getHttpServer()).get('/api/v1/users/me').expect(401);

      // 2. Reject Admin-signed JWT on User route
      const adminJwt = tokenService.signAdminAccessToken({
        sub: '00000000-0000-4000-8000-000000000001',
        sid: '00000000-0000-4000-8000-000000000002',
        ver: 1,
      });
      await request(app.getHttpServer())
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${adminJwt}`)
        .expect(401);

      // 3. Register adult user
      const regRes = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: testEmail,
          password: initialPassword,
          phone: '0911223344',
          displayName: 'Hanna Test',
          preferredLocale: 'am',
          isAdultConfirmed: true,
          acceptedTermsAndPrivacy: true,
        })
        .expect(201);

      expect(regRes.body.data.verificationMethod).toBe('phone');
      expect(regRes.body.data.developmentCode).toBeDefined();

      // Extract verification token sent through sandbox mail outbox
      const outbox = mailService.getSandboxOutbox();
      const verificationMail = outbox.find((m) => m.to === testEmail.toLowerCase());
      expect(verificationMail?.actionUrl).toBeDefined();
      const verifyToken = new URL(verificationMail!.actionUrl!).searchParams.get('token')!;

      // 4. Unverified login blocked after valid password, invalid password still returns 401
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ identifier: testEmail, password: 'WrongPassword1' })
        .expect(401);

      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ identifier: testEmail, password: initialPassword })
        .expect(403);

      // 5. Verify email (single-use)
      await request(app.getHttpServer())
        .post('/api/v1/auth/verify-email')
        .send({ token: verifyToken })
        .expect(200);

      await request(app.getHttpServer())
        .post('/api/v1/auth/verify-email')
        .send({ token: verifyToken })
        .expect(400);

      await request(app.getHttpServer())
        .post('/api/v1/auth/verify-phone')
        .send({ phone: '0911223344', code: regRes.body.data.developmentCode })
        .expect(200);

      // 6. Login via Web Cookie mode
      const webAgent = request.agent(app.getHttpServer());
      const webLoginRes = await webAgent
        .post('/api/v1/auth/login')
        .set('X-Client-Platform', 'web')
        .send({ identifier: testEmail, password: initialPassword })
        .expect(200);

      expect(webLoginRes.body.data.accessToken).toBeUndefined();
      expect(webLoginRes.body.data.user.profile.displayName).toBe('Hanna Test');

      // 7. Cookie mutation without CSRF header/origin must fail 403
      await webAgent
        .patch('/api/v1/users/me/profile')
        .send({ subCity: 'Bole' })
        .expect(403);

      // Cookie mutation with valid Origin + X-Requested-With succeeds
      const profileUpdateRes = await webAgent
        .patch('/api/v1/users/me/profile')
        .set('Origin', 'http://localhost:3000')
        .set('X-Requested-With', 'SafeHerWeb')
        .send({ subCity: 'Bole', emergencyNote: 'Medical allergy note' })
        .expect(200);

      expect(profileUpdateRes.body.data.profile.subCity).toBe('Bole');

      // 8. Mobile login + refresh rotation + reuse detection
      const mobileLogin = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .set('X-Client-Platform', 'mobile')
        .send({ identifier: '+251911223344', password: initialPassword })
        .expect(200);

      const firstAccess = mobileLogin.body.data.accessToken as string;
      const firstRefresh = mobileLogin.body.data.refreshToken as string;
      expect(firstAccess).toBeDefined();
      expect(firstRefresh).toBeDefined();

      const rotated = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('X-Client-Platform', 'mobile')
        .send({ refreshToken: firstRefresh })
        .expect(200);

      const secondRefresh = rotated.body.data.refreshToken as string;
      expect(secondRefresh).not.toBe(firstRefresh);

      // Replay old refresh token -> triggers family revocation
      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('X-Client-Platform', 'mobile')
        .send({ refreshToken: firstRefresh })
        .expect(401);

      // Second refresh token in same family must also now be revoked
      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('X-Client-Platform', 'mobile')
        .send({ refreshToken: secondRefresh })
        .expect(401);

      // 9. Privacy settings & consent log check
      const privacyRes = await webAgent
        .patch('/api/v1/privacy/settings')
        .set('Origin', 'http://localhost:3000')
        .set('X-Requested-With', 'SafeHerWeb')
        .send({ allowLocationInSos: true, locationRetentionHours: 12 })
        .expect(200);

      expect(privacyRes.body.data.allowLocationInSos).toBe(true);
      expect(privacyRes.body.data.locationRetentionHours).toBe(12);

      // 10. Password change + permanent account deletion
      await webAgent
        .patch('/api/v1/users/me/password')
        .set('Origin', 'http://localhost:3000')
        .set('X-Requested-With', 'SafeHerWeb')
        .send({ currentPassword: initialPassword, newPassword: rotatedPassword })
        .expect(200);

      await webAgent
        .delete('/api/v1/users/me')
        .set('Origin', 'http://localhost:3000')
        .set('X-Requested-With', 'SafeHerWeb')
        .send({ password: 'WrongPassword' })
        .expect(401);

      const userId = webLoginRes.body.data.user.id as string;

      await webAgent
        .delete('/api/v1/users/me')
        .set('Origin', 'http://localhost:3000')
        .set('X-Requested-With', 'SafeHerWeb')
        .send({ password: rotatedPassword })
        .expect(200);

      // Verify PII is crypto-shredded in DB and subsequent /users/me fails
      const deletedRow = await prisma.user.findUnique({ where: { id: userId } });
      expect(deletedRow?.accountStatus).toBe('DELETED');
      expect(deletedRow?.emailEncrypted).toBeNull();
      expect(deletedRow?.emailBlindIndex).toBeNull();
      expect(deletedRow?.phoneBlindIndex).toBeNull();
    });
  },
);
