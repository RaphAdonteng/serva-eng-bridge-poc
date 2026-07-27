import { useState } from 'react';
import { ChevronDown, ChevronRight, CheckCircle2, XCircle, AlertTriangle, Ban } from 'lucide-react';
import { cn } from '../../lib/cn.js';
import { Badge } from './Badge.js';

export type MbomSyncStatus = 'missing' | 'in_sync' | 'out_of_sync' | null;

export interface TreeNodeData {
  partNumber: string;
  description: string | null;
  quantityPer: number;
  existsInAcumatica: boolean;
  isSubAssembly: boolean;
  mbomSyncStatus: MbomSyncStatus;
  children: TreeNodeData[];
}

// Deliberately a different icon set from the existence check (CheckCircle2/XCircle above) — this
// badge answers "does an M-BOM exist in Acumatica for this item", a distinct question from "does
// the item itself exist" (see the legend in EbomBuilder.tsx). Sharing icons between the two was a
// source of confusion flagged in the Jul 24 stakeholder review.
const SYNC_TONE = { in_sync: 'success', out_of_sync: 'warning', missing: 'danger' } as const;
const SYNC_LABEL = { in_sync: 'In sync', out_of_sync: 'Mismatch', missing: 'No M-BOM' } as const;
const SYNC_ICON = { in_sync: CheckCircle2, out_of_sync: AlertTriangle, missing: Ban } as const;

function TreeItem({
  node,
  depth,
  selectedPartNumber,
  onSelect,
}: {
  node: TreeNodeData;
  depth: number;
  selectedPartNumber: string | null;
  onSelect: (node: TreeNodeData) => void;
}) {
  const [expanded, setExpanded] = useState(depth === 0);
  const hasChildren = node.children.length > 0;
  const selected = selectedPartNumber === node.partNumber;

  return (
    <div>
      <div
        className={cn(
          'group flex w-full cursor-pointer items-center gap-1.5 rounded-lg py-1.5 pr-2 text-left text-sm transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-800',
          selected && 'bg-primary-100 text-primary-700 hover:bg-primary-100 dark:bg-primary-600/20 dark:text-primary-100 dark:hover:bg-primary-600/20',
        )}
        style={{ paddingLeft: `${depth * 16 + 8}px` }}
        onClick={() => onSelect(node)}
      >
        {hasChildren ? (
          <button
            className="shrink-0 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
            onClick={(e) => {
              e.stopPropagation();
              setExpanded((v) => !v);
            }}
            aria-label={expanded ? 'Collapse' : 'Expand'}
          >
            {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>
        ) : (
          <span className="w-3.5 shrink-0" />
        )}

        {node.existsInAcumatica ? (
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" aria-label="Exists in Acumatica" />
        ) : (
          <XCircle className="h-3.5 w-3.5 shrink-0 text-danger" aria-label="Not in Acumatica" />
        )}

        <span className="shrink-0 font-mono tabular-nums">{node.partNumber}</span>
        <span className="min-w-0 flex-1 truncate text-neutral-500 dark:text-neutral-400" title={node.description ?? undefined}>
          {node.description}
        </span>

        {node.mbomSyncStatus && (
          <span className="shrink-0 pl-2">
            <Badge tone={SYNC_TONE[node.mbomSyncStatus]} icon={SYNC_ICON[node.mbomSyncStatus]}>
              {SYNC_LABEL[node.mbomSyncStatus]}
            </Badge>
          </span>
        )}
      </div>

      {expanded && hasChildren && (
        <div>
          {node.children.map((child) => (
            <TreeItem key={child.partNumber} node={child} depth={depth + 1} selectedPartNumber={selectedPartNumber} onSelect={onSelect} />
          ))}
        </div>
      )}
    </div>
  );
}

export function Tree({ root, selectedPartNumber, onSelect }: { root: TreeNodeData; selectedPartNumber: string | null; onSelect: (node: TreeNodeData) => void }) {
  return <TreeItem node={root} depth={0} selectedPartNumber={selectedPartNumber} onSelect={onSelect} />;
}
