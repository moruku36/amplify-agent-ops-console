import { describe, expect, it } from 'vitest';
import {
  classifyDecision,
  DECISION_INBOX_DISCONNECTED_LABEL,
  type Decider,
  type DecisionClassification,
  type DecisionRequest,
} from '../decisionInbox';

describe('decisionInbox', () => {
  it.each<[Decider, DecisionRequest, DecisionClassification]>([
    ['self', 'pending', 'mine'],
    ['self', 'resolved', 'excluded'],
    ['self', 'not-requested', 'excluded'],
    ['self', 'unknown', 'unconfirmed-status'],
    ['other', 'pending', 'excluded'],
    ['other', 'resolved', 'excluded'],
    ['other', 'not-requested', 'excluded'],
    ['other', 'unknown', 'excluded'],
    ['unknown', 'pending', 'unconfirmed-decider'],
    ['unknown', 'resolved', 'excluded'],
    ['unknown', 'not-requested', 'excluded'],
    ['unknown', 'unknown', 'unconfirmed-status'],
  ])('classifyDecision(%s, %s) -> %s', (decider, request, expected) => {
    expect(classifyDecision(decider, request)).toBe(expected);
  });

  it('exports the disconnected label', () => {
    expect(DECISION_INBOX_DISCONNECTED_LABEL).toBe('判定不可（未接続）');
  });
});
