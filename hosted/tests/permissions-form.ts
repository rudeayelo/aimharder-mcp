// The Permissions form as a browser sends it: all four switches, the checked
// ones as `on`. Tests that change one role and feature read the other three
// from the page first, like an administrator who flips one switch and saves.
type Dispatch = (url: string, init: { method?: string; headers: Record<string, string>; body?: string; redirect?: 'manual' }) => Promise<{ status: number; text(): Promise<string> }>;
const names = ['user-publication', 'user-deletion', 'admin-publication', 'admin-deletion'] as const;

export async function savePermission(dispatch: Dispatch, origin: string, cookie: string, role: 'admin' | 'user', feature: 'publication' | 'deletion', enabled: boolean) {
  const page = await (await dispatch(`${origin}/admin/permissions`, { headers: { cookie } })).text();
  const fields = new URLSearchParams({ switches: names.join(' ') });
  for (const name of names)
    if (name === `${role}-${feature}` ? enabled : page.includes(`name="${name}" value="on" checked>`)) fields.append(name, 'on');
  return dispatch(`${origin}/portal/permissions`, { method: 'POST', redirect: 'manual', body: fields.toString(),
    headers: { origin, cookie, 'content-type': 'application/x-www-form-urlencoded' } });
}
