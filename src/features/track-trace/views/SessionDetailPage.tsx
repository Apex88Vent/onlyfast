import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {ArrowLeft,Columns2,Flag,Map,Route,Sparkles,Table2} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Card} from '@/components/ui/card';
import {Skeleton} from '@/components/ui/skeleton';
import {cn} from '@/lib/utils';
import {homeActionCardClassName,homeActionIconClassName,homeActionIconContainerClassName,homeActionLabelClassName} from '@/components/homeActionStyles';
import {fetchLapSessionDetail,regenerateSessionCornerAnalysis,renameLapSession} from '../reviewService';
import {mapReviewBundle} from '../telemetryModel';
import {buildCompatibleOptimum} from '../circuit/overallAssist';
import {lapCompatibility} from '../circuit/cornerBenchmarks';
import {getDefaultSelectedLap} from '../circuit/sessionReview';
import {formatLapTime} from '../circuit/lapFiltering';
import type {TraceContext} from '../api';
import {LapSectorTable} from './LapSectorTable';
import {LapComparison} from './LapComparison';
import {OptimumLapSummary} from './OptimumLapSummary';
import {CornerBenchmarkReview} from './CornerBenchmarkReview';
import {OverallAssistPanel} from './OverallAssistPanel';
import {ShareTelemetryPanel} from './ShareTelemetryPanel';
import {RecordedLapReview} from './RecordedLapReview';

const tools=[
 {id:'comparison',title:'Compare Laps',icon:Columns2},
 {id:'optimum',title:'Optimum Lap',icon:Flag},
 {id:'corners',title:'Corner Analysis',icon:Route},
 {id:'trace',title:'GPS Trace / Replay',icon:Map},
 {id:'overall',title:'Lap Blueprint',icon:Sparkles},
 {id:'sectors',title:'Sector Comparison',icon:Table2},
] as const;
type Tool='core'|'observations'|typeof tools[number]['id'];

