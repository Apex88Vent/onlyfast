import { useCallback, useEffect, useRef, useState } from 'react';
import { traceRpc, type TraceContext } from './api';
import { CircuitRecorder, samplePoint, type RecordingTrack } from './circuit/recorder';
import { emptyMotionTelemetry } from './circuit/telemetryMath';

import { listDrafts, loadSamples, putDraft, putSample, removeDraft, type RecordingDraft } from './recordingJournal';
import { useCircuitGps } from './useCircuitGps';
import { RunningSession } from './RunningSession';
import { requestSessionStart, type SessionStart } from './sessionStart';
import {Button} from '@/components/ui/button';
import {Card} from '@/components/ui/card';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from '@/components/ui/dialog';

import type { PhoneMountOrientation } from './circuit/types';
import { PhoneOrientationCalibration } from './views/PhoneOrientationCalibration';

const button = 'min-h-12 rounded-lg bg-[#007DAE] px-4 py-3 font-semibold text-white disabled:opacity-50';
export default function TrackTraceRecorder({ userId, sessionId, onSaved, initialStart }: { initialStart?: SessionStart; userId: string; sessionId: string; onSaved: (id: string) => void }) {
  const draft = useRef<RecordingDraft | null>(null);
  const engine = useRef<CircuitRecorder | null>(null);
  const localWrites = useRef(Promise.resolve());
  const uploading = useRef<Promise<void> | null>(null);
  const mounted = useRef(true);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sync, setSync] = useState('');
  const [confirmCode, setConfirmCode] = useState('');
  const [answer, setAnswer] = useState('');
  const [completed, setCompleted] = useState(false);
  const [canStart, setCanStart] = useState(false);
  const [mountOrientation,setMountOrientation]=useState<PhoneMountOrientation>(initialStart?.orientation ?? 'top_forward');
  function interrupt() {
    if (!draft.current || !engine.current) return;
    const index = engine.current.samples.length;
    if (!draft.current.interruptions.includes(index)) draft.current.interruptions.push(index);
    engine.current.interrupt();
    localWrites.current = localWrites.current.then(() => putDraft(draft.current!)).catch(storageError);
  }
  const gps = useCircuitGps((point, motion) => {
    if (!draft.current || draft.current.ended || !engine.current) return;
    const sample = engine.current.add(point, motion);
    if (!sample) return;
    Object.assign(sample,{phoneMountOrientation:mountOrientation??'top_forward'});
    localWrites.current = localWrites.current.then(() => putSample(draft.current!, sample)).catch(storageError);
  }, interrupt,mountOrientation??'top_forward');
  function storageError() {
    gps.stop();
    if (mounted.current) setError('Local storage failed. GPS stopped to protect your recording. Keep this page open; download the retained recording or retry saving.');
  }
  const uploadSamples = useCallback(async () => {
    if (!draft.current || !engine.current) return;
    const d = draft.current;
    try {
      await localWrites.current;
      // Snapshot only locally committed samples. Repeated requests use the same
      // recorder/index/content and are accepted once by the server.
      const retained = await loadSamples(d.owner, d.session);
      for (let start = d.acknowledged; start < retained.length; start += 100) {
        const batch = retained.slice(start, start + 100);
        await traceRpc('append_track_trace_samples', { p_session_id: d.session, p_recorder_id: d.recorder, p_samples: batch });
        d.acknowledged = start + batch.length;
      }
      if (mounted.current && d.acknowledged>0) setSync(`${d.acknowledged} samples saved on server.`);
    } catch { if (mounted.current) setSync('Upload pending. Samples are retained on this device; reconnect and retry. Access changes may also prevent uploading.'); }
  }, []);
  const upload = useCallback(() => {
    return uploading.current ??= uploadSamples().finally(() => { uploading.current = null; });
  }, [uploadSamples]);
  // Consume the tap for this keyed recorder once. Changes to the live GPS
  // snapshot must never restart the session or reload its journal.
  const launch = useRef(initialStart ? () => arm(initialStart) : null);
  const { requestWake, releaseIfIdle } = gps;
  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    if (launch.current) requestWake();
    void (async () => {
      try {
        const detail = await traceRpc<TraceContext>('get_track_trace_session', { p_session_id: sessionId });
        let existing = (await listDrafts(userId)).find(d => d.session === sessionId);
        if (cancelled) return;
        const server = detail.session.device_info?.track_trace_recording as {recorder:string;started:string;status:string;track:RecordingTrack|null}|undefined;
        if (!existing && server?.status === 'recording') {
          existing = { owner:userId,session:sessionId,recorder:server.recorder,started:server.started,track:server.track,ended:null,acknowledged:0,interruptions:[] };
          // Server recovery also works if the device journal was evicted. It
          // uses the original map/version snapshot, never a new track clone.
          let after=-1;
          while (true) {
            const rows = await traceRpc<import('./circuit/types').LapTelemetrySample[]>('get_track_trace_samples',{p_session_id:sessionId,p_after:after});
            if (!mounted.current) return;
            for (const row of rows) {
              if (row.sampleIndex!==after+1) throw new Error('Incomplete server journal.');
              await putSample(existing,row); after=row.sampleIndex;
            }
            if(rows.length<500)break;
          }
          await putDraft(existing);
        }
        if (existing && !existing.track && server?.track) existing.track=server.track;
        if (!mounted.current) return;

        setCanStart(!detail.session.started_at && !detail.session.ended_at || !!existing);
        if (existing) {
          const retained=await loadSamples(userId, sessionId);
          const recoveredOrientation=existing.mountOrientation??(retained[0] as {phoneMountOrientation?:PhoneMountOrientation}|undefined)?.phoneMountOrientation;
          const orientation=recoveredOrientation&&['top_forward','bottom_forward','left_forward','right_forward'].includes(recoveredOrientation)?recoveredOrientation:null;
          setMountOrientation(orientation);if(orientation)existing.mountOrientation=orientation;
          existing.acknowledged = 0;
          const restored = new CircuitRecorder(existing.track);
          for (const sample of retained) {
            if (existing.interruptions.includes(sample.sampleIndex) || (sample as {interruptionBefore?:boolean}).interruptionBefore) restored.interrupt();
            const rebuilt=restored.add(samplePoint(sample), { ...emptyMotionTelemetry(), ...sample });
            if(rebuilt)Object.assign(rebuilt,sample);
          }
          if (!mounted.current) return;
          draft.current = existing; engine.current = restored;
          if (!existing.ended) {
            existing.interruptions.push(restored.samples.length); restored.interrupt();
            await putDraft(existing);
          }
        }
        if (cancelled) return;
        setCompleted(!!detail.session.ended_at && !existing);
        setReady(true);
        const start = launch.current;
        launch.current = null;
        if (start && !existing && !detail.session.started_at && !detail.session.ended_at) {
          void start();
        } else {
          releaseIfIdle();
        }
      } catch {
        if (cancelled) return;
        releaseIfIdle();
        setError('This recording could not be loaded. Retained local data has not been removed.');
      }
    })();
    const timer = window.setInterval(() => { void upload(); }, 3000);
    const online = () => void upload(); window.addEventListener('online', online);
    return () => { cancelled = true; mounted.current = false; window.clearInterval(timer); window.removeEventListener('online', online); };
    // This component is keyed by owner/session. Draft and upload refs hold the
    // current journal; permission changes unmount it and stop GPS.
  }, [userId, sessionId, requestWake, releaseIfIdle, upload]);

  async function arm(sensors: SessionStart) {
    // Keep the screen awake through journal and server setup, before the first fix.
    gps.requestWake();
    setBusy(true); setError('');
    try {
      let d = draft.current;
      if (!d) {
        d = { owner: userId, session: sessionId, recorder: crypto.randomUUID(), started: new Date().toISOString(), track: null, ended: null, acknowledged: 0, interruptions: [],mountOrientation:mountOrientation??'top_forward' };
        await putDraft(d);
        if (!mounted.current) return;
        draft.current = d;
      }
      const response = await traceRpc<{ track: RecordingTrack | null; status: string }>('begin_track_trace_recording', { p_session_id: sessionId, p_recorder_id: d.recorder, p_started_at: d.started });
      const previousTrack = d.track;
      d.track = response.track;
      await putDraft(d);
      if (!mounted.current) return;
      if (response.status === 'completed') { setCompleted(true); return; }
      if (!engine.current || previousTrack?.map.id !== d.track?.map.id) {
        const samples = engine.current?.samples ?? [];
        engine.current = new CircuitRecorder(d.track);
        for (const sample of samples) {
          if (d.interruptions.includes(sample.sampleIndex) || (sample as {interruptionBefore?:boolean}).interruptionBefore) engine.current.interrupt();
          const rebuilt=engine.current.add(samplePoint(sample), { ...emptyMotionTelemetry(), ...sample });
          if(rebuilt)Object.assign(rebuilt,sample);
        }
      }
      else interrupt();
      gps.start(sensors);
    } catch { if (mounted.current) setError('Recording could not start. Check access and connectivity, then retry. The prepared session and any retained recording remain available.'); }
    finally {
      gps.releaseIfIdle();
      if (mounted.current) setBusy(false);
    }
  }
  async function save() {
    const d = draft.current, e = engine.current;
    if (!d || !e || busy || (!d.ended && (!confirmCode || answer !== confirmCode))) return;
    if(!e.samples.length){
      gps.stop();setConfirmCode('');setAnswer('');
      setError('No GPS recording was captured. No samples were received, so this session has not been completed. Resume GPS after checking location access, or download diagnostics.');
      return;
    }
    setBusy(true); setError(''); gps.stop(); setConfirmCode(''); setAnswer('');
    try {
      d.ended ??= new Date().toISOString();
      await localWrites.current;
      // Retry all buffered fixes too, including a prior local-storage failure.
      await putDraft(d); for (const sample of e.samples) await putSample(d, sample);
      // An in-flight batch can predate the final GPS fixes. Wait for its
      // acknowledgement before taking the final snapshot and completing.
      await uploading.current;
      await upload();
      if (d.acknowledged !== e.samples.length) throw new Error('Upload is incomplete.');
      const result = await traceRpc<{ saved: boolean }>('complete_track_trace_recording', { p_session_id: d.session, p_recorder_id: d.recorder, p_ended_at: d.ended,
        p_sample_count: e.samples.length, p_laps: e.finish(d.session, d.owner), p_interruptions: d.interruptions });
      if (!result.saved) throw new Error('Completion was not confirmed.');
      await removeDraft(d.owner, d.session);
      if (mounted.current) { setCompleted(true); onSaved(d.session); }
    } catch { if (mounted.current) setError('Save not confirmed. Your recording remains on this device. Keep it here and retry after reconnecting; no samples have been discarded.'); }
    finally { if (mounted.current) setBusy(false); }
  }
  function download() {
    const url=URL.createObjectURL(new Blob([JSON.stringify({draft:draft.current,samples:engine.current?.samples,laps:engine.current?.laps,diagnostics:{gpsState:gps.state,errorCode:gps.errorCode,error:gps.error,secureContext:window.isSecureContext,visibility:document.visibilityState,wake:gps.wake,userAgent:navigator.userAgent}})],{type:'application/json'}));
    const link=document.createElement('a'); link.href=url; link.download=`track-trace-${sessionId}.json`; link.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const e=engine.current, d=draft.current;
  function confirmEnd() {
    setAnswer('');
    setConfirmCode(String(1000 + crypto.getRandomValues(new Uint32Array(1))[0] % 9000));
  }
  return <section className="min-w-0 space-y-3" aria-label="Live circuit recorder">
    {gps.running && d ? (
      <RunningSession started={d.started} motion={gps.motionSnapshot}
        speed={gps.state === 'active' ? gps.fix?.speed : null}
        timed={!!e?.track} lapStarted={e?.lapStarted} lastLap={e?.laps.at(-1)?.lapTimeMs}
        gpsError={gps.error} onEnd={confirmEnd}/>
    ) : completed ? (
      <Button onClick={()=>onSaved(sessionId)}>Review saved recording</Button>
    ) : !ready || busy ? (
      <p role="status">{error || (d?.ended ? 'Saving session…' : 'Starting session…')}</p>
    ) : <Card className="space-y-3 rounded-2xl p-4">
      {!d && <details>
        <summary>Phone orientation</summary>
        <PhoneOrientationCalibration selectedOrientation={mountOrientation} onChange={setMountOrientation} warning={null}/>
      </details>}
      {!d?.ended && <Button className={button} disabled={!canStart}
        onClick={()=>void arm(requestSessionStart(mountOrientation))}>{d?'Resume Session':'Start Session'}</Button>}
      {d && !d.ended && <Button variant="outline" onClick={confirmEnd}>End Session</Button>}
      {d?.ended && <Button className={button} onClick={()=>void save()}>Retry save</Button>}
      {d && <Button variant="outline" onClick={download}>Download retained recording</Button>}
    </Card>}
    <Dialog open={!!confirmCode} onOpenChange={open => { if (!open) setConfirmCode(''); }}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle>End Session</DialogTitle>
          <DialogDescription>Enter the safety code to stop recording.</DialogDescription>
        </DialogHeader>
        <form className="space-y-3" aria-label="Confirm end session"
          onSubmit={event => { event.preventDefault(); void save(); }}>
          <p className="text-center"><strong className="font-mono text-3xl tracking-widest">{confirmCode}</strong></p>
          <label htmlFor="trace-end-code" className="block">Four-digit safety code</label>
          <input id="trace-end-code" inputMode="numeric" maxLength={4} pattern="[0-9]{4}" autoComplete="off"
            className="min-h-12 w-full rounded-lg border p-3 text-center text-xl tracking-widest"
            value={answer} onChange={event => setAnswer(event.target.value)}/>
          <div className="flex flex-wrap gap-3">
            <Button className={button} disabled={answer !== confirmCode || busy}>
              {e?.samples.length ? 'Confirm end and save' : 'Stop without samples'}
            </Button>
            <Button variant="outline" type="button" onClick={()=>setConfirmCode('')}>Keep recording</Button>
          </div>
          {!e?.samples.length && <p className="text-sm text-amber-900">
            No GPS samples yet. Stopping now will leave the session available to resume.
          </p>}
        </form>
      </DialogContent>
    </Dialog>
    {!gps.running&&sync&&!!e?.samples.length&&<p role="status" className="text-sm">{sync} <Button variant="link" onClick={()=>void upload()}>Retry sync</Button></p>}
    {!gps.running&&ready&&(error||gps.error)&&<p role="alert" className="text-sm text-red-700">{error||gps.error}</p>}
  </section>;
}
export function TrackTraceRecovery({userId,onResume}:{userId:string;onResume:(id:string)=>void}) {
  const [drafts,setDrafts]=useState<RecordingDraft[]>([]);
  useEffect(()=>{let active=true;void listDrafts(userId).then(rows=>{if(active)setDrafts(rows);}).catch(()=>undefined);return()=>{active=false;};},[userId]);
  return drafts.length ? <section className="rounded-xl border border-amber-300 bg-amber-50 p-4" aria-label="Retained recordings"><h2 className="font-semibold">Retained recordings on this device</h2><p className="text-sm">Resume or retry saving after an interruption.</p>{drafts.map(d=><button key={d.session} className="block py-2 text-[#007DAE] underline" onClick={()=>onResume(d.session)}>{new Date(d.started).toLocaleString()} · {d.ended?'Save pending':'GPS interrupted'}</button>)}</section> : null;
}
