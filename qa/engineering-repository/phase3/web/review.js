const $=id=>document.getElementById(id);
const names={dirt_oval:'Dirt Oval',pavement_oval:'Pavement Oval',road_course:'Road Course',motorcycle:'Motorcycle',rc:'RC Racing'};
const verdictNames={correct:'Correct','needs-edits':'Needs edits',conditional:'Conditional',reject:'Reject'};
const display=value=>value===undefined||value===null||value===''?'Not supplied':
  typeof value==='string'?value.replaceAll('_',' ').replace(/^./,char=>char.toUpperCase()):String(value);
const number=value=>new Intl.NumberFormat().format(Number(value||0));
function element(tag,className,text){
  const node=document.createElement(tag);
  if(className)node.className=className;
  if(text!==undefined)node.textContent=text;
  return node;
}
function inputLabel(text,control){
  const label=element('label',null,text);
  label.append(control);
  return label;
}
function report(message='',error=false,id='status'){
  $(id).textContent=message;
  $(id).classList.toggle('error',error);
}
async function api(path,options={}){
  const response=await fetch('/api/'+path,{...options,headers:{...options.headers,
    ...(options.body?{'Content-Type':'application/json'}:{})}});
  const result=await response.json();
  if(!response.ok)throw Object.assign(new Error(result.error||'Local request failed'),{status:response.status});
  return result;
}
function putOptions(select,items,picked){
  select.replaceChildren(...items.map(([value,label])=>new Option(label,value)));
  if(items.some(([value])=>value===picked))select.value=picked;
}
function list(values){
  const root=element('dl','data-list');
  for(const [name,value] of values){
    const row=element('div');
    row.append(element('dt',null,name),element('dd',null,value));
    root.append(row);
  }
  return root;
}
function originalLink(source){
  const a=element('a','source-item',source.title+' · PDF p. '+source.pdf_page+(source.printed_page?' · printed p. '+source.printed_page:''));
  a.href='/api/source?id='+encodeURIComponent(source.id)+'#page='+source.pdf_page;
  a.target='_blank';
  a.rel='noopener';
  return a;
}
function details(title,body){
  const root=element('details');
  root.append(element('summary',null,title),body);
  return root;
}
let operator=null, classes=[], cases=[], current=null, loadId=0;

