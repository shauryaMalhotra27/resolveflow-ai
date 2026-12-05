import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { PGlite } from '@electric-sql/pglite';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaPGlite } from 'pglite-prisma-adapter';
import { PrismaClient } from '../generated/prisma/client';

async function main() {
  const dbUrl = process.env.DATABASE_URL ?? 'pglite://./data/resolveflow-pg';
  let prisma: PrismaClient;
  let pgLite: PGlite | undefined;
  let pgPool: Pool | undefined;

  if (dbUrl.startsWith('pglite://')) {
    const dir = dbUrl.replace('pglite://', '');
    fs.mkdirSync(path.dirname(dir), { recursive: true });
    pgLite = new PGlite(dir);
    await pgLite.waitReady;
    prisma = new PrismaClient({ adapter: new PrismaPGlite(pgLite) as any });
  } else {
    pgPool = new Pool({ connectionString: dbUrl });
    prisma = new PrismaClient({ adapter: new PrismaPg(pgPool) as any });
  }

  const existing = await prisma.organization.findUnique({ where: { slug: 'acme-cloud' } });
  if (existing) {
    console.log('Seed skipped: Acme Cloud SaaS already initialized');
    await prisma.$disconnect();
    if (pgPool) await pgPool.end();
    if (pgLite) await pgLite.close();
    return;
  }

  const pwHash = await bcrypt.hash('DemoUser123!', 10);

  const org = await prisma.organization.create({
    data: {
      name: 'Acme Cloud SaaS',
      slug: 'acme-cloud',
      widgetKey: 'wk_live_acme_98a7bc21',
      supportEmail: 'support@acme-cloud.resolveflow.local',
      ticketSeq: 1005,
      aiAutoTriageEnabled: true,
      aiConfidenceThreshold: 0.72,
      allowedOrigins: ['http://localhost:3003'],
    },
  });

  const admin = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: 'admin@acme.resolveflow.io',
      passwordHash: pwHash,
      fullName: 'Clara Morales',
      role: 'ADMIN',
      isOnline: true,
      maxConcurrentTickets: 25,
    },
  });

  const supervisor = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: 'supervisor@acme.resolveflow.io',
      passwordHash: pwHash,
      fullName: 'Devon Brooks',
      role: 'SUPERVISOR',
      isOnline: true,
      maxConcurrentTickets: 20,
    },
  });

  const agent = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: 'agent@acme.resolveflow.io',
      passwordHash: pwHash,
      fullName: 'Mia Chen',
      role: 'AGENT',
      isOnline: true,
      maxConcurrentTickets: 15,
    },
  });

  const slaPolicies = await Promise.all([
    prisma.slaPolicy.create({
      data: {
        organizationId: org.id,
        name: 'Urgent Critical SLA',
        priority: 'URGENT',
        firstResponseMinutes: 15,
        resolutionMinutes: 120,
        isDefault: true,
      },
    }),
    prisma.slaPolicy.create({
      data: {
        organizationId: org.id,
        name: 'High Priority SLA',
        priority: 'HIGH',
        firstResponseMinutes: 60,
        resolutionMinutes: 480,
      },
    }),
    prisma.slaPolicy.create({
      data: {
        organizationId: org.id,
        name: 'Medium Standard SLA',
        priority: 'MEDIUM',
        firstResponseMinutes: 240,
        resolutionMinutes: 1440,
      },
    }),
    prisma.slaPolicy.create({
      data: {
        organizationId: org.id,
        name: 'Low Priority SLA',
        priority: 'LOW',
        firstResponseMinutes: 480,
        resolutionMinutes: 2880,
      },
    }),
  ]);

  const [catBilling, catTech, catSecurity] = await Promise.all([
    prisma.kbCategory.create({
      data: {
        organizationId: org.id,
        name: 'Billing & Refunds',
        slug: 'billing-refunds',
        description: 'Invoices, card updates, prorated plan upgrades, and duplicate charge refunds.',
        sortOrder: 1,
      },
    }),
    prisma.kbCategory.create({
      data: {
        organizationId: org.id,
        name: 'API & Webhooks',
        slug: 'api-webhooks',
        description: 'Rate limits, exponential retry backoff, and signature verification.',
        sortOrder: 2,
      },
    }),
    prisma.kbCategory.create({
      data: {
        organizationId: org.id,
        name: 'Identity & SSO',
        slug: 'identity-sso',
        description: 'SAML 2.0 Okta integration, SCIM provisioning, and session policies.',
        sortOrder: 3,
      },
    }),
  ]);

  const [kbBilling, kbWebhook, kbSso] = await Promise.all([
    prisma.kbArticle.create({
      data: {
        organizationId: org.id,
        categoryId: catBilling.id,
        title: 'KB-104 Duplicate Invoice Charge Refund Policy',
        slug: 'kb-104-duplicate-charge-refund',
        summary: 'Duplicate authorization or card upgrade charges are refunded in full within 3-5 business days after supervisor verification.',
        contentMarkdown:
          '# Duplicate Invoice Refund Policy (KB-104)\n\nWhen an account incurs duplicate charges during a card update or Pro Annual upgrade, support supervisors issue an immediate 100% refund to the original card. Settlement completes in 3-5 business days.',
        keywords: ['duplicate', 'double', 'charge', 'refund', 'invoice', 'billing'],
        status: 'PUBLISHED',
        helpfulCount: 42,
        authorId: supervisor.id,
      },
    }),
    prisma.kbArticle.create({
      data: {
        organizationId: org.id,
        categoryId: catTech.id,
        title: 'KB-208 Webhook Signature Verification & Exponential Retries',
        slug: 'kb-208-webhook-retries',
        summary: 'Verify X-Acme-Signature HMAC SHA-256 headers and handle 5xx retries with exponential backoff up to 24 hours.',
        contentMarkdown:
          '# Webhook Retries & HMAC Verification (KB-208)\n\nAcme webhooks retry up to 8 times with exponential backoff (1m, 5m, 15m, 1h, 4h, 8h, 16h, 24h). Endpoints returning HTTP 500 trigger retry delays.',
        keywords: ['webhook', '500', 'timeout', 'retry', 'signature', 'hmac'],
        status: 'PUBLISHED',
        helpfulCount: 31,
        authorId: admin.id,
      },
    }),
    prisma.kbArticle.create({
      data: {
        organizationId: org.id,
        categoryId: catSecurity.id,
        title: 'KB-312 SAML 2.0 Okta SSO & Entity ID Configuration',
        slug: 'kb-312-saml-okta-sso',
        summary: 'Configure ACS callback URL, X.509 certificate rollover, and strict email NameID mapping for Enterprise workspaces.',
        contentMarkdown:
          '# SAML 2.0 SSO Configuration (KB-312)\n\nEnsure your Okta Entity ID matches your organization slug and verify your X.509 signing certificate before enforcing SSO-only login.',
        keywords: ['saml', 'sso', 'okta', 'login', 'certificate', 'security'],
        status: 'PUBLISHED',
        helpfulCount: 27,
        authorId: admin.id,
      },
    }),
  ]);

  const [jordan, sarah, marcus] = await Promise.all([
    prisma.customer.create({
      data: {
        organizationId: org.id,
        email: 'jordan@northstar.io',
        name: 'Jordan Patel',
        company: 'Northstar Logistics',
        tier: 'ENTERPRISE',
      },
    }),
    prisma.customer.create({
      data: {
        organizationId: org.id,
        email: 'sarah@finpulse.co',
        name: 'Sarah Kim',
        company: 'FinPulse Analytics',
        tier: 'PRO',
      },
    }),
    prisma.customer.create({
      data: {
        organizationId: org.id,
        email: 'marcus@nimbusapp.dev',
        name: 'Marcus Vance',
        company: 'Nimbus Dev',
        tier: 'PRO',
      },
    }),
  ]);

  const now = Date.now();
  const t1 = await prisma.ticket.create({
    data: {
      organizationId: org.id,
      ticketNumber: 'RF-1001',
      subject: 'Double charge on Pro Annual upgrade (#INV-8821)',
      description: 'We updated our corporate Visa card and got charged twice for #INV-8821. Please refund the duplicate charge urgently.',
      channel: 'WIDGET',
      status: 'ESCALATED',
      priority: 'URGENT',
      category: 'BILLING',
      sentiment: 'FRUSTRATED',
      aiSummary: 'Enterprise customer reports duplicate invoice charge (#INV-8821) after card update and requests immediate refund.',
      aiConfidence: 0.91,
      requiresHumanApproval: true,
      escalationReason: 'Billing refund policy requires supervisor confirmation',
      customerId: jordan.id,
      assigneeId: supervisor.id,
      slaPolicyId: slaPolicies[0].id,
      firstResponseDueAt: new Date(now + 12 * 60_000),
      resolutionDueAt: new Date(now + 110 * 60_000),
      tags: ['billing', 'vip-enterprise', 'refund'],
    },
  });

  await prisma.ticketMessage.createMany({
    data: [
      {
        ticketId: t1.id,
        senderType: 'CUSTOMER',
        senderCustomerId: jordan.id,
        body: 'We updated our corporate Visa card and got charged twice for #INV-8821. Please refund the duplicate charge urgently.',
      },
      {
        ticketId: t1.id,
        senderType: 'AI_DRAFT',
        body: 'Hi Jordan,\n\nI verified your account regarding #INV-8821. Per our Duplicate Invoice Refund Policy (KB-104 Duplicate Invoice Charge Refund Policy), full refunds settle within 3-5 business days back to the original Visa ending in 4242 once confirmed.\n\nBest regards,\nResolveFlow Support Team',
        isInternalNote: true,
        aiDraftStatus: 'PENDING_REVIEW',
        citedArticleIds: [kbBilling.id],
      },
    ],
  });

  const t2 = await prisma.ticket.create({
    data: {
      organizationId: org.id,
      ticketNumber: 'RF-1002',
      subject: 'Webhook signature mismatch & 500 timeout retries in staging',
      description: 'Our payment webhook listener intermittently returns HTTP 500 and HMAC signatures fail validation on retried payloads.',
      channel: 'EMAIL',
      status: 'AI_TRIAGED',
      priority: 'HIGH',
      category: 'TECHNICAL',
      sentiment: 'NEUTRAL',
      aiSummary: 'Pro customer experiencing webhook HTTP 500 retries and HMAC SHA-256 signature verification errors.',
      aiConfidence: 0.89,
      requiresHumanApproval: false,
      customerId: sarah.id,
      assigneeId: agent.id,
      slaPolicyId: slaPolicies[1].id,
      firstResponseDueAt: new Date(now + 45 * 60_000),
      resolutionDueAt: new Date(now + 420 * 60_000),
      tags: ['webhooks', 'api'],
    },
  });

  await prisma.ticketMessage.createMany({
    data: [
      {
        ticketId: t2.id,
        senderType: 'CUSTOMER',
        senderCustomerId: sarah.id,
        body: 'Our payment webhook listener intermittently returns HTTP 500 and HMAC signatures fail validation on retried payloads.',
      },
      {
        ticketId: t2.id,
        senderType: 'AI_DRAFT',
        body: 'Hi Sarah,\n\nBased on our API documentation (KB-208 Webhook Signature Verification & Exponential Retries), ensure HMAC verification hashes the exact raw request body bytes prior to JSON parsing.\n\nBest regards,\nResolveFlow Support Team',
        isInternalNote: true,
        aiDraftStatus: 'PENDING_REVIEW',
        citedArticleIds: [kbWebhook.id],
      },
    ],
  });

  const t3 = await prisma.ticket.create({
    data: {
      organizationId: org.id,
      ticketNumber: 'RF-1003',
      subject: 'Okta SAML X.509 certificate rotation guidance',
      description: 'We need to rotate our Okta IdP X.509 signing certificate before Friday without locking out 120 SSO users.',
      channel: 'PORTAL',
      status: 'RESOLVED',
      priority: 'MEDIUM',
      category: 'SECURITY',
      sentiment: 'POSITIVE',
      aiSummary: 'Security workspace request for zero-downtime Okta X.509 certificate rotation.',
      aiConfidence: 0.94,
      customerId: marcus.id,
      assigneeId: agent.id,
      slaPolicyId: slaPolicies[2].id,
      firstResponseDueAt: new Date(now - 120 * 60_000),
      firstRespondedAt: new Date(now - 95 * 60_000),
      resolvedAt: new Date(now - 30 * 60_000),
      tags: ['saml', 'sso'],
    },
  });

  await prisma.csatRating.create({
    data: {
      organizationId: org.id,
      ticketId: t3.id,
      customerId: marcus.id,
      agentId: agent.id,
      score: 5,
      comment: 'Mia shared the exact KB-312 step-by-step rollover instructions within 20 minutes.',
      tokenHash: `seed-csat-${t3.id}`,
    },
  });

  await prisma.aiInteractionLog.createMany({
    data: [
      {
        organizationId: org.id,
        ticketId: t1.id,
        taskType: 'TRIAGE',
        provider: 'SANDBOX',
        model: 'resolveflow-triage-engine-v1',
        promptVersion: 'triage_v1.2',
        inputTokens: 142,
        outputTokens: 64,
        estimatedCostUsd: 0.0004,
        latencyMs: 38,
        confidence: 0.91,
        structuredOutput: { category: 'BILLING', priority: 'URGENT', sentiment: 'FRUSTRATED' },
        citationsVerified: true,
        hallucinationFlag: false,
      },
      {
        organizationId: org.id,
        ticketId: t2.id,
        taskType: 'REPLY_DRAFT',
        provider: 'SANDBOX',
        model: 'resolveflow-triage-engine-v1',
        promptVersion: 'reply_draft_v1.4',
        inputTokens: 215,
        outputTokens: 96,
        estimatedCostUsd: 0.0006,
        latencyMs: 52,
        confidence: 0.89,
        structuredOutput: { citedArticleIds: [kbWebhook.id] },
        citationsVerified: true,
        hallucinationFlag: false,
      },
    ],
  });

  console.log('Seeded Acme Cloud SaaS (admin@acme.resolveflow.io / supervisor@acme.resolveflow.io / agent@acme.resolveflow.io)');
  await prisma.$disconnect();
  if (pgPool) await pgPool.end();
  if (pgLite) await pgLite.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
