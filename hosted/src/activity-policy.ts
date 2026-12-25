import { z } from 'zod';
import { AimHarderError } from '../../src/errors.js';
import type { HostedEnvironment } from './auth.js';
import { createAuth } from './auth.js';
import { participant } from './admission.js';
import { administration } from './messages/administration.js';
import { labelOf, type Locale } from './ui/i18n.js';
import { escape, hiddenFields } from './ui/html.js';
import { button, message, select } from './ui/components.js';
import { page, somethingWentWrong } from './ui/shell.js';
import { preferencesOf } from './ui/preferences.js';
import { administratorRequired } from './invitations.js';
export type ActivityFeature = 'publication' | 'deletion';
export async function activityAllowed(env: HostedEnvironment, subject: string, feature: ActivityFeature): Promise<boolean> {
  const row = await env.AUTH_DB.prepare(`SELECT f.publication,f.deletion FROM portal_activity_policy f JOIN portal_participant p ON p.role=f.role JOIN user u ON u.id=p.userId WHERE p.userId=? AND p.status='active' AND u.emailVerified=1`).bind(subject).first<{publication:number;deletion:number}>();
  return row?.[feature] === 1;
}
/** The role policy of this service refused the feature. It keeps the `ACCESS_RESTRICTED` code but is not an AimHarder answer. */
export class ActivityNotAllowed extends AimHarderError {
  constructor(readonly feature: ActivityFeature) { super('ACCESS_RESTRICTED'); }
}
export async function requireActivityPermission(env: HostedEnvironment, subject: string, feature: ActivityFeature) {
  if (!await activityAllowed(env, subject, feature)) throw new ActivityNotAllowed(feature);
}
export function renderActivityControl(role: 'admin'|'user', feature: ActivityFeature, enabled: number, locale: Locale) {
  const t = administration(locale);
  return `<form class="form" method="post" action="/portal/activity-access">${hiddenFields({ role, feature })}${select({ label: t.activityControl(labelOf(t.roles, role), feature), name: 'enabled', options: [{ value: '1', label: t.enabled, selected: Boolean(enabled) }, { value: '0', label: t.disabled, selected: !enabled }] })}${button({ label: t.saveAccess(feature), tone: 'secondary' })}</form>`;
}
export async function handleActivityPolicy(request: Request, env: HostedEnvironment, auth: ReturnType<typeof createAuth>): Promise<Response|null> {
  const path=new URL(request.url).pathname;
  if (!(path==='/admin/activity-access'&&request.method==='GET') && !(path==='/portal/activity-access'&&request.method==='POST')) return null;
  const session=await auth.api.getSession({headers:request.headers});
  const actor=session&&await participant(env,session.user.id);
  if(actor?.role!=='admin')return administratorRequired(request,session?403:401,'/admin/activity-access');
  const locale=preferencesOf(request).locale;
  const t=administration(locale);
  if(request.method==='POST'){
    if(request.headers.get('origin')!==new URL(env.BASE_URL).origin)return somethingWentWrong(request,'settings',403);
    const form=await request.formData();
    const parsed=z.object({role:z.enum(['admin','user']),feature:z.enum(['publication','deletion']),enabled:z.enum(['0','1'])}).strict().safeParse(Object.fromEntries(form));
    if(!parsed.success||[...form.keys()].length!==3)return page(request,{title:t.invalidPolicy,status:400,layout:'settings',returnTo:'/admin/activity-access',body:message({tone:'error',body:t.chooseRoleAndFeature})});
    const {role,feature,enabled}=parsed.data;
    // The feature is validated above; no participant-specific policy exists.
    await env.AUTH_DB.prepare(`UPDATE portal_activity_policy SET ${feature}=? WHERE role=?`).bind(Number(enabled),role).run();
    return new Response(null,{status:303,headers:{location:'/admin/activity-access'}});
  }
  const rows=(await env.AUTH_DB.prepare('SELECT role,publication,deletion FROM portal_activity_policy ORDER BY role').all<{role:'admin'|'user';publication:number;deletion:number}>()).results;
  return page(request,{title:t.activityAccess,layout:'settings',body:`<p>${escape(t.activityIntro)}</p>`+rows.map(row=>renderActivityControl(row.role,'publication',row.publication,locale)+renderActivityControl(row.role,'deletion',row.deletion,locale)).join('')});
}
