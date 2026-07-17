import { useFieldMappingConfig, useUpdateFieldMapping } from '../lib/admin.js';
import { Badge } from '../components/ui/Badge.js';

const REQUIREMENT_TONE: Record<string, 'danger' | 'warning' | 'neutral-status'> = {
  hard_required: 'danger',
  soft_required: 'warning',
  optional: 'neutral-status',
};

export function AdminConfig() {
  const config = useFieldMappingConfig();
  const update = useUpdateFieldMapping();

  return (
    <div>
      <h1 className="font-display text-xl font-semibold text-neutral-900 dark:text-white">Field-Mapping Configuration</h1>
      <p className="mt-1 text-sm text-neutral-500">
        Config-driven, not hardcoded — correct these as CLA/Acumatica specifics are confirmed, no deploy needed.
      </p>

      <table className="mt-4 w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-neutral-200 text-xs font-medium uppercase tracking-wide text-neutral-500 dark:border-neutral-800">
            <th className="py-2 pr-3">Entity</th>
            <th className="py-2 pr-3">Source Field</th>
            <th className="py-2 pr-3">Target Field</th>
            <th className="py-2 pr-3">Default</th>
            <th className="py-2 pr-3">Requirement</th>
            <th className="py-2 pr-3">Active</th>
          </tr>
        </thead>
        <tbody>
          {config.data?.map((row) => (
            <tr key={row.id} className="border-b border-neutral-100 dark:border-neutral-800">
              <td className="py-2 pr-3">{row.entityType}</td>
              <td className="py-2 pr-3 text-neutral-500">{row.sourceField ?? <span className="italic text-neutral-400">pure default</span>}</td>
              <td className="py-2 pr-3 font-medium">{row.targetField}</td>
              <td className="py-2 pr-3">
                <input
                  className="h-7 w-28 rounded-sm border border-neutral-300 bg-white px-2 text-xs dark:border-neutral-700 dark:bg-neutral-900"
                  defaultValue={row.defaultValue ?? ''}
                  onBlur={(e) => update.mutate({ id: row.id, defaultValue: e.target.value })}
                />
              </td>
              <td className="py-2 pr-3">
                <Badge tone={REQUIREMENT_TONE[row.requirementLevel] ?? 'neutral-status'}>{row.requirementLevel}</Badge>
              </td>
              <td className="py-2 pr-3">{row.active ? 'Yes' : 'No'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
