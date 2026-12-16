import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import React from 'react';
import {QueryClient,QueryClientProvider,useQuery,useQueryClient} from '@tanstack/react-query';
import ts from 'typescript';
import {mapReviewBundle} from '../src/features/track-trace/telemetryModel.ts';
import {getDefaultSelectedLap} from '../src/features/track-trace/circuit/sessionReview.ts';
import {lapCompatibility} from '../src/features/track-trace/circuit/cornerBenchmarks.ts';
import {buildCompatibleOptimum} from '../src/features/track-trace/circuit/overallAssist.ts';
import * as styles from '../src/components/homeActionStyles.ts';
import {reviewFixture} from './helpers/trackTraceReviewFixture.ts';

const require=createRequire(import.meta.url),{create,act}=require('react-test-renderer');
const text=(n:any):string=>typeof n==='string'?n:(n?.children??[]).map(text).join('');
function harness(invalid:'first'|'all'|null=null,incompatiblePrimary=false){
 const session=reviewFixture();if(invalid)for(const [i,l] of session.laps!.entries())l.isValid=invalid==='all'?false:i!==0;
 if(incompatiblePrimary)session.laps![0].traceCompatibility={trackVersion:99};
 const summary={session:{id:session.id,user_id:'owner',name:'Recorded practice',started_at:session.startedAt,ended_at:session.endedAt,track_map_id:session.trackId},laps:session.laps!.map(l=>({id:l.id,lap_number:l.lapNumber,duration_ms:l.lapTimeMs,is_valid:l.isValid,started_at:l.startedAt,ended_at:l.endedAt,sector_times_ms:l.sectorTimesMs})),sectors:[],analysis:[]};
 let reads=0,mounts=0,tree:any;
 const pass=(tag:string)=>({children,...props}:any)=>React.createElement(tag,props,children);
 function Blueprint(){const [remembered,setRemembered]=React.useState(0);React.useEffect(()=>{mounts++;},[]);return React.createElement('button',{'aria-label':'Remember Blueprint',onClick:()=>setRemembered(n=>n+1)},String(remembered));}
 const modules:Record<string,unknown>={
  react:React,'react/jsx-runtime':require('react/jsx-runtime'),'lucide-react':require('lucide-react'),'@tanstack/react-query':{useQuery,useQueryClient},
  '@/components/ui/button':{Button:pass('button')},'@/components/ui/card':{Card:pass('section')},'@/components/ui/skeleton':{Skeleton:pass('div')},'@/lib/utils':{cn:(...s:string[])=>s.join(' ')},'@/components/homeActionStyles':styles,
  '../reviewService':{fetchLapSessionDetail:async()=>{reads++;return {data:session};}},'../telemetryModel':{mapReviewBundle},'../circuit/overallAssist':{buildCompatibleOptimum},'../circuit/cornerBenchmarks':{lapCompatibility},'../circuit/sessionReview':{getDefaultSelectedLap},'../circuit/lapFiltering':{formatLapTime:(n:number)=>String(n)},
  './RecordedLapReview':{RecordedLapReview:({lap,comparisonLap}:any)=>React.createElement('div',{'data-primary':lap?.id??'', 'data-comparison':comparisonLap?.id??''})},
  './OverallAssistPanel':{OverallAssistPanel:Blueprint},'./LapSectorTable':{LapSectorTable:()=>null},'./LapComparison':{LapComparison:()=>null},'./CornerBenchmarkReview':{CornerBenchmarkReview:()=>null},'./OptimumLapSummary':{OptimumLapSummary:()=>null},'./ShareTelemetryPanel':{ShareTelemetryPanel:()=>null},
 };
 const source=readFileSync(new URL('../src/features/track-trace/views/SessionDetailPage.tsx',import.meta.url),'utf8');
 const compiled=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const exports:any={};new Function('require','exports',compiled)((name:string)=>{assert(name in modules,'Unresolved review dependency '+name);return modules[name];},exports);
 const query=new QueryClient({defaultOptions:{queries:{retry:false}}});
 const settle=async(fn?:()=>unknown)=>act(async()=>{if(fn)await fn();await new Promise(r=>setTimeout(r,10));});
 return {get tree(){return tree;},get reads(){return reads;},get mounts(){return mounts;},settle,
  selector:()=>tree.root.findByProps({'aria-label':'Primary lap'}),
  board:()=>tree.root.findAll((n:any)=>n.type==='div'&&'data-primary' in n.props)[0],
  button:(name:string)=>tree.root.findAllByType('button').find((n:any)=>text(n)===name),
  async mount(){await settle(()=>{tree=create(React.createElement(QueryClientProvider,{client:query},React.createElement(exports.SessionDetailPage,{sessionId:session.id,userId:'owner',revision:'pro',summary})));});await settle();},
  async close(){await settle(()=>tree?.unmount());query.clear();},
 };
}

