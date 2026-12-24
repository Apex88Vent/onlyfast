// This test uses synthetic coordinates. Only screen control runs against the actual device.
export const modes = ['Free Mode','Track Trace Mode','Session Mode'];
export const run = { mode: 0, linked: false, summary: '' };
const point = (lng:number) => ({ lat:35,lng,accuracy:4,speed:25,heading:null,altitude:100,timestamp:new Date().toISOString() });
const track = {
  map: { id:crypto.randomUUID(),track_name:'Test oval',version:1,start_finish_path:[point(-117.9994),point(-117.9986)],
    outside_path:[],inside_path:[],base_layer:null,track_type:'dirt_oval' },
  sectors: null
};

export const testGps = {
  watchPosition(callback:PositionCallback) {
    const start = Date.now();
    return window.setInterval(() => {
      const elapsed = (Date.now()-start)/1000;
      const angle = Math.max(-1,elapsed-90.5)*Math.PI/60;
      callback({timestamp:Date.now(),coords:{latitude:35+Math.sin(angle)*.001,
        longitude:-118+Math.cos(angle)*.001,accuracy:4,speed:elapsed<90?0:6,heading:null,altitude:100}} as GeolocationPosition);
    },1000);
  },
  clearWatch(id:number) { window.clearInterval(id); }
};

export async function traceRpc(name:string, args:Record<string,unknown>) {
  switch(name) {
    case 'get_track_trace_session':
      return { session:{name:modes[run.mode], setup_id:run.linked?'local-test-setup':null} };
    case 'begin_track_trace_recording': return {status:'recording',track:run.mode===0?null:track};
    case 'append_track_trace_samples': return;
    case 'complete_track_trace_recording':
      run.summary = `Completed${run.linked ? ' · Practice' : ''} · ${args.p_sample_count} samples · ${(args.p_laps as unknown[]).length} laps`;
      return {saved:true};
    default: throw new Error('Unsupported test operation');
  }
}
