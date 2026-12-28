// Trusted offline operator command: reads exported rows, prints the links to
// apply (docs/hosted-test-environment.md). It contacts nothing, applies nothing
// and never prints an email, an account ID or a password: people appear as
// counts, or by their row in the export and the revision of their connection,
// which is also how the SQL finds them. The SQL replaces every link.
import { decryptConnection } from '../src/vault.ts';
import { emailDigest, identityDigest, usableIdentityKey } from '../src/identity-digest.ts';
type Row = { role: string; status: string; userId: string | null; revision: string | null; envelope: string | null };
try {
  let input = '';
  for await (const chunk of process.stdin) {
    input += String(chunk);
    if (Buffer.byteLength(input) > 5_242_880) throw new Error('Input too large');
  }
  const rows = JSON.parse(input) as Row[];
  if (!Array.isArray(rows) || !rows.length || rows.length > 100) throw new Error('Invalid rows');
  const identityKey = usableIdentityKey(process.env.IDENTITY_KEY);
  if (!identityKey) throw new Error('Missing key');
  const env = { VAULT_KEYS: process.env.VAULT_KEYS ?? '', VAULT_ACTIVE_KEY_ID: process.env.VAULT_ACTIVE_KEY_ID ?? '' };
  const connected: { row: number; admin: boolean; revision: string; identity: string; email: string }[] = [];
  for (const [index, { role, status, userId, revision, envelope }] of rows.entries()) {
    if (!['admin', 'user'].includes(role) || !['active', 'suspended'].includes(status)) throw new Error('Invalid row');
    if (userId === null && revision === null && envelope === null) continue;
    if (typeof userId !== 'string' || typeof envelope !== 'string' || !/^[0-9a-f-]{36}$/.test(revision ?? '')) throw new Error('Invalid row');
    const { identity, configuration } = await decryptConnection(env, { userId, revision: revision!, envelope });
    connected.push({ row: index + 1, admin: role === 'admin' && status === 'active', revision: revision!, identity: await identityDigest(identityKey, identity), email: await emailDigest(identityKey, configuration.username) });
  }
  // One AimHarder account, or one AimHarder email, saved by several people: the operator decides, so none of them is linked.
  const groups = connected.map(person => connected.filter(other => other.identity === person.identity || other.email === person.email).map(({ row, revision }) => ({ row, revision })));
  // Everybody in a group reports the same one: keep the first.
  const rowsOf = (group: { row: number }[]) => group.map(({ row }) => row).join();
  const repeated = groups.filter((group, index) => group.length > 1 && groups.findIndex(other => rowsOf(other) === rowsOf(group)) === index);
  const links = connected.filter(person => !repeated.flat().some(({ row }) => row === person.row));
  const sql = links.map(({ revision, identity, email }) => `INSERT INTO portal_aimharder_identity (userId,identityDigest,emailDigest) SELECT userId,'${identity}','${email}' FROM portal_aimharder_connection WHERE revision='${revision}';`);
  process.stdout.write(JSON.stringify({ participants: rows.length, links: links.length, activeAdministrators: links.filter(person => person.admin).length, withoutConnection: rows.length - connected.length, repeated, sql: ['DELETE FROM portal_aimharder_identity;', ...sql].join('\n') }));
} catch {
  process.stderr.write('Identity link preparation failed. No link was prepared.\n');
  process.exitCode = 1;
}