test('review selects the first valid lap, skips an excluded first lap and updates core data from one cached read',async()=>{
 const h=harness('first');try{await h.mount();assert.equal(h.selector().props.value,'lap-2');assert.equal(h.board().props['data-primary'],'lap-2');assert.equal(h.reads,1);assert.equal(h.tree.root.findAllByProps({'aria-label':'Advanced analysis'})[0].findAllByType('button').length,6);await h.settle(()=>h.selector().props.onChange({target:{value:'lap-3'}}));assert.equal(h.board().props['data-primary'],'lap-3');assert.equal(h.reads,1);}finally{await h.close();}
});

test('comparison is explicit, accepts another compatible lap and retains primary context on return',async()=>{
 const h=harness();try{await h.mount();await h.settle(()=>h.button('Compare Laps').props.onClick());const compare=()=>h.tree.root.findByProps({'aria-label':'Comparison lap'});assert.equal(compare().props.value,'');assert.equal(h.board(),undefined);await h.settle(()=>compare().props.onChange({target:{value:'lap-3'}}));assert.equal(h.board().props['data-primary'],'lap-1');assert.equal(h.board().props['data-comparison'],'lap-3');await h.settle(()=>h.button('Back to lap review').props.onClick());assert.equal(h.selector().props.value,'lap-1');assert.equal(h.reads,1);}finally{await h.close();}
});

test('Blueprint is opened on demand and remains mounted/cached across primary-lap changes',async()=>{
 const h=harness();try{await h.mount();assert.equal(h.mounts,0);await h.settle(()=>h.button('Lap Blueprint').props.onClick());assert.equal(h.mounts,1);await h.settle(()=>h.tree.root.findByProps({'aria-label':'Remember Blueprint'}).props.onClick());await h.settle(()=>h.selector().props.onChange({target:{value:'lap-2'}}));assert.equal(h.board().props['data-primary'],'lap-2');await h.settle(()=>h.button('Lap Blueprint').props.onClick());assert.equal(h.mounts,1);assert.equal(text(h.tree.root.findByProps({'aria-label':'Remember Blueprint'})),'1');assert.equal(h.reads,1);}finally{await h.close();}
});

test('all-invalid history has an empty primary selector and never invents or fetches a selected lap',async()=>{
 const h=harness('all');try{await h.mount();assert.equal(h.selector().props.value,'');assert.equal(h.selector().props.disabled,true);assert.equal(h.board(),undefined);assert.equal(h.reads,0);assert.match(text(h.tree.toJSON()),/No valid completed laps/);}finally{await h.close();}
});

test('a selected historical lap with incompatible provenance stays viewable but cannot enter a comparison',async()=>{
 const h=harness(null,true);try{await h.mount();assert.equal(h.board().props['data-primary'],'lap-1');await h.settle(()=>h.button('Compare Laps').props.onClick());assert.match(text(h.tree.toJSON()),/Different track version/);assert.equal(h.tree.root.findAllByProps({'aria-label':'Comparison lap'}).length,0);assert.equal(h.board(),undefined);}finally{await h.close();}
});
