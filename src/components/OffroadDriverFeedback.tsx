import { useId, useState } from 'react';
import { Route } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { OffroadBetaClass } from '@/lib/offroadRally';
import { buildOffroadSetupAssistInput, type LinkedStageRecording } from '@/lib/offroadSetupAssistInput';
import {
  EMPTY_TERRAIN_ASSESSMENT, ISSUE_CONTEXT_OPTIONS, nextTerrainRating, OFFROAD_TERRAINS, readOffroadTerrainFeedback,
  TERRAIN_RATING_ORDER, writeOffroadTerrainFeedback, type OffroadTerrainId, type TerrainAssessment,
} from '@/lib/offroadTerrainFeedback';
import type { StageSample } from '@/features/track-trace/stageRecording';
import { Textarea } from '@/components/ui/textarea';
import OffroadTerrainCourse, { TERRAIN_RATING_STYLES } from './OffroadTerrainCourse';

const contextLabels = { area: 'Vehicle area', condition: 'Driving condition', speed: 'Vehicle speed' } as const;
const selectClass = 'min-h-10 w-full min-w-0 rounded-lg border border-[#E5E7EB] bg-white px-2 py-1.5 text-sm text-[#1A1B23] focus-visible:outline-[#00A8E8]';
const fieldLabel = 'mb-1 block text-xs font-semibold text-[#4B5563]';

