import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { MailService } from '../../src/common/mail/mail.service';
import { PrismaService } from '../../src/prisma/prisma.service';

const RUN_DB_INTEGRATION = Boolean(process.env.DATABASE_URL && process.env.REDIS_URL);

async function pollUntilSettled(
  app: INestApplication,
  token: string,
  alertId: string,
  terminalStatuses: string[],
  timeoutMs = 10_000,
) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/sos/${alertId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    if (terminalStatuses.includes(res.body.data.currentStatus)) {
      return res.body.data;
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for alert ${alertId} to settle`);
}

(RUN_DB_INTEGRATION ? describe : describe.skip)(
  'SOS Alert State Machine, Idempotency, Failure Delivery & Notifications (Integration)',
  () => {
    let app: INestApplication;
    let prisma: PrismaService;
    let mailService: MailService;

    let tokenOwner = '';
    let tokenOther = '';
    const password = 'SafeHerSosTest2026!';
    const ownerEmail = `sos.owner.${Date.now()}@example.com`;
    const otherEmail = `sos.other.${Date.now()}@example.com`;

    async function setupUser(email: string): Promise<string> {
      mailService.clearSandboxOutbox();
      await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email,
          password,
          isAdultConfirmed: true,
          acceptedTermsAndPrivacy: true,
          allowLocationInSos: false,
        })
        .expect(201);

      const verifyMail = mailService.getSandboxOutbox().find((m) => m.to === email.toLowerCase());
      const verifyToken = new URL(verifyMail!.actionUrl!).searchParams.get('token')!;
      await request(app.getHttpServer())
        .post('/api/v1/auth/verify-email')
        .send({ token: verifyToken })
        .expect(200);

      const login = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .set('X-Client-Platform', 'mobile')
        .send({ identifier: email, password })
        .expect(200);

      return login.body.data.accessToken as string;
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

      tokenOwner = await setupUser(ownerEmail);
      tokenOther = await setupUser(otherEmail);
    });

    afterAll(async () => {
      if (app) {
        await app.close();
      }
    });

    it('handles idempotent offline replay, honest partial/failed delivery, SMS provider-acceptance vs DLR, grace cancel, and notifications', async () => {
      // 1. Add and verify 3 contacts: Email success, Email failure, and SMS provider-accepted
      const emailOk = `ok.contact.${Date.now()}@example.com`;
      const emailFail = `fail-delivery@example.com`;
      const smsPhone = '+251911224466';

      const cOk = await request(app.getHttpServer())
        .post('/api/v1/contacts')
        .set('Authorization', `Bearer ${tokenOwner}`)
        .send({ name: 'Abeba Ok', relationship: 'Sister', email: emailOk, preferredChannel: 'EMAIL' })
        .expect(201);

      const cFail = await request(app.getHttpServer())
        .post('/api/v1/contacts')
        .set('Authorization', `Bearer ${tokenOwner}`)
        .send({ name: 'Failing Email', relationship: 'Friend', email: emailFail, preferredChannel: 'EMAIL' })
        .expect(201);

      const cSms = await request(app.getHttpServer())
        .post('/api/v1/contacts')
        .set('Authorization', `Bearer ${tokenOwner}`)
        .send({ name: 'Sms Contact', relationship: 'Aunt', phone: smsPhone, preferredChannel: 'SMS' })
        .expect(201);

      // Sandbox-accept all 3
      for (const cid of [cOk.body.data.id, cFail.body.data.id, cSms.body.data.id]) {
        await request(app.getHttpServer())
          .post(`/api/v1/contacts/${cid}/sandbox-simulate`)
          .set('Authorization', `Bearer ${tokenOwner}`)
          .send({ decision: 'ACCEPT' })
          .expect(200);
      }

      // 2. Grace cancel test (ARMED -> CANCELLED, zero external sends)
      const armedUuid = randomUUID();
      const armedRes = await request(app.getHttpServer())
        .post('/api/v1/sos')
        .set('Authorization', `Bearer ${tokenOwner}`)
        .send({
          clientAlertUuid: armedUuid,
          triggerMode: 'HOLD_BUTTON',
          source: 'WEB',
          armOnly: true,
        })
        .expect(201);

      expect(armedRes.body.data.currentStatus).toBe('ARMED');

      const cancelledRes = await request(app.getHttpServer())
        .post(`/api/v1/sos/${armedRes.body.data.id}/cancel`)
        .set('Authorization', `Bearer ${tokenOwner}`)
        .send({ reason: 'Accidental press' })
        .expect(200);
      expect(cancelledRes.body.data.currentStatus).toBe('CANCELLED');

      // 3. Location consent gate: even if lat/lng sent while allowLocationInSos=false, location is stripped
      const syncUuid = randomUUID();
      const createRes = await request(app.getHttpServer())
        .post('/api/v1/sos')
        .set('Authorization', `Bearer ${tokenOwner}`)
        .set('Idempotency-Key', syncUuid)
        .send({
          clientAlertUuid: syncUuid,
          triggerMode: 'HOLD_BUTTON',
          source: 'WEB_OFFLINE_SYNC',
          recipientIds: [cOk.body.data.id, cFail.body.data.id],
          latitude: 9.03,
          longitude: 38.74,
        })
        .expect(201);

      const alertId = createRes.body.data.id as string;
      expect(createRes.body.data.locationAttached).toBe(false);

      // 4. Duplicate offline replay with identical UUID returns 200 without duplicating alert
      const replayRes = await request(app.getHttpServer())
        .post('/api/v1/sos')
        .set('Authorization', `Bearer ${tokenOwner}`)
        .set('Idempotency-Key', syncUuid)
        .send({
          clientAlertUuid: syncUuid,
          triggerMode: 'HOLD_BUTTON',
          source: 'WEB_OFFLINE_SYNC',
          recipientIds: [cOk.body.data.id, cFail.body.data.id],
        })
        .expect(200);

      expect(replayRes.body.data.id).toBe(alertId);

      // 5. Wait for BullMQ worker to settle -> PARTIALLY_DELIVERED (one DELIVERED, one MAILBOX_UNAVAILABLE FAILED)
      const settled = await pollUntilSettled(app, tokenOwner, alertId, [
        'PARTIALLY_DELIVERED',
        'DELIVERED',
        'FAILED',
      ]);
      expect(settled.currentStatus).toBe('PARTIALLY_DELIVERED');
      const failedRecipient = settled.recipients.find(
        (r: { deliveryStatus: string }) => r.deliveryStatus === 'FAILED',
      );
      expect(failedRecipient.deliveryAttempts[0].failureCode).toBe('MAILBOX_UNAVAILABLE');

      // 6. Cross-user IDOR on SOS detail must return 404
      await request(app.getHttpServer())
        .get(`/api/v1/sos/${alertId}`)
        .set('Authorization', `Bearer ${tokenOther}`)
        .expect(404);

      // 7. SMS-only alert stops at PROVIDER_ACCEPTED until DLR webhook arrives
      const smsUuid = randomUUID();
      const smsAlertRes = await request(app.getHttpServer())
        .post('/api/v1/sos')
        .set('Authorization', `Bearer ${tokenOwner}`)
        .send({
          clientAlertUuid: smsUuid,
          triggerMode: 'KEYBOARD_CONFIRM',
          source: 'WEB',
          recipientIds: [cSms.body.data.id],
        })
        .expect(201);

      const smsAlertId = smsAlertRes.body.data.id as string;
      const smsSettled = await pollUntilSettled(app, tokenOwner, smsAlertId, [
        'PROVIDER_ACCEPTED',
        'DELIVERED',
        'FAILED',
      ]);
      expect(smsSettled.currentStatus).toBe('PROVIDER_ACCEPTED');

      const smsRecipientId = smsSettled.recipients[0].id as string;
      const dlrDelivered = await request(app.getHttpServer())
        .post(`/api/v1/sos/${smsAlertId}/sandbox-dlr`)
        .set('Authorization', `Bearer ${tokenOwner}`)
        .send({ recipientId: smsRecipientId, outcome: 'DELIVERED' })
        .expect(200);

      expect(dlrDelivered.body.data.currentStatus).toBe('DELIVERED');

      // 8. Check In-App notifications were recorded
      const notifRes = await request(app.getHttpServer())
        .get('/api/v1/notifications')
        .set('Authorization', `Bearer ${tokenOwner}`)
        .expect(200);
      expect(notifRes.body.data.length).toBeGreaterThanOrEqual(2);

      // Verify state timeline exists in DB
      const eventsCount = await prisma.sosStateEvent.count({ where: { alertId } });
      expect(eventsCount).toBeGreaterThanOrEqual(3);
    });
  },
);
