import { initializeTestRecovery } from './recovery-fixture.js';
import { readFile, readdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { spawn } from 'node:child_process';
import { buildWorker } from '../build.mjs';
const origin = 'http://localhost:8796';
const syntheticKey = Buffer.alloc(32, 17).toString('base64');
let worker: Miniflare;
let directory: string;
const logins: string[] = [];
const identities: string[] = [];
const telemetryEvents: Array<{context:Record<string,unknown>}> = [];
async function denialEvent(path:string,status:number,code:string) {
  for(let attempt=0;attempt<100;attempt++){
    const event=telemetryEvents.find(event=>event.context.path===path && event.context.http_status===status);
    if(event){expect(event.context).toMatchObject({outcome:'denied',code});expect(event.context.error_class).toBeUndefined();return;}
    await new Promise(resolve=>setTimeout(resolve,10));
  }
  throw new Error('Expected HTTP completion event');
}
let holdIdentityA: Promise<void> | undefined;
let identityHeld: (()=>void) | undefined;
let expireA = 0;
let rejectA = false;
/** The next n sign-ins of account A fail before AimHarder judges them (a 503). */
let loginDownA = 0;
const profiles = new Map([
  ['upstream-a@example.invalid', { id: 42, cookie: 'synthetic-a', gyms: [{ role: 'client', gym: 'A gym', centre_url: 'shared-gym.aimharder.es', boid: 200 }] }],
  ['upstream-b@example.invalid', { id: 73, cookie: 'synthetic-b', gyms: [{ role: 'client', gym: 'B gym', centre_url: 'shared-gym.aimharder.es', boid: 200 }] }],
]);
const portalCookies = new Map<string,string>();
function post(path: string, body: unknown, cookie = '', requestOrigin = origin) {
  return worker.dispatchFetch(origin + path, { method: 'POST', headers: { origin: requestOrigin, cookie, 'content-type': 'application/json' }, body: JSON.stringify(body), redirect: 'manual' });
}
async function start(keys: Record<string,string> = {first:syntheticKey}, active = 'first') {
  worker = new Miniflare(convertV4MiniflareOptions({ modules: true, scriptPath: 'dist/account-connection-fixture-worker.js', port: 8796,
    compatibilityDate: '2026-10-12', compatibilityFlags: ['nodejs_compat'], d1Databases: ['AUTH_DB','RECOVERY_DB'], resourcePersistencePath: directory,
    durableObjects: { ACCOUNT_CONNECTIONS: { className: 'AccountConnection', useSQLite: true } },
    bindings: { RECOVERY_AUTHORITY_ID:'synthetic-authority', BASE_URL: origin, AUTH_SECRET: 'synthetic-account-connection-auth-secret-long-enough',
      VAULT_KEYS: JSON.stringify(keys), VAULT_ACTIVE_KEY_ID: active,
      LOGNORTH_ENABLED:'true',LOGNORTH_URL:'https://telemetry.example.invalid',LOGNORTH_API_KEY:'lgn-'+ 'a'.repeat(64),LOGNORTH_ENVIRONMENT:'synthetic',LOGNORTH_RELEASE:'review-94' },
    outboundService: async request => {
      if(request.url==='https://telemetry.example.invalid/api/v1/events/batch'){
        const batch=await request.json() as {events:Array<{context:Record<string,unknown>}>};
        telemetryEvents.push(...batch.events);return Response.json({created:batch.events.length},{status:201});
      }
      if (new URL(request.url).origin === origin) return worker.dispatchFetch(request);
      if (request.url === 'https://login.aimharder.es/api/login' && request.method === 'POST') {
        const body = await request.json() as { username: string; password: string };
        logins.push(body.username);
        const profile = profiles.get(body.username);
        if (loginDownA > 0 && profile?.cookie === 'synthetic-a') { loginDownA--; return new Response('unavailable', { status: 503 }); }
        if (!profile || body.password !== 'synthetic-upstream-password' || rejectA && profile.cookie === 'synthetic-a') return Response.json({ data: { auth: { authOK: false } } });
        return Response.json({ data: { userData: { id: profile.id }, auth: { authOK: true } } }, {
          headers: { 'set-cookie': `amhrdrauth=${profile.cookie}; Domain=.aimharder.es; Path=/; HttpOnly` },
        });
      }
      if (request.url === 'https://aimharder.es/api/whoami' && request.method === 'GET') {
        const cookie = request.headers.get('cookie')!;
        identities.push(cookie);
        const profile = [...profiles.values()].find(value => cookie === `amhrdrauth=${value.cookie}`);
        if (!profile) throw new Error('Unknown synthetic upstream cookie');
        if (profile.cookie === 'synthetic-a') {
          if (holdIdentityA) { const held = holdIdentityA; holdIdentityA = undefined; identityHeld?.(); await held; }
          if (expireA > 0) { expireA--; return Response.json({data:[]}); }
        }
        return Response.json({ data: [{ id: profile.id, roles: profile.gyms }] });
      }
      throw new Error('Unexpected connection test upstream request');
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
  return (await response.json() as {access_token: string}).access_token;
}
async function context(cookie: string, gymId?: string) {
  const bearer = await token(cookie);
  const client = new Client({ name: 'synthetic-account-connection', version: '1' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(origin+'/mcp'), { requestInit: { headers: { authorization: `Bearer ${bearer}` } } }));
    expect((await client.listTools()).tools.map(tool=>tool.name)).toEqual(['get_account_context','get_class_sessions','get_upcoming_bookings','get_booking_history','get_published_workouts','get_exercise_rm_progression','find_exercise_1rm','get_exercise_1rm','get_personal_activity','prepare_activity_publication','execute_activity_publication','prepare_booking_cancellation','execute_booking_cancellation','execute_late_booking_cancellation','prepare_activity_deletion','execute_activity_deletion','prepare_booking_creation','execute_booking_creation']);
    return await client.callTool({ name: 'get_account_context', arguments: gymId ? {gymId} : {} });
  } finally { await client.close(); }
}
beforeAll(async () => {
  await buildWorker('tests/account-connection-fixture-worker.ts', 'dist/account-connection-fixture-worker.js');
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
});
afterAll(async()=>{ await worker?.dispose(); if(directory)await rm(directory,{recursive:true,force:true}); });

test('an admitted participant connects a different upstream email and queries only their verified account through HTTP MCP', async () => {
  const cookie = portalCookies.get('participant@example.invalid')!;
  const connect = await post('/api/portal/aimharder', {username:'upstream-a@example.invalid',password:'synthetic-upstream-password'},cookie);
  expect(connect.status).toBe(200);
  expect(await connect.json()).toMatchObject({status:'connected',gyms:[{id:'shared-gym',name:'A gym',timeZoneStatus:'assumed'}]});
  const result = await context(cookie);
  expect(result.isError).not.toBe(true);
  expect(result.structuredContent).toMatchObject({account:{authenticated:true},selectedGym:{id:'shared-gym',name:'A gym',timeZoneStatus:'assumed'}});
  for(const secret of ['upstream-a@example.invalid','synthetic-upstream-password','synthetic-a',syntheticKey]) expect(JSON.stringify(result)).not.toContain(secret);
  expect(logins).toEqual(['upstream-a@example.invalid']);
});

test('multiple verified gyms default to the first one, accept an explicit default and preserve confirmed zones without borrowing another participant session', async () => {
  const cookie = portalCookies.get('other@example.invalid')!;
  profiles.get('upstream-b@example.invalid')!.gyms.push({ role:'client', gym:'Second gym', centre_url:'second-gym.aimharder.es', boid:201 });
  const credentials = {username:'upstream-b@example.invalid', password:'synthetic-upstream-password'};
  // Without a default, the first gym AimHarder returns becomes it (the JSON API follows the same rule as the browser).
  const first = await post('/api/portal/aimharder', credentials, cookie);
  expect(first.status).toBe(200);
  expect(await first.json()).toMatchObject({status:'connected',selectedGym:{id:'shared-gym',name:'B gym'},gyms:[{id:'shared-gym'},{id:'second-gym',name:'Second gym'}]});
  expect((await context(cookie)).structuredContent).toMatchObject({selectedGym:{id:'shared-gym',name:'B gym'}});
  const connect = await post('/api/portal/aimharder/replace', {...credentials,defaultGym:'second-gym',gymTimeZones:{'shared-gym':'America/New_York','second-gym':'Europe/London'}},cookie);
  expect(connect.status).toBe(200);
  const results = await Promise.all([context(portalCookies.get('participant@example.invalid')!),context(cookie),context(cookie,'shared-gym')]);
  expect(results[0]!.structuredContent).toMatchObject({selectedGym:{id:'shared-gym',name:'A gym',timeZone:'Europe/Madrid',timeZoneStatus:'assumed'}});
  expect(results[1]!.structuredContent).toMatchObject({selectedGym:{id:'second-gym',timeZone:'Europe/London',timeZoneStatus:'user-confirmed'}});
  expect(results[2]!.structuredContent).toMatchObject({selectedGym:{id:'shared-gym',name:'B gym',timeZone:'America/New_York',timeZoneStatus:'user-confirmed'}});
  expect((await post('/api/portal/aimharder/settings',{defaultGym:'shared-gym',gymTimeZones:{'shared-gym':'Europe/Madrid'}},cookie)).status).toBe(200);
  expect((await context(cookie)).structuredContent).toMatchObject({selectedGym:{id:'shared-gym',name:'B gym',timeZone:'Europe/Madrid',timeZoneStatus:'user-confirmed'}});
});

test('browser settings show the verified connection and reject foreign origins, invalid zones and replacement without exposing credentials', async () => {
  const cookie = portalCookies.get('participant@example.invalid')!;
  expect((await post('/api/portal/aimharder',{})).status).toBe(401);
  expect((await post('/api/portal/aimharder',{},cookie,'https://attacker.invalid')).status).toBe(403);
  const before = logins.length;
  telemetryEvents.length=0;
  const replacement = await post('/api/portal/aimharder',{username:'upstream-b@example.invalid',password:'private-replacement-canary'},cookie);
  expect(replacement.status).toBe(409);
  await denialEvent('/api/portal/aimharder',409,'ALREADY_CONNECTED');
  expect(await replacement.text()).not.toContain('private-replacement-canary');
  expect(logins.length).toBe(before);
  expect((await post('/api/portal/aimharder/settings',{defaultGym:'foreign-gym',gymTimeZones:{}},cookie)).status).toBe(400);
  expect((await post('/api/portal/aimharder/settings',{defaultGym:'shared-gym',gymTimeZones:{'shared-gym':'Not/AZone'}},cookie)).status).toBe(400);
  const page = await worker.dispatchFetch(origin+'/aimharder',{headers:{cookie}});
  const html = await page.text();
  // One verified gym: nothing to choose, so no default gym select.
  expect(html).not.toContain('name="defaultGym"');
  expect(html).toContain('action="/portal/aimharder/settings"');
  expect(html).not.toMatch(/zone|assumed|user-confirmed/i);
  // The AimHarder email is shown to its owner; the password never is.
  expect(html).toContain('<dd>upstream-a@example.invalid</dd>');
  expect(html).not.toContain('synthetic-upstream-password');
});

test('a concurrent connection revision change refuses the password update without a classifier issue', async()=>{
  const cookie=portalCookies.get('participant@example.invalid')!;
  const db=await worker.getD1Database('AUTH_DB');
  const row=await db.prepare('SELECT userId,revision FROM portal_aimharder_connection WHERE userId=(SELECT id FROM user WHERE email=?)').bind('participant@example.invalid').first<{userId:string;revision:string}>();
  if(!row)throw new Error('Missing synthetic connection');
  let release!:()=>void;
  holdIdentityA=new Promise<void>(resolve=>{release=resolve;});
  const held=new Promise<void>(resolve=>{identityHeld=resolve;});
  telemetryEvents.length=0;
  const pending=post('/api/portal/aimharder/password',{password:'synthetic-upstream-password'},cookie);
  await held;
  // Simulate a concurrent persistence revision; production compare-and-swap decides the response.
  await db.prepare('UPDATE portal_aimharder_connection SET revision=? WHERE userId=?').bind('synthetic-concurrent-revision',row.userId).run();
  release();
  try{
    const response=await pending;
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({status:'connection-changed'});
    await denialEvent('/api/portal/aimharder/password',409,'CONNECTION_CHANGED');
  }finally{
    identityHeld=undefined;
    await db.prepare('UPDATE portal_aimharder_connection SET revision=? WHERE userId=?').bind(row.revision,row.userId).run();
  }
});

test('AimHarder down at the first sign-in is not remembered, while a rejected password is not sent again, not even after a restart', async () => {
  const a = portalCookies.get('participant@example.invalid')!;
  const credentials = {username:'upstream-a@example.invalid',password:'synthetic-upstream-password'};
  const rejectedNotice = async () => (await (await worker.dispatchFetch(origin+'/',{headers:{cookie:a}})).text()).includes('We could not verify your AimHarder sign-in');
  const signIns = () => logins.filter(name=>name==='upstream-a@example.invalid').length;
  // Its own connection, whatever earlier tests left.
  expect((await post('/api/portal/aimharder/disconnect',{},a)).status).toBe(200);
  expect((await post('/api/portal/aimharder',credentials,a)).status).toBe(200);
  try {
    // A restart leaves the account object with no session, so the next query signs in first.
    await worker.dispose();
    await start();
    const before = signIns();
    loginDownA = 1;
    const down = await context(a);
    expect(down.isError).toBe(true);
    expect(JSON.stringify(down)).toContain('REQUEST_FAILED');
    expect(signIns()).toBe(before+1);
    expect(await rejectedNotice()).toBe(false);
    // AimHarder is back: the next query signs in again, with no settings change.
    const recovered = await context(a);
    expect(recovered.isError).not.toBe(true);
    expect(recovered.structuredContent).toMatchObject({selectedGym:{name:'A gym'}});
    expect(signIns()).toBe(before+2);
    // A rejection is remembered: the password is sent once and the index says so.
    rejectA = true;
    expireA = 1;
    expect(JSON.stringify(await context(a))).toContain('AUTHENTICATION_FAILED');
    expect(JSON.stringify(await context(a))).toContain('AUTHENTICATION_FAILED');
    expect(signIns()).toBe(before+3);
    expect(await rejectedNotice()).toBe(true);
    // Still remembered after a restart: neither a query nor the AimHarder page sends it again.
    await worker.dispose();
    await start();
    expect(JSON.stringify(await context(a))).toContain('AUTHENTICATION_FAILED');
    expect(await (await worker.dispatchFetch(origin+'/aimharder',{headers:{cookie:a}})).text()).toContain('AimHarder did not accept your sign-in');
    expect(signIns()).toBe(before+3);
    expect(await rejectedNotice()).toBe(true);
    // A new password that AimHarder accepts clears it: the query and the page work again.
    rejectA = false;
    expect((await post('/api/portal/aimharder/password',{password:credentials.password},a)).status).toBe(200);
    expect(signIns()).toBe(before+4);
    expect((await context(a)).structuredContent).toMatchObject({selectedGym:{name:'A gym'}});
    // With one gym the page has no gym to choose; the settings form is back and the dialog is gone.
    const page = await (await worker.dispatchFetch(origin+'/aimharder',{headers:{cookie:a}})).text();
    expect(page).toContain('action="/portal/aimharder/settings"');
    expect(page).not.toContain('AimHarder did not accept your sign-in');
    expect(await rejectedNotice()).toBe(false);
  } finally {
    rejectA = false; expireA = 0; loginDownA = 0;
    // Leave a working connection and no remembered rejection for the next test.
    await post('/api/portal/aimharder/password',{password:credentials.password},a);
  }
});

test('a held account operation, bounded recovery and latched authentication failure do not interrupt another account', async () => {
  const a = portalCookies.get('participant@example.invalid')!;
  const b = portalCookies.get('other@example.invalid')!;
  let release!: () => void;
  holdIdentityA = new Promise<void>(resolve => { release = resolve; });
  const held = context(a);
  const independent = await Promise.race([context(b),new Promise<never>((_,reject)=>setTimeout(()=>reject(new Error('Other account blocked')),2000))]);
  expect(independent.structuredContent).toMatchObject({selectedGym:{name:'B gym'}});
  release();
  expect((await held).structuredContent).toMatchObject({selectedGym:{name:'A gym'}});
  const before = logins.filter(name=>name==='upstream-a@example.invalid').length;
  expireA = 1;
  expect((await context(a)).isError).not.toBe(true);
  expect(logins.filter(name=>name==='upstream-a@example.invalid').length).toBe(before+1);
  expireA = 2;
  expect(JSON.stringify(await context(a))).toContain('SESSION_EXPIRED');
  expect(logins.filter(name=>name==='upstream-a@example.invalid').length).toBe(before+2);
  rejectA = true;
  expect(JSON.stringify(await context(a))).toContain('AUTHENTICATION_FAILED');
  const afterFailure = logins.length;
  expect(JSON.stringify(await context(a))).toContain('AUTHENTICATION_FAILED');
  expect((await context(b)).structuredContent).toMatchObject({selectedGym:{name:'B gym'}});
  expect(logins.length).toBe(afterFailure);
  rejectA = false;
  // The rejection is remembered across restarts: a new password clears it.
  expect((await post('/api/portal/aimharder/password',{password:'synthetic-upstream-password'},a)).status).toBe(200);
});

test('restart restores the encrypted connection but rejects a different upstream identity, a wrong key and copied ciphertext without upstream access', async () => {
  const a = portalCookies.get('participant@example.invalid')!;
  const b = portalCookies.get('other@example.invalid')!;
  await worker.dispose();
  await start();
  expect((await context(a)).structuredContent).toMatchObject({selectedGym:{name:'A gym'}});
  expect((await context(b)).structuredContent).toMatchObject({selectedGym:{name:'B gym',timeZoneStatus:'user-confirmed'}});
  await worker.dispose();
  profiles.get('upstream-a@example.invalid')!.id = 99;
  await start();
  expect(JSON.stringify(await context(a))).toContain('IDENTITY_MISMATCH');
  expect((await context(b)).isError).not.toBe(true);
  profiles.get('upstream-a@example.invalid')!.id = 42;
  await worker.dispose();
  await start({first:Buffer.alloc(32,22).toString('base64')});
  const before = logins.length + identities.length;
  expect((await context(a)).isError).toBe(true);
  expect(logins.length + identities.length).toBe(before);
  await worker.dispose();
  await start();
  // Isolated operator corruption/security exercise, distinct from public assertions.
  const db = await worker.getD1Database('AUTH_DB');
  const source = await db.prepare('SELECT revision,envelope FROM portal_aimharder_connection WHERE userId=?').bind('portal-fixture').first<{revision:string;envelope:string}>();
  const original = await db.prepare('SELECT revision,envelope FROM portal_aimharder_connection WHERE userId=?').bind('other-participant').first<{revision:string;envelope:string}>();
  await db.prepare('UPDATE portal_aimharder_connection SET revision=?,envelope=? WHERE userId=?').bind(source!.revision,source!.envelope,'other-participant').run();
  const beforeCopy = logins.length + identities.length;
  expect((await context(b)).isError).toBe(true);
  expect(logins.length + identities.length).toBe(beforeCopy);
  await db.prepare('UPDATE portal_aimharder_connection SET revision=?,envelope=? WHERE userId=?').bind(original!.revision,original!.envelope,'other-participant').run();
  expect((await context(b)).isError).not.toBe(true);
});

test('the trusted rotation command rewraps encrypted rows with compare-and-swap, then the escrowed active key recovers both accounts after restart', async () => {
  const db = await worker.getD1Database('AUTH_DB');
  // Separate operator security inspection; no plaintext dump is written.
  const rows = (await db.prepare('SELECT userId,revision,envelope FROM portal_aimharder_connection').all()).results;
  for (const canary of ['upstream-a@example.invalid','upstream-b@example.invalid','synthetic-upstream-password',syntheticKey]) expect(JSON.stringify(rows)).not.toContain(canary);
  const nextKey = Buffer.alloc(32,33).toString('base64');
  const command = spawn(process.execPath,['scripts/prepare-vault-rotation.ts'],{cwd:process.cwd(),env:{...process.env,VAULT_KEYS:JSON.stringify({first:syntheticKey,second:nextKey}),VAULT_ACTIVE_KEY_ID:'second'}});
  let output = ''; let errors = '';
  command.stdout.on('data', chunk=>{output+=String(chunk)});
  command.stderr.on('data', chunk=>{errors+=String(chunk)});
  command.stdin.end(JSON.stringify(rows));
  expect(await new Promise(resolve=>command.on('exit',resolve)),errors).toBe(0);
  for (const canary of ['upstream-a@example.invalid','synthetic-upstream-password',syntheticKey,nextKey]) expect(output+errors).not.toContain(canary);
  const prepared = JSON.parse(output) as {sql:string;rows:number;activeKeyId:string};
  expect(prepared).toMatchObject({rows:2,activeKeyId:'second'});
  await db.exec(prepared.sql);
  await worker.dispose();
  await start({first:syntheticKey,second:nextKey},'second');
  const currentDb = await worker.getD1Database('AUTH_DB');
  expect((await post('/api/portal/aimharder/settings',{defaultGym:'shared-gym',gymTimeZones:{'shared-gym':'UTC'}},portalCookies.get('participant@example.invalid')!)).status).toBe(200);
  // A stale maintenance artifact cannot overwrite a later envelope/configuration.
  await currentDb.exec(prepared.sql);
  await worker.dispose();
  await start({second:nextKey},'second');
  expect((await context(portalCookies.get('participant@example.invalid')!)).structuredContent).toMatchObject({selectedGym:{name:'A gym',timeZone:'UTC',timeZoneStatus:'user-confirmed'}});
  expect((await context(portalCookies.get('other@example.invalid')!)).structuredContent).toMatchObject({selectedGym:{name:'B gym'}});
  await worker.dispose();
  await start({},'second');
  const before = logins.length + identities.length;
  expect((await context(portalCookies.get('participant@example.invalid')!)).isError).toBe(true);
  expect(logins.length + identities.length).toBe(before);
});

test('independent confirmation switches save checked and unchecked states, persist and stay isolated per account', async () => {
 await worker.dispose();await start({second:Buffer.alloc(32,33).toString('base64')},'second');
 const cookie=portalCookies.get('participant@example.invalid')!;
 const other=portalCookies.get('other@example.invalid')!;
 expect((await context(cookie)).structuredContent).toMatchObject({writeConfirmationPolicy:{bookingCreation:true,activityPublication:true}});
 const fields={defaultGym:'shared-gym','zone:shared-gym':'Europe/Madrid',bookingConfirmationPresent:'1',publicationConfirmationPresent:'1'};
 for(const [bookingCreation,activityPublication] of [[false,true],[true,false],[false,false],[true,true]]) {
  const body=new URLSearchParams({...fields,...(bookingCreation?{requireBookingConfirmation:'true'}:{}),...(activityPublication?{requirePublicationConfirmation:'true'}:{})}).toString();
  expect((await worker.dispatchFetch(origin+'/portal/aimharder/settings',{method:'POST',headers:{origin,cookie,'content-type':'application/x-www-form-urlencoded'},body,redirect:'manual'})).status).toBe(200);
  expect((await context(cookie)).structuredContent).toMatchObject({writeConfirmationPolicy:{bookingCreation,activityPublication}});
 }
 const settings={defaultGym:'shared-gym',gymTimeZones:{'shared-gym':'Europe/Madrid'}};
 expect((await post('/api/portal/aimharder/settings',{...settings,requireBookingConfirmation:false},cookie)).status).toBe(200);
 expect((await post('/api/portal/aimharder/settings',settings,cookie)).status).toBe(200);
 const invalid=await worker.dispatchFetch(origin+'/portal/aimharder/settings',{method:'POST',headers:{origin,cookie,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({...fields,requireBookingConfirmation:'invalid'}).toString(),redirect:'manual'});
 expect(invalid.status).toBe(400);
 const html=await(await worker.dispatchFetch(origin+'/aimharder',{headers:{cookie}})).text();
 expect(html).toContain('Ask for confirmation when making a reservation');
 expect(html).toContain('Ask for confirmation when posting a new workout');
 expect(html).toContain('role="switch" name="requireBookingConfirmation" value="true">');
 expect(html).toContain('role="switch" name="requirePublicationConfirmation" value="true" checked>');
 expect((await post('/api/portal/aimharder/settings',{...settings,requirePublicationConfirmation:'false'},cookie)).status).toBe(400);
 await worker.dispose();await start({second:Buffer.alloc(32,33).toString('base64')},'second');
 expect((await context(cookie)).structuredContent).toMatchObject({writeConfirmationPolicy:{bookingCreation:false,activityPublication:true}});
 expect((await context(other)).structuredContent).toMatchObject({writeConfirmationPolicy:{bookingCreation:true,activityPublication:true}});
 expect((await post('/api/portal/aimharder/settings',{...settings,requireBookingConfirmation:true},cookie)).status).toBe(200);
});

test('stored zones survive portal and API saves, restarts and password updates until the API clears them, and replacement starts without them', async () => {
  const cookie = portalCookies.get('participant@example.invalid')!;
  const form = (fields: Record<string,string>) => worker.dispatchFetch(origin+'/portal/aimharder/settings',{method:'POST',headers:{origin,cookie,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams(fields).toString(),redirect:'manual'});
  const newYork = {id:'shared-gym',timeZone:'America/New_York',timeZoneStatus:'user-confirmed'};
  const madrid = {id:'shared-gym',timeZone:'Europe/Madrid',timeZoneStatus:'assumed'};
  expect((await post('/api/portal/aimharder/settings',{defaultGym:'shared-gym',gymTimeZones:{'shared-gym':'America/New_York'}},cookie)).status).toBe(200);
  expect((await post('/api/portal/aimharder/settings',{defaultGym:'shared-gym',requireBookingConfirmation:false},cookie)).status).toBe(200);
  expect((await context(cookie)).structuredContent).toMatchObject({selectedGym:newYork,writeConfirmationPolicy:{bookingCreation:false}});
  // A page rendered before zones left the portal may still post a zone field; it changes nothing.
  expect((await form({defaultGym:'shared-gym','zone:shared-gym':'Europe/London',bookingConfirmationPresent:'1',publicationConfirmationPresent:'1',requireBookingConfirmation:'true',requirePublicationConfirmation:'true'})).status).toBe(200);
  await worker.dispose(); await start({second:Buffer.alloc(32,33).toString('base64')},'second');
  expect((await context(cookie)).structuredContent).toMatchObject({selectedGym:newYork,writeConfirmationPolicy:{bookingCreation:true}});
  const html = await (await worker.dispatchFetch(origin+'/aimharder',{headers:{cookie}})).text();
  expect(html).toContain('action="/portal/aimharder/settings"');
  expect(html).not.toMatch(/zone|America\/New_York|Europe\/Madrid|assumed|user-confirmed/i);
  expect((await post('/api/portal/aimharder/password',{password:'synthetic-upstream-password'},cookie)).status).toBe(200);
  expect((await context(cookie)).structuredContent).toMatchObject({selectedGym:newYork});
  expect((await post('/api/portal/aimharder/settings',{defaultGym:'shared-gym',gymTimeZones:{}},cookie)).status).toBe(200);
  expect((await context(cookie)).structuredContent).toMatchObject({selectedGym:madrid});
  expect((await post('/api/portal/aimharder/settings',{defaultGym:'shared-gym',gymTimeZones:{'shared-gym':'America/New_York'}},cookie)).status).toBe(200);
  expect((await post('/api/portal/aimharder/replace',{username:'upstream-a@example.invalid',password:'synthetic-upstream-password'},cookie)).status).toBe(200);
  expect((await context(cookie)).structuredContent).toMatchObject({selectedGym:madrid});
});

test('membership changes leave verified choices available so the owner can repair a lost default through the browser without replacing credentials', async () => {
  const cookie = portalCookies.get('participant@example.invalid')!;
  const formerMembership = profiles.get('upstream-a@example.invalid')!.gyms;
  expect((await post('/api/portal/aimharder/settings',{defaultGym:'shared-gym',gymTimeZones:{'shared-gym':'America/New_York'}},cookie)).status).toBe(200);
  profiles.get('upstream-a@example.invalid')!.gyms = [
    {role:'client',gym:'New membership',centre_url:'new-gym.aimharder.es',boid:200},
    {role:'client',gym:'Third membership',centre_url:'third-gym.aimharder.es',boid:201},
  ];
  await worker.dispose();
  await start({second:Buffer.alloc(32,33).toString('base64')},'second');
  expect(JSON.stringify(await context(cookie))).toContain('GYM_NOT_ACCESSIBLE');
  const status = await worker.dispatchFetch(origin+'/api/portal/aimharder',{headers:{cookie}});
  expect(status.status).toBe(200);
  expect(await status.json()).toMatchObject({status:'selection-required',gyms:[{id:'new-gym',name:'New membership'},{id:'third-gym',name:'Third membership'}]});
  const page = await worker.dispatchFetch(origin+'/aimharder',{headers:{cookie}});
  const html = await page.text();
  expect(html).toContain('action="/portal/aimharder/settings"');
  expect(html).toContain('value="new-gym"');
  expect(html).toContain('value="third-gym"');
  expect(html).toContain('Choose a gym');
  expect(html).not.toContain('value="synthetic-upstream-password"');
  expect(html).not.toContain('value="upstream-a@example.invalid"');
  expect((await post('/api/portal/aimharder/settings',{defaultGym:'shared-gym',gymTimeZones:{}},cookie)).status).toBe(400);
  const missing = await worker.dispatchFetch(origin+'/portal/aimharder/settings',{method:'POST',headers:{origin,cookie,'content-type':'application/x-www-form-urlencoded'},body:'defaultGym=',redirect:'manual'});
  expect(missing.status).toBe(422);
  const retry = await missing.text();
  expect(retry).toContain('action="/portal/aimharder/settings"');
  expect(retry).not.toContain('value="synthetic-upstream-password"');
  // Language and Theme on this answer lead back to the connection page, where the gym is chosen again.
  expect(retry).toContain('href="/lang/es?next=%2Faimharder"');
  expect(retry).toContain('<input type="hidden" name="next" value="/aimharder">');
  const spanish = await (await worker.dispatchFetch(origin+'/aimharder',{headers:{cookie:`${cookie}; portal_lang=es`}})).text();
  expect(spanish).toContain('action="/portal/aimharder/settings"');
  expect(spanish).toContain('Elige un gimnasio');
  expect(spanish).toContain('Vuelve a elegir tu gimnasio predeterminado');
  expect(JSON.stringify(await context(cookie))).toContain('GYM_NOT_ACCESSIBLE');
  const repair = await worker.dispatchFetch(origin+'/portal/aimharder/settings',{method:'POST',headers:{origin,cookie,'content-type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({defaultGym:'third-gym','zone:third-gym':'Europe/London','zone:new-gym':''}).toString(),redirect:'manual'});
  expect(repair.status).toBe(200);
  expect(await repair.text()).toContain('Settings saved');
  // The stored zone of the lost gym does not block the repair, and the portal ignores zone fields.
  expect((await context(cookie)).structuredContent).toMatchObject({selectedGym:{id:'third-gym',name:'Third membership',timeZone:'Europe/Madrid',timeZoneStatus:'assumed'}});
  // When the lost membership returns, its stored zone is still there.
  profiles.get('upstream-a@example.invalid')!.gyms = [{role:'client',gym:'Third membership',centre_url:'third-gym.aimharder.es',boid:201},...formerMembership];
  expect((await context(cookie,'shared-gym')).structuredContent).toMatchObject({selectedGym:{id:'shared-gym',name:'A gym',timeZone:'America/New_York',timeZoneStatus:'user-confirmed'}});
  expect((await context(portalCookies.get('other@example.invalid')!)).structuredContent).toMatchObject({selectedGym:{id:'shared-gym',name:'B gym'}});
  expect((await post('/api/portal/aimharder',{username:'upstream-b@example.invalid',password:'private-replacement-canary'},cookie)).status).toBe(409);
});