export function SessionDetailPage({sessionId,userId,revision,summary,readOnly=true}:{sessionId:string;userId:string;revision:string;summary:TraceContext;readOnly?:boolean}){
 const metadata=useMemo(()=>mapReviewBundle({...summary},[],{derive:false}),[summary]);
 const [primaryId,setPrimaryId]=useState(()=>getDefaultSelectedLap((metadata.laps??[]).filter(l=>l.isValid))?.id??'');
 const [comparisonId,setComparisonId]=useState(''),[tool,setTool]=useState<Tool>('core');
 const [units,setUnits]=useState<'imperial'|'metric'>('imperial');
 const [blueprintOpened,setBlueprintOpened]=useState(false),[optimumOpened,setOptimumOpened]=useState(false);
 const [replayOptimum,setReplayOptimum]=useState(false),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const heading=useRef<HTMLHeadingElement>(null),cache=useQueryClient();
 const key=['track_trace','detail',userId,revision,sessionId];
 const sessionLevel=!metadata.laps?.length;
 const needsDetail=!!primaryId||sessionLevel||['overall','optimum','observations'].includes(tool);
 const detail=useQuery({queryKey:key,queryFn:async({signal})=>{const response=await fetchLapSessionDetail(sessionId,signal);if(!response.data)throw Error(response.error??'Telemetry unavailable');return response.data;},enabled:needsDetail,staleTime:300000,gcTime:0,retry:false,refetchOnWindowFocus:false});
 const session=detail.data??metadata,valid=(session.laps??[]).filter(l=>l.isValid);
 const primary=valid.find(l=>l.id===primaryId)??getDefaultSelectedLap(valid);
 const primaryCompatibility=primary?lapCompatibility(session,primary):null;
 const comparisonOptions=primaryCompatibility?[]:valid.filter(l=>l.id!==primary?.id&&!lapCompatibility(session,l));
 const comparison=comparisonOptions.find(l=>l.id===comparisonId)??null;
 const paired=primary?[primary,...(comparison?[comparison]:[])]:[];
 const visualSession=useMemo(()=>session.hasStoredCornerDefinitions===false||session.geometryCompatibility==='unverified'?{...session,cornerDefinitions:null,cornerAnalysis:null}:session,[session]);
 const optimum=useMemo(()=>detail.data&&optimumOpened?buildCompatibleOptimum(session):null,[detail.data,session,optimumOpened]);
 useEffect(()=>{if(tool!=='core')heading.current?.focus();},[tool]);
 function selectPrimary(id:string){setPrimaryId(id);setReplayOptimum(false);setTool('core');}
 function openTool(next:Tool){if(next==='overall')setBlueprintOpened(true);if(next==='optimum')setOptimumOpened(true);setTool(next);}
 async function action(kind:'rename'|'corners'){
  const name=kind==='rename'?window.prompt('Session name (leave blank to use the default)',session.sessionName??''):'';if(name===null)return;
  setBusy(true);try{const result=kind==='rename'?await renameLapSession(sessionId,name):await regenerateSessionCornerAnalysis(sessionId);if(result.data){cache.setQueryData(key,result.data);setMessage(kind==='rename'?'Session renamed.':'Corner preview regenerated; stored telemetry and definitions are unchanged.');}else setMessage(result.error??'Action unavailable.');}finally{setBusy(false);}
 }
 function telemetryState():ReactNode{
  if(detail.isError)return <p role="alert" className="text-sm text-red-800">Recorded telemetry could not be loaded. Lap totals and selection are retained. <Button variant="link" onClick={()=>void detail.refetch()}>Retry</Button></p>;
  if(detail.isPending&&needsDetail)return <div role="status" className="space-y-2"><p className="text-sm">Loading recorded telemetry…</p><Skeleton className="h-24 rounded-xl"/></div>;
  return null;
 }
 const waiting=detail.isPending&&needsDetail||detail.isError;
 const comparisonSelector=<label className="block text-sm font-medium">Compare with<select aria-label="Comparison lap" value={comparison?.id??''} onChange={e=>setComparisonId(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-input bg-card px-3"><option value="">Choose another valid lap</option>{comparisonOptions.map(l=><option key={l.id} value={l.id}>Lap {l.lapNumber} · {formatLapTime(l.lapTimeMs)}</option>)}</select></label>;
 function observations(){
  return <div className="space-y-3 text-sm"><p>{session.notes||'No session notes stored.'}</p>{summary.analysis.map(a=><article key={a.id}>{a.summary_text&&<p className="whitespace-pre-wrap">{a.summary_text}</p>}{a.optimum_lap_time_ms!==null&&<p>Stored optimum: {formatLapTime(a.optimum_lap_time_ms)}</p>}</article>)}{session.gpsErrorMessage&&<p role="alert">{session.gpsErrorMessage}</p>}<ShareTelemetryPanel session={session}/>{!readOnly&&<div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy} onClick={()=>void action('rename')}>Rename session</Button><Button variant="outline" disabled={busy} onClick={()=>void action('corners')}>Regenerate corner preview</Button></div>}{message&&<p role="status">{message}</p>}<details><summary className="min-h-11 cursor-pointer py-3">Stored statistics, exclusions and diagnostics</summary><p className="mb-2">Stored measurements are retained in their original units (speed: m/s; loads: G).</p><pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words text-xs">{JSON.stringify({laps:session.laps?.map(({rawTrace,smoothedTrace,...lap})=>lap),diagnostics:session.recordingDiagnostics},null,2)}</pre></details></div>;
 }
 function focusedContent():ReactNode{
  if(tool==='observations')return observations();
  if(waiting)return telemetryState();
  if(tool==='optimum')return optimum?<><p className="text-sm">Theoretical sector sum across all compatible valid laps; not necessarily an achievable connected lap.</p><OptimumLapSummary optimum={optimum} session={session} onReplay={()=>setReplayOptimum(true)}/>{replayOptimum&&<LapComparison session={visualSession} selectedLap={optimum.lap} selectedSamplesOverride={optimum.samples} selectedLabel="Theoretical optimum sector composite" validLaps={valid} optimum={optimum} showCornerAnalysis={false}/>}</>:<p>Complete compatible sector timings and lap timestamps are required for an optimum lap.</p>;
  if(!primary)return <p>No valid completed lap is available for this tool.</p>;
  if(tool==='comparison'&&primaryCompatibility)return <p className="text-sm">{primaryCompatibility}. This lap cannot be compared with this session's layout.</p>;
  if(tool==='comparison')return <>{comparisonSelector}{comparison?<><LapSectorTable session={session} validLaps={paired} optimum={null} onReplayLap={lap=>selectPrimary(lap.id)} onReplayOptimum={()=>undefined} selectedLapId={primary.id} showOptimumDetails={false} readOnly/><RecordedLapReview key={primary.id+comparison.id} session={visualSession} lap={primary} comparisonLap={comparison} units={units}/></>:<p className="text-sm text-muted-foreground">Choose a comparison lap. Only your primary lap is selected initially.</p>}</>;
  if(tool==='sectors')return <>{comparisonSelector}<LapSectorTable session={session} validLaps={paired} optimum={null} onReplayLap={lap=>selectPrimary(lap.id)} onReplayOptimum={()=>undefined} selectedLapId={primary.id} showOptimumDetails={false} readOnly/></>;
  if(tool==='corners')return <CornerBenchmarkReview session={session} lapId={primary.id} units={units}/>;
  if(tool==='trace')return <LapComparison session={visualSession} selectedLap={primary} validLaps={valid.filter(l=>!lapCompatibility(session,l))} optimum={null} showCornerAnalysis={false}/>;
  return null;
 }
 const duration=Date.parse(session.endedAt)-Date.parse(session.startedAt);
 const title=tool==='observations'?'Session observations':tools.find(t=>t.id===tool)?.title;
 return <div className="min-w-0 space-y-3" aria-label="Lap-driven session review">
  <header><h2 className="break-words text-xl font-bold">{session.sessionName||session.trackName}</h2><p className="mt-1 text-sm text-muted-foreground">{session.endedAt?'Saved circuit session':'Unfinished session'} · {Number.isFinite(Date.parse(session.startedAt))?new Date(session.startedAt).toLocaleString():'Date unavailable'}</p></header>
  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[['Fastest lap',formatLapTime(metadata.fastestLapTimeMs)],['Average lap',formatLapTime(metadata.averageLapTimeMs)],['Valid laps',String(valid.length)],['Duration',Number.isFinite(duration)?String(Math.max(0,duration)/1000)+' s':'Unavailable']].map(([label,value])=><Card key={label} className="min-w-0 rounded-2xl p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 break-words text-lg font-bold tabular-nums">{value}</p></Card>)}</div>
  <Card className="flex flex-wrap items-end gap-3 rounded-2xl p-3">
   <label className="min-w-0 flex-1 basis-40 text-sm font-medium">Select Lap<select aria-label="Primary lap" value={primary?.id??''} disabled={!valid.length} onChange={e=>selectPrimary(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-input bg-card px-3">{!valid.length&&<option value="">No valid completed laps</option>}{session.laps?.map(l=><option key={l.id} value={l.id} disabled={!l.isValid}>Lap {l.lapNumber} · {formatLapTime(l.lapTimeMs)}{!l.isValid?' · Excluded':''}</option>)}</select></label>
   <label className="text-sm">Units<select aria-label="Review units" value={units} onChange={e=>setUnits(e.target.value as typeof units)} className="ml-2 min-h-11 rounded-lg border border-input bg-card px-2"><option value="imperial">Yards / mph</option><option value="metric">Meters / km/h</option></select></label>
  </Card>
  {tool==='core'?<>
   {!primary&&<p role="status" className="rounded-xl bg-muted/50 p-3 text-sm">No valid completed laps. {sessionLevel?'Available session telemetry and observations remain accessible.':'Excluded laps are retained in session observations.'}</p>}
   {primary||sessionLevel?waiting?telemetryState():<RecordedLapReview key={primary?.id??'session'} session={visualSession} lap={primary} units={units}/>:null}
   <section aria-label="Advanced analysis" className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 sm:gap-3">{tools.map(({id,title:label,icon:Icon})=><button key={id} type="button" onClick={()=>openTool(id)} className={cn(homeActionCardClassName,'grid grid-cols-[48px_minmax(0,1fr)] gap-2 max-[379px]:grid-cols-[32px_minmax(0,1fr)] max-[379px]:gap-1.5 sm:min-h-[78px] sm:p-2')}><span className={cn(homeActionIconContainerClassName,'sm:h-12 sm:w-12')}><Icon aria-hidden="true" className={cn(homeActionIconClassName,'sm:h-10 sm:w-10')} strokeWidth={2.2}/></span><span className={cn(homeActionLabelClassName,'text-sm max-[379px]:text-sm sm:text-base')}>{label}</span></button>)}</section>
   <Button variant="link" className="min-h-11" onClick={()=>openTool('observations')}>Session observations</Button>
  </>:<section className="min-w-0 space-y-3" aria-label="Focused analysis"><div className="flex flex-wrap items-center justify-between gap-2"><h3 id="trace-tool-heading" ref={heading} tabIndex={-1} className="text-lg font-semibold">{title}</h3><Button variant="outline" className="min-h-11" onClick={()=>setTool('core')}><ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true"/>Back to lap review</Button></div>{tool!=='overall'&&focusedContent()}</section>}
  {blueprintOpened&&<div hidden={tool!=='overall'}>{waiting?telemetryState():<OverallAssistPanel session={session} units={units} allowAi={!readOnly}/>}</div>}
 </div>;
}
