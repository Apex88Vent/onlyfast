import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as queue from '../src/lib/offlineQueue.ts';

const owner = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const other = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
function storage() {
  const values = new Map<string,string>();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => values.get(key) || null,
    setItem: (key: string,value: string) => values.set(key,value),
    get length() { return values.size; },
    key: (index: number) => [...values.keys()][index] || null,
    removeItem: (key: string) => values.delete(key),
  } });
  return values;
}
function item(userId=owner, name='Weekend') {
  return { ownerId: userId, op: 'insert' as const, setupType:'base' as const,
    setupName: name, payload: { id: crypto.randomUUID(), user_id:userId, notes:name } };
}
function savedRow(entry: queue.PendingSave, rowId: string) {
  return { id: rowId, user_id: entry.ownerId };
}
test('queue partitions owners, retains untrusted legacy entries and replays the returning owner', async () => {
  const saved=storage();
  const legacy={ id:'old',payload:{user_id:owner,notes:'legacy remains recoverable'} };
  localStorage.setItem('onlyfast_pending_saves_v1',JSON.stringify([legacy]));
  queue.enqueue(item(owner)); queue.enqueue(item(other));
  assert.equal(queue.readQueue().length,0);
  assert.equal(queue.readQueue(owner).length,1);
  assert.equal(queue.readQueue(other).length,1);
  let signedIn=other;
  const applied:string[]=[];
  const run=(id:string)=>queue.drainOwnedQueue(id,{
    currentUser:async()=>signedIn,save:async (entry, rowId)=>{applied.push(entry.ownerId);return savedRow(entry, rowId);},changed(){},
  });
  await run(owner); assert.deepEqual(applied,[]);
  await run(other); assert.deepEqual(applied,[other]);
  signedIn=owner; await run(owner); assert.deepEqual(applied,[other,owner]);
  assert.deepEqual(JSON.parse(saved.get('onlyfast_pending_saves_v1')!),[legacy]);
});
test('failures, expired sessions and interrupted replay preserve all remaining operations', async () => {
  storage(); const first=queue.enqueue(item(owner,'First'));queue.enqueue(item(owner,'Second'));
  const signedOut = await queue.drainOwnedQueue(owner,{currentUser:async()=>null,save:async()=>assert.fail(),changed(){}});
  assert.match(queue.setupSyncError(signedOut?.error), /Sign in/);
  assert.equal(queue.readQueue(owner).length,2);
  const rejection = { code: '42501', message: 'ROOKIE_SETUP_EDIT_LOCKED' };
  const rejected = await queue.drainOwnedQueue(owner,{currentUser:async()=>owner,save:async()=>{throw rejection;},changed(){}});
  assert.equal(rejected?.error, rejection);
  assert.deepEqual(rejected?.item, first);
  assert.match(queue.setupSyncError(rejected?.error), /48-hour Rookie edit window.*42501/);
  assert.equal(queue.readQueue(owner)[0].id,first.id);
  let current=owner;let changes=0;
  await queue.drainOwnedQueue(owner,{currentUser:async()=>current,save:async(entry, rowId)=>{current=other;return savedRow(entry, rowId);},changed(){changes++;}});
  assert.equal(queue.readQueue(owner).length,1);assert.equal(changes,0);
  await queue.drainOwnedQueue(owner,{currentUser:async()=>owner,save:async(entry, rowId)=>savedRow(entry, rowId),changed(){}});
  assert.equal(queue.readQueue(owner).length,0);
});
test('simultaneous drains execute one replay and stable row IDs survive retry', async () => {
  storage(); const pending=queue.enqueue(item());
  let release!:()=>void;
  const wait=new Promise<void>(resolve=>{release=resolve;}); let writes=0;
  const callbacks={currentUser:async()=>owner,save:async (entry: queue.PendingSave, rowId: string)=>{writes++;assert.equal(rowId,pending.payload.id);await wait;return savedRow(entry, rowId);},changed(){}};
  const first=queue.drainOwnedQueue(owner,callbacks);const second=queue.drainOwnedQueue(owner,callbacks);
  assert.equal(first,second);
  release();await Promise.all([first,second]);assert.equal(writes,1);
});
test('invalid ownership and failed durable storage cannot report queued success', () => {
  storage();
  assert.throws(()=>queue.enqueue({...item(),ownerId:other}),/owner mismatch/);
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>null,setItem:()=>{throw Error('quota full');}}});
  assert.throws(()=>queue.enqueue(item()),/quota full/);
});
test('invalid updates never become inserts, and only a matching server acknowledgement clears a legacy insert', async () => {
  storage();
  const draft = item();
  const invalid = queue.enqueue({ ...draft, op: 'update' });
  const failure = await queue.drainOwnedQueue(owner, { currentUser: async () => owner, save: async () => assert.fail(), changed() {} });
  assert.match(queue.setupSyncError(failure?.error), /valid setup reference/);
  assert.deepEqual(queue.readQueue(owner), [invalid]);

  storage();
  const legacy = queue.enqueue({ ...draft, rowId: draft.payload.id, payload: { user_id: owner, notes: 'Legacy data' } });
  let result = await queue.drainOwnedQueue(owner, {
    currentUser: async () => owner, save: async (_, rowId) => ({ id: rowId, user_id: other }), changed: () => assert.fail(),
  });
  assert.match(queue.setupSyncError(result?.error), /did not confirm saving/);
  assert.deepEqual(queue.readQueue(owner), [legacy]);
  result = await queue.drainOwnedQueue(owner, {
    currentUser: async () => owner,
    save: async (entry, rowId) => {
      assert.equal(rowId, draft.payload.id);
      assert.equal(entry.payload.notes, 'Legacy data');
      return savedRow(entry, rowId);
    },
    changed() { assert.equal(queue.queueSize(owner), 0); },
  });
  assert.equal(result, null);
});

