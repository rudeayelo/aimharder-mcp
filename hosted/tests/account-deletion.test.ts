import { spawn } from 'node:child_process';
import { initializeTestRecovery } from './recovery-fixture.js';
import { readFile, readdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { buildWorker } from '../build.mjs';
import { savePermission } from './permissions-form.js';
import { cookieOf, enter, identityKey, invite, postSignIn, signIn } from './sign-in-fixture.js';
const origin = 'http://localhost:8805';
const secret = 'synthetic-account-connection-auth-secret-long-enough';
const syntheticKey = Buffer.alloc(32, 17).toString('base64');
let worker: Miniflare;
let directory: string;
const logins: string[] = [];
const identities: string[] = [];
let rejectA = false;
/** Holds AimHarder's answer to a sign-in. */
let holdLogin:(()=>Promise<void>)|undefined;
type MaintenanceEvent={trace_id:string;duration_ms:number;context:{event_type:string;outcome:string;code?:string}};
const maintenanceBatches:MaintenanceEvent[][]=[];
const telemetryWarnings:string[]=[];
let telemetryReply:()=>Promise<Response>|Response=()=>Response.json({created:2},{status:201});
const unexpected: string[] = [];
function failOutbound(): never { unexpected.push('Unexpected outbound request'); throw new Error('Unexpected outbound request'); }
const requests: {url: URL; cookie: string}[] = [];
type QueryRequest = { url: string; headers: { get(name: string): string | null } };
let synthetic: (request: QueryRequest) => Promise<Response> | Response = () => { return failOutbound(); };
const profiles = new Map([
  ['upstream-a@example.invalid', { id: 42, cookie: 'synthetic-a', gyms: [{ role: 'client', gym: 'A gym', centre_url: 'shared-gym.aimharder.es', boid: 200 }] }],
  ['upstream-b@example.invalid', { id: 73, cookie: 'synthetic-b', gyms: [{ role: 'client', gym: 'B gym', centre_url: 'shared-gym.aimharder.es', boid: 200 }] }],
  ['upstream-c@example.invalid', { id: 91, cookie: 'synthetic-c', gyms: [{ role: 'client', gym: 'C gym', centre_url: 'shared-gym.aimharder.es', boid: 200 }] }],
]);
const passwords = new Map([...profiles.keys()].map(name=>[name,'synthetic-upstream-password']));
const portalCookies = new Map<string,string>();
const refreshes=new Map<string,string>();
function post(path: string, body: unknown, cookie = '', requestOrigin = origin) {
  return worker.dispatchFetch(origin + path, { method: 'POST', headers: { origin: requestOrigin, cookie, 'content-type': 'application/json' }, body: JSON.stringify(body), redirect: 'manual' });
}
/** Calls the service and goes away as soon as the request waits for AimHarder. workerd then cancels that request, as Cloudflare
 * does when a client disconnects; closing a connection to Miniflare's own port cancels nothing. */
let waiting:Promise<void>=Promise.resolve();
const departingClient={ name:'departing-client', modules:true, compatibilityDate:'2026-10-12',
  serviceBindings:{ SERVICE:'service', WAITING:async()=>{await waiting;return new Response(null);} },
  script:`export default{async fetch(request,env){
    const client=new AbortController();env.SERVICE.fetch(new Request(request,{signal:client.signal})).catch(()=>undefined);
    await env.WAITING.fetch('https://waiting.invalid/');client.abort();return new Response('gone');
  }}` };
async function start(keys: Record<string,string> = {first:syntheticKey}, active = 'first') {
  worker = new Miniflare(convertV4MiniflareOptions({ handleStructuredLogs:entry=>telemetryWarnings.push(entry.message), port: 8805, resourcePersistencePath: directory, workers: [{
    name: 'service', modules: true, scriptPath: 'dist/account-deletion-fixture-worker.js',
    compatibilityDate: '2026-10-12', compatibilityFlags: ['nodejs_compat'], d1Databases: ['AUTH_DB','RECOVERY_DB'],
    durableObjects: { ACCOUNT_CONNECTIONS: { className: 'AccountConnection', useSQLite: true } },
    bindings: { RECOVERY_AUTHORITY_ID:'synthetic-authority', BASE_URL: origin, AUTH_SECRET: secret,
      IDENTITY_KEY: identityKey, VAULT_KEYS: JSON.stringify(keys), VAULT_ACTIVE_KEY_ID: active },
    outboundService: async request => {
      if(request.url==='https://telemetry.example.invalid/api/v1/events/batch'){maintenanceBatches.push((await request.json() as {events:MaintenanceEvent[]}).events);return telemetryReply();}
      if (new URL(request.url).origin === origin) return worker.dispatchFetch(request);
      if (request.url === 'https://login.aimharder.es/api/login' && request.method === 'POST') {
        const body = await request.json() as { username: string; password: string };
        logins.push(body.username);
        await holdLogin?.();
        const profile = profiles.get(body.username);
        if (!profile || body.password !== passwords.get(body.username) || rejectA && profile.cookie === 'synthetic-a') return Response.json({ data: { auth: { authOK: false } } });
        return Response.json({ data: { userData: { id: profile.id }, auth: { authOK: true } } }, {
          headers: { 'set-cookie': `amhrdrauth=${profile.cookie}; Domain=.aimharder.es; Path=/; HttpOnly` },
        });
      }
      if (request.url === 'https://aimharder.es/api/whoami' && request.method === 'GET') {
        const cookie = request.headers.get('cookie')!;
        identities.push(cookie);
        const profile = [...profiles.values()].find(value => cookie === `amhrdrauth=${value.cookie}`);
        if (!profile) throw new Error('Unknown synthetic upstream cookie');
        return Response.json({ data: [{ id: profile.id, roles: profile.gyms }] });
      }

      requests.push({url:new URL(request.url),cookie:request.headers.get('cookie') ?? ''});
      return synthetic(request);
    },
  }, departingClient] }));
  await worker.ready; await initializeTestRecovery(worker);
}
async function token(cookie: string) {
  const verifier = 'synthetic-account-verifier-more-than-forty-three-characters';
  const challenge = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))).toString('base64url');
  const query = new URLSearchParams({ client_id: 'fixture-client', redirect_uri: 'http://127.0.0.1:9999/callback', response_type: 'code',
    code_challenge: challenge, code_challenge_method: 'S256', scope: 'openid profile offline_access mcp:access', state: 'synthetic-state', resource: origin+'/mcp', prompt: 'consent' });
  const authorize = await worker.dispatchFetch(origin + '/api/auth/oauth2/authorize?' + query, { headers: { cookie }, redirect: 'manual' });
  expect(authorize.status, await authorize.clone().text()).toBe(200);
  const url = new URL((await authorize.json() as {url: string}).url, origin);
  const consent = await post('/api/auth/oauth2/consent', { accept: true, oauth_query: url.search.slice(1) }, cookie);
  expect(consent.status).toBe(200);
  const callback = new URL((await consent.json() as {url: string}).url);
  const response = await worker.dispatchFetch(origin+'/api/auth/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', client_id: 'fixture-client', redirect_uri: 'http://127.0.0.1:9999/callback',
      code: callback.searchParams.get('code')!, code_verifier: verifier, resource: origin+'/mcp' }).toString() });
  expect(response.status).toBe(200);
  const result=await response.json() as {access_token:string;refresh_token:string};refreshes.set(result.access_token,result.refresh_token);return result.access_token;
}
async function call(cookie: string, name: string, args: Record<string, unknown> = {}, bearer?: string) {
  bearer ??= await token(cookie);
  const client = new Client({ name: 'synthetic-account-connection', version: '1' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(origin+'/mcp'), { requestInit: { headers: { authorization: `Bearer ${bearer}` } } }));

    return await client.callTool({ name, arguments: args }) as {isError?:boolean;structuredContent?:Record<string,unknown>;content:unknown};
  } finally { await client.close(); }
}
beforeAll(async()=>{await buildWorker('tests/account-deletion-fixture-worker.ts', 'dist/account-deletion-fixture-worker.js');});
beforeEach(async()=>{
  maintenanceBatches.length=0;telemetryWarnings.length=0;telemetryReply=()=>Response.json({created:2},{status:201});
  directory = await mkdtemp(join(tmpdir(),'aimharder-vault-synthetic-'));
  await start();
  const db = await worker.getD1Database('AUTH_DB');
  for (const file of (await readdir('migrations')).filter(name=>/^\d+.*\.sql$/.test(name)).sort())
    await db.exec((await readFile('migrations/'+file,'utf8')).replaceAll('\n',' '));
  expect((await worker.dispatchFetch(origin+'/__fixture')).status).toBe(200);
  for (const name of passwords.keys()) passwords.set(name,'synthetic-upstream-password');
  portalCookies.set('participant@example.invalid',await enter(worker,origin,{userId:'portal-fixture',email:'upstream-a@example.invalid',id:42}));
  portalCookies.set('other@example.invalid',await enter(worker,origin,{userId:'other-participant',email:'upstream-b@example.invalid',id:73}));
});
afterEach(async()=>{ await worker?.dispose(); if(directory)await rm(directory,{recursive:true,force:true}); });

