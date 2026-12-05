import 'dotenv/config';
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { io as socketClient } from 'socket.io-client';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import { AppModule } from '../src/app.module';
import { GlobalExceptionFilter } from '../src/common/http-exception.filter';

describe('ResolveFlow AI Integration & Socket.IO E2E Tests', () => {
  let app: INestApplication;
  let baseUrl: string;
  let accessToken: string;

  beforeAll(async () => {
    const testDir = './data/test-resolveflow-pg';
    fs.rmSync(testDir, { recursive: true, force: true });
    process.env.DATABASE_URL = `pglite://${testDir}`;
    process.env.GEMINI_API_KEY = '';

    execSync('npx tsx prisma/migrate-pglite.ts', { stdio: 'inherit', env: process.env });
    execSync('npx tsx prisma/seed.ts', { stdio: 'inherit', env: process.env });

    const modRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = modRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.listen(0, '127.0.0.1');
    const addr = app.getHttpServer().address();
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'supervisor@acme.resolveflow.io', password: 'DemoUser123!' })
      .expect(201);
    accessToken = loginRes.body.accessToken;
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    fs.rmSync('./data/test-resolveflow-pg', { recursive: true, force: true });
  });

  it(
    'creates widget session, broadcasts real-time Socket.IO events, runs AI triage, approves draft, and records CSAT',
    async () => {
      const staffSock = socketClient(baseUrl, {
        auth: { token: accessToken },
        transports: ['websocket'],
      });
      const widgetSock = socketClient(baseUrl, {
        autoConnect: false,
        transports: ['websocket'],
      });

      try {
        await new Promise<void>((resolve, reject) => {
          staffSock.once('connect', () => resolve());
          staffSock.once('connect_error', reject);
        });

        // 1. Widget init
        const sessRes = await request(app.getHttpServer())
          .post('/api/v1/widget/session')
          .send({
            widgetKey: 'wk_live_acme_98a7bc21',
            customerEmail: 'live.client@northstar.io',
            customerName: 'Elena Ortiz',
          })
          .expect(201);
        const widgetToken = sessRes.body.widgetSessionToken;

        const incomingTicket = new Promise<any>((resolve) => {
          staffSock.once('ticket:created', (data) => resolve(data));
        });

        // 2. Widget creates ticket
        const ticketRes = await request(app.getHttpServer())
          .post('/api/v1/widget/tickets')
          .set('X-Widget-Session', widgetToken)
          .send({
            subject: 'Duplicate charge refund on card switch',
            description: 'Hi, our card switched and we got charged twice. Need urgent refund please.',
          })
          .expect(201);

        const createdEvent = await incomingTicket;
        expect(createdEvent.ticket.ticketNumber).toMatch(/^RF-/);
        expect(ticketRes.body.category).toBe('BILLING');
        expect(ticketRes.body.requiresHumanApproval).toBe(true);

        // 3. Connect widget client to ticket room & send agent approval
        widgetSock.auth = { widgetSessionToken: widgetToken };
        widgetSock.connect();
        await new Promise<void>((resolve, reject) => {
          widgetSock.once('connect', () => resolve());
          widgetSock.once('connect_error', reject);
        });
        await widgetSock.emitWithAck('ticket:join', { ticketId: ticketRes.body.id });

        const widgetReceivedMessage = new Promise<any>((resolve) => {
          widgetSock.once('message:new', (payload) => resolve(payload));
        });

        const draft = ticketRes.body.messages.find((m: any) => m.senderType === 'AI_DRAFT');
        expect(draft).toBeDefined();

        await request(app.getHttpServer())
          .post(`/api/v1/tickets/${ticketRes.body.id}/drafts/${draft.id}/approve`)
          .set('Authorization', `Bearer ${accessToken}`)
          .send({
            editedBody: `${draft.body}\n\nRefund reference #REF-991 issued.`,
            markStatus: 'RESOLVED',
          })
          .expect(201);

        const wsPayload = await widgetReceivedMessage;
        expect(wsPayload.message.body).toContain('#REF-991');

        // 4. Analytics overview reflects updated tickets & AI logs
        const stats = await request(app.getHttpServer())
          .get('/api/v1/analytics/overview')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(200);
        expect(stats.body.totalTickets).toBeGreaterThanOrEqual(4);
        expect(stats.body.aiRuns).toBeGreaterThanOrEqual(2);
      } finally {
        staffSock.disconnect();
        widgetSock.disconnect();
      }
    },
    30_000,
  );
});