function dashboardWrite(name: 'dbInsert' | 'dbUpdate', supabase: unknown) {
  const source=readFileSync(new URL('../src/components/SetupDashboard.tsx',import.meta.url),'utf8');
  const ast=ts.createSourceFile('dashboard.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  let expression='';
  const visit=(node:ts.Node)=>{if(ts.isVariableDeclaration(node)&&node.name.getText(ast)===name)expression=node.initializer!.getText(ast);ts.forEachChild(node,visit);};visit(ast);
  const helpers = source.slice(source.indexOf('const isPlainObject ='), source.indexOf('const lastOpenedSetupKey ='));
  const js=ts.transpileModule(`${helpers}\nconst save=${expression}`,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
  return new Function('supabase','supabaseUrl','useCallback','user',js+';return save;')(supabase,'https://fixture.invalid',(callback:unknown)=>callback,{ id: owner });
}
const auth = { getSession: async () => ({ data: { session: { user: { id: owner } } } }) };

for (const insertError of [{code:'23505',message:'duplicate key'}, {code:'42501',message:'ROOKIE_SETUP_EDIT_LOCKED'}])
test(`actual insert retry recovers a committed row after ${insertError.code}`, async () => {
  const id=crypto.randomUUID();let attempts=0;let updating=false;let lastValues:unknown;
  const query={insert(){attempts++;return this;},select(){return this;},eq(){return this;},
    update(values:unknown){updating=true;lastValues=values;return this;},
    async single(){return updating?{data:{id,user_id:owner},error:null}:{error:insertError};},
    async maybeSingle(){return {data:{id,user_id:owner,notes:'original'},error:null};}};
  const save = dashboardWrite('dbInsert', { auth,from:()=>query });
  assert.equal((await save({id,user_id:owner,notes:'newer queued edit'})).id,id);
  assert.deepEqual(lastValues,{notes:'newer queued edit'});
  assert.equal(attempts,1);
});

const missingColumn = { code: 'PGRST204', message: "Could not find the 'session_slowest_lap' column of 'race_setups' in the schema cache" };

test('schema compatibility resumes an insert with an empty missing field and preserves a populated field', async () => {
  storage();
  const values = item();
  const rows = new Map<string, Record<string, unknown>>();
  const save = dashboardWrite('dbInsert', { auth, from: () => ({
    insert(payload: Record<string, unknown>) { return { select() { return { async single() {
      if ('session_slowest_lap' in payload) return { error: missingColumn };
      rows.set(String(payload.id), payload);
      return { data: payload, error: null };
    } }; } }; },
  }) });
  const retry = () => queue.drainOwnedQueue(owner, {
    currentUser: async () => owner,
    save: (entry, rowId) => save({ ...entry.payload, id: rowId }),
    changed() { assert.equal(queue.queueSize(owner), 0); },
  });
  queue.enqueue({ ...values, payload: { ...values.payload, session_slowest_lap: null } });
  assert.equal(await retry(), null);
  assert.equal(rows.size, 1);
  assert.equal(rows.get(values.payload.id)?.notes, values.setupName);
  const pending = queue.enqueue({ ...values, payload: { ...values.payload, session_slowest_lap: '15.4' } });
  const failure = await retry();
  assert.equal(failure?.error, missingColumn);
  assert.match(queue.setupSyncError(failure?.error), /does not recognize a field.*PGRST204/);
  assert.deepEqual(queue.readQueue(owner), [pending]);
  assert.equal(rows.size, 1);
});

test('retry confirms an already committed setup through owner-scoped read-back without another write', async () => {
  storage();
  const draft = item();
  const payload = { ...draft.payload, custom_fields: { notes: 'Tire clearances', nested: { first: 1, second: 2 } } };
  const row = { ...payload, custom_fields: { nested: { second: 2, first: 1 }, notes: 'Tire clearances' } };
  const pending = queue.enqueue({ ...draft, payload });
  const filters: unknown[] = [];
  const query = {
    select() { return this; }, insert() { return this; }, update() { return assert.fail('already saved'); },
    eq(key: string, value: string) { filters.push([key, value]);return this; },
    async single() { return { error: { code: '42501', message: 'ROOKIE_SETUP_EDIT_LOCKED' } }; },
    async maybeSingle() { return { data: row, error: null }; },
  };
  const save = dashboardWrite('dbInsert', { auth, from: () => query });
  let changes = 0;
  assert.equal(await queue.drainOwnedQueue(owner, {
    currentUser: async () => owner,
    save: (entry, rowId) => save({ ...entry.payload, id: rowId }),
    changed() { changes++; },
  }), null);
  assert.deepEqual(filters, [['id', pending.payload.id], ['user_id', owner]]);
  assert.equal(queue.queueSize(owner), 0);
  assert.equal(changes, 1);
});