/** Signs in with the AimHarder account's current password. */
const attempt = (email:string) => postSignIn(worker,origin,{email,password:passwords.get(email)!});
const enterA = () => signIn(worker,origin,'upstream-a@example.invalid',passwords.get('upstream-a@example.invalid'));
const enterB = () => signIn(worker,origin,'upstream-b@example.invalid',passwords.get('upstream-b@example.invalid'));
const a = () => portalCookies.get('participant@example.invalid')!;
const b = () => portalCookies.get('other@example.invalid')!;
const session = (extra: Record<string,unknown> = {}) => ({id:501,time:'07:00 - 08:00',timeid:'0700_60',classId:10,className:'Metcon Ñ',ocupation:8,limit:20,limitc:20,enabled:1,resadmin:0,cancelledId:null,bookState:null,privateCoach:'private-canary',...extra});
const daily = (rows: unknown[] = [session()]) => ({clasesDisp:'Clases disponibles',day:'Source label',bookings:rows,timetable:[{id:'0700_60',time:'07:00 - 08:00'}],seminars:[]});
afterEach(()=>expect(unexpected.splice(0)).toEqual([]));
beforeEach(()=>{holdLogin=undefined;requests.length=0;writes=[];booked=new Set();synthetic=()=>{return failOutbound();};});


const target={date:'2026-10-25',className:'Metcon Ñ',startTime:'07:00',endTime:'08:00'};
let booked=new Set<string>();let writes:string[]=[];
function bookingSource(request:QueryRequest){
 const url=new URL(request.url);const cookie=request.headers.get('cookie')!;
 if(url.pathname==='/api/book'){writes.push(cookie);booked.add(cookie);return Response.json({bookState:1});}
 if(url.pathname==='/api/bookings')return Response.json(daily([session({bookState:booked.has(cookie)?1:null})]));
 if(url.pathname==='/api/nextBookings')return Response.json({nextClasses:[],history:[]});
 return failOutbound();
}
test('deleting an account immediately denies cached sessions and MCP while leaving another account connected',async()=>{
 const bearer=await token(a()); const otherBearer=await token(b());
 const accountPage=await worker.dispatchFetch(origin+'/account',{headers:{cookie:a()},redirect:'manual'});
 expect(await accountPage.text()).toContain('href="/account/delete"');
 const deleted=await post('/api/portal/account/delete',{confirmed:true},a());
 expect(deleted.status).toBe(204);
 expect((await worker.dispatchFetch(origin+'/account',{headers:{cookie:a()},redirect:'manual'})).status).toBe(303);
 expect((await attempt('upstream-a@example.invalid')).status).toBe(401);
 await expect(call(a(),'get_account_context',{},bearer)).rejects.toThrow();
 expect((await call(b(),'get_account_context',{},otherBearer)).structuredContent).toMatchObject({selectedGym:{name:'B gym'}});
 expect(writes).toEqual([]);
});

test('deletion rejects missing confirmation and foreign origins without changing access',async()=>{
 const refused=await post('/api/portal/account/delete',{confirmed:false},a());expect(refused.status).toBe(400);
 // The API keeps its explanatory answer, not the browser dialog.
 const explanation=await refused.text();expect(explanation).toContain('Confirm deletion from Account.');expect(explanation).not.toContain('Delete your account?');
 expect((await post('/api/portal/account/delete',{confirmed:true},a(),'https://foreign.invalid')).status).toBe(403);
 expect((await call(a(),'get_account_context')).structuredContent).toMatchObject({selectedGym:{name:'A gym'}});
});

test('a closed restore gate denies cached sessions and sign-in while an admitted original read must drain without a lease timeout',async()=>{
 synthetic=bookingSource;const bearer=await token(a());
 let release!:()=>void;let entered!:()=>void;
 const held=new Promise<void>(resolve=>release=resolve);const arrived=new Promise<void>(resolve=>entered=resolve);
 synthetic=async request=>{if(new URL(request.url).pathname==='/api/bookings'){entered();await held;}return bookingSource(request);};
 const reading=call(a(),'get_class_sessions',{startDate:'2026-10-25',endDate:'2026-10-25'},bearer);await arrived;
 const closed=await worker.dispatchFetch(origin+'/__fixture/recovery/close');expect(closed.status).toBe(200);expect((await closed.json() as {leases:number}).leases).toBeGreaterThan(0);
 expect((await worker.dispatchFetch(origin+'/account',{headers:{cookie:a()},redirect:'manual'})).status).toBe(503);
 expect((await attempt('upstream-a@example.invalid')).status).toBe(503);
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/seal')).status).toBe(409);
 release();await reading;
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/seal')).status).toBe(200);
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/open')).status).toBe(409);
});

test.each(['/portal/sign-in','/mcp'])('a client that disconnects while its request to %s holds a lease leaves none behind',async path=>{
 const recovery=await worker.getD1Database('RECOVERY_DB');
 const leases=async()=>(await recovery.prepare('SELECT COUNT(*) AS n FROM recovery_lease').first<{n:number}>())!.n;
 const init=path==='/mcp'
  ?{method:'POST',headers:{authorization:`Bearer ${await token(a())}`,'content-type':'application/json',accept:'application/json, text/event-stream'},
   body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'get_class_sessions',arguments:{startDate:'2026-10-25',endDate:'2026-10-25'}}})}
  :{method:'POST',headers:{origin,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({email:'upstream-a@example.invalid',password:passwords.get('upstream-a@example.invalid')!}).toString()};
 let release!:()=>void;let entered!:()=>void;const held=new Promise<void>(r=>release=r);waiting=new Promise<void>(r=>entered=r);
 const hold=async()=>{entered();await held;};
 if(path==='/mcp')synthetic=async request=>{await hold();return bookingSource(request);};else holdLogin=hold;
 expect(await (await (await worker.getWorker('departing-client')).fetch(origin+path,{...init,redirect:'manual'})).text()).toBe('gone');
 expect(await leases()).toBeGreaterThan(0);release();
 await expect.poll(leases,{timeout:3000}).toBe(0);
});

