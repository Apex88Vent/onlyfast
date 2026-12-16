import { useId, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { CLASS_10, type OffroadBetaClass } from '@/lib/offroadRally';
import { OFFROAD_SETUP_TEMPLATES, TERRAIN_OPTIONS, type OffroadField, type OffroadSection } from '@/lib/offroadSetupSchemas';
import { calculateOffroadWeights, OFFROAD_AGGREGATE_WEIGHTS, readAdditionalMeasurements, readTerrainProfile } from '@/lib/offroadSetupValues';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface Props {
  raceClass: OffroadBetaClass;
  values: Record<string, string>;
  onChange: (field: string, value: string) => void;
  renderField: (field: OffroadField) => ReactNode;
}

export default function OffroadSetupSections({ raceClass, values, onChange, renderField }: Props) {
  const template = OFFROAD_SETUP_TEMPLATES[raceClass];
  const weights = calculateOffroadWeights(values);
  const prefix = useId();

  function renderSpecialField(field: OffroadField) {
    if (field.control === 'terrain') {
      const selected = readTerrainProfile(values[field.key]);
      return <fieldset key={field.key} className="col-span-full rounded-lg border px-3 pb-3 pt-1">
        <legend className="px-1 text-xs font-semibold uppercase text-slate-600">{field.label}</legend>
        <div className="grid gap-x-4 sm:grid-cols-2">
          {[...new Set([...TERRAIN_OPTIONS, ...selected])].map(terrain => <label key={terrain} className="flex min-h-10 items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-[#007DAE]" checked={selected.includes(terrain)}
              onChange={event => {
                const next = event.target.checked ? [...selected, terrain] : selected.filter(item => item !== terrain);
                onChange(field.key, next.length ? JSON.stringify(next) : '');
              }} />
            {terrain}
          </label>)}
        </div>
      </fieldset>;
    }
    if (field.control === 'additional') {
      const rows = readAdditionalMeasurements(values[field.key]);
      const itemLabel = field.itemLabel || 'Measurement';
      const save = (next: typeof rows) => onChange(field.key, next.length ? JSON.stringify(next) : '');
      return <fieldset key={field.key} className="col-span-full space-y-2 rounded-lg border p-3">
        <legend className="px-1 text-xs font-semibold uppercase text-slate-600">{field.label}</legend>
        {rows.map(row => {
          const id = prefix + '-' + field.key + '-' + row.number;
          return <div key={row.number} className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
            <div>
              <label htmlFor={id} className="mb-1 block text-sm font-medium">{itemLabel} {row.number}</label>
              <Input id={id} value={row.value}
                onChange={event => save(rows.map(current => current.number === row.number ? { ...current, value: event.target.value } : current))} />
            </div>
            <Button type="button" variant="outline" aria-label={'Remove ' + itemLabel + ' ' + row.number}
              onClick={() => save(rows.filter(current => current.number !== row.number))}>Remove</Button>
          </div>;
        })}
        <Button type="button" variant="outline" onClick={() => {
          const number = Math.max((field.firstItem ?? 1) - 1, ...rows.map(row => row.number)) + 1;
          save([...rows, { number, value: '' }]);
        }}>Add {itemLabel}</Button>
      </fieldset>;
    }
    if (!OFFROAD_AGGREGATE_WEIGHTS.has(field.key)) return renderField(field);
    return <div key={field.key} className="min-w-0 space-y-1">
      {renderField({ ...field, label: 'Measured ' + field.label })}
      {weights[field.key] !== undefined && <output className="block rounded-md bg-sky-50 px-2 py-1 text-sm font-semibold text-[#00658D]">
        Calculated {weights[field.key]} {field.unit}
      </output>}
    </div>;
  }

  function renderGroups(entry: OffroadSection) {
    return entry.groups.map(group => <fieldset key={group.title} className="min-w-0 space-y-3 border-t pt-4 first:border-t-0 first:pt-0">
      <legend className="mb-1 pr-2 text-sm font-semibold">{group.title}</legend>
      {group.title === 'Weight and Fuel' && <p className="text-xs text-muted-foreground">Four corner weights calculate the distribution. Measured totals are saved separately.</p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {group.fields.map(renderSpecialField)}
      </div>
    </fieldset>);
  }

  const summaryClass = 'flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-4 py-3 text-base font-bold focus-visible:outline-[#007DAE] [&::-webkit-details-marker]:hidden';
  return <div className="space-y-3">
    <div className="space-y-1">
      <h3 className="text-lg font-bold">{template.name} Setup Notebook</h3>
      {raceClass === CLASS_10 && <p className="text-sm text-muted-foreground">Independent Double A-Arm front suspension · Independent boxed trailing arms at the rear</p>}
      <p className="text-sm text-muted-foreground">Enter decimals or fractions. Use N/A for equipment or measurements that do not apply.</p>
    </div>
    {template.sections.map(entry => <details key={entry.id} className="group rounded-2xl border bg-card shadow-sm">
      <summary className={summaryClass}>{entry.title}<ChevronDown className="h-4 w-4 shrink-0 group-open:rotate-180" aria-hidden="true" /></summary>
      <div className="space-y-5 px-4 pb-4">
        {entry.corners ? entry.corners.map((corner, index) => <details key={corner.id} className="rounded-xl border bg-background">
          <summary className={summaryClass}>{corner.title}</summary>
          <div className="space-y-5 px-4 pb-4">
            {index % 2 === 0 && <Button type="button" variant="outline" onClick={() => {
              const target = entry.corners![index + 1];
              target.fields.forEach((field, fieldIndex) => onChange(field.key, values[corner.fields[fieldIndex].key] ?? ''));
            }}>Copy {corner.id.toUpperCase()} to {entry.corners![index + 1].id.toUpperCase()}</Button>}
            {renderGroups(corner)}
          </div>
        </details>) : renderGroups(entry)}
      </div>
    </details>)}
  </div>;
}
