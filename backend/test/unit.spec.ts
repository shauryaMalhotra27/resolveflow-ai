import { AiService } from '../src/modules/ai/ai.service';

describe('ResolveFlow AI Unit Tests', () => {
  it('classifies urgent duplicate charge billing requests and forces human refund gate', () => {
    const ai = new AiService({} as any);
    const triage = (ai as any).heuristicTriage(
      'we were double charged on invoice #inv-8821 please refund urgently',
      'ENTERPRISE',
      0.72,
    );
    expect(triage.category).toBe('BILLING');
    expect(triage.priority).toBe('URGENT');
    expect(triage.requiresHumanApproval).toBe(true);
    expect(triage.escalationReason).toContain('refund');
  });

  it('grounds reply drafts only in published KB articles with verified article IDs', () => {
    const ai = new AiService({} as any);
    const draft = (ai as any).synthesizeGroundedDraft(
      'Sarah Kim',
      'webhook returns 500 timeout retry',
      { category: 'TECHNICAL', priority: 'HIGH', sentiment: 'NEUTRAL', confidence: 0.9 },
      [
        {
          id: 'kb-webhook-208',
          title: 'KB-208 Webhook Retries',
          slug: 'kb-208',
          summary: 'Webhooks retry up to 8 times with exponential backoff.',
          contentMarkdown: 'Verify HMAC SHA-256 signature.',
          keywords: ['webhook', '500', 'retry'],
        },
      ],
    );
    expect(draft.citedArticleIds).toEqual(['kb-webhook-208']);
    expect(draft.citationsVerified).toBe(true);
    expect(draft.draftBody).toContain('KB-208 Webhook Retries');
  });
});