test('deletion fences held preflight immediately while original possible sends finish read-back without replay',async()=>{
 synthetic=bookingSource;booked=new Set();writes=[];const bearer=await token(a());
 const prepared=(await call(a(),'prepare_booking_creation',target,bearer)).structuredContent as {actionReference:string};
 let release!:()=>void;let entered!:()=>void;const held=new Promise<void>(r=>release=r);const arrived=new Promise<void>(r=>entered=r);
 synthetic=async request=>{if(new URL(request.url).pathname==='/api/nextBookings'){entered();await held;}return bookingSource(request);};
 const executing=call(a(),'execute_booking_creation',{actionReference:prepared.actionReference,confirmed:true},bearer);await arrived;
 const deleting=post('/api/portal/account/delete',{confirmed:true},a());
 // Wait for the public denial rather than observing internal rows.
 let denied=0;for(let n=0;n<30;n++){denied=(await worker.dispatchFetch(origin+'/account',{headers:{cookie:a()},redirect:'manual'})).status;if(denied===303)break;await new Promise(r=>setTimeout(r,5));}
 expect(denied).toBe(303);release();expect((await executing).isError).toBe(true);expect((await deleting).status).toBe(204);expect(writes).toEqual([]);
});

test('a deletion cleanup interruption preserves independent denial for cached sessions, tokens and sign-in',async()=>{
 const bearer=await token(a());
 // Synthetic failure in the real D1 cleanup transaction, no auth/client mock.
 const db=await worker.getD1Database('AUTH_DB');await db.exec("CREATE TRIGGER synthetic_delete_fault BEFORE DELETE ON user BEGIN SELECT RAISE(ABORT,'synthetic cleanup interruption'); END");
 const deletion=await post('/api/portal/account/delete',{confirmed:true},a());expect(deletion.status).toBe(503);
 expect(await deletion.json()).toEqual({message:'Deletion is recorded and access is blocked. Active-data cleanup needs operator maintenance.'});
 expect((await worker.dispatchFetch(origin+'/api/auth/get-session',{headers:{cookie:a()}})).status).toBe(403);
 expect((await worker.dispatchFetch(origin+'/account',{headers:{cookie:a()},redirect:'manual'})).status).toBe(303);
 await expect(call(a(),'get_account_context',{},bearer)).rejects.toThrow();
 expect((await attempt('upstream-a@example.invalid')).status).toBe(401);
});

