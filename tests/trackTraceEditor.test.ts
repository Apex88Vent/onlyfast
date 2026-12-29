import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';

function service(map:object) {
  const code=readFileSync(new URL('../src/features/track-trace/editService.ts',import.meta.url),'utf8');
  const exports:any={};
  const js=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  new Function('exports','require',js)(exports, (name:string)=>name==='./api'?{traceRpc:async()=>map}:{});
  return exports;
}
test('maps with private fields removed still load in the editor',async()=>{
  const api=service({id:'shared',publication_status:'published',is_owner:false});
  const {data}=await api.getTrackMapById('shared');
  assert.deepEqual(data.representative_path_raw,[]);
  assert.deepEqual(data.representative_path_smoothed,[]);
  assert.deepEqual(data.revision_history,[]);
  assert.equal((await api.getEditableCornerTrack('shared')).data,null);
});
test('editing corners requires a private Track Trace copy',async()=>{
  for(const requires_copy of [true,false]){
    const api=service({id:'map',publication_status:'private',is_owner:true,requires_copy});
    assert.equal(Boolean((await api.getEditableCornerTrack('map')).data),!requires_copy);
  }
});
