import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { getDefaultRaceSessionLabels } from '@/lib/raceWeekendSessions';
import { TROPHY_TRUCK, type OffroadBetaClass } from '@/lib/offroadRally';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { TRACK_TRACE_NAME, traceRpc } from './api';
import { TrackTraceBetaBadge } from './TrackTraceBeta';
import { captureStageSample, stageSegmentDistance, summarizeStage, type StageSample } from './stageRecording';
import { listDrafts, loadSamples, putDraft, putSample, putStageDraft, removeDraft, type RecordingDraft } from './recordingJournal';
import { useCircuitGps } from './useCircuitGps';
import { GForceIndicator, GForceTelemetryReadouts } from './views/GForceIndicator';
import { PhoneOrientationCalibration } from './views/PhoneOrientationCalibration';
import TracePathPreview from './TracePathPreview';
import { metersPerSecondToMilesPerHour, splitVehicleLongitudinalG } from './circuit/telemetryMath';
import type { PhoneMountOrientation } from './circuit/types';

const summaryColumns = 'id,setup_id,started_at,ended_at,race_class';
type RecordingSummary = { id: string; setup_id: string | null; started_at: string; ended_at: string; race_class: OffroadBetaClass };
type Recording = RecordingSummary & { samples: StageSample[] };
type StageChoice = { id: string; race_class: string; race_weekend_id: string | null; setup_name: string; session_label: string | null; setup_type: string; archived_at?: string | null };

function elapsed(value: number) {
  const seconds = Math.floor(Math.max(0, value) / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(part => String(part).padStart(2, '0')).join(':');
}

const reading = (value: number | null | undefined, unit: string, decimals = 1) => value == null ? 'Unavailable' : `${value.toFixed(decimals)} ${unit}`;
const distanceLabel = (value: number | null) => reading(value == null ? null : value / 1609.344, 'mi', 2);
const speedLabel = (value: number | null) => reading(metersPerSecondToMilesPerHour(value), 'mph');

function StageReview({ recording, stages, stagesUnavailable, busy, onSave, onAssociate, onDone }: {
  recording: Recording; stages: StageChoice[]; stagesUnavailable: boolean; busy: boolean; onSave?: (setupId: string | null) => void;
  onAssociate?: (setupId: string | null) => void; onDone: () => void;
}) {
  const [setupId, setSetupId] = useState(recording.setup_id ?? '');
  const duration = Date.parse(recording.ended_at) - Date.parse(recording.started_at);
  const summary = useMemo(() => summarizeStage(recording.samples, duration), [recording.samples, duration]);
  const defaults = getDefaultRaceSessionLabels(recording.race_class);
  const stats = [
    ['Elapsed time', elapsed(duration)], ['Distance', distanceLabel(summary.distance)],
    ['Max speed', speedLabel(summary.maxSpeed)], ['Average speed', speedLabel(summary.avgSpeed)],
    ['Max lateral G', reading(summary.maxLateral, 'G', 2)], ['Max acceleration', reading(summary.maxAcceleration, 'G', 2)],
    ['Max braking', reading(summary.maxBraking, 'G', 2)], ['Average GPS accuracy', reading(summary.avgAccuracy, 'm', 0)],
  ];
  return <Card className="space-y-4 rounded-2xl p-4 sm:p-6">
    <h2 className="text-xl font-bold">Stage recording review</h2>
    <p className="text-sm text-muted-foreground">{new Date(recording.started_at).toLocaleString()}</p>
    <TracePathPreview centered paths={summary.route.map((points, index) => ({ label: summary.route.length === 1 ? 'Recorded route' : `Route segment ${index + 1}`, points, color: '#007DAE' }))} />
    {recording.samples.length === 1 && <p className="text-sm text-muted-foreground">One GPS fix was captured. A route needs two or more fixes.</p>}
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">{stats.map(([label, value]) => <div key={label} className="rounded-lg bg-muted p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 font-semibold tabular-nums">{value}</dd>
    </div>)}</dl>
    <div className="space-y-2">
      <label htmlFor="stage-recording-setup" className="block text-sm font-semibold">Event and stage</label>
      <select id="stage-recording-setup" className="min-h-12 w-full rounded-lg border bg-background px-3 text-sm" value={setupId} onChange={event => setSetupId(event.target.value)} disabled={busy || stagesUnavailable}>
        <option value="">Independent recording</option>
        {setupId && !stages.some(stage => stage.id === setupId) && <option value={setupId}>Saved stage</option>}
        {stages.map(stage => <option key={stage.id} value={stage.id}>{stage.setup_name} · {stage.session_label || defaults[stage.setup_type as keyof typeof defaults] || stage.setup_type}</option>)}
      </select>
      {stagesUnavailable && <p role="status" className="text-sm text-muted-foreground">Saved stages are temporarily unavailable.</p>}
    </div>
    <div className="flex flex-wrap gap-3">
      {onSave && <Button disabled={busy} onClick={() => onSave(setupId || null)}>{busy ? 'Saving…' : 'Save recording'}</Button>}
      {onAssociate && <Button disabled={busy || stagesUnavailable || setupId === (recording.setup_id || '')} onClick={() => onAssociate(setupId || null)}>Save stage link</Button>}
      <Button variant="outline" disabled={busy} onClick={onDone}>{onSave ? 'Keep draft and close' : 'Close review'}</Button>
    </div>
  </Card>;
}