export default function OffroadDriverFeedback({ stage, terrainValue, onTerrainChange, stageNotes, onStageNotesChange }: {
  stage: string;
  terrainValue: string;
  onTerrainChange: (value: string) => void;
  stageNotes: string;
  onStageNotesChange: (value: string) => void;
}) {
  const prefix = useId();
  const [activeId, setActiveId] = useState<OffroadTerrainId>(OFFROAD_TERRAINS[0].id);
  const [contextSymptom, setContextSymptom] = useState('');
  const feedback = readOffroadTerrainFeedback(terrainValue);
  const terrain = OFFROAD_TERRAINS.find(item => item.id === activeId) ?? OFFROAD_TERRAINS[0];
  const assessment = feedback[activeId] ?? EMPTY_TERRAIN_ASSESSMENT;
  const contextComplaint = assessment.complaints.find(issue => issue.symptom === contextSymptom) ?? assessment.complaints[0];
  const rating = TERRAIN_RATING_STYLES[assessment.rating];

  function save(id: OffroadTerrainId, entry: TerrainAssessment) {
    onTerrainChange(writeOffroadTerrainFeedback({ ...feedback, [id]: entry }));
  }

  function selectTerrain(id: OffroadTerrainId) {
    setActiveId(id);
    setContextSymptom('');
  }

  return <section id="offroad-terrain-handling" tabIndex={-1} aria-labelledby={`${prefix}-title`}
    className="min-w-0 scroll-mt-48 space-y-3 rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-sm sm:p-6">
    <div>
      <h3 id={`${prefix}-title`} className="mb-1 flex items-center gap-2 text-lg font-bold text-[#1A1B23]">
        <Route className="h-5 w-5 shrink-0 text-[#00A8E8]" aria-hidden="true" />Terrain Handling Diagram
      </h3>
      <p className="text-sm text-[#6B7280]">Select terrain on this representative course profile to cycle its rating. Scroll across to see all seven.</p>
    </div>
    <OffroadTerrainCourse feedback={feedback} activeId={activeId} onCycle={id => {
      selectTerrain(id);
      const entry = feedback[id] ?? EMPTY_TERRAIN_ASSESSMENT;
      save(id, { ...entry, rating: nextTerrainRating(entry.rating) });
    }} />
    <ul aria-label="Terrain rating legend" className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-medium text-[#4B5563]">
      {TERRAIN_RATING_ORDER.map(status => <li key={status} className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: TERRAIN_RATING_STYLES[status].stroke }} aria-hidden="true" />
        {TERRAIN_RATING_STYLES[status].label}
      </li>)}
    </ul>
    <div className="space-y-3 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3 sm:p-4">
      <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 sm:flex-none">
          <label htmlFor={`${prefix}-terrain`} className={fieldLabel}>Feedback for</label>
          <select id={`${prefix}-terrain`} className={selectClass} value={activeId} onChange={event => {
            const target = OFFROAD_TERRAINS.find(item => item.id === event.target.value);
            if (target) selectTerrain(target.id);
          }}>
            {OFFROAD_TERRAINS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </div>
        <div role="status" className="max-w-full self-end rounded-md px-2 py-2 text-xs font-semibold" style={{ backgroundColor: rating.fill, color: rating.text }}>
          <span className="sr-only">{terrain.label} rating: </span>{rating.label}
        </div>
      </div>
      <fieldset className="min-w-0">
        <legend className={fieldLabel}>Handling complaints <span className="font-normal">(optional)</span></legend>
        <div className="flex flex-wrap gap-1.5">
          {[...terrain.complaints, 'Other'].map(symptom => {
            const selected = assessment.complaints.some(issue => issue.symptom === symptom);
            return <button key={symptom} type="button" aria-pressed={selected}
              className="min-h-10 max-w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-left text-xs font-semibold leading-snug text-[#374151] hover:border-[#00A8E8] focus-visible:outline-[#00A8E8] aria-pressed:border-[#007DAE] aria-pressed:bg-sky-50 aria-pressed:text-[#00658D]"
              onClick={() => {
                if (!selected) setContextSymptom(symptom);
                save(activeId, { ...assessment, complaints: selected
                  ? assessment.complaints.filter(issue => issue.symptom !== symptom)
                  : [...assessment.complaints, { symptom }] });
              }}>{symptom}</button>;
          })}
        </div>
      </fieldset>
      {contextComplaint && <fieldset className="min-w-0 space-y-2 border-t border-[#E5E7EB] pt-2">
        <legend className="pr-2 text-xs font-semibold text-[#4B5563]">Issue context <span className="font-normal">(optional)</span></legend>
        {assessment.complaints.length > 1 ? <div className="sm:max-w-xs">
          <label htmlFor={`${prefix}-complaint`} className={fieldLabel}>Complaint</label>
          <select id={`${prefix}-complaint`} className={selectClass} value={contextComplaint.symptom} onChange={event => setContextSymptom(event.target.value)}>
            {assessment.complaints.map(({ symptom }) => <option key={symptom}>{symptom}</option>)}
          </select>
        </div> : <p className="text-xs text-[#4B5563]">{contextComplaint.symptom}</p>}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {(Object.keys(contextLabels) as Array<keyof typeof contextLabels>).map(key => <div key={key}>
            <label htmlFor={`${prefix}-${key}`} className={fieldLabel}>{contextLabels[key]}</label>
            <select id={`${prefix}-${key}`} className={selectClass} value={contextComplaint.context?.[key] ?? ''} onChange={event => {
              const value = ISSUE_CONTEXT_OPTIONS[key].find(option => option === event.target.value);
              save(activeId, { ...assessment, complaints: assessment.complaints.map(issue => issue.symptom === contextComplaint.symptom
                ? { ...issue, context: { ...issue.context, [key]: value } } : issue) });
            }}>
              <option value="">Unspecified</option>
              {ISSUE_CONTEXT_OPTIONS[key].map(option => <option key={option}>{option}</option>)}
            </select>
          </div>)}
        </div>
      </fieldset>}
      <div>
        <label htmlFor={`${prefix}-terrain-notes`} className={fieldLabel}>{terrain.label} notes <span className="font-normal">(optional)</span></label>
        <Textarea id={`${prefix}-terrain-notes`} rows={2} className="min-h-0 bg-white" value={assessment.notes}
          onChange={event => save(activeId, { ...assessment, notes: event.target.value })} />
      </div>
    </div>
    <div>
      <label htmlFor={`${prefix}-stage-notes`} className={fieldLabel}>Driver feedback for {stage} <span className="font-normal">(optional)</span></label>
      <Textarea id={`${prefix}-stage-notes`} rows={2} className="min-h-0 bg-[#F9FAFB]" value={stageNotes}
        placeholder="Notes that apply across the stage" onChange={event => onStageNotesChange(event.target.value)} />
    </div>
  </section>;
}

