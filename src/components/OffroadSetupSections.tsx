import { useId, type ReactNode } from 'react';
import { Clock3, Grid2X2, MapPin, Thermometer, Wrench } from 'lucide-react';
import type { OffroadBetaClass } from '@/lib/offroadRally';
import { OFFROAD_CONDITIONS_GROUP, OFFROAD_SETUP_TEMPLATES, TERRAIN_OPTIONS, type OffroadField, type OffroadFieldGroup } from '@/lib/offroadSetupSchemas';
import { calculateOffroadWeights, OFFROAD_AGGREGATE_WEIGHTS, readAdditionalMeasurements, readTerrainProfile } from '@/lib/offroadSetupValues';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const sectionIcons: Record<string, typeof Wrench> = {
  'offroad-general': Clock3,
  'offroad-four-corners': Grid2X2,
  'offroad-thermal': Thermometer,
};
const cardClass = 'min-w-0 scroll-mt-48 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm sm:p-6';
const headingClass = 'mb-4 flex items-center gap-2 text-base font-bold text-[#1A1B23]';
const fieldGrid = 'grid grid-cols-2 items-end gap-3 sm:grid-cols-3 xl:grid-cols-4';

interface Props {
  raceClass: OffroadBetaClass;
  values: Record<string, string>;
  onChange: (field: string, value: string) => void;
  renderField: (field: OffroadField) => ReactNode;
  renderTrackInfo?: (conditions: ReactNode) => ReactNode;
  terrainHandling?: ReactNode;
}

export default function OffroadSetupSections({ raceClass, values, onChange, renderField, renderTrackInfo, terrainHandling }: Props) {
  const { sections } = OFFROAD_SETUP_TEMPLATES[raceClass];
  const weights = calculateOffroadWeights(values);
  const prefix = useId();

  function renderSpecialField(field: OffroadField) {
    if (field.control === 'terrain') {
      const selected = readTerrainProfile(values[field.key]);
      return <fieldset key={field.key} className="col-span-full min-w-0 rounded-lg border border-[#E5E7EB] px-3 pb-3 pt-1">
        <legend className="px-1 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">{field.label}</legend>
        <div className="grid grid-cols-2 gap-x-3 sm:gap-x-4">
          {[...new Set([...TERRAIN_OPTIONS, ...selected])].map(terrain => <label key={terrain} className="flex min-h-10 items-center gap-2 py-1 text-sm leading-tight">
            <input type="checkbox" className="h-4 w-4 shrink-0 accent-[#007DAE]" checked={selected.includes(terrain)}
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

  function renderGroups(groups: OffroadFieldGroup[], gridClass: string) {
    return groups.map(group => <fieldset key={group.title} className="min-w-0 space-y-2 border-t border-[#E5E7EB] pt-2 first:border-t-0 first:pt-0">
      <legend className="pr-2 text-sm font-semibold leading-snug text-[#4B5563]">{group.title}</legend>
      {group.title === 'Weight and Fuel' && <p className="text-xs text-muted-foreground">Four corner weights calculate the distribution. Measured totals are saved separately.</p>}
      <div className={gridClass}>
        {group.fields.map(renderSpecialField)}
      </div>
    </fieldset>);
  }

  const conditions = <div className="grid grid-cols-2 items-end gap-3 lg:grid-cols-4">
    {OFFROAD_CONDITIONS_GROUP.fields.map(field => field.key === 'offroad_event_section' || field.key === 'offroad_terrain_notes'
      ? <div key={field.key} className="col-span-full lg:col-span-2">{renderSpecialField(field)}</div>
      : renderSpecialField(field))}
  </div>;
  const destinations = [
    { id: 'offroad-conditions', title: 'Track & Conditions' },
    ...(terrainHandling ? [{ id: 'offroad-terrain-handling', title: 'Terrain Handling' }] : []),
    ...sections,
    { id: 'offroad-notes', title: 'Notes' },
    ...(renderTrackInfo ? [
      { id: 'offroad-scan-timing', title: 'Scan Timing' },
      { id: 'offroad-setup-assist', title: 'Setup Assist' },
    ] : []),
  ];

  return <>
    <nav aria-label="Jump to setup section" className="flex flex-wrap gap-1.5">
      {destinations.map(destination => <a key={destination.id} href={`#${destination.id}`}
        className="inline-flex min-h-10 items-center rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1 text-xs font-semibold text-[#374151] hover:border-[#00A8E8] hover:text-[#00658D] focus-visible:outline-[#00A8E8]">
        {destination.title}
      </a>)}
    </nav>
    {renderTrackInfo ? renderTrackInfo(conditions) : <section id="offroad-conditions" tabIndex={-1} className={cardClass} aria-labelledby={`${prefix}-conditions`}>
      <h3 id={`${prefix}-conditions`} className={headingClass}><MapPin className="h-5 w-5 shrink-0 text-[#00A8E8]" aria-hidden="true" />Track &amp; Conditions</h3>
      {conditions}
    </section>}
    {terrainHandling}
    {sections.map(entry => {
      const Icon = sectionIcons[entry.id] ?? Wrench;
      const corners = entry.corners;
      const headingId = `${prefix}-${entry.id}`;
      return <section key={entry.id} id={entry.id} tabIndex={-1} className={cardClass} aria-labelledby={headingId}>
        <h3 id={headingId} className={headingClass}>
          <Icon className="h-5 w-5 shrink-0 text-[#00A8E8]" aria-hidden="true" />
          {entry.title}
        </h3>
        {entry.id === 'offroad-general' && <p className="mb-4 text-xs text-[#6B7280]">Measurements accept decimals, fractions, and N/A when a field does not apply.</p>}
        {corners ? <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {corners.map((corner, index) => {
            const copyTarget = index % 2 === 0 ? corners[index + 1] : undefined;
            return <fieldset key={corner.id} className="min-w-0 space-y-4 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3 hover:border-[#00A8E8]/30 sm:p-4">
              <legend className={`px-1 text-sm font-bold uppercase tracking-wider ${corner.id.endsWith('f') ? 'text-[#007DAE]' : 'text-[#6B7280]'}`}>{corner.title}</legend>
              {copyTarget && <Button type="button" variant="outline" size="sm" className="min-h-10 bg-white" onClick={() => {
                copyTarget.fields.forEach((field, fieldIndex) => onChange(field.key, values[corner.fields[fieldIndex].key] ?? ''));
              }}>Copy {corner.id.toUpperCase()} to {copyTarget.id.toUpperCase()}</Button>}
              {renderGroups(corner.groups, 'grid grid-cols-2 items-end gap-3 xl:grid-cols-3')}
            </fieldset>;
          })}
        </div> : <div className="space-y-4">
          {renderGroups(entry.groups.filter(group => group !== OFFROAD_CONDITIONS_GROUP), fieldGrid)}
        </div>}
      </section>;
    })}
  </>;
}