const deleteForm=(fields:Record<string,string>,cookie:string)=>worker.dispatchFetch(origin+'/portal/account/delete',{method:'POST',redirect:'manual',headers:{origin,cookie,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams(fields).toString()});

test('the Account page deletes after its checkbox confirmation and shows the signed-out result',async()=>{
 const confirmation=await worker.dispatchFetch(origin+'/account/delete',{headers:{cookie:a()}});
 expect(confirmation.headers.get('cache-control')).toBe('no-store');
 const html=await confirmation.text();
 expect(html).toContain('Delete your account?');
 expect(html).toMatch(/<form method="post" action="\/portal\/account\/delete"><label class="choice"><span class="checkbox"><input type="checkbox" name="confirmed" value="true" required>/);
 const unconfirmed=await deleteForm({},a());
 expect(unconfirmed.status).toBe(400);const refusedForm=await unconfirmed.text();expect(refusedForm).toContain('Delete your account?');expect(refusedForm).toContain('aria-describedby="field-confirmed-error"');expect(refusedForm).toContain('Tick this box to delete your account.');
 expect((await call(a(),'get_account_context')).structuredContent).toMatchObject({selectedGym:{name:'A gym'}});
 const deleted=await deleteForm({confirmed:'true'},a());
 expect(deleted.status).toBe(200);
 const result=await deleted.text();
 expect(result).toContain('Your account has been deleted');expect(result).not.toContain('class="tabs"');
 // The ended session goes to Sign in and back to Account.
 expect((await worker.dispatchFetch(origin+'/account',{redirect:'manual',headers:{cookie:a()}})).headers.get('location')).toBe('/sign-in?next=%2Faccount&expired=1');
 expect((await attempt('upstream-a@example.invalid')).status).toBe(401);
});

test('an interrupted cleanup after the Account form answers 503 with a page that says access is already closed',async()=>{
 const db=await worker.getD1Database('AUTH_DB');await db.exec("CREATE TRIGGER synthetic_delete_fault BEFORE DELETE ON user BEGIN SELECT RAISE(ABORT,'synthetic cleanup interruption'); END");
 const deletion=await deleteForm({confirmed:'true'},a());
 expect(deletion.status).toBe(503);expect(deletion.headers.get('content-type')).toBe('text/html; charset=utf-8');
 const html=await deletion.text();
 expect(html).toContain('Your account is being deleted');expect(html).toContain('You no longer have access.');expect(html).not.toContain('class="tabs"');
 // The ended session goes to Sign in and back to Account.
 expect((await worker.dispatchFetch(origin+'/account',{redirect:'manual',headers:{cookie:a()}})).headers.get('location')).toBe('/sign-in?next=%2Faccount&expired=1');
});

async function backupFixture(){
 const db=await worker.getD1Database('AUTH_DB');
 const tables=(await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '_cf_%'").all<{name:string}>()).results;
 return Promise.all(tables.map(async row=>({name:row.name,rows:(await db.prepare(`SELECT * FROM "${row.name}"`).all<Record<string,unknown>>()).results})));
}
async function restoreFixture(snapshot:Awaited<ReturnType<typeof backupFixture>>){
 const db=await worker.getD1Database('AUTH_DB');
 const statements=[db.prepare('PRAGMA defer_foreign_keys=ON'),...snapshot.map(table=>db.prepare(`DELETE FROM "${table.name}"`))];
 for(const table of snapshot)for(const row of table.rows){const keys=Object.keys(row);statements.push(db.prepare(`INSERT INTO "${table.name}" (${keys.map(k=>`"${k}"`).join(',')}) VALUES (${keys.map(()=>'?').join(',')})`).bind(...keys.map(key=>row[key])));}
 await db.batch(statements);
}
async function applyNativeRecoveryPlan(clockOffset=0,afterCleanup?:()=>Promise<void>){
 const recovery=await worker.getD1Database('RECOVERY_DB');const db=await worker.getD1Database('AUTH_DB');
 const head=(await recovery.prepare('SELECT authorityId,checkpoint,epoch,closedAt,gate FROM recovery_head').first())!;
 const snapshot=JSON.parse((await recovery.prepare('SELECT value FROM recovery_snapshot WHERE checkpoint=?').bind(head.checkpoint).first<{value:string}>())!.value);
 const restore=(await recovery.prepare('SELECT bookmark,targetAt,authorizedAt FROM recovery_restore WHERE checkpoint=?').bind(head.checkpoint).first())!;
 const intervals=(await recovery.prepare('SELECT closedAt,openedAt FROM recovery_interval').all()).results;
 const deletedUsers=(await recovery.prepare('SELECT userId FROM recovery_deleted').all<{userId:string}>()).results.map(row=>row.userId);
 const deletedInvitations=(await recovery.prepare('SELECT id FROM recovery_invitation').all<{id:string}>()).results.map(row=>row.id);
 const residualDeletedUsers:string[]=[];
 for(const userId of deletedUsers){
  const owned=(await recovery.prepare('SELECT id FROM recovery_invitation WHERE userId=?').bind(userId).all<{id:string}>()).results;
  let present=Boolean(await db.prepare('SELECT id FROM user WHERE id=?').bind(userId).first());
  if(await db.prepare("SELECT id FROM verification WHERE value=? OR (CASE WHEN json_valid(value) THEN json_extract(value,'$.userId') END)=? LIMIT 1").bind(userId,userId).first())present=true;
  for(const invite of owned)if(await db.prepare('SELECT id FROM portal_invitation WHERE id=?').bind(invite.id).first())present=true;
  if(present)residualDeletedUsers.push(userId);
 }
 const command=spawn(process.execPath,['--import','./tests/operator-clock.ts','scripts/prepare-recovery.ts'],{cwd:process.cwd(),env:{...process.env,SYNTHETIC_CLOCK_OFFSET:String(clockOffset)}});let output='',errors='';
 command.stdout.on('data',chunk=>output+=String(chunk));command.stderr.on('data',chunk=>errors+=String(chunk));
 command.stdin.end(JSON.stringify({applicationDatabaseId:'00000000-0000-4000-8000-000000000001',recoveryDatabaseId:'00000000-0000-4000-8000-000000000002',...head,leases:0,snapshot,restore,intervals,deletedUsers,residualDeletedUsers,deletedInvitations,backendRecoverableDays:7,copiedDeletedPayloads:false}));
 expect(await new Promise(resolve=>command.on('close',resolve))).toBe(0);expect(errors).toBe('');
 const plan=JSON.parse(output) as {independentAuditBeforeStatements:{sql:string;params:unknown[]}[];authDatabaseStatements:{sql:string;params:unknown[]}[];independentAuditAfterStatements:{sql:string;params:unknown[]}[]};
 for(const statement of plan.independentAuditBeforeStatements)await recovery.prepare(statement.sql).bind(...statement.params).run();
 // Same shape the native REST query API accepts. No cross-request transaction is assumed.
 for(const [n,statement] of plan.authDatabaseStatements.entries()){
   await db.prepare(statement.sql).bind(...statement.params).run();
   if(n===3){expect((await worker.dispatchFetch(origin+'/account',{headers:{cookie:b()},redirect:'manual'})).status).toBe(503);expect((await worker.dispatchFetch(origin+'/__fixture/recovery/open')).status).toBe(409);}
 }
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/open')).status).toBe(409);
 await afterCleanup?.();
 for(const statement of plan.independentAuditAfterStatements)await recovery.prepare(statement.sql).bind(...statement.params).run();
}
test('controlled rollback cannot revive deleted identities or old grants and retains only the latest permitted unaffected connection',async()=>{
 synthetic=bookingSource;booked=new Set();writes=[];
 const oldA=await token(a()),oldB=await token(b());
 // What an account from before the AimHarder sign-in still has stored: nothing reads it, and a restore does not bring it back.
 const db=await worker.getD1Database('AUTH_DB');await db.exec("INSERT INTO account(id,accountId,providerId,userId,createdAt,updatedAt) VALUES ('synthetic-google','synthetic-google-subject','google','other-participant',1,1)");
 const prepared=(await call(b(),'prepare_booking_creation',target,oldB)).structuredContent as {actionReference:string};
 const snapshot=await backupFixture();
 expect((await post('/api/portal/account/delete',{confirmed:true},a())).status).toBe(204);
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/close')).status).toBe(200);
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/seal')).status).toBe(200);
 expect((await post('/__fixture/recovery/authorize',{bookmark:'synthetic-pre-deletion',targetAt:Date.now()-60000})).status).toBe(200);
 await restoreFixture(snapshot);
 expect((await worker.dispatchFetch(origin+'/account',{headers:{cookie:a()},redirect:'manual'})).status).toBe(503);
 await applyNativeRecoveryPlan();
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/open')).status).toBe(200);
 expect((await worker.dispatchFetch(origin+'/account',{headers:{cookie:a()},redirect:'manual'})).status).toBe(303);
 await expect(call(a(),'get_account_context',{},oldA)).rejects.toThrow();await expect(call(b(),'get_account_context',{},oldB)).rejects.toThrow();
 expect((await db.prepare('SELECT id FROM account').all()).results).toEqual([]);
 const refresh=await worker.dispatchFetch(origin+'/api/auth/oauth2/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',client_id:'fixture-client',refresh_token:refreshes.get(oldB)!,resource:origin+'/mcp'}).toString()});expect(refresh.status).toBe(400);
 const fresh=await enterB();expect((await call(fresh,'execute_booking_creation',{actionReference:prepared.actionReference,confirmed:true})).isError).toBe(true);expect((await call(fresh,'get_account_context')).structuredContent).toMatchObject({selectedGym:{name:'B gym'}});
 expect(writes).toEqual([]);
});

test('after a restore to before a password change, the links put back let everybody sign in to their account, and nobody deleted',async()=>{
 const db=await worker.getD1Database('AUTH_DB');
 await db.exec("UPDATE portal_participant SET role=CASE userId WHEN 'portal-fixture' THEN 'admin' ELSE 'user' END");
 const joined=await postSignIn(worker,origin,{email:'upstream-c@example.invalid',password:passwords.get('upstream-c@example.invalid')!,invitation:await invite(worker,'third@example.invalid')});
 expect(joined.status).toBe(303);
 // A point from before the rollout: their connections, and no links.
 const snapshot=(await backupFixture()).map(table=>table.name==='portal_aimharder_identity'?{...table,rows:[]}:table);
 // Since then two people changed their AimHarder password, the only administrator among them, and one deleted the account.
 for(const email of ['upstream-a@example.invalid','upstream-b@example.invalid']){passwords.set(email,'synthetic-changed-password');expect((await attempt(email)).status).toBe(303);}
 expect((await post('/api/portal/account/delete',{confirmed:true},cookieOf(joined))).status).toBe(204);
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/close')).status).toBe(200);
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/seal')).status).toBe(200);
 // The two steps docs/hosted-account-deletion.md adds to a restore: export the links before it…
 const links=(await db.prepare('SELECT userId,identityDigest,emailDigest FROM portal_aimharder_identity').all()).results;
 expect((await post('/__fixture/recovery/authorize',{bookmark:'synthetic-before-rollout',targetAt:Date.now()-60000})).status).toBe(200);
 await restoreFixture(snapshot);
 await applyNativeRecoveryPlan();
 // …and put them back before reopening.
 await db.batch([db.prepare('DELETE FROM portal_aimharder_identity'),db.prepare("INSERT INTO portal_aimharder_identity (userId,identityDigest,emailDigest) SELECT value->>'userId',value->>'identityDigest',value->>'emailDigest' FROM json_each(?) WHERE value->>'userId' IN (SELECT userId FROM portal_participant)").bind(JSON.stringify(links))]);
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/open')).status).toBe(200);
 const administrator=await enterA(),other=await enterB();
 const user=async(cookie:string)=>((await (await worker.dispatchFetch(origin+'/api/auth/get-session',{headers:{cookie}})).json()) as {user:{id:string}}).user.id;
 expect([await user(administrator),await user(other)]).toEqual(['portal-fixture','other-participant']);
 expect((await worker.dispatchFetch(origin+'/admin/participants',{headers:{cookie:administrator},redirect:'manual'})).status).toBe(200);
 expect((await attempt('upstream-c@example.invalid')).status).toBe(401);
 expect((await db.prepare('SELECT COUNT(*) AS n FROM portal_aimharder_identity').first<{n:number}>())!.n).toBe(2);
});

