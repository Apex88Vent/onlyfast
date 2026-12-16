import { useId, useState, type ReactNode } from 'react';
import { Grid2X2, SlidersHorizontal, Thermometer, Wrench } from 'lucide-react';
import { CLASS_10, type OffroadBetaClass } from '@/lib/offroadRally';
import { OFFROAD_SETUP_TEMPLATES, TERRAIN_OPTIONS, type OffroadField, type OffroadSection } from '@/lib/offroadSetupSchemas';
import { calculateOffroadWeights, OFFROAD_AGGREGATE_WEIGHTS, readAdditionalMeasurements, readTerrainProfile } from '@/lib/offroadSetupValues';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const sectionIcons: Record<string, typeof Wrench> = {
  'offroad-general': SlidersHorizontal,
  'offroad-four-corners': Grid2X2,
  'offroad-thermal': Thermometer,
};
const tabClass = 'min-h-11 min-w-0 whitespace-normal rounded-lg px-2 text-center text-xs font-semibold leading-tight text-[#4B5563] data-[state=active]:bg-white data-[state=active]:text-[#00658D] data-[state=active]:ring-1 data-[state=active]:ring-[#00A8E8]/30 sm:px-3 sm:text-sm';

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
  const [selectedCorner, setSelectedCorner] = useState('lf');

  function renderSpecialField(field: OffroadField) {
    if (field.control === 'terrain') {
      const selected = readTerrainProfile(values[field.key]);
      return <fieldset key={field.key} className="col-span-full min-w-0 rounded-lg border border-[#E5E7EB] px-3 pb-3 pt-1">
        <legend className="px-1 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">{field.label}</legend>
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
      return <fieldset key={field.key} className="col-span-full min-w-0 space-y-2 rounded-lg border border-[#E5E7EB] p-3">
        <legend className="px-1 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">{field.label}</legend>
        {rows.map(row => {
          const id = prefix + '-' + field.key + '-' + row.number;
          return <div key={row.number} className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
            <div>
              <label htmlFor={id} className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">{itemLabel} {row.number}</label>
              <Input id={id} value={row.value} className="h-9 rounded-md border-[#E5E7EB] bg-[#F9FAFB] text-sm"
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
    return entry.groups.map(group => <fieldset key={group.title} className="min-w-0 space-y-3 border-t border-[#E5E7EB] pt-2 first:border-t-0 first:pt-0">
      <legend className="pr-2 text-sm font-semibold leading-snug text-[#374151]">{group.title}</legend>
      {group.title === 'Weight and Fuel' && <p className="text-xs text-muted-foreground">Four corner weights calculate the distribution. Measured totals are saved separately.</p>}
      <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {group.fields.map(renderSpecialField)}
      </div>
    </fieldset>);
  }

  return <section aria-labelledby={prefix + '-title'} className="min-w-0 space-y-3">
    <div className="space-y-1">
      <h3 id={prefix + '-title'} className="text-lg font-bold text-[#111827]">{template.name} Setup Notebook</h3>
      {raceClass === CLASS_10 && <p className="text-sm text-muted-foreground">Independent Double A-Arm front suspension · Independent boxed trailing arms at the rear</p>}
      <p className="text-sm text-muted-foreground">Enter decimals or fractions. Use N/A for equipment or measurements that do not apply.</p>
    </div>
    <Tabs defaultValue={template.sections[0].id} className="min-w-0">
      <TabsList aria-label="Setup sections" className="grid h-auto w-full grid-cols-2 gap-1 rounded-xl bg-[#F3F4F6] sm:flex sm:flex-wrap sm:justify-start">
        {template.sections.map(entry => <TabsTrigger key={entry.id} value={entry.id} className={tabClass}>{entry.title}</TabsTrigger>)}
      </TabsList>
      {template.sections.map(entry => {
        const Icon = sectionIcons[entry.id] ?? Wrench;
        const corners = entry.corners;
        return <TabsContent key={entry.id} value={entry.id} className="mt-3 min-w-0 animate-none space-y-5 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm data-[state=inactive]:animate-none sm:p-6">
          <h4 className="flex items-center gap-2 text-base font-bold text-[#111827]">
            <Icon className="h-5 w-5 shrink-0 text-[#00A8E8]" aria-hidden="true" />
            {entry.title}
          </h4>
          {corners ? <Tabs value={selectedCorner} onValueChange={setSelectedCorner} className="min-w-0">
            <TabsList aria-label="Corner selection" className="grid h-auto w-full grid-cols-4 gap-1 rounded-xl bg-[#F3F4F6] sm:max-w-sm">
              {corners.map(corner => <TabsTrigger key={corner.id} value={corner.id} aria-label={corner.title} className={tabClass}>
                {corner.id.toUpperCase()}
              </TabsTrigger>)}
            </TabsList>
            {corners.map((corner, index) => {
              const copyTarget = index % 2 === 0 ? corners[index + 1] : undefined;
              return <TabsContent key={corner.id} value={corner.id} className="mt-4 min-w-0 animate-none space-y-5 data-[state=inactive]:animate-none">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h5 className="text-sm font-bold text-[#111827]">{corner.title}</h5>
                  {copyTarget && <Button type="button" variant="outline" className="min-h-10" onClick={() => {
                    copyTarget.fields.forEach((field, fieldIndex) => onChange(field.key, values[corner.fields[fieldIndex].key] ?? ''));
                  }}>Copy {corner.id.toUpperCase()} to {copyTarget.id.toUpperCase()}</Button>}
                </div>
                {renderGroups(corner)}
              </TabsContent>;
            })}
          </Tabs> : renderGroups(entry)}
        </TabsContent>;
      })}
    </Tabs>
  </section>;
}
