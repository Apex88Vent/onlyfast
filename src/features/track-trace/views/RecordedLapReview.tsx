import {useEffect,useMemo,useRef,useState} from 'react';
import {Pause,Play,RotateCcw} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Card} from '@/components/ui/card';
import {formatLapTime} from '../circuit/lapFiltering';
import {getLapTelemetrySamples,getLapTopSpeedMph,getReplayLapColor} from '../circuit/sessionReview';
import type {SavedLapRecord,SavedLapSession} from '../circuit/types';
import {getLapReplayPath} from './LapTraceView';
import {ReplayMap} from './ReplayMap';
import {ReplayTelemetryPanel} from './ReplayTelemetryPanel';
import {RecordedTelemetryChart} from './RecordedTelemetryChart';

type Units='imperial'|'metric';
function LapDisplay({session,lap,units,progress,showMotion=true,accentColor='#007DAE'}:{session:SavedLapSession;lap:SavedLapRecord|null;units:Units;progress:number;showMotion?:boolean;accentColor?:string}){
 const samples=useMemo(()=>lap?getLapTelemetrySamples(session,lap):session.telemetrySamples??[],[session,lap]);
 const path=useMemo(()=>getLapReplayPath({lap,samples,traceMode:'raw'}),[lap,samples]);
 const [mapMode,setMapMode]=useState<'full'|'follow'>('full');
 const title=lap?'Lap '+lap.lapNumber:'Session recording';
 const topMph=lap?getLapTopSpeedMph(lap,session.telemetrySamples??[]):null;
 const top=topMph===null?'Unavailable':`${(units==='metric'?topMph*1.609344:topMph).toFixed(1)} ${units==='metric'?'km/h':'mph'}`;
 const average=lap?.averageSpeed==null?'Unavailable':`${(lap.averageSpeed*(units==='metric'?3.6:2.2369362921)).toFixed(1)} ${units==='metric'?'km/h':'mph'}`;
 const hasMotion=samples.some(s=>s.lateralG!==null||s.longitudinalG!==null);
 return <Card className="min-w-0 space-y-3 rounded-2xl p-3" aria-label={title+' core telemetry'}>
  <h3 className="font-semibold">{title}</h3>
  {lap&&<dl className="grid grid-cols-3 gap-2 text-xs">{[['Lap time',formatLapTime(lap.lapTimeMs)],['Top speed',top],['Average speed',average]].map(([label,value])=><div key={label} className="min-w-0 rounded-xl bg-muted/50 p-2"><dt className="text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-sm font-semibold tabular-nums">{value}</dd></div>)}</dl>}
  {showMotion&&<><ReplayTelemetryPanel title={title+' recorded'} samples={samples} progress={progress} lap={lap} compact/>{!hasMotion&&<p className="text-xs text-muted-foreground">Recorded G-force is unavailable for this {lap?'lap':'session'}.</p>}</>}
  <RecordedTelemetryChart samples={samples} series={[{key:'speed',label:'Speed',color:accentColor,factor:units==='metric'?3.6:2.2369362921}]} unit={units==='metric'?'km/h':'mph'} title={title+' speed trace'}/>
  {path.length>1?<ReplayMap track={session.trackMap} traces={[{id:lap?.id??'session',label:title,path,progress,color:accentColor}]} title={title+' GPS trace'} viewMode={mapMode} onViewModeChange={setMapMode} className="h-[220px]"/>:<p className="text-sm text-muted-foreground">Recorded GPS trace is unavailable for this {lap?'lap':'session'}.</p>}
 </Card>;
}

