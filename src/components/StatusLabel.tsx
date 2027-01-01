import { CheckCircle2, AlertTriangle, XCircle, HelpCircle, MinusCircle, CircleDashed } from 'lucide-react';
import type { EvidenceStatus } from '../core/types';

const CONFIG: Record<EvidenceStatus, { label: string; color: string; Icon: typeof CheckCircle2 }> = {
  passed: { label: 'Passed', color: 'text-[var(--ql-positive)]', Icon: CheckCircle2 },
  failed: { label: 'Failed', color: 'text-[var(--ql-negative)]', Icon: XCircle },
  warning: { label: 'Warning', color: 'text-[var(--ql-caution)]', Icon: AlertTriangle },
  inconclusive: { label: 'Inconclusive', color: 'text-[var(--ql-caution)]', Icon: CircleDashed },
  unverified: { label: 'Unverified', color: 'text-[var(--ql-text-muted)]', Icon: HelpCircle },
  not_applicable: { label: 'Not applicable', color: 'text-[var(--ql-text-muted)]', Icon: MinusCircle },
};

export function StatusLabel({ status, customLabel }: { status: EvidenceStatus; customLabel?: string }) {
  const cfg = CONFIG[status] ?? CONFIG.unverified;
  const Icon = cfg.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${cfg.color}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{customLabel ?? cfg.label}</span>
    </span>
  );
}
