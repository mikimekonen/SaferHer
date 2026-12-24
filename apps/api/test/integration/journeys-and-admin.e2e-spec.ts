import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { MailService } from '../../src/common/mail/mail.service';
import { PasswordService } from '../../src/common/auth/password.service';
import { JourneyWorker } from '../../src/modules/journeys/journeys.worker';
import { PrismaService } from '../../src/prisma/prisma.service';

describe('Journey lifecycle and administration', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let userToken: string;
  const password = 'SafeHerIntegration2026!';
  const email = randomUUID() + '@example.com';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    const mail = app.get(MailService);
    await request(app.getHttpServer()).post('/api/v1/auth/register')
      .send({ email, password, isAdultConfirmed: true, acceptedTermsAndPrivacy: true }).expect(201);
    const link = mail.getSandboxOutbox().find((record) => record.to === email)?.actionUrl;
    if (!link) throw new Error('Missing sandbox verification link');
    await request(app.getHttpServer()).post('/api/v1/auth/verify-email')
      .send({ token: new URL(link).searchParams.get('token') }).expect(200);
    const login = await request(app.getHttpServer()).post('/api/v1/auth/login')
      .set('X-Client-Platform', 'mobile').send({ identifier: email, password }).expect(200);
    userToken = login.body.data.accessToken;
  });

  afterAll(async () => { if (app) await app.close(); });

  it('creates, checks in, marks overdue and completes a synthetic journey', async () => {
    const auth = 'Bearer ' + userToken;
    const created = await request(app.getHttpServer()).post('/api/v1/journeys').set('Authorization', auth)
      .send({ title: 'Synthetic journey', start: 'Test start', destination: 'Test destination',
        expectedArrivalAt: new Date(Date.now() + 3600000).toISOString(),
        checkinIntervalMinutes: 5, contactIds: [], notifyOnMissed: false }).expect(201);
    const id = created.body.data.id as string;
    await request(app.getHttpServer()).post('/api/v1/journeys/' + id + '/checkin')
      .set('Authorization', auth).expect(201);
    const due = new Date(Date.now() - 60000);
    await prisma.$transaction([
      prisma.journey.update({ where: { id }, data: { nextCheckinDueAt: due } }),
      prisma.journeyCheckin.updateMany({ where: { journeyId: id, status: 'SCHEDULED' }, data: { scheduledAt: due } }),
    ]);
    await app.get(JourneyWorker).process({ name: 'scan' } as never);
    expect((await prisma.journey.findUniqueOrThrow({ where: { id } })).status).toBe('CHECKIN_OVERDUE');
    expect(await prisma.journeyCheckin.count({ where: { journeyId: id, status: 'MISSED' } })).toBe(1);
    await request(app.getHttpServer()).post('/api/v1/journeys/' + id + '/complete')
      .set('Authorization', auth).expect(201);
    expect((await prisma.journey.findUniqueOrThrow({ where: { id } })).status).toBe('COMPLETED');
  });

  it('enforces admin authentication and directory permissions', async () => {
    await request(app.getHttpServer()).get('/api/v1/admin/organizations').expect(401);
    await request(app.getHttpServer()).get('/api/v1/admin/organizations')
      .set('Authorization', 'Bearer ' + userToken).expect(401);
    const adminEmail = randomUUID() + '@example.com';
    const role = await prisma.role.findUniqueOrThrow({ where: { code: 'DIRECTORY_MODERATOR' } });
    const passwordHash = await app.get(PasswordService).hash(password);
    await prisma.administrator.create({ data: { email: adminEmail, fullName: 'Synthetic moderator',
      passwordHash, roles: { create: { roleId: role.id } } } });
    const login = await request(app.getHttpServer()).post('/api/v1/admin/login')
      .send({ email: adminEmail, password }).expect(200);
    const auth = 'Bearer ' + login.body.data.token;
    await request(app.getHttpServer()).get('/api/v1/admin/organizations').set('Authorization', auth).expect(200);
    await request(app.getHttpServer()).get('/api/v1/admin/staff').set('Authorization', auth).expect(403);
  });
});