test('restore authorization rejects dirty quarantine points and points beyond the selected seven-day backend horizon',async()=>{
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/close')).status).toBe(200);
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/seal')).status).toBe(200);
 const dirty=await post('/__fixture/recovery/authorize',{bookmark:'synthetic-dirty',targetAt:Date.now()});expect(dirty.status).toBe(409);
 const old=await post('/__fixture/recovery/authorize',{bookmark:'synthetic-old',targetAt:Date.now()-8*86400000});expect(old.status).toBe(409);
 const clean=await post('/__fixture/recovery/authorize',{bookmark:'synthetic-clean',targetAt:Date.now()-60000});expect(clean.status).toBe(200);
});

test('a possibly sent write reconciles on its original account during deletion and cannot recreate deleted persisted credentials',async()=>{
 synthetic=bookingSource;booked=new Set();writes=[];const bearer=await token(a());
 const prepared=(await call(a(),'prepare_booking_creation',target,bearer)).structuredContent as {actionReference:string};
 let release!:()=>void;let entered!:()=>void;const held=new Promise<void>(r=>release=r);const arrived=new Promise<void>(r=>entered=r);
 synthetic=async request=>{const url=new URL(request.url);if(url.pathname==='/api/book'){const result=bookingSource(request);entered();await held;return result;}return bookingSource(request);};
 const execution=call(a(),'execute_booking_creation',{actionReference:prepared.actionReference,confirmed:true},bearer);await arrived;
 const deleting=post('/api/portal/account/delete',{confirmed:true},a());let denied=0;
 for(let n=0;n<30;n++){denied=(await worker.dispatchFetch(origin+'/account',{headers:{cookie:a()},redirect:'manual'})).status;if(denied===303)break;await new Promise(r=>setTimeout(r,5));}
 expect(denied).toBe(303);release();expect((await execution).structuredContent).toMatchObject({status:'confirmed',gym:{name:'A gym'}});
 expect((await deleting).status).toBe(204);expect(writes).toEqual(['amhrdrauth=synthetic-a']);
 await worker.dispose();await start();await expect(call(a(),'get_account_context',{},bearer)).rejects.toThrow();expect(writes).toHaveLength(1);
});

test('restore preserves later suspension and role policy while discarding a password replaced since',async()=>{
 const db=await worker.getD1Database('AUTH_DB');await db.exec("UPDATE portal_participant SET role='admin' WHERE userId='portal-fixture'; UPDATE portal_activity_policy SET publication=1 WHERE role='user'");
 const snapshot=await backupFixture();
 passwords.set('upstream-b@example.invalid','synthetic-later-password');await enterB();
 expect((await post('/api/portal/participants/other-participant/suspend',{},a())).status).toBe(204);
 const policy=await savePermission((url,init)=>worker.dispatchFetch(url,init),origin,a(),'user','publication',false);expect(policy.status).toBe(200);
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/close')).status).toBe(200);expect((await worker.dispatchFetch(origin+'/__fixture/recovery/seal')).status).toBe(200);
 expect((await post('/__fixture/recovery/authorize',{bookmark:'synthetic-prior-access',targetAt:Date.now()-60000})).status).toBe(200);
 await restoreFixture(snapshot);expect((await worker.dispatchFetch(origin+'/__fixture/recovery/reconcile')).status).toBe(200);expect((await worker.dispatchFetch(origin+'/__fixture/recovery/open')).status).toBe(200);
 expect((await attempt('upstream-b@example.invalid')).status).toBe(401);
 const admin=await enterA();
 const participants=await worker.dispatchFetch(origin+'/api/portal/participants',{headers:{cookie:admin}});expect(await participants.json()).toMatchObject({participants:expect.arrayContaining([expect.objectContaining({userId:'other-participant',status:'suspended'})])});
 expect(await db.prepare("SELECT 1 FROM portal_aimharder_connection WHERE userId='other-participant'").first()).toBeNull();
 const policyHtml=await worker.dispatchFetch(origin+'/admin/permissions',{headers:{cookie:admin}}).then(r=>r.text());expect(policyHtml).toContain('name="user-publication" value="on">');
 expect((await post('/api/portal/participants/other-participant/reactivate',{},admin)).status).toBe(204);
 const fresh=await enterB();expect((await call(fresh,'get_account_context')).structuredContent).toMatchObject({selectedGym:{name:'B gym'}});
});

test('a missing independent latest head fails closed across portal, authentication, recovery and MCP',async()=>{
 const bearer=await token(a());const authority=await worker.getD1Database('RECOVERY_DB');
 // Actual synthetic authority loss, never an internal authorization replacement.
 await authority.exec('DELETE FROM recovery_head');
 expect((await worker.dispatchFetch(origin+'/sign-in')).status).toBe(503);
 expect((await worker.dispatchFetch(origin+'/account',{headers:{cookie:a()},redirect:'manual'})).status).toBe(503);
 expect((await attempt('upstream-a@example.invalid')).status).toBe(503);
 await expect(call(a(),'get_account_context',{},bearer)).rejects.toThrow();
 expect(writes).toEqual([]);
});

async function rollback(snapshot:Awaited<ReturnType<typeof backupFixture>>){
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/close')).status).toBe(200);expect((await worker.dispatchFetch(origin+'/__fixture/recovery/seal')).status).toBe(200);
 expect((await post('/__fixture/recovery/authorize',{bookmark:'synthetic-before-restore',targetAt:Date.now()-60000})).status).toBe(200);
 await restoreFixture(snapshot);await applyNativeRecoveryPlan();expect((await worker.dispatchFetch(origin+'/__fixture/recovery/open')).status).toBe(200);
}
test('a delayed authenticated callback cannot borrow a new lease after natural parent completion and controlled restore reopen',async()=>{
 synthetic=bookingSource;const delayed=await worker.dispatchFetch(origin+'/__fixture/defer-query',{headers:{cookie:b()}});expect(delayed.status).toBe(204);
 const snapshot=await backupFixture();await rollback(snapshot);
 const before=logins.length;const released=await worker.dispatchFetch(origin+'/__fixture/release-deferred');expect(released.status).toBe(503);
 expect(requests).toHaveLength(0);expect(logins).toHaveLength(before);expect(writes).toEqual([]);
});

test('scheduled tombstone purge removes abandoned dirty-restored payload without reopening or replaying',async()=>{
 const snapshot=await backupFixture();expect((await post('/api/portal/account/delete',{confirmed:true},a())).status).toBe(204);
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/close')).status).toBe(200);expect((await worker.dispatchFetch(origin+'/__fixture/recovery/seal')).status).toBe(200);
 expect((await post('/__fixture/recovery/authorize',{bookmark:'synthetic-abandoned-dirty',targetAt:Date.now()-60000})).status).toBe(200);await restoreFixture(snapshot);
 const scheduled=await worker.dispatchFetch(origin+'/__fixture/scheduled');expect(scheduled.status).toBe(200);
 expect((await worker.dispatchFetch(origin+'/account',{headers:{cookie:b()},redirect:'manual'})).status).toBe(503);
 const health=await worker.dispatchFetch(origin+'/__fixture/watchdog-status');expect(await health.json()).toMatchObject({status:'ok',remainingDeletedIdentities:0});
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/open')).status).toBe(409);expect(writes).toEqual([]);
 // A later native rollback must be purged again even after a prior successful tick.
 await restoreFixture(snapshot);expect((await worker.dispatchFetch(origin+'/__fixture/scheduled')).status).toBe(200);
 expect(await (await worker.dispatchFetch(origin+'/__fixture/watchdog-status')).json()).toMatchObject({status:'ok',remainingDeletedIdentities:0});
});

