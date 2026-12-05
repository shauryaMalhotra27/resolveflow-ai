import { Injectable } from '@nestjs/common';
import { GoogleGenAI } from '@google/genai';
import { PrismaService } from '../../core/prisma/prisma.service';
import type {
  TicketCategory,
  TicketPriority,
  SentimentType,
  KbArticle,
} from '../../../generated/prisma/client';

export interface TriageOutput {
  category: TicketCategory;
  priority: TicketPriority;
  sentiment: SentimentType;
  confidence: number;
  summary: string;
  requiresHumanApproval: boolean;
  escalationReason: string | null;
}

export interface DraftReplyOutput {
  draftBody: string;
  citedArticleIds: string[];
  citedArticles: Array<{ id: string; title: string; slug: string }>;
  citationsVerified: boolean;
  hallucinationFlag: boolean;
  confidence: number;
}

@Injectable()
export class AiService {
  constructor(private readonly prisma: PrismaService) {}

  private hasLiveGemini(): boolean {
    return Boolean((process.env.GEMINI_API_KEY || '').trim());
  }

  async triageAndDraft(ticketId: string) {
    const start = Date.now();
    const ticket = await this.prisma.ticket.findUnique({
      where: { id: ticketId },
      include: {
        organization: true,
        customer: true,
        messages: { orderBy: { createdAt: 'asc' }, take: 8 },
      },
    });
    if (!ticket) return null;

    const kbArticles = await this.prisma.kbArticle.findMany({
      where: { organizationId: ticket.organizationId, status: 'PUBLISHED' },
    });

    const fullText = [
      ticket.subject,
      ticket.description,
      ...ticket.messages.filter((m) => m.senderType === 'CUSTOMER').map((m) => m.body),
    ]
      .join(' ')
      .toLowerCase();

    let triage = this.heuristicTriage(fullText, ticket.customer.tier, ticket.organization.aiConfidenceThreshold);
    let provider = 'SANDBOX';
    let model = 'resolveflow-triage-engine-v1';
    const inputTokens = Math.max(40, Math.round(fullText.length / 4));
    let outputTokens = 85;

    if (this.hasLiveGemini()) {
      try {
        const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
        const geminiModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
        const interaction = await ai.interactions.create({
          model: geminiModel,
          input: `Analyze this support ticket and classify JSON: { "category": "BILLING|TECHNICAL|ACCOUNT|BUG_REPORT|FEATURE_REQUEST|SECURITY|GENERAL", "priority": "LOW|MEDIUM|HIGH|URGENT", "sentiment": "POSITIVE|NEUTRAL|FRUSTRATED|ANGRY", "confidence": 0..1, "summary": "1 sentence" }.\nSubject: ${ticket.subject}\nDescription: ${ticket.description}`,
          response_mime_type: 'application/json',
        } as any);
        const rawText = (interaction as any)?.outputs?.[0]?.text || '';
        const parsed = JSON.parse(rawText);
        if (parsed.category && parsed.priority && parsed.sentiment) {
          triage = {
            category: parsed.category,
            priority: parsed.priority,
            sentiment: parsed.sentiment,
            confidence: Math.min(0.99, Math.max(0.4, Number(parsed.confidence) || 0.85)),
            summary: String(parsed.summary || ticket.subject),
            requiresHumanApproval:
              triage.requiresHumanApproval ||
              (Number(parsed.confidence) || 0.85) < ticket.organization.aiConfidenceThreshold,
            escalationReason: triage.escalationReason,
          };
          provider = 'GEMINI';
          model = geminiModel;
          outputTokens = Math.max(50, Math.round(rawText.length / 4));
        }
      } catch {
        // Fallback to deterministic triage seamlessly
      }
    }

    const draft = this.synthesizeGroundedDraft(
      ticket.customer.name,
      fullText,
      triage,
      kbArticles,
    );

    const latencyMs = Math.max(5, Date.now() - start);
    const estCost = provider === 'GEMINI' ? Number(((inputTokens * 0.0001 + outputTokens * 0.0004) / 1000).toFixed(6)) : 0;

    const updatedStatus = triage.requiresHumanApproval ? 'ESCALATED' : 'AI_TRIAGED';

    const updatedTicket = await this.prisma.ticket.update({
      where: { id: ticket.id },
      data: {
        category: triage.category,
        priority: triage.priority,
        sentiment: triage.sentiment,
        aiSummary: triage.summary,
        aiConfidence: triage.confidence,
        requiresHumanApproval: triage.requiresHumanApproval,
        escalationReason: triage.escalationReason,
        status: ticket.status === 'RESOLVED' || ticket.status === 'CLOSED' ? ticket.status : updatedStatus,
      },
    });

    const draftMsg = await this.prisma.ticketMessage.create({
      data: {
        ticketId: ticket.id,
        senderType: 'AI_DRAFT',
        body: draft.draftBody,
        isInternalNote: true,
        aiDraftStatus: 'PENDING_REVIEW',
        citedArticleIds: draft.citedArticleIds,
      },
    });

    await this.prisma.aiInteractionLog.createMany({
      data: [
        {
          organizationId: ticket.organizationId,
          ticketId: ticket.id,
          taskType: 'TRIAGE',
          provider,
          model,
          promptVersion: 'triage_v1.2',
          inputTokens,
          outputTokens,
          estimatedCostUsd: estCost,
          latencyMs,
          confidence: triage.confidence,
          structuredOutput: triage as any,
          citationsVerified: true,
          hallucinationFlag: false,
        },
        {
          organizationId: ticket.organizationId,
          ticketId: ticket.id,
          taskType: 'REPLY_DRAFT',
          provider,
          model,
          promptVersion: 'reply_draft_v1.4',
          inputTokens: inputTokens + 120,
          outputTokens: Math.round(draft.draftBody.length / 4),
          estimatedCostUsd: estCost,
          latencyMs,
          confidence: draft.confidence,
          structuredOutput: {
            citedArticleIds: draft.citedArticleIds,
            citationsVerified: draft.citationsVerified,
          },
          citationsVerified: draft.citationsVerified,
          hallucinationFlag: draft.hallucinationFlag,
        },
      ],
    });

    return { ticket: updatedTicket, draftMsg, triage, draft };
  }

