import { Badge } from './ui/Badge.js';
import { TRACK_A_STATUS_TOKENS, TRACK_B_STATUS_TOKENS } from '../design-system/statusTokens.js';

export function TrackAStatusBadge({ status }: { status: string }) {
  const token = TRACK_A_STATUS_TOKENS[status] ?? TRACK_A_STATUS_TOKENS.pending;
  return (
    <Badge tone={token.tone} icon={token.icon}>
      {token.label}
    </Badge>
  );
}

export function TrackBStatusBadge({ status }: { status: string }) {
  const token = TRACK_B_STATUS_TOKENS[status];
  if (!token) return <Badge tone="neutral-status">{status}</Badge>;
  return (
    <Badge tone={token.tone} icon={token.icon}>
      {token.label}
    </Badge>
  );
}