// Replay uses the original OnlyLaps normalized progress clock, sample selection,
// map projection and animated G indicator. It does not calculate or save telemetry.
export function RecordedLapReview({session,lap,comparisonLap=null,units}:{session:SavedLapSession;lap:SavedLapRecord|null;comparisonLap?:SavedLapRecord|null;units:Units}){
 const [progress,setProgress]=useState(0),[playing,setPlaying]=useState(false),[rate,setRate]=useState(1);
 const progressRef=useRef(0);
 const primarySamples=useMemo(()=>getLapTelemetrySamples(session,lap),[session,lap]);
 const comparisonSamples=useMemo(()=>getLapTelemetrySamples(session,comparisonLap),[session,comparisonLap]);
 const duration=lap?.lapTimeMs??Math.max(0,Date.parse(session.endedAt)-Date.parse(session.startedAt));
 const hasSamples=(session.telemetrySamples??[]).some(s=>!lap||s.lapNumber===lap.lapNumber);
 const hasRecording=hasSamples||(lap?.rawTrace?.length??0)>1||(lap?.smoothedTrace?.length??0)>1;
 function seek(value:number){progressRef.current=value;setProgress(value);}
 useEffect(()=>{
  if(!playing||!Number.isFinite(duration)||duration<=0)return;
  const startedAt=performance.now()-progressRef.current*duration/rate;let frame=0;
  function tick(now:number){const next=Math.min(1,(now-startedAt)*rate/duration);progressRef.current=next;setProgress(next);if(next<1)frame=requestAnimationFrame(tick);else setPlaying(false);}
  frame=requestAnimationFrame(tick);return()=>cancelAnimationFrame(frame);
 },[playing,rate,duration]);
 return <section className="min-w-0 space-y-3" aria-label={comparisonLap?'Side-by-side lap comparison':'Primary recorded telemetry'}>
  <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-2">
   <Button variant="outline" className="min-h-11" aria-label={playing?'Pause telemetry replay':'Play telemetry replay'} disabled={!hasRecording||!Number.isFinite(duration)||duration<=0} onClick={()=>{if(progressRef.current>=1)seek(0);setPlaying(p=>!p);}}>{playing?<Pause className="h-4 w-4"/>:<Play className="h-4 w-4"/>}<span className="ml-2">{playing?'Pause':'Replay'}</span></Button>
   <Button variant="outline" className="min-h-11" aria-label="Restart telemetry replay" onClick={()=>{setPlaying(false);seek(0);}}><RotateCcw className="h-4 w-4"/></Button>
   <label className="text-xs">Playback speed <select aria-label="Telemetry playback speed" className="min-h-11 rounded-lg border bg-card px-2" value={rate} onChange={e=>setRate(Number(e.target.value))}>{[.5,1,1.5,2].map(r=><option key={r} value={r}>{r}x</option>)}</select></label>
   <label className="min-w-0 flex-1 basis-40 text-xs">Recorded lap position<input type="range" aria-label="Recorded telemetry position" className="min-h-11 w-full accent-[#007DAE]" min={0} max={1000} value={Math.round(progress*1000)} onChange={e=>{setPlaying(false);seek(Number(e.target.value)/1000);}}/></label>
  </div>
  {comparisonLap?<><p className="text-xs text-muted-foreground">Primary Lap {lap?.lapNumber} and comparison Lap {comparisonLap.lapNumber}. Replay uses the original normalized lap position. Scroll the paired charts and maps on narrow screens.</p><div className="grid grid-cols-2 gap-2"><ReplayTelemetryPanel title={'Primary Lap '+lap?.lapNumber} samples={primarySamples} progress={progress} lap={lap} compact accentColor={getReplayLapColor('primary')}/><ReplayTelemetryPanel title={'Compare Lap '+comparisonLap.lapNumber} samples={comparisonSamples} progress={progress} lap={comparisonLap} compact accentColor={getReplayLapColor('comparison')}/></div><div className="overflow-x-auto rounded-xl" tabIndex={0} role="region" aria-label="Scrollable side-by-side telemetry"><div className="grid min-w-[600px] grid-cols-2 gap-3"><LapDisplay session={session} lap={lap} units={units} progress={progress} showMotion={false} accentColor={getReplayLapColor('primary')}/><LapDisplay session={session} lap={comparisonLap} units={units} progress={progress} showMotion={false} accentColor={getReplayLapColor('comparison')}/></div></div></>:<LapDisplay session={session} lap={lap} units={units} progress={progress}/>}
 </section>;
}