export default function StageRecordingPage({ userId, setupId, raceClass }: { userId: string; setupId: string | null; raceClass: OffroadBetaClass }) {
  const [draft, setDraft] = useState<RecordingDraft | null>(null);
  const [drafts, setDrafts] = useState<RecordingDraft[]>([]);
  const [review, setReview] = useState<Recording | null>(null);
  const [orientation, setOrientation] = useState<PhoneMountOrientation>('top_forward');
  const [distance, setDistance] = useState(0);
  const [latest, setLatest] = useState<StageSample>();
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [offset, setOffset] = useState(0);
  const activeDraft = useRef<RecordingDraft | null>(null);
  const samples = useRef<StageSample[]>([]);
  const interrupted = useRef(false);
  const journal = useRef(Promise.resolve());
  const alive = useRef(false);
  const action = useRef(false);

  const history = useQuery({ queryKey: ['track_trace_stage_history', userId, raceClass, offset], gcTime: 0, retry: false, queryFn: async () => {
    const { data, error } = await supabase.from('track_trace_stage_recordings').select(summaryColumns).eq('user_id', userId)
      .eq('race_class', raceClass).order('started_at', { ascending: false }).range(offset, offset + 19);
    if (error) throw error;
    return data as RecordingSummary[];
  } });
  const stageChoices = useQuery({ queryKey: ['track_trace_stage_choices', userId, raceClass], gcTime: 0, retry: false, queryFn: async () => {
    const rows = await traceRpc<StageChoice[]>('list_user_setup_summaries');
    return rows.filter(stage => stage.race_class === raceClass && stage.race_weekend_id && !stage.archived_at && stage.setup_type !== 'base_template');
  } });

  const gps = useCircuitGps((point, motion) => {
    const current = activeDraft.current;
    if (!current || current.ended) return;
    const sample = captureStageSample(point, motion, samples.current, interrupted.current);
    if (!sample) return;
    interrupted.current = false;
    const leg = stageSegmentDistance(samples.current.at(-1), sample);
    samples.current.push(sample);
    setDistance(value => value + leg);
    setLatest(sample);
    journal.current = journal.current.then(() => putSample(current, sample)).catch(() => {
      if (alive.current) { gps.stop(); setError('Local storage stopped accepting GPS points. End and save the retained points or resume GPS after freeing space.'); }
    });
  }, () => { interrupted.current = true; }, orientation, true);

  const updateDrafts = async () => {
    const rows = await listDrafts(userId);
    if (alive.current) setDrafts(rows.filter(row => row.mode === 'stage' && (row.raceClass ?? TROPHY_TRUCK) === raceClass));
  };
  useEffect(() => {
    alive.current = true;
    void updateDrafts().catch(() => { if (alive.current) setError('Local recording storage is unavailable.'); });
    return () => { alive.current = false; };
    // The page is keyed by the verified account and active class.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, raceClass]);
  useEffect(() => {
    if (!draft || draft.ended) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [draft]);

  async function perform(work: () => Promise<void>, message: string) {
    if (action.current) return;
    action.current = true;
    setBusy(true); setError(''); setNotice('');
    try { await work(); }
    catch { if (alive.current) setError(message); }
    finally { action.current = false; if (alive.current) setBusy(false); }
  }

  function start() {
    void perform(async () => {
      const id = crypto.randomUUID();
      const next: RecordingDraft = { owner: userId, session: id, recorder: id, track: null, started: new Date().toISOString(),
        ended: null, acknowledged: 0, interruptions: [], mode: 'stage', raceClass,
        setupId: stageChoices.data?.find(stage => stage.id === setupId)?.id, mountOrientation: orientation };
      await putDraft(next);
      if (!alive.current) return;
      activeDraft.current = next;
      samples.current = []; interrupted.current = false;
      setLatest(undefined); setDistance(0); setNow(Date.now()); setDraft(next); gps.start();
    }, 'Recording could not start. Check device storage and retry.');
  }

  function restore(next: RecordingDraft) {
    void perform(async () => {
      const points = await loadSamples(userId, next.session);
      if (!alive.current) return;
      samples.current = points;
      activeDraft.current = next;
      interrupted.current = true;
      setOrientation(next.mountOrientation ?? 'top_forward');
      setDistance(points.reduce((sum, point, i) => sum + stageSegmentDistance(points[i - 1], point), 0));
      setLatest(points.at(-1)); setDraft(next);
    }, 'The local recording could not be opened.');
  }

  function end() {
    void perform(async () => {
      const current = activeDraft.current;
      if (!current || !samples.current.length) return;
      gps.stop();
      const ended = { ...current, ended: new Date().toISOString() };
      activeDraft.current = ended;
      setDraft(ended);
      await journal.current;
      await putStageDraft(ended, samples.current);
    }, 'The recording ended. Review the retained points and save them before closing this page.');
  }

  function save(recording: Recording, stageId: string | null) {
    void perform(async () => {
      const { error } = await supabase.from('track_trace_stage_recordings').insert({ ...recording, user_id: userId, setup_id: stageId });
      if (error) {
        if (error.code !== '23505') throw error;
        const existing = await supabase.from('track_trace_stage_recordings').select('id').eq('id', recording.id).eq('user_id', userId).single();
        if (existing.error || !existing.data) throw error;
      }
      await removeDraft(userId, recording.id);
      if (!alive.current) return;
      activeDraft.current = null; setDraft(null);
      setNotice('Recording saved.');
      await Promise.all([updateDrafts(), history.refetch()]);
    }, 'The recording could not be saved. Your local draft is available to retry. If its stage was removed, save it as an independent recording.');
  }

  const endReview = draft?.ended ? { id: draft.session, started_at: draft.started, ended_at: draft.ended, setup_id: draft.setupId ?? null, race_class: raceClass, samples: samples.current } : null;
  const motion = gps.motionSnapshot.lateralG == null && gps.motionSnapshot.longitudinalG == null ? latest : gps.motionSnapshot;
  const { accelG, brakingG } = splitVehicleLongitudinalG(motion?.longitudinalG);
  const motionActive = motion?.lateralG != null || motion?.longitudinalG != null;
  const speedMph = gps.state === 'active' ? metersPerSecondToMilesPerHour(gps.fix?.speed) : null;
  return <main className="mx-auto min-h-dvh max-w-4xl space-y-4 px-4 pb-8 pt-[max(1rem,env(safe-area-inset-top))]">
    {!draft && <Link to="/app" className="inline-flex min-h-11 items-center text-[#007DAE] underline">Back to OnlyFast</Link>}
    <div className="flex flex-wrap items-center gap-2"><h1 className="text-2xl font-bold">{TRACK_TRACE_NAME}</h1><TrackTraceBetaBadge /></div>
    {error && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-blue-50 p-3 text-sm">{notice}</p>}
    {endReview ? <StageReview key={endReview.id} recording={endReview} stages={stageChoices.data ?? []} stagesUnavailable={stageChoices.isError} busy={busy}
      onSave={id => save(endReview, id)} onDone={() => void perform(async () => { await updateDrafts(); activeDraft.current = null; setDraft(null); }, 'The draft is still open. Save the recording or retry closing it.')} />
      : review ? <StageReview key={review.id} recording={review} stages={stageChoices.data ?? []} stagesUnavailable={stageChoices.isError} busy={busy} onDone={() => setReview(null)}
        onAssociate={id => void perform(async () => {
          const result = await supabase.from('track_trace_stage_recordings').update({ setup_id: id }).eq('id', review.id).eq('user_id', userId).select('setup_id').single();
          if (result.error) throw result.error;
          if (alive.current) { setReview({ ...review, setup_id: id }); setNotice('Stage link saved.'); }
        }, 'The stage link could not be saved. Check that the stage is still available.')} />
      : <>
        <Card className="space-y-4 rounded-2xl p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-bold">Stage Recording</h2>
            <span role="status" className="rounded-lg bg-muted px-3 py-1 text-sm font-semibold">{gps.state === 'active' ? 'Recording' : gps.running ? 'Acquiring GPS' : draft ? 'GPS paused' : 'Ready'}</span></div>
          <p className="text-sm text-muted-foreground">{raceClass} · Start and end recording while stationary.</p>
          {!draft ? <PhoneOrientationCalibration selectedOrientation={orientation} onChange={setOrientation} warning={null} /> : <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div><div className="text-xs text-muted-foreground">Live speed</div><div className="text-3xl font-bold tabular-nums">{speedMph == null ? '—' : `${Math.round(speedMph)} mph`}</div></div>
              <div><div className="text-xs text-muted-foreground">Elapsed time</div><div className="text-xl font-bold tabular-nums">{elapsed(now - Date.parse(draft.started))}</div></div>
              <div><div className="text-xs text-muted-foreground">Distance</div><div className="text-xl font-bold tabular-nums">{distanceLabel(latest ? distance : null)}</div></div>
              <div><div className="text-xs text-muted-foreground">GPS accuracy</div><div className="text-xl font-bold tabular-nums">{gps.state === 'active' && gps.fix?.accuracy != null ? `±${Math.round(gps.fix.accuracy)} m` : '—'}</div></div>
            </div>
            <div className="grid grid-cols-[92px_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[140px_minmax(0,1fr)]">
              <GForceIndicator speedMph={speedMph} lateralG={motion?.lateralG} accelG={accelG} brakingG={brakingG} active={motionActive} size="large" />
              <GForceTelemetryReadouts speedMph={speedMph} lateralG={motion?.lateralG} accelG={accelG} brakingG={brakingG} active={motionActive} />
            </div>
            {gps.error && <p role="alert" className="text-sm text-amber-900">{gps.error}</p>}
            <p className="text-xs text-muted-foreground">{gps.wake} {gps.motionStatus}</p>
          </>}
          <div className="flex flex-wrap gap-3">
            {!draft && <Button disabled={busy} onClick={start}>Start recording</Button>}
            {draft && !gps.running && <Button variant="outline" disabled={busy} onClick={gps.start}>Resume GPS</Button>}
            {gps.running && gps.motionPermission !== 'granted' && <Button variant="outline" onClick={() => void gps.enableMotion()}>Enable motion sensors</Button>}
            {draft && <Button disabled={busy || !latest} onClick={end}>End recording</Button>}
            {draft && !latest && <Button variant="outline" disabled={busy} onClick={() => void perform(async () => {
              gps.stop();
              activeDraft.current = null;
              await journal.current;
              await removeDraft(userId, draft.session);
              if (alive.current) { setDraft(null); await updateDrafts(); }
            }, 'The empty draft could not be closed.')}>Cancel recording</Button>}
          </div>
        </Card>
        {!draft && <Card className="space-y-3 rounded-2xl p-4 sm:p-6">
          <h2 className="text-xl font-bold">Stage recording history</h2>
          {drafts.map(row => <Button key={row.session} variant="outline" disabled={busy} onClick={() => restore(row)}>Open local draft · {new Date(row.started).toLocaleString()}</Button>)}
          {history.isError && <p role="alert" className="text-sm">Recording history could not be loaded. <button className="underline" onClick={() => void history.refetch()}>Retry</button></p>}
          {history.isSuccess && !history.data.length && <p className="text-sm text-muted-foreground">No saved recordings on this page.</p>}
          {history.data?.map(row => <button key={row.id} className="block w-full rounded-lg border p-3 text-left text-sm font-semibold" disabled={busy} onClick={() => void perform(async () => {
            const result = await supabase.from('track_trace_stage_recordings').select(`${summaryColumns},samples`).eq('id', row.id).eq('user_id', userId).single();
            if (result.error) throw result.error;
            if (alive.current) setReview(result.data as Recording);
          }, 'This recording could not be opened.')}>{new Date(row.started_at).toLocaleString()} · {elapsed(Date.parse(row.ended_at) - Date.parse(row.started_at))}</button>)}
          <div className="flex gap-2">
            {offset > 0 && <Button variant="outline" onClick={() => setOffset(offset - 20)}>Newer</Button>}
            {history.data?.length === 20 && <Button variant="outline" onClick={() => setOffset(offset + 20)}>Older</Button>}
          </div>
        </Card>}
      </>}
  </main>;
}