test('scheduled cleanup retries real database failure while preserving access denial and exposes operator failure until purge succeeds',async()=>{
 const db=await worker.getD1Database('AUTH_DB');await db.exec("CREATE TRIGGER synthetic_cleanup_fault BEFORE DELETE ON user BEGIN SELECT RAISE(ABORT,'synthetic cleanup fault'); END");
 expect((await post('/api/portal/account/delete',{confirmed:true},a())).status).toBe(503);
 expect((await worker.dispatchFetch(origin+'/__fixture/scheduled')).status).toBe(503);
 expect(await (await worker.dispatchFetch(origin+'/__fixture/watchdog-status')).json()).toMatchObject({status:'failed',remainingDeletedIdentities:1});
 expect((await worker.dispatchFetch(origin+'/account',{headers:{cookie:a()},redirect:'manual'})).status).toBe(303);
 await db.exec('DROP TRIGGER synthetic_cleanup_fault');expect((await worker.dispatchFetch(origin+'/__fixture/scheduled')).status).toBe(200);
 expect(await (await worker.dispatchFetch(origin+'/__fixture/watchdog-status')).json()).toMatchObject({status:'ok',remainingDeletedIdentities:0});
});

test('scheduled purge reports an original-deletion deadline incident even after removing an abandoned overdue payload',async()=>{
 const snapshot=await backupFixture();expect((await post('/api/portal/account/delete',{confirmed:true},a())).status).toBe(204);
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/close')).status).toBe(200);expect((await worker.dispatchFetch(origin+'/__fixture/recovery/seal')).status).toBe(200);
 expect((await post('/__fixture/recovery/authorize',{bookmark:'synthetic-now-abandoned',targetAt:Date.now()-60000})).status).toBe(200);await restoreFixture(snapshot);
 await worker.dispatchFetch(origin+'/__fixture/clock',{headers:{'x-fixture-ms':String(24*86400000)}});
 expect((await worker.dispatchFetch(origin+'/__fixture/scheduled')).status).toBe(503);
 expect(await (await worker.dispatchFetch(origin+'/__fixture/watchdog-status')).json()).toMatchObject({status:'overdue',remainingDeletedIdentities:0});
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/reconcile')).status).toBe(200);
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/open')).status).toBe(409);
 expect(writes).toEqual([]);
});

test('late full reconciliation before any resumed cron purges but cannot hide the original deadline incident',async()=>{
 const snapshot=await backupFixture();expect((await post('/api/portal/account/delete',{confirmed:true},a())).status).toBe(204);
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/close')).status).toBe(200);expect((await worker.dispatchFetch(origin+'/__fixture/recovery/seal')).status).toBe(200);
 expect((await post('/__fixture/recovery/authorize',{bookmark:'synthetic-late-reconcile',targetAt:Date.now()-60000})).status).toBe(200);await restoreFixture(snapshot);
 await worker.dispatchFetch(origin+'/__fixture/clock',{headers:{'x-fixture-ms':String(24*86400000)}});
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/reconcile')).status).toBe(200);
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/open')).status).toBe(409);
 expect(await (await worker.dispatchFetch(origin+'/__fixture/watchdog-status')).json()).toMatchObject({status:'overdue',remainingDeletedIdentities:0});expect(writes).toEqual([]);
});

test('late sequential native reconciliation before resumed cron cannot hide the original deadline incident',async()=>{
 const snapshot=await backupFixture();expect((await post('/api/portal/account/delete',{confirmed:true},a())).status).toBe(204);
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/close')).status).toBe(200);expect((await worker.dispatchFetch(origin+'/__fixture/recovery/seal')).status).toBe(200);
 expect((await post('/__fixture/recovery/authorize',{bookmark:'synthetic-late-native',targetAt:Date.now()-60000})).status).toBe(200);await restoreFixture(snapshot);
 await worker.dispatchFetch(origin+'/__fixture/clock',{headers:{'x-fixture-ms':String(24*86400000)}});
 await applyNativeRecoveryPlan(24*86400000);
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/open')).status).toBe(409);
 expect(await (await worker.dispatchFetch(origin+'/__fixture/watchdog-status')).json()).toMatchObject({status:'overdue',remainingDeletedIdentities:0});expect(writes).toEqual([]);
});

test('a held original account read cannot delay another deleted account durable purge or the scheduled outcome',async()=>{
 synthetic=bookingSource;const bearer=await token(a());let release!:()=>void;let entered!:()=>void;
 const held=new Promise<void>(r=>release=r),arrived=new Promise<void>(r=>entered=r);
 synthetic=async request=>{if(new URL(request.url).pathname==='/api/bookings'&&request.headers.get('cookie')==='amhrdrauth=synthetic-a'){entered();await held;}return bookingSource(request);};
 const reading=call(a(),'get_class_sessions',{startDate:'2026-10-25',endDate:'2026-10-25'},bearer);await arrived;
 try{
  const db=await worker.getD1Database('AUTH_DB');await db.exec("CREATE TRIGGER synthetic_queue_fault BEFORE DELETE ON user BEGIN SELECT RAISE(ABORT,'synthetic queue fault'); END");
  expect((await post('/api/portal/account/delete',{confirmed:true},a())).status).toBe(503);expect((await post('/api/portal/account/delete',{confirmed:true},b())).status).toBe(503);
  await db.exec('DROP TRIGGER synthetic_queue_fault');expect((await worker.dispatchFetch(origin+'/__fixture/scheduled')).status).toBe(200);
  expect(await (await worker.dispatchFetch(origin+'/__fixture/watchdog-status')).json()).toMatchObject({status:'ok',remainingDeletedIdentities:0});
 }finally{release();await reading;}
 expect(writes).toEqual([]);
});

test('one selectively failing deleted identity cannot starve another identity persisted purge',async()=>{
 const db=await worker.getD1Database('AUTH_DB');await db.exec("CREATE TRIGGER synthetic_all_deletes BEFORE DELETE ON user BEGIN SELECT RAISE(ABORT,'synthetic initial fault'); END");
 expect((await post('/api/portal/account/delete',{confirmed:true},a())).status).toBe(503);expect((await post('/api/portal/account/delete',{confirmed:true},b())).status).toBe(503);
 await db.exec("DROP TRIGGER synthetic_all_deletes; CREATE TRIGGER synthetic_one_delete BEFORE DELETE ON user WHEN OLD.id='portal-fixture' BEGIN SELECT RAISE(ABORT,'synthetic selective fault'); END");
 expect((await worker.dispatchFetch(origin+'/__fixture/scheduled')).status).toBe(503);
 expect(await (await worker.dispatchFetch(origin+'/__fixture/watchdog-status')).json()).toMatchObject({status:'failed',remainingDeletedIdentities:1});
 await db.exec('DROP TRIGGER synthetic_one_delete');expect((await worker.dispatchFetch(origin+'/__fixture/scheduled')).status).toBe(200);
 expect(await (await worker.dispatchFetch(origin+'/__fixture/watchdog-status')).json()).toMatchObject({status:'ok',remainingDeletedIdentities:0});
});

