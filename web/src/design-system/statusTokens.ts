// One consistent semantic-status mapping used identically by both tracks' badges — reviewers build a
// single mental model instead of two. Two Track B statuses deliberately share the "danger" token, so
// badges always pair color + icon + label (never color alone) to stay distinguishable.
import { CheckCircle2, AlertTriangle, Clock, Ban, Link2, HelpCircle, ThumbsUp, ThumbsDown, XCircle, CircleDashed } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export type StatusTone = 'success' | 'warning' | 'info' | 'danger' | 'question' | 'neutral-status';

export interface StatusToken {
  tone: StatusTone;
  icon: LucideIcon;
  label: string;
}

const TONE_CLASSES: Record<StatusTone, { bg: string; text: string }> = {
  success: { bg: 'bg-success-bg', text: 'text-success' },
  warning: { bg: 'bg-warning-bg', text: 'text-warning' },
  info: { bg: 'bg-info-bg', text: 'text-info' },
  danger: { bg: 'bg-danger-bg', text: 'text-danger' },
  question: { bg: 'bg-question-bg', text: 'text-question' },
  'neutral-status': { bg: 'bg-neutral-status-bg', text: 'text-neutral-status' },
};

export function toneClasses(tone: StatusTone) {
  return TONE_CLASSES[tone];
}

export const TRACK_A_STATUS_TOKENS: Record<string, StatusToken> = {
  pending: { tone: 'info', icon: Clock, label: 'Pending' },
  approved: { tone: 'success', icon: ThumbsUp, label: 'Approved' },
  rejected: { tone: 'danger', icon: ThumbsDown, label: 'Rejected' },
  deferred: { tone: 'neutral-status', icon: CircleDashed, label: 'Deferred' },
  needs_clarification: { tone: 'question', icon: HelpCircle, label: 'Needs Clarification' },
  promoted_exception: { tone: 'warning', icon: AlertTriangle, label: 'Promoted Exception' },
};

export const TRACK_B_STATUS_TOKENS: Record<string, StatusToken> = {
  'In Sync': { tone: 'success', icon: CheckCircle2, label: 'In Sync' },
  'MBOM Missing': { tone: 'warning', icon: AlertTriangle, label: 'MBOM Missing' },
  'EBOM Revision Ahead': { tone: 'info', icon: Clock, label: 'EBOM Revision Ahead' },
  'Item Blocker': { tone: 'danger', icon: Link2, label: 'Item Blocker' },
  'Validation or Import Failed': { tone: 'danger', icon: XCircle, label: 'Validation or Import Failed' },
  'Manually Deferred': { tone: 'neutral-status', icon: Ban, label: 'Manually Deferred' },
};
