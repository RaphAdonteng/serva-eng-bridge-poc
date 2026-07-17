// Recharts needs literal color values, not Tailwind classes — kept in sync with tailwind.config.ts
// and statusTokens.ts so a chart segment always matches its badge's color everywhere else in the app.
export const CHART_HEX: Record<string, string> = {
  success: '#15803D',
  warning: '#B45309',
  info: '#1D4ED8',
  danger: '#B91C1C',
  question: '#6D28D9',
  'neutral-status': '#475569',
};

export const TRACK_A_STATUS_HEX: Record<string, string> = {
  pending: CHART_HEX.info,
  approved: CHART_HEX.success,
  rejected: CHART_HEX.danger,
  deferred: CHART_HEX['neutral-status'],
  needs_clarification: CHART_HEX.question,
  promoted_exception: CHART_HEX.warning,
};

export const TRACK_B_STATUS_HEX: Record<string, string> = {
  'In Sync': CHART_HEX.success,
  'MBOM Missing': CHART_HEX.warning,
  'EBOM Revision Ahead': CHART_HEX.info,
  'Item Blocker': CHART_HEX.danger,
  'Validation or Import Failed': CHART_HEX.danger,
  'Manually Deferred': CHART_HEX['neutral-status'],
};

export const AGE_BUCKET_HEX: Record<string, string> = {
  '0-2d': CHART_HEX.success,
  '3-5d': CHART_HEX.warning,
  '>5d': CHART_HEX.danger,
};

export const PRIMARY_HEX = '#1C5573';