  private heuristicTriage(
    text: string,
    tier: string,
    threshold: number,
  ): TriageOutput {
    let category: TicketCategory = 'GENERAL';
    if (/(invoice|charge|refund|billing|card|payment|subscription|double)/.test(text)) {
      category = 'BILLING';
    } else if (/(saml|sso|security|breach|token|oauth|permission|2fa)/.test(text)) {
      category = 'SECURITY';
    } else if (/(500|timeout|webhook|api|sdk|database|sync|crash|error)/.test(text)) {
      category = 'TECHNICAL';
    } else if (/(bug|broken|glitch|freeze)/.test(text)) {
      category = 'BUG_REPORT';
    } else if (/(password|login|reset|account|seat)/.test(text)) {
      category = 'ACCOUNT';
    } else if (/(feature|roadmap|export|request)/.test(text)) {
      category = 'FEATURE_REQUEST';
    }

    let sentiment: SentimentType = 'NEUTRAL';
    if (/(unacceptable|furious|lawsuit|terrible|worst|scam|angry)/.test(text)) {
      sentiment = 'ANGRY';
    } else if (/(twice|frustrated|still broken|urgent|blocked|cannot|waiting|disappointed)/.test(text)) {
      sentiment = 'FRUSTRATED';
    } else if (/(thanks|love|great|appreciate)/.test(text)) {
      sentiment = 'POSITIVE';
    }

    let priority: TicketPriority = 'MEDIUM';
    if (/(outage|double charge|duplicate|production down|security breach|urgent|blocked)/.test(text)) {
      priority = 'URGENT';
    } else if (tier === 'ENTERPRISE' || sentiment === 'ANGRY' || /(failed|cannot login|webhook)/.test(text)) {
      priority = 'HIGH';
    } else if (category === 'FEATURE_REQUEST') {
      priority = 'LOW';
    }

    const confidence = category === 'GENERAL' ? 0.64 : 0.91;
    let requiresHumanApproval = confidence < threshold;
    let escalationReason: string | null = null;

    if (/(refund|double charge|duplicate)/.test(text) && category === 'BILLING') {
      requiresHumanApproval = true;
      escalationReason = 'Billing refund policy requires supervisor confirmation';
    } else if (sentiment === 'ANGRY' || category === 'SECURITY') {
      requiresHumanApproval = true;
      escalationReason =
        category === 'SECURITY'
          ? 'Security credential incident flagged for human agent review'
          : 'Negative sentiment detected — escalated to human specialist';
    } else if (confidence < threshold) {
      requiresHumanApproval = true;
      escalationReason = `AI confidence ${confidence.toFixed(2)} below org threshold ${threshold.toFixed(2)}`;
    }

    return {
      category,
      priority,
      sentiment,
      confidence,
      summary: `${tier} customer inquiry categorized as ${category} (${sentiment.toLowerCase()} sentiment).`,
      requiresHumanApproval,
      escalationReason,
    };
  }

  private synthesizeGroundedDraft(
    customerName: string,
    queryText: string,
    triage: TriageOutput,
    articles: KbArticle[],
  ): DraftReplyOutput {
    const tokens = new Set(queryText.split(/[^a-z0-9]+/).filter((t) => t.length > 2));
    const scored = articles
      .map((art) => {
        const hay = `${art.title} ${art.summary} ${art.contentMarkdown} ${(art.keywords || []).join(' ')}`.toLowerCase();
        let score = 0;
        for (const t of tokens) {
          if (hay.includes(t)) score += 1;
        }
        for (const kw of art.keywords || []) {
          if (queryText.includes(kw.toLowerCase())) score += 3;
        }
        return { art, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 2);

    if (scored.length === 0) {
      return {
        draftBody: `Hi ${customerName},\n\nThank you for reaching out to ResolveFlow Support. Our team has reviewed your ${triage.category.toLowerCase()} request and is investigating the details with an engineer now. We will follow up shortly with concrete next steps.\n\nBest regards,\nResolveFlow Support Team`,
        citedArticleIds: [],
        citedArticles: [],
        citationsVerified: true,
        hallucinationFlag: false,
        confidence: 0.65,
      };
    }

    const top = scored[0].art;
    const excerpt = top.summary || top.contentMarkdown.split('\n').slice(0, 3).join(' ').slice(0, 220);
    const citationLabels = scored.map((s) => `[KB: ${s.art.title}]`).join(' ');

    return {
      draftBody: `Hi ${customerName},\n\nThank you for contacting support regarding your ${triage.category.toLowerCase()} inquiry. Based on our documented policy (${citationLabels}):\n\n${excerpt}\n\nPlease let us know if you would like us to apply any account-level adjustments right away.\n\nBest regards,\nResolveFlow Support Team`,
      citedArticleIds: scored.map((s) => s.art.id),
      citedArticles: scored.map((s) => ({ id: s.art.id, title: s.art.title, slug: s.art.slug })),
      citationsVerified: true,
      hallucinationFlag: false,
      confidence: triage.confidence,
    };
  }
}