test('a selective authority reporting fault cannot starve another trusted tombstone purge',async()=>{
 const db=await worker.getD1Database('AUTH_DB');const recovery=await worker.getD1Database('RECOVERY_DB');
 await db.exec("CREATE TRIGGER synthetic_initial_fault BEFORE DELETE ON user BEGIN SELECT RAISE(ABORT,'synthetic initial fault'); END");
 expect((await post('/api/portal/account/delete',{confirmed:true},a())).status).toBe(503);expect((await post('/api/portal/account/delete',{confirmed:true},b())).status).toBe(503);
 await db.exec('DROP TRIGGER synthetic_initial_fault');
 await recovery.exec("CREATE TRIGGER synthetic_authority_fault BEFORE UPDATE ON recovery_deleted WHEN OLD.userId='portal-fixture' BEGIN SELECT RAISE(ABORT,'synthetic authority row fault'); END");
 expect((await worker.dispatchFetch(origin+'/__fixture/scheduled')).status).toBe(503);
 expect(await (await worker.dispatchFetch(origin+'/__fixture/watchdog-status')).json()).toMatchObject({status:'failed',remainingDeletedIdentities:1});
 await recovery.exec('DROP TRIGGER synthetic_authority_fault');expect((await worker.dispatchFetch(origin+'/__fixture/scheduled')).status).toBe(200);
 expect(await (await worker.dispatchFetch(origin+'/__fixture/watchdog-status')).json()).toMatchObject({status:'ok',remainingDeletedIdentities:0});
});

async function restoredDeletedFixture(){
 const snapshot=await backupFixture();expect((await post('/api/portal/account/delete',{confirmed:true},a())).status).toBe(204);
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/close')).status).toBe(200);expect((await worker.dispatchFetch(origin+'/__fixture/recovery/seal')).status).toBe(200);
 expect((await post('/__fixture/recovery/authorize',{bookmark:'synthetic-interrupted-completion',targetAt:Date.now()-60000})).status).toBe(200);await restoreFixture(snapshot);
}
async function failCompletionReport(){
 const recovery=await worker.getD1Database('RECOVERY_DB');
 await recovery.exec("CREATE TRIGGER synthetic_completion_fault BEFORE UPDATE ON recovery_deleted WHEN OLD.userId='portal-fixture' AND (NEW.lastSuccessAt IS NOT OLD.lastSuccessAt OR NEW.status='overdue') BEGIN SELECT RAISE(ABORT,'synthetic completion report fault'); END");
 return recovery;
}
async function expectStickyOverdueAfterRetry(){
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/open')).status).toBe(409);
 expect(await (await worker.dispatchFetch(origin+'/__fixture/watchdog-status')).json()).toMatchObject({status:'overdue',remainingDeletedIdentities:0});expect(writes).toEqual([]);
}

test('fresh runtime reconciliation retains unfinished purge evidence after a crossed deadline and failed completion',async()=>{
 await restoredDeletedFixture();const recovery=await failCompletionReport();
 await worker.dispatchFetch(origin+'/__fixture/clock-after-auth-batch',{headers:{'x-fixture-ms':String(24*86400000)}});
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/reconcile')).status).toBe(409);
 await recovery.exec('DROP TRIGGER synthetic_completion_fault');
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/reconcile')).status).toBe(200);
 await expectStickyOverdueAfterRetry();
});

test('a fresh native plan retains unfinished purge evidence after a crossed deadline and failed postlude',async()=>{
 await restoredDeletedFixture();const recovery=await failCompletionReport();
 await expect(applyNativeRecoveryPlan(0,async()=>{await worker.dispatchFetch(origin+'/__fixture/clock',{headers:{'x-fixture-ms':String(24*86400000)}});})).rejects.toThrow('synthetic completion report fault');
 await recovery.exec('DROP TRIGGER synthetic_completion_fault');await applyNativeRecoveryPlan(24*86400000);
 await expectStickyOverdueAfterRetry();
});

test('scheduled retry retains purge evidence when both completion and its error report fail after deletion',async()=>{
 await restoredDeletedFixture();const recovery=await failCompletionReport();
 await worker.dispatchFetch(origin+'/__fixture/clock-after-auth-batch',{headers:{'x-fixture-ms':String(24*86400000)}});
 expect((await worker.dispatchFetch(origin+'/__fixture/scheduled')).status).toBe(503);
 await recovery.exec('DROP TRIGGER synthetic_completion_fault');
 expect((await worker.dispatchFetch(origin+'/__fixture/scheduled')).status).toBe(503);
 expect(await (await worker.dispatchFetch(origin+'/__fixture/watchdog-status')).json()).toMatchObject({status:'overdue',remainingDeletedIdentities:0});
});

test.each([false,true])('shared verification invalidation preserves deleted-owner evidence and isolates an authority fault=%s',async(fault)=>{
 const subject=(await (await worker.dispatchFetch(origin+'/api/auth/get-session',{headers:{cookie:b()}})).json() as {user:{id:string}}).user.id;
 expect((await post('/api/portal/account/delete',{confirmed:true},b())).status).toBe(204);
 const db=await worker.getD1Database('AUTH_DB');const recovery=await worker.getD1Database('RECOVERY_DB');
 // Synthetic persisted late-issuer state without a user FK, owned by the real
 // deleted session identity. Public deletion/scheduled logic remains real.
 await db.prepare("INSERT INTO verification(id,identifier,value,createdAt,updatedAt,expiresAt) VALUES ('synthetic-late-issuer','synthetic-state',?,?,?,?)").bind(subject,Date.now(),Date.now(),Date.now()+3600000).run();
 await worker.dispatchFetch(origin+'/__fixture/clock',{headers:{'x-fixture-ms':String(24*86400000)}});
 const fresh=await enterA();
 if(fault)await recovery.exec("CREATE TRIGGER synthetic_other_authority_fault BEFORE UPDATE ON recovery_deleted WHEN OLD.userId<>'portal-fixture' BEGIN SELECT RAISE(ABORT,'synthetic other authority fault'); END");
 expect((await post('/api/portal/account/delete',{confirmed:true},fresh)).status).toBe(fault?503:204);
 expect(await db.prepare("SELECT id FROM user WHERE id='portal-fixture'").first()).toBeNull();
 expect((await worker.dispatchFetch(origin+'/__fixture/scheduled')).status).toBe(503);
 if(fault){expect(await db.prepare("SELECT id FROM verification WHERE id='synthetic-late-issuer'").first()).not.toBeNull();await recovery.exec('DROP TRIGGER synthetic_other_authority_fault');expect((await worker.dispatchFetch(origin+'/__fixture/scheduled')).status).toBe(503);}
 expect(await db.prepare("SELECT id FROM verification WHERE id='synthetic-late-issuer'").first()).toBeNull();
 expect(await (await worker.dispatchFetch(origin+'/__fixture/watchdog-status')).json()).toMatchObject({status:'overdue',remainingDeletedIdentities:0});expect(writes).toEqual([]);
});

