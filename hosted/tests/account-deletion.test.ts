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
const origin = 'http://localhost:8805';
const syntheticKey = Buffer.alloc(32, 17).toString('base64');
let worker: Miniflare;
let directory: string;
const mail:{to:string[];subject:string;text:string}[]=[];
const googleProfiles=new Map<string,{email:string;sub:string}>();
const logins: string[] = [];
const identities: string[] = [];
let rejectA = false;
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
]);
const passwords = new Map([...profiles.keys()].map(name=>[name,'synthetic-upstream-password']));
const portalCookies = new Map<string,string>();
const refreshes=new Map<string,string>();
function post(path: string, body: unknown, cookie = '', requestOrigin = origin) {
  return worker.dispatchFetch(origin + path, { method: 'POST', headers: { origin: requestOrigin, cookie, 'content-type': 'application/json' }, body: JSON.stringify(body), redirect: 'manual' });
}
async function start(keys: Record<string,string> = {first:syntheticKey}, active = 'first') {
  worker = new Miniflare(convertV4MiniflareOptions({ handleStructuredLogs:entry=>telemetryWarnings.push(entry.message), modules: true, scriptPath: 'dist/account-deletion-fixture-worker.js', port: 8805,
    compatibilityDate: '2026-10-12', compatibilityFlags: ['nodejs_compat'], d1Databases: ['AUTH_DB','RECOVERY_DB'], resourcePersistencePath: directory,
    durableObjects: { ACCOUNT_CONNECTIONS: { className: 'AccountConnection', useSQLite: true } },
    bindings: { RECOVERY_AUTHORITY_ID:'synthetic-authority', BASE_URL: origin, AUTH_SECRET: 'synthetic-account-connection-auth-secret-long-enough',
      GOOGLE_CLIENT_ID:'synthetic-google-client',GOOGLE_CLIENT_SECRET:'synthetic-google-secret',RESEND_API_KEY:'synthetic-resend',MAIL_FROM:'noreply@example.invalid',VAULT_KEYS: JSON.stringify(keys), VAULT_ACTIVE_KEY_ID: active },
    outboundService: async request => {
      if(request.url==='https://telemetry.example.invalid/api/v1/events/batch'){maintenanceBatches.push((await request.json() as {events:MaintenanceEvent[]}).events);return telemetryReply();}
      if(request.url==='https://oauth2.googleapis.com/token'){
        const body=new URLSearchParams(await request.text());const profile=googleProfiles.get(body.get('code')??'');if(!profile)return Response.json({error:'invalid_grant'},{status:400});
        const jwt=[Buffer.from('{"alg":"RS256","typ":"JWT"}').toString('base64url'),Buffer.from(JSON.stringify({...profile,email_verified:true,name:'Synthetic Google Participant',iss:'https://accounts.google.com',aud:'synthetic-google-client',iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600})).toString('base64url'),'synthetic-signature'].join('.');
        return Response.json({access_token:'synthetic-access',token_type:'Bearer',expires_in:3600,id_token:jwt});
      }
      if(request.url==='https://api.resend.com/emails'){mail.push(await request.json() as typeof mail[number]);return Response.json({id:'synthetic-mail'});}
      if (new URL(request.url).origin === origin) return worker.dispatchFetch(request);
      if (request.url === 'https://login.aimharder.es/api/login' && request.method === 'POST') {
        const body = await request.json() as { username: string; password: string };
        logins.push(body.username);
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
  }));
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
  for (const email of ['participant@example.invalid','other@example.invalid']) {
    const response = await post('/api/auth/sign-in/email', {email,password:'synthetic-portal-password'});
    expect(response.status).toBe(200);
    portalCookies.set(email,response.headers.getSetCookie().map(value=>value.split(';')[0]).join('; '));
  }
  for (const [email,username] of [['participant@example.invalid','upstream-a@example.invalid'],['other@example.invalid','upstream-b@example.invalid']]) {
    expect((await post('/api/portal/aimharder',{username,password:'synthetic-upstream-password',gymTimeZones:{'shared-gym':'Europe/Madrid'}},portalCookies.get(email!)!)).status).toBe(200);
  }
});
afterEach(async()=>{ await worker?.dispose(); if(directory)await rm(directory,{recursive:true,force:true}); });

const a = () => portalCookies.get('participant@example.invalid')!;
const b = () => portalCookies.get('other@example.invalid')!;
const session = (extra: Record<string,unknown> = {}) => ({id:501,time:'07:00 - 08:00',timeid:'0700_60',classId:10,className:'Metcon Ñ',ocupation:8,limit:20,limitc:20,enabled:1,resadmin:0,cancelledId:null,bookState:null,privateCoach:'private-canary',...extra});
const daily = (rows: unknown[] = [session()]) => ({clasesDisp:'Clases disponibles',day:'Source label',bookings:rows,timetable:[{id:'0700_60',time:'07:00 - 08:00'}],seminars:[]});
afterEach(()=>expect(unexpected.splice(0)).toEqual([]));
beforeEach(()=>{requests.length=0;writes=[];booked=new Set();mail.length=0;synthetic=()=>{return failOutbound();};});


const target={date:'2026-10-25',className:'Metcon Ñ',startTime:'07:00',endTime:'08:00'};
let booked=new Set<string>();let writes:string[]=[];
function bookingSource(request:QueryRequest){
 const url=new URL(request.url);const cookie=request.headers.get('cookie')!;
 if(url.pathname==='/api/book'){writes.push(cookie);booked.add(cookie);return Response.json({bookState:1});}
 if(url.pathname==='/api/bookings')return Response.json(daily([session({bookState:booked.has(cookie)?1:null})]));
 if(url.pathname==='/api/nextBookings')return Response.json({nextClasses:[],history:[]});
 return failOutbound();
}
test('deleting a linked portal identity immediately denies cached sessions and MCP while leaving another account connected',async()=>{
 await worker.dispatchFetch(origin+'/__fixture/linked-google');
 const bearer=await token(a()); const otherBearer=await token(b());
 const accountPage=await worker.dispatchFetch(origin+'/account',{headers:{cookie:a()},redirect:'manual'});
 expect(await accountPage.text()).toContain('href="/account/delete"');
 const deleted=await post('/api/portal/account/delete',{confirmed:true},a());
 expect(deleted.status).toBe(204);
 expect((await worker.dispatchFetch(origin+'/account',{headers:{cookie:a()},redirect:'manual'})).status).toBe(303);
 expect((await post('/api/auth/sign-in/email',{email:'participant@example.invalid',password:'synthetic-portal-password'})).ok).toBe(false);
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

test('a closed restore gate denies cached auth and mail while an admitted original read must drain without a lease timeout',async()=>{
 synthetic=bookingSource;const bearer=await token(a());
 let release!:()=>void;let entered!:()=>void;
 const held=new Promise<void>(resolve=>release=resolve);const arrived=new Promise<void>(resolve=>entered=resolve);
 synthetic=async request=>{if(new URL(request.url).pathname==='/api/bookings'){entered();await held;}return bookingSource(request);};
 const reading=call(a(),'get_class_sessions',{startDate:'2026-10-25',endDate:'2026-10-25'},bearer);await arrived;
 const closed=await worker.dispatchFetch(origin+'/__fixture/recovery/close');expect(closed.status).toBe(200);expect((await closed.json() as {leases:number}).leases).toBeGreaterThan(0);
 expect((await worker.dispatchFetch(origin+'/account',{headers:{cookie:a()},redirect:'manual'})).status).toBe(503);
 expect((await post('/api/auth/request-password-reset',{email:'participant@example.invalid',redirectTo:origin+'/reset-password'})).status).toBe(503);
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/seal')).status).toBe(409);
 release();await reading;
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/seal')).status).toBe(200);
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/open')).status).toBe(409);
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

test('a deletion cleanup interruption preserves independent denial for cached sessions, tokens and both login methods',async()=>{
 await worker.dispatchFetch(origin+'/__fixture/linked-google');const bearer=await token(a());
 // Synthetic failure in the real D1 cleanup transaction, no auth/client mock.
 const db=await worker.getD1Database('AUTH_DB');await db.exec("CREATE TRIGGER synthetic_delete_fault BEFORE DELETE ON user BEGIN SELECT RAISE(ABORT,'synthetic cleanup interruption'); END");
 const deletion=await post('/api/portal/account/delete',{confirmed:true},a());expect(deletion.status).toBe(503);
 expect(await deletion.json()).toEqual({message:'Deletion is recorded and access is blocked. Active-data cleanup needs operator maintenance.'});
 expect((await worker.dispatchFetch(origin+'/api/auth/get-session',{headers:{cookie:a()}})).status).toBe(403);
 expect((await worker.dispatchFetch(origin+'/account',{headers:{cookie:a()},redirect:'manual'})).status).toBe(303);
 await expect(call(a(),'get_account_context',{},bearer)).rejects.toThrow();
 expect((await post('/api/auth/sign-in/email',{email:'participant@example.invalid',password:'synthetic-portal-password'})).ok).toBe(false);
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
 expect((await post('/api/auth/sign-in/email',{email:'participant@example.invalid',password:'synthetic-portal-password'})).ok).toBe(false);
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
async function freshB(email='other@example.invalid'){
 const resets=()=>mail.filter(m=>m.to[0]===email&&/reset-password/.test(m.text)).length;const before=resets();
 const reset=await post('/api/auth/request-password-reset',{email,redirectTo:origin+'/reset-password'});expect(reset.status).toBe(200);
 // The recovery email is sent after the answer.
 await expect.poll(resets).toBe(before+1);
 const recovery=new URL(mail.findLast(m=>m.to[0]===email&&/reset-password/.test(m.text))!.text.match(/http[^\s]+/)![0]!);
 // The plain-text link of a portal recovery is the reset page with its token.
 expect(recovery.pathname).toBe('/reset-password');
 expect((await post('/api/auth/reset-password',{token:recovery.searchParams.get('token'),newPassword:'synthetic-new-portal-password'})).status).toBe(200);
 const signed=await post('/api/auth/sign-in/email',{email,password:'synthetic-new-portal-password'});expect(signed.status).toBe(200);
 return signed.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');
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
 expect((await post('/api/auth/sign-in/email',{email:'other@example.invalid',password:'synthetic-portal-password'})).ok).toBe(false);
 const refresh=await worker.dispatchFetch(origin+'/api/auth/oauth2/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',client_id:'fixture-client',refresh_token:refreshes.get(oldB)!,resource:origin+'/mcp'}).toString()});expect(refresh.status).toBe(400);
 const fresh=await freshB();expect((await call(fresh,'execute_booking_creation',{actionReference:prepared.actionReference,confirmed:true})).isError).toBe(true);expect((await call(fresh,'get_account_context')).structuredContent).toMatchObject({selectedGym:{name:'B gym'}});
 expect(writes).toEqual([]);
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

test('restore preserves later suspension and role policy while discarding a disconnected connection',async()=>{
 const db=await worker.getD1Database('AUTH_DB');await db.exec("UPDATE portal_participant SET role='admin' WHERE userId='portal-fixture'; UPDATE portal_activity_policy SET publication=1 WHERE role='user'");
 const snapshot=await backupFixture();
 expect((await post('/api/portal/aimharder/disconnect',{},b())).status).toBe(200);
 expect((await post('/api/portal/participants/other-participant/suspend',{},a())).status).toBe(204);
 const policy=await savePermission((url,init)=>worker.dispatchFetch(url,init),origin,a(),'user','publication',false);expect(policy.status).toBe(200);
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/close')).status).toBe(200);expect((await worker.dispatchFetch(origin+'/__fixture/recovery/seal')).status).toBe(200);
 expect((await post('/__fixture/recovery/authorize',{bookmark:'synthetic-prior-access',targetAt:Date.now()-60000})).status).toBe(200);
 await restoreFixture(snapshot);expect((await worker.dispatchFetch(origin+'/__fixture/recovery/reconcile')).status).toBe(200);expect((await worker.dispatchFetch(origin+'/__fixture/recovery/open')).status).toBe(200);
 expect((await post('/api/auth/sign-in/email',{email:'other@example.invalid',password:'synthetic-portal-password'})).ok).toBe(false);
 // Trusted initial recovery proof uses the maintained reset flow; suspended identity receives no mail.
 const count=mail.length;expect((await post('/api/auth/request-password-reset',{email:'other@example.invalid',redirectTo:origin+'/reset-password'})).status).toBe(200);expect(mail.length).toBe(count);
 const admin=await freshB('participant@example.invalid');
 const participants=await worker.dispatchFetch(origin+'/api/portal/participants',{headers:{cookie:admin}});expect(await participants.json()).toMatchObject({participants:expect.arrayContaining([expect.objectContaining({userId:'other-participant',status:'suspended',connectionStatus:'not-connected'})])});
 const policyHtml=await worker.dispatchFetch(origin+'/admin/permissions',{headers:{cookie:admin}}).then(r=>r.text());expect(policyHtml).toContain('name="user-publication" value="on">');
 expect((await post('/api/portal/participants/other-participant/reactivate',{},admin)).status).toBe(204);
 const fresh=await freshB();expect(JSON.stringify(await call(fresh,'get_account_context'))).toContain('not-connected');
});

test('a missing independent latest head fails closed across portal, authentication, recovery and MCP',async()=>{
 const bearer=await token(a());const authority=await worker.getD1Database('RECOVERY_DB');
 // Actual synthetic authority loss, never an internal authorization replacement.
 await authority.exec('DELETE FROM recovery_head');
 expect((await worker.dispatchFetch(origin+'/sign-in')).status).toBe(503);
 expect((await worker.dispatchFetch(origin+'/account',{headers:{cookie:a()},redirect:'manual'})).status).toBe(503);
 expect((await post('/api/auth/sign-in/email',{email:'participant@example.invalid',password:'synthetic-portal-password'})).status).toBe(503);
 expect((await post('/api/auth/request-password-reset',{email:'participant@example.invalid',redirectTo:origin+'/reset-password'})).status).toBe(503);
 await expect(call(a(),'get_account_context',{},bearer)).rejects.toThrow();
 expect(writes).toEqual([]);
});

async function googleSignIn(email='participant@example.invalid',sub='synthetic-google-subject',linkCookie=''){
 const start=await post('/api/auth/'+(linkCookie?'link-social':'sign-in/social'),{provider:'google',callbackURL:origin+'/account',errorCallbackURL:origin+'/google-result'},linkCookie);expect(start.status).toBe(200);
 const google=new URL((await start.json() as {url:string}).url);const code=crypto.randomUUID();googleProfiles.set(code,{email,sub});
 const response=await worker.dispatchFetch(origin+'/api/auth/callback/google?'+new URLSearchParams({code,state:google.searchParams.get('state')!}),{redirect:'manual',headers:{cookie:[linkCookie,start.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ')].filter(Boolean).join('; ')}});
 const cookie=[linkCookie,response.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ')].filter(Boolean).join('; ');
 return {response,cookie,session:await worker.dispatchFetch(origin+'/api/auth/get-session',{headers:{cookie}}).then(r=>r.json())};
}
async function rollback(snapshot:Awaited<ReturnType<typeof backupFixture>>){
 expect((await worker.dispatchFetch(origin+'/__fixture/recovery/close')).status).toBe(200);expect((await worker.dispatchFetch(origin+'/__fixture/recovery/seal')).status).toBe(200);
 expect((await post('/__fixture/recovery/authorize',{bookmark:'synthetic-before-method-change',targetAt:Date.now()-60000})).status).toBe(200);
 await restoreFixture(snapshot);await applyNativeRecoveryPlan();expect((await worker.dispatchFetch(origin+'/__fixture/recovery/open')).status).toBe(200);
}
test('restoration cannot recreate a Google association removed through the maintained fresh-session unlink endpoint',async()=>{
 await worker.dispatchFetch(origin+'/__fixture/linked-google');expect((await googleSignIn()).session).toMatchObject({user:{id:'portal-fixture'}});
 const snapshot=await backupFixture();expect((await post('/api/auth/unlink-account',{accountId:'synthetic-google'},a())).status).toBe(200);
 await rollback(snapshot);
 expect((await googleSignIn()).session).toBeNull();
 const fresh=await freshB('participant@example.invalid');expect((await call(fresh,'get_account_context')).structuredContent).toMatchObject({selectedGym:{name:'A gym'}});
});

test('a delayed authenticated callback cannot borrow a new lease after natural parent completion and controlled restore reopen',async()=>{
 synthetic=bookingSource;const delayed=await worker.dispatchFetch(origin+'/__fixture/defer-query',{headers:{cookie:b()}});expect(delayed.status).toBe(204);
 const snapshot=await backupFixture();await rollback(snapshot);
 const before=logins.length;const released=await worker.dispatchFetch(origin+'/__fixture/release-deferred');expect(released.status).toBe(503);
 expect(requests).toHaveLength(0);expect(logins).toHaveLength(before);expect(writes).toEqual([]);
});

test('restoration cannot re-enable password recovery after credential unlink and preserves unchanged Google proof',async()=>{
 await worker.dispatchFetch(origin+'/__fixture/linked-google');const snapshot=await backupFixture();
 // The portal never removes a password (the last-method rule); the earlier state is set up in D1.
 expect((await post('/api/auth/unlink-account',{accountId:'fixture-password'},a())).status).toBe(403);
 await (await worker.getD1Database('AUTH_DB')).prepare("DELETE FROM account WHERE id='fixture-password'").run();
 await rollback(snapshot);const before=mail.length;
 expect((await post('/api/auth/request-password-reset',{email:'participant@example.invalid',redirectTo:origin+'/reset-password'})).status).toBe(200);expect(mail).toHaveLength(before);
 expect(Boolean((await googleSignIn()).session)).toBe(true);
 expect((await post('/api/auth/sign-in/email',{email:'participant@example.invalid',password:'synthetic-portal-password'})).ok).toBe(false);
});

test('after a restoration the recovery marker is no password: Account offers no Unlink, the endpoint refuses it, and Google and email recovery still work',async()=>{
 await worker.dispatchFetch(origin+'/__fixture/linked-google');await rollback(await backupFixture());
 const google=await googleSignIn();expect(google.session).toMatchObject({user:{id:'portal-fixture'}});
 const account=await (await worker.dispatchFetch(origin+'/account',{headers:{cookie:google.cookie}})).text();
 expect(account).not.toContain('href="/account/unlink-google"');expect(account).toContain('Your only sign-in method');expect(account).toContain('href="/recover"');
 expect((await worker.dispatchFetch(origin+'/account/unlink-google',{redirect:'manual',headers:{cookie:google.cookie}})).headers.get('location')).toBe('/account');
 expect((await post('/api/auth/unlink-account',{accountId:'synthetic-google'},google.cookie)).status).toBe(403);
 expect(Boolean((await googleSignIn()).session)).toBe(true);
 const before=mail.length;expect((await post('/api/auth/request-password-reset',{email:'participant@example.invalid',redirectTo:origin+'/reset-password'})).status).toBe(200);await expect.poll(()=>mail.length).toBe(before+1);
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

test('a Google unlink and explicit relink does not permit the earlier association ID to return from backup',async()=>{
 await worker.dispatchFetch(origin+'/__fixture/linked-google');const snapshot=await backupFixture();
 expect((await post('/api/auth/unlink-account',{accountId:'synthetic-google'},a())).status).toBe(200);
 expect((await googleSignIn('participant@example.invalid','synthetic-google-subject',a())).response.headers.get('location')).toBe(origin+'/account');
 await rollback(snapshot);expect(Boolean((await googleSignIn()).session)).toBe(false);
 const current=await freshB('participant@example.invalid');const html=await worker.dispatchFetch(origin+'/account',{headers:{cookie:current},redirect:'manual'}).then(r=>r.text());
 expect(html).toContain('action="/portal/link-google"');expect(html).not.toContain('href="/account/unlink-google"');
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
 const signed=await post('/api/auth/sign-in/email',{email:'participant@example.invalid',password:'synthetic-portal-password'});expect(signed.status).toBe(200);
 const fresh=signed.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');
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
