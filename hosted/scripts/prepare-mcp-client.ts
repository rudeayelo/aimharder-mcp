import { randomUUID } from 'node:crypto';
import { mkdir, realpath, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { aiAppClients, clientScopes } from '../src/ai-app-clients.ts';
import { brand } from '../src/brand.ts';

// Operator-owned, offline registration of the one client an AI app shares in an
// environment (#185): its fixed client ID and callback are the ones the guides show.
// No metadata URL is fetched and nothing is applied.
const kind = process.env.MCP_CLIENT_KIND;
if (kind !== 'chatgpt' && kind !== 'hermes') throw new Error('MCP_CLIENT_KIND must be chatgpt or hermes.');
if (process.env.MCP_REDIRECT_URI !== undefined) throw new Error('MCP_REDIRECT_URI is not read: each kind registers the callback its guide uses. Unset it.');
const base = new URL(process.env.BASE_URL ?? '');
if (base.protocol !== 'https:' || base.username || base.password || base.pathname !== '/' || base.search || base.hash)
  throw new Error('BASE_URL must be an HTTPS origin.');
const output = process.env.MCP_CLIENT_OUTPUT_DIR;
if (!output || !isAbsolute(output)) throw new Error('Set an absolute MCP_CLIENT_OUTPUT_DIR outside the checkout.');
const directory = resolve(await realpath(dirname(resolve(output))), basename(resolve(output)));
const checkout = await realpath(fileURLToPath(new URL('../..', import.meta.url)));
const location = relative(checkout, directory);
if (!location.startsWith(`..${sep}`) && location !== '..' && !isAbsolute(location)) throw new Error('Output must be outside the checkout.');
await mkdir(directory, { mode: 0o700 });
const { clientId, name, callback, applicationType } = aiAppClients[kind];
const resource = `${base.origin}/mcp`;
const scopes = [...clientScopes];
const q = (value: string) => `'${value.replaceAll("'", "''")}'`;
// The client and its resource association have fixed keys, so applying this a
// second time fails on both and changes nothing (the resource is kept as it is).
const sql = [
  `INSERT INTO oauthClient (id,clientId,name,redirectUris,tokenEndpointAuthMethod,applicationType,grantTypes,responseTypes,requirePKCE,scopes,skipConsent,subjectType) VALUES (${q(clientId)},${q(clientId)},${q(name)},${q(JSON.stringify([callback]))},'none',${q(applicationType)},'["authorization_code","refresh_token"]','["code"]',1,${q(JSON.stringify(scopes))},0,'public');`,
  `INSERT OR IGNORE INTO oauthResource (id,identifier,name,allowedScopes) VALUES (${q(randomUUID())},${q(resource)},${q(brand.name)}, '["mcp:access"]');`,
  `INSERT INTO oauthClientResource (id,clientId,resourceId) VALUES (${q(`${clientId}-mcp`)},${q(clientId)},${q(resource)});`,
].join('\n') + '\n';
await writeFile(resolve(directory, 'mcp-client.sql'), sql, { flag: 'wx', mode: 0o600 });
await writeFile(resolve(directory, 'client-settings.json'), JSON.stringify({ clientId, name, redirectUri: callback,
  serverUrl: resource, tokenEndpointAuthMethod: 'none', scopes }, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
console.info('MCP client registration prepared privately. Review and apply it once to the intended database. Nothing was applied or contacted.');
