import { describe, expect, it } from 'vitest';
import {
  canReportZero,
  classifyDecision,
  DECISION_INBOX_DISCONNECTED_LABEL,
  type Decider,
  type DecisionClassification,
  type DecisionCoverage,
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

  it.each<[DecisionCoverage, readonly DecisionClassification[], boolean]>([
    ['fresh-complete', [], true],
    ['fresh-complete', ['excluded', 'excluded'], true],
    ['fresh-complete', ['excluded', 'mine'], false],
    ['fresh-complete', ['excluded', 'unconfirmed-decider'], false],
    ['fresh-complete', ['excluded', 'unconfirmed-status'], false],
    ['stale', [], false],
    ['failed', ['excluded'], false],
    ['partial', ['excluded'], false],
    ['disconnected', [], false],
    ['unfetched', [], false],
  ])('canReportZero(%s, %j) -> %s', (coverage, classifications, expected) => {
    expect(canReportZero(coverage, classifications)).toBe(expected);
  });

  it('exports the disconnected label', () => {
    expect(DECISION_INBOX_DISCONNECTED_LABEL).toBe('判定不可（未接続）');
  });
});
