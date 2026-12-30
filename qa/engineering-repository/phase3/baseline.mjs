import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as input from '../../../supabase/functions/_shared/setup-assist-input.ts';
import * as response from '../../../supabase/functions/_shared/setup-assist-response.ts';
import { appendOnlyLapsTelemetryToSetupAssistPrompt } from '../../../supabase/functions/_shared/setup-assist-onlylaps-context.ts';

// Compile the unchanged edge handler. This bridge has no production credentials, URL or fetch.
const source=readFileSync(new URL('../../../supabase/functions/get-suggestions/index.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source.replace('import.meta.main','true'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText;
const construct=new Function('require','exports','Deno','fetch','console',compiled);
const sessionId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

export function isolatedBaseline() {
  let handler, active;
  const modules={
    '../_shared/setup-assist-input.ts':input,
    '../_shared/setup-assist-response.ts':response,
    '../_shared/usage-authorization.ts':{
      resolveServerMembership:async()=> 'team', reserveUsage:async()=>({status:'reserved',reservation:{}}),
      finishUsage:async()=>{},releaseUsage:async()=>{},
    },
    'https://esm.sh/@supabase/supabase-js@2':{createClient:()=>({auth:{getUser:async()=>({data:{user:{id:'test-only-reviewer'}}})}})},
    '../_shared/beta-features.ts':{hasBetaFeatureForUser:async()=>Boolean(active?.telemetry)},
    '../_shared/onlylaps-setup-context-store.ts':{createOnlyLapsSetupContextStore:()=>({})},
    '../_shared/setup-assist-onlylaps-context.ts':{
      appendOnlyLapsTelemetryToSetupAssistPrompt,
      loadSetupAssistOnlyLapsPromptContext:async ({betaEnabled})=>{
        const measured=betaEnabled?active.telemetry:null;
        return {promptContext:measured?{promptSection:'measured_facts: laps='+measured.laps+', fastest_lap_ms='+measured.fastestLapMs}:null,debug:{}};
      },
      toBetaSetupAssistTelemetryDebug:()=>({context_used:Boolean(active?.telemetry)}),
    },
  };
  construct(name=>{
    if(!Object.hasOwn(modules,name))throw new Error('Unavailable baseline dependency '+name);
    return modules[name];
  },{},{
    env:{get:()=> 'synthetic-only'},serve:callback=>{handler=callback;},
  },async (_url,init)=>{
    const payload=JSON.parse(init.body);
    const result=await active.provider(payload);
    return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(result)}}]}));
  },{log(){},error(){}});

  return async (scenario,provider)=>{
    if(active)throw new Error('Use one active baseline invocation per bridge');
    active={telemetry:scenario.telemetry,provider};
    try {
      const result=await handler(new Request('http://127.0.0.1/isolated-get-suggestions',{
        method:'POST',headers:{Authorization:'Bearer synthetic-only','Content-Type':'application/json'},
        body:JSON.stringify({onlyfast_session_id:sessionId,...scenario.request}),
      }));
      if(!result.ok)throw new Error('Isolated production handler returned '+result.status);
      return await result.json();
    } finally {active=null;}
  };
}
