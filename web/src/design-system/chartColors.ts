// Recharts needs literal color values, not Tailwind classes — kept in sync with tailwind.config.ts
// and statusTokens.ts so a chart segment always matches its badge's color everywhere else in the app.
export const CHART_HEX: Record<string, string> = {
  success: '#16A34A',
  warning: '#D97706',
  info: '#2563EB',
  danger: '#DC2626',
  question: '#7C3AED',
  'neutral-status': '#64748B',
};

export const TRACK_A_STATUS_HEX: Record<string, string> = {
  pending: CHART_HEX.info,
  approved: CHART_HEX.success,
  rejected: CHART_HEX.danger,
  deferred: CHART_HEX['neutral-status'],
  needs_clarification: CHART_HEX.question,
  promoted_exception: CHART_HEX.warning,
};

// 'Item Blocker' and 'Validation or Import Failed' deliberately share a color in statusTokens.ts
// badges (color + icon + label together disambiguate there) — but a pie/donut segment has no icon
// or inline label, only color, so reusing 'danger' for both here would make two different statuses
// visually identical in the chart itself. Give this one its own distinct color instead.
export const TRACK_B_STATUS_HEX: Record<string, string> = {
  'In Sync': CHART_HEX.success,
  'MBOM Missing': CHART_HEX.warning,
  'EBOM Revision Ahead': CHART_HEX.info,
  'Item Blocker': CHART_HEX.danger,
  'Validation or Import Failed': CHART_HEX.question,
  'Manually Deferred': CHART_HEX['neutral-status'],
};

export const AGE_BUCKET_HEX: Record<string, string> = {
  '0-2d': CHART_HEX.success,
  '3-5d': CHART_HEX.warning,
  '>5d': CHART_HEX.danger,
};

export const PRIMARY_HEX = '#4F46E5';