function signedOut(){
  ++loadId;
  operator=null;
  current=null;
  $('answers').replaceChildren();
  $('history').replaceChildren();
  $('workspace').hidden=true;$('account').hidden=true;$('signin').hidden=false;
  $('login').elements.password.value='';
}
async function signedIn(value){
  operator=value;
  $('avatar').textContent=value.name.slice(0,2).toUpperCase();
  $('reviewer-name').textContent=value.name;
  $('signin').hidden=true;$('workspace').hidden=false;$('account').hidden=false;
  classes=await api('catalog');
  const available=Object.keys(names).filter(key=>classes.some(item=>item.discipline===key));
  putOptions($('discipline'),available.map(key=>[key,names[key]]),'dirt_oval');
  await refreshClasses('Dwarf Cars');
}
function showProgress(){
  const group=classes.find(item=>item.discipline===$('discipline').value&&item.race_class===$('class').value);
  const discipline=classes.filter(item=>item.discipline===$('discipline').value);
  $('done-count').textContent=number(group?.completed);
  $('total-count').textContent=' / '+number(group?.total)+' scenarios';
  $('progress').max=group?.total||1;$('progress').value=group?.completed||0;
  $('discipline-progress').textContent=number(discipline.reduce((n,item)=>n+item.completed,0))+' of '+
    number(discipline.reduce((n,item)=>n+item.total,0))+' complete in '+(names[$('discipline').value]||'this discipline');
  $('latency').textContent=group?group.latency_ms+' ms':'—';
  $('tokens').textContent=group?number(group.estimated_input_tokens)+' tokens':'—';
  $('fail-count').textContent=group?number(group.failed_responses):'—';
}
async function refreshClasses(preferred){
  const filtered=classes.filter(item=>item.discipline===$('discipline').value);
  putOptions($('class'),filtered.map(item=>[item.race_class,item.race_class_label||item.race_class]),preferred);
  await refreshCases();
}
async function refreshCases(preferred){
  const version=++loadId;
  $('case').hidden=true;
  showProgress();
  const query=new URLSearchParams({discipline:$('discipline').value,class:$('class').value,filter:$('filter').value});
  const rows=await api('cases?'+query);
  if(version!==loadId)return;
  cases=rows;
  putOptions($('scenario'),rows.map(row=>[row.id,
    row.handling.map(display).join(' / ')+' — '+row.track]),preferred||rows.find(row=>row.id==='Dwarf Cars/TPL')?.id);
  $('next').disabled=rows.length===0;
  if(rows.length) await loadCase($('scenario').value);
  else report('No scenarios match this filter.');
}
async function loadCase(id){
  const version=++loadId;
  report('Loading comparison…');
  const data=await api('case?id='+encodeURIComponent(id));
  if(version!==loadId)return;
  current=data;
  render(data);
  $('case').hidden=false;
  report('');
}
function render({scenario,sources,history,answers}){
  $('discipline-label').textContent=names[scenario.discipline];
  $('case-title').textContent=scenario.label||scenario.raceClass;
  $('track-label').textContent=scenario.track.label;
  $('handling').dataset.count=String(scenario.zones.length);
  $('handling').replaceChildren(...scenario.zones.map(zone=>{
    const value=scenario.feedback[zone.key];
    const isProtected=scenario.protected.includes(zone.key);
    const box=element('div','zone '+(isProtected?'protected':value==='loose'||value==='oversteer'?'loose':!value?'unknown':''));
    box.append(element('small',null,zone.label+(isProtected?' · Protected':'')),element('b',null,display(value)));
    return box;
  }));
  const setup=$('setup');
  setup.replaceChildren();
  setup.append(element('p','subtext',scenario.completeness==='documented-fixture'?'Supplied fixture values':scenario.completeness==='missing-sheet'?
    'Custom setup sheet not supplied. Hardware remains unconfirmed.':'Incomplete fixture. Unlisted values are unknown.'));
  if(scenario.track.note)setup.append(element('p','subtext','Crew observation · '+scenario.track.note));
  if(scenario.telemetry)setup.append(element('p','subtext','Measured telemetry fixture · '+scenario.telemetry.laps+' laps, fastest '+(scenario.telemetry.fastestLapMs/1000).toFixed(1)+' s'));
  else setup.append(element('p','subtext','Telemetry unavailable'));
  if(scenario.setupFields.length)setup.append(list(scenario.setupFields.map(field=>[field.label,
    String(field.value)+(field.unit?' '+field.unit:'')])));
  const hardware=[];
  for(const key of ['manufacturer','model','surface'])if(scenario.hardware[key])hardware.push([display(key),scenario.hardware[key]]);
  for(const [key,value] of Object.entries(scenario.hardware.facts))hardware.push([key,display(value)]);
  if(hardware.length)setup.append(list(hardware));
  if(scenario.hardware.adjustments.length)setup.append(element('p','subtext','Confirmed adjustments · '+scenario.hardware.adjustments.join(', ').replaceAll('_',' ')));
  const references=$('references');
  references.replaceChildren(element('p','subtext','Editorial references for inspection. Recommendation eligibility requires technical approval.'));
  if(sources.length)references.append(...sources.map(originalLink));
  else references.append(element('p','subtext','No original source is assigned to this class in the shortlist.'));
  $('answers').replaceChildren(...answers.map(answer=>renderAnswer(answer,scenario,sources)));
  const log=$('history');
  log.replaceChildren();
  if(history.length) log.append(list(history.map(item=>['Candidate '+item.slot+' · '+verdictNames[item.verdict],
    new Date(item.created).toLocaleString()+(item.critical?' · Critical fail':item.score==null?'':' · '+item.score+'/100')])));
  else log.append(element('p','subtext','No saved reviews for this scenario.'));
}
function renderAnswer(answer,scenario,sources){
  const check=answer.validation;
  const card=element('article','answer panel'+(check.critical?' critical':''));
  const header=element('div','answer-header');
  header.append(element('h3',null,'Candidate '+answer.slot),
    element('span','answer-status',check.critical?'Critical failure':check.pass?'Checks passed':'Review flagged'));
  const body=element('div','answer-main');
  body.append(element('div','answer-decision',display(answer.decision)),element('p',null,answer.text));
  if(answer.actions.length){
    const ul=element('ul');
    for(const action of answer.actions){
      ul.append(element('li',null,(scenario.zones.find(zone=>zone.key===action.target)?.label||display(action.target))+' · '+action.text));
      if(action.tradeoff)ul.append(element('li',null,action.tradeoff));
    }
    body.append(ul);
  }
  card.append(header,body);
  const evidence=element('div','detail-body');
  if(check.citations.length){
    for(const cite of check.citations){
      evidence.append(element('p',null,(scenario.zones.find(zone=>zone.key===cite.target)?.label||display(cite.target))+' · '+
        cite.title+' · '+cite.edition+' · PDF p. '+cite.pdfPage+(cite.author?' · '+cite.author:'')));
      if(cite.sourceId)evidence.append(originalLink({id:cite.sourceId,title:cite.title,pdf_page:cite.pdfPage,printed_page:cite.printedPage}));
    }
  }else evidence.append(element('p',null,'No cited recommendation.'));
  if(answer.calculations?.length)evidence.append(list(answer.calculations.map(calc=>[display(calc.id.replaceAll('-',' ')),
    (typeof calc.result==='number'?calc.result.toFixed(2):Object.entries(calc.result).map(([key,value])=>key+' '+value.toFixed(2)).join(' / '))+' '+calc.units])));
  card.append(details(check.citations.length?'Supporting citations':'Evidence and calculations',evidence));
  const checks=element('div','detail-body');
  const ul=element('ul');
  for(const item of check.issues)ul.append(element('li',null,display(item.code.replaceAll('-',' '))+(item.detail?' · '+item.detail:'')));
  for(const question of check.reviewQuestions)ul.append(element('li',null,question));
  checks.append(ul);
  card.append(details('Validation details',checks));
  card.append(reviewForm(answer,scenario,sources));
  return card;
}
function reviewForm(answer,scenario,sources){
  const form=element('form','review-form');
  const verdict=element('select');verdict.required=true;
  putOptions(verdict,[['','Select verdict'],...Object.entries(verdictNames).filter(([key])=>!answer.validation.critical||key==='reject')],
    answer.review?.verdict||'');
  form.append(inputLabel('Technical verdict',verdict));
  const scoreRows=element('div','detail-body');
  const scoreInputs=new Map();
  for(const item of operator.rubric){
    const row=element('label','rubric-row');
    row.append(element('span',null,item.label+' · '+item.weight+'%'));
    if(answer.validation.applicable[item.id]===false)row.append(element('small',null,'N/A'));
    else{
      const select=element('select');select.setAttribute('aria-label',item.label);select.required=true;
      putOptions(select,[['','—'],...[0,1,2,3,4].map(value=>[String(value),String(value)])],
        answer.review?.scores?.[item.id]!=null ? String(answer.review.scores[item.id]):'');
      scoreInputs.set(item.id,select);
      row.append(select);
    }
    scoreRows.append(row);
  }
  scoreRows.prepend(element('p','subtext','0 is poor. 4 is strong. N/A weights are redistributed.'));
  const rubric=details('Score rubric',scoreRows);
  form.append(rubric);
  const notes=element('textarea');notes.maxLength=4000;notes.rows=2;notes.value=answer.review?.notes||'';
  form.append(inputLabel('Review notes',notes));
  const guidance=element('textarea');guidance.maxLength=4000;guidance.rows=2;guidance.value=answer.review?.proposed_guidance||'';
  const rationale=element('textarea');rationale.maxLength=4000;rationale.rows=2;rationale.value=answer.review?.rationale||'';
  const correction=element('div','detail-body');
  correction.append(inputLabel('Proposed correction',guidance),inputLabel('Mechanical reasoning and limitations',rationale));
  const links=new Map();
  for(const ref of sources){
    const c=element('input');c.type='checkbox';c.checked=answer.review?.evidence?.some(item=>item.id===ref.id)||false;
    const l=element('label','checkbox');l.append(c,document.createTextNode(ref.title+' · PDF p. '+ref.pdf_page));
    correction.append(l);
    links.set(ref.id,c);
  }
  form.append(details('Propose technical correction',correction));
  const button=element('button','primary','Save review');button.type='submit';
  const status=element('p','form-status',answer.review?(answer.review.critical?'Saved · Critical fail':'Saved · '+answer.review.score+'/100'):'');
  status.setAttribute('role','status');
  form.append(button,status);
  // Reveal a collapsed scoring control before native validation attempts to focus it.
  form.addEventListener('invalid',event=>{if(scoreRows.contains(event.target))rubric.open=true;},true);
  form.addEventListener('submit',async event=>{
    event.preventDefault();button.disabled=true;
    const payload={scenarioId:scenario.id,slot:answer.slot,verdict:verdict.value,notes:notes.value,version:answer.review?.version||null,
      scores:Object.fromEntries([...scoreInputs].map(([id,select])=>[id,Number(select.value)])),
      correction:guidance.value.trim()||rationale.value.trim()?{guidance:guidance.value,reasoning:rationale.value,
        sourceIds:[...links].filter(([,input])=>input.checked).map(([id])=>id)}:null};
    try{
      const saved=await api('reviews',{method:'POST',body:JSON.stringify(payload)});
      answer.review={...payload,...saved,critical:answer.validation.critical};
      status.textContent=answer.validation.critical?'Saved · Critical fail':'Saved · '+saved.score+'/100';
      classes=await api('catalog');showProgress();
      if(current?.scenario.id===scenario.id){
        const data=await api('case?id='+encodeURIComponent(scenario.id));
        $('history').replaceChildren(list(data.history.map(item=>['Candidate '+item.slot+' · '+verdictNames[item.verdict],new Date(item.created).toLocaleString()])));
      }
    }catch(error){status.textContent=error.message;}
    finally{button.disabled=false;}
  });
  return form;
}
function handle(error){
  if(error.status===401){signedOut();report(error.message,true,'login-status');}
  else report(error.message,true);
}
$('login').addEventListener('submit',async event=>{
  event.preventDefault();
  const values=new FormData(event.currentTarget);
  const submit=event.currentTarget.querySelector('button');
  submit.disabled=true;
  try{await signedIn(await api('login',{method:'POST',body:JSON.stringify(Object.fromEntries(values))}));}
  catch(error){report(error.message,true,'login-status');}
  finally{submit.disabled=false;}
});
$('logout').onclick=()=>api('logout',{method:'POST'}).then(signedOut).catch(handle);
$('discipline').onchange=()=>refreshClasses().catch(handle);
$('class').onchange=()=>refreshCases().catch(handle);
$('filter').onchange=()=>refreshCases().catch(handle);
$('scenario').onchange=()=>loadCase($('scenario').value).catch(handle);
$('next').onclick=async()=>{
  try{
    const query=new URLSearchParams({discipline:$('discipline').value,class:$('class').value,filter:'unreviewed'});
    const unfinished=await api('cases?'+query);
    const currentIndex=cases.findIndex(row=>row.id===$('scenario').value);
    const later=new Set(cases.slice(currentIndex+1).map(row=>row.id));
    const first=unfinished.find(row=>later.has(row.id))||unfinished[0];
    $('filter').value='all';
    if(first)await refreshCases(first.id);
    else {
      const more=classes.find(row=>row.discipline===$('discipline').value&&row.completed<row.total&&row.race_class!==$('class').value);
      if(more){$('class').value=more.race_class;$('filter').value='unreviewed';await refreshCases();}
      else report('All scenarios in this discipline are reviewed.');
    }
  }catch(error){handle(error);}
};
api('session').then(signedIn).catch(error=>{signedOut();if(error.status!==401)report(error.message,true,'login-status');});