async function scheduledTelemetry(){return worker.dispatchFetch(origin+'/__fixture/scheduled',{headers:{'x-fixture-telemetry':'true'}});}
async function maintenanceBatch(){await expect.poll(()=>maintenanceBatches.length).toBe(1);expect(maintenanceBatches).toHaveLength(1);return maintenanceBatches[0]!;}
test('scheduled completed no-op exports both real phases once under one trace without participant state',async()=>{
 maintenanceBatches.length=0;
 expect((await scheduledTelemetry()).status).toBe(200);const events=await maintenanceBatch();
 expect(events.map(event=>[event.context.event_type,event.context.outcome])).toEqual([['maintenance.main.completed','success'],['maintenance.memory.completed','success']]);
 expect(new Set(events.map(event=>event.trace_id)).size).toBe(1);expect(events.every(event=>Number.isInteger(event.duration_ms)&&event.duration_ms>=0)).toBe(true);
 expect(JSON.stringify(events)).not.toMatch(/portal-fixture|example.invalid|subject|tombstone|invitation|account|synthetic-a/);
});

test('scheduled durable purge success and subsequent no-op use independent invocation traces',async()=>{
 await restoredDeletedFixture();expect((await scheduledTelemetry()).status).toBe(200);const first=await maintenanceBatch();
 expect(first.map(e=>e.context.outcome)).toEqual(['success','success']);
 expect(await (await worker.dispatchFetch(origin+'/__fixture/watchdog-status')).json()).toMatchObject({status:'ok',remainingDeletedIdentities:0});
 maintenanceBatches.length=0;expect((await scheduledTelemetry()).status).toBe(200);const next=await maintenanceBatch();
 expect(next[0]!.trace_id).not.toBe(first[0]!.trace_id);expect(next.map(e=>e.context.outcome)).toEqual(['success','success']);
 expect(writes).toEqual([]);
});
test('scheduled main failure retains independent deferred no-op and cleanup denial',async()=>{
 const db=await worker.getD1Database('AUTH_DB');await db.exec("CREATE TRIGGER telemetry_delete_fault BEFORE DELETE ON user BEGIN SELECT RAISE(ABORT,'private failure canary'); END");
 expect((await post('/api/portal/account/delete',{confirmed:true},a())).status).toBe(503);
 expect((await scheduledTelemetry()).status).toBe(503);const events=await maintenanceBatch();
 expect(events.map(e=>[e.context.outcome,e.context.code])).toEqual([['technical_failure','MAINTENANCE_MAIN_FAILED'],['success',undefined]]);
 expect(JSON.stringify(events)).not.toContain('private failure canary');expect((await worker.dispatchFetch(origin+'/account',{headers:{cookie:a()},redirect:'manual'})).status).toBe(303);
});
test('scheduled overdue remains technical failure after a later successful no-op purge',async()=>{
 await restoredDeletedFixture();await worker.dispatchFetch(origin+'/__fixture/clock',{headers:{'x-fixture-ms':String(24*86400000)}});
 for(let n=0;n<2;n++){
  maintenanceBatches.length=0;expect((await scheduledTelemetry()).status).toBe(503);const events=await maintenanceBatch();
  expect(events.map(e=>[e.context.outcome,e.context.code])).toEqual([['technical_failure','MAINTENANCE_OVERDUE'],['success',undefined]]);
 }
 expect(await (await worker.dispatchFetch(origin+'/__fixture/watchdog-status')).json()).toMatchObject({status:'overdue',remainingDeletedIdentities:0});
});
test('unavailable main cleanup never fabricates an unstarted memory completion',async()=>{
 telemetryReply=()=>Response.json({created:1},{status:201});
 expect((await worker.dispatchFetch(origin+'/__fixture/scheduled',{headers:{'x-fixture-telemetry':'true','x-fixture-authority-fault':'true'}})).status).toBe(503);
 const events=await maintenanceBatch();expect(events).toHaveLength(1);expect(events[0]!.context).toMatchObject({event_type:'maintenance.main.completed',outcome:'technical_failure',code:'MAINTENANCE_MAIN_FAILED'});
});
test('deferred rejection stays independently rejected while main succeeds and exporter is unavailable',async()=>{
 await restoredDeletedFixture();const recovery=await worker.getD1Database('RECOVERY_DB');
 await recovery.exec("CREATE TRIGGER telemetry_memory_fault BEFORE UPDATE ON recovery_deleted WHEN NEW.memoryClearedAt IS NOT OLD.memoryClearedAt BEGIN SELECT RAISE(ABORT,'private deferred canary'); END");
 telemetryReply=()=>{throw new Error('private exporter outage');};
 expect((await scheduledTelemetry()).status).toBe(200);const events=await maintenanceBatch();
 expect(events.map(e=>[e.context.outcome,e.context.code])).toEqual([['success',undefined],['technical_failure','MAINTENANCE_MEMORY_FAILED']]);
 await expect.poll(async()=>await(await worker.dispatchFetch(origin+'/__fixture/scheduled-settlements')).json()).toContain('rejected');
 expect(JSON.stringify(events)).not.toMatch(/private|portal-fixture|upstream-a/);
 expect(await (await worker.dispatchFetch(origin+'/__fixture/watchdog-status')).json()).toMatchObject({status:'ok',remainingDeletedIdentities:0});
});
test('scheduled export waits for held deferred cleanup without delaying the main purge response',async()=>{
 synthetic=bookingSource;const bearer=await token(a());let release!:()=>void;let entered!:()=>void;
 const held=new Promise<void>(r=>release=r),arrived=new Promise<void>(r=>entered=r);
 synthetic=async request=>{if(new URL(request.url).pathname==='/api/bookings'){entered();await held;}return bookingSource(request);};
 const reading=call(a(),'get_class_sessions',{startDate:'2026-10-25',endDate:'2026-10-25'},bearer);await arrived;
 try{
  const db=await worker.getD1Database('AUTH_DB');await db.exec("CREATE TRIGGER telemetry_held_fault BEFORE DELETE ON user BEGIN SELECT RAISE(ABORT,'synthetic held fault'); END");
  expect((await post('/api/portal/account/delete',{confirmed:true},a())).status).toBe(503);await db.exec('DROP TRIGGER telemetry_held_fault');
  expect((await scheduledTelemetry()).status).toBe(200);expect(maintenanceBatches).toHaveLength(0);
  expect(await(await worker.dispatchFetch(origin+'/__fixture/scheduled-settlements')).json()).toEqual([]);
 }finally{release();await reading;}
 const events=await maintenanceBatch();expect(events.map(e=>e.context.outcome)).toEqual(['success','success']);
});
test('scheduled exporter deadline settles a stalled acknowledgement after main failure has already propagated',async()=>{
 const db=await worker.getD1Database('AUTH_DB');await db.exec("CREATE TRIGGER telemetry_timeout_fault BEFORE DELETE ON user BEGIN SELECT RAISE(ABORT,'synthetic timeout fault'); END");
 expect((await post('/api/portal/account/delete',{confirmed:true},a())).status).toBe(503);
 telemetryReply=()=>new Response(new ReadableStream(),{status:201});
 expect((await scheduledTelemetry()).status).toBe(503);expect(telemetryWarnings.join(' ')).not.toContain('timeout');
 await maintenanceBatch();await expect.poll(()=>telemetryWarnings.join(' '),{timeout:5000}).toContain('timeout');
 await expect.poll(async()=>await(await worker.dispatchFetch(origin+'/__fixture/scheduled-settlements')).json()).toEqual(['fulfilled','fulfilled']);
 expect(maintenanceBatches).toHaveLength(1);
});