export function OffroadSetupAssist({ raceClass, stageName, setupId, raceScheduleId, state, userId }: {
  raceClass: OffroadBetaClass; stageName: string; setupId: string | null;
  raceScheduleId?: string;
  state: Record<string, string>; userId?: string;
}) {
  const recordings = useQuery({
    queryKey: ['offroad-stage-assist-links', userId, raceClass, setupId],
    enabled: !!userId && !!setupId, retry: false, gcTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.from('track_trace_stage_recordings')
        .select('id,setup_id,race_class,started_at,ended_at,samples')
        .eq('user_id', userId!).eq('race_class', raceClass).eq('setup_id', setupId!);
      if (error) throw error;
      const rows = (data ?? []) as Array<LinkedStageRecording & { samples: StageSample[] }>;
      if (!rows.length) return [];
      const { summarizeStage } = await import('@/features/track-trace/stageRecording');
      return rows.map(({ samples, ...row }) => {
        if (!samples?.length) return row;
        const elapsedMs = Date.parse(row.ended_at) - Date.parse(row.started_at);
        const metrics = summarizeStage(samples, elapsedMs);
        return { ...row, telemetry: {
          elapsedMs, distanceMeters: metrics.distance, maxSpeedMps: metrics.maxSpeed, averageSpeedMps: metrics.avgSpeed,
          maxLateralG: metrics.maxLateral, maxAccelerationG: metrics.maxAcceleration, maxBrakingG: metrics.maxBraking,
          averageGpsAccuracyMeters: metrics.avgAccuracy,
        } };
      });
    },
  });
  const { terrainAssessments, setupCompletion, linkedTrackTrace } = buildOffroadSetupAssistInput({
    raceClass, stageName, setupId, raceScheduleId, state, recordings: recordings.data ?? [],
  }).offroadContext;
  const assessedCount = terrainAssessments.filter(terrain => terrain.assessed).length;
  const complaintCount = terrainAssessments.reduce((count, terrain) => count + terrain.complaints.length, 0);
  return <section id="offroad-setup-assist" tabIndex={-1} aria-labelledby="offroad-setup-assist-heading" className="scroll-mt-48 space-y-2 rounded-2xl border border-[#E5E7EB] bg-white p-6 shadow-sm">
    <h3 id="offroad-setup-assist-heading" className="text-base font-bold text-[#1A1B23]">OnlyFast Setup Assist <span className="ml-1 text-xs text-[#007DAE]">BETA</span></h3>
    <dl aria-label="Terrain assessment summary" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {terrainAssessments.map(({ terrainId, terrain, rating }) => {
        const style = TERRAIN_RATING_STYLES[rating];
        return <div key={terrainId} className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-2">
          <dt className="text-xs font-semibold text-[#1A1B23]">{terrain}</dt>
          <dd className="mt-1 inline-block rounded px-1.5 py-0.5 text-xs font-semibold" style={{ backgroundColor: style.fill, color: style.text }}>{style.label}</dd>
        </div>;
      })}
    </dl>
    <ul className="flex flex-wrap gap-x-4 gap-y-1 py-1 text-xs font-medium text-[#4B5563]">
      <li>{assessedCount} of {terrainAssessments.length} terrain types assessed</li>
      <li>{complaintCount} handling {complaintCount === 1 ? 'complaint' : 'complaints'} reported</li>
      <li>Setup Sheet {setupCompletion.percentage}% complete</li>
    </ul>
    <p className="text-sm text-muted-foreground">{recordings.isError ? 'Track Trace links are temporarily unavailable.'
      : recordings.isFetching ? 'Checking for linked Track Trace telemetry…'
      : linkedTrackTrace.length ? `${linkedTrackTrace.length} Track Trace ${linkedTrackTrace.length === 1 ? 'recording linked' : 'recordings linked'} to ${stageName}.`
      : `No Track Trace telemetry linked to ${stageName}.`}</p>
    <p className="text-sm text-muted-foreground">Offroad/Rally recommendations are coming soon.</p>
  </section>;
}
