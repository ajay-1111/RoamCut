// RoamCut. Author: Ajay Reddy Gopu
// Runs RoamCut's real migrations and access rules on this computer, with sample
// people, so the apps can be tried without a Supabase account: `npm run demo`.
// For local use only: tokens are not signed, and everything is lost when it stops.
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import http from 'node:http';

const PORT = Number(process.env.DEMO_PORT ?? 54321);
const PASSWORD = 'roamcut-demo';
const root = new URL('../', import.meta.url);
const db = await PGlite.create({ extensions: { btree_gist, pgcrypto } });
await db.exec(readFileSync(new URL('tests/supabase-stub.sql', root), 'utf8'));
const migrations = new URL('supabase/migrations/', root);
for (const f of readdirSync(migrations).filter((f) => f.endsWith('.sql')).sort()) {
  await db.exec(readFileSync(new URL(f, migrations), 'utf8'));
}
await db.exec(readFileSync(new URL('scripts/demo.sql', root), 'utf8'));

const passwords = new Map();
const stored = new Map();
const name = (text) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(text)) throw Object.assign(new Error(`bad name ${text}`), { code: '42703' });
  return `"${text}"`;
};

/** Writes any JSON value as a literal that Postgres converts to the right type. */
function literal(value) {
  if (value === null || value === undefined) return 'null';
  if (Array.isArray(value)) {
    return `'{${value.map((v) => JSON.stringify(String(v)).replaceAll("'", "''")).join(',')}}'`;
  }
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  return `'${text.replaceAll("'", "''")}'`;
}

/** Turns "eq.5", "in.(a,b)" or "not.is.null" into SQL. */
function condition(column, text) {
  if (text.startsWith('not.')) return `not (${condition(column, text.slice(4))})`;
  const [, op, value] = /^([a-z]+)\.([\s\S]*)$/.exec(text);
  if (op === 'in') {
    const list = value.slice(1, -1).split(',').filter(Boolean).map((v) => literal(v.replace(/^"|"$/g, '')));
    return list.length ? `${name(column)} in (${list})` : 'false';
  }
  if (op === 'is') return `${name(column)} is ${{ null: 'null', true: 'true', false: 'false' }[value]}`;
  const sign = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', ilike: 'ilike' }[op];
  return `${name(column)} ${sign} ${literal(value)}`;
}

/** Runs work with one person's rights, or the server's. */
function as(who, work) {
  return db.transaction(async (tx) => {
    const claims = who.sub ? JSON.stringify({ sub: who.sub, aal: 'aal1' }) : '';
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [claims]);
    await tx.exec(`set local role ${who.role}`);
    return work(async (sql) => (await tx.query(sql)).rows);
  });
}

/** Answers one table request the way Supabase does. */
async function table(who, method, target, params, body, prefer) {
  const from = `public.${name(target)}`;
  const reserved = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);
  const where = [...params].filter(([k]) => !reserved.has(k)).map(([k, v]) => condition(k, v));
  const filter = where.length ? ` where ${where.join(' and ')}` : '';
  const chosen = (params.get('select') ?? '*').split(',').map((c) => (c === '*' ? '*' : name(c.trim()))).join(', ');
  if (method === 'GET' || method === 'HEAD') {
    const order = params.get('order')?.split(',').map((o) => {
      const [column, ...how] = o.split('.');
      return `${name(column)} ${how.includes('desc') ? 'desc' : 'asc'} nulls last`;
    });
    const sql = `select ${chosen} from ${from}${filter}${order ? ` order by ${order}` : ''}`
      + ` limit ${Number(params.get('limit') ?? 1000)} offset ${Number(params.get('offset') ?? 0)}`;
    return as(who, async (q) => ({
      count: prefer.includes('count=exact') ? Number((await q(`select count(*) n from ${from}${filter}`))[0].n) : null,
      rows: method === 'HEAD' ? [] : (await q(`select coalesce(json_agg(t), '[]') j from (${sql}) t`))[0].j,
    }));
  }
  let sql;
  if (method === 'DELETE') sql = `delete from ${from}${filter}`;
  else {
    const list = Array.isArray(body) ? body : [body];
    const columns = [...new Set(list.flatMap(Object.keys))].map(name).join(', ');
    const source = `select ${columns} from json_populate_recordset(null::${from}, ${literal(JSON.stringify(list))}::json)`;
    if (method === 'PATCH') sql = `update ${from} set (${columns}) = (${source})${filter}`;
    else {
      const key = params.get('on_conflict');
      const updates = Object.keys(list[0]).map((c) => `${name(c)} = excluded.${name(c)}`);
      sql = `insert into ${from} (${columns}) ${source}${key ? ` on conflict (${name(key)}) do update set ${updates}` : ''}`;
    }
  }
  if (!prefer.includes('return=representation')) {
    await as(who, (q) => q(sql));
    return { rows: null };
  }
  const wrapped = `with t as (${sql} returning ${chosen}) select coalesce(json_agg(t), '[]') j from t`;
  return { rows: (await as(who, (q) => q(wrapped)))[0].j };
}

/** Runs a database function. */
async function call(who, target, args) {
  const [shape] = (await db.query(
    `select proretset as many, prorettype::regtype::text as type from pg_proc
     where proname = $1 and pronamespace = 'public'::regnamespace`, [target])).rows;
  if (!shape) return { status: 404, body: { code: 'PGRST202', message: `No function ${target}` } };
  const list = Object.entries(args).map(([k, v]) => `${name(k)} => ${literal(v)}`).join(', ');
  const from = `public.${name(target)}(${list})`;
  if (shape.many) {
    const [{ j }] = await as(who, (q) => q(`select coalesce(json_agg(t), '[]') j from ${from} t`));
    return { status: 200, body: j };
  }
  const [{ j }] = await as(who, (q) => q(`select to_json(${from}) j`));
  return shape.type === 'void' ? { status: 204 } : { status: 200, body: j };
}

/** Makes a session. The token only names the person, which is why this is not for real use. */
function session(user) {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const expires = Math.floor(Date.now() / 1000) + 86_400;
  const token = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: user.id, exp: expires, aal: 'aal1', session_id: randomUUID() })}.c2ln`;
  return { access_token: token, token_type: 'bearer', expires_in: 86_400, expires_at: expires, refresh_token: user.id, user: shown(user) };
}
const shown = (user) => ({ id: user.id, email: user.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, factors: [], created_at: '2026-01-01T00:00:00Z' });
const byEmail = async (email) => (await db.query('select id, email from auth.users where email = $1', [email.toLowerCase()])).rows[0];
const byId = async (id) => (await db.query('select id, email from auth.users where id = $1', [id])).rows[0];
const refuse = (status, code, msg) => ({ status, body: { code, error_code: code, msg } });

/** Sign-up, sign-in and account deletion. */
async function auth(path, method, params, body, who) {
  if (path === 'signup') {
    if (await byEmail(body.email)) return refuse(422, 'user_already_exists', 'User already registered');
    if ((body.password ?? '').length < 6) return refuse(422, 'weak_password', 'Password should be at least 6 characters');
    passwords.set(body.email.toLowerCase(), body.password);
    const [user] = (await db.query('insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id, email', [body.email.toLowerCase(), body.data ?? {}])).rows;
    return { status: 200, body: session(user) };
  }
  if (path === 'token') {
    const user = params.get('grant_type') === 'refresh_token' ? await byId(body.refresh_token) : await byEmail(body.email);
    const right = params.get('grant_type') === 'refresh_token' || body.password === (passwords.get(body.email?.toLowerCase()) ?? PASSWORD);
    return user && right ? { status: 200, body: session(user) } : refuse(400, 'invalid_credentials', 'Invalid login credentials');
  }
  if (path === 'otp') return { status: 200, body: {} };
  if (path === 'verify') {
    const user = await byEmail(body.email);
    return user && body.token === '123456' ? { status: 200, body: session(user) } : refuse(403, 'otp_expired', 'Token has expired or is invalid');
  }
  if (path === 'user') {
    const user = who.sub && (await byId(who.sub));
    return user ? { status: 200, body: shown(user) } : refuse(401, 'no_authorization', 'Sign in');
  }
  if (path === 'logout') return { status: 204 };
  if (path.startsWith('admin/users/') && method === 'DELETE' && who.role === 'service_role') {
    await db.query('delete from auth.users where id = $1', [path.split('/')[2]]);
    return { status: 200, body: {} };
  }
  return refuse(404, 'not_found', 'Not part of the demo');
}

/** A private file store that forgets everything when it stops. */
function storage(path, method, data) {
  const [, action, rest] = /^(object\/upload\/sign|object\/sign|object|bucket)\/(.+)$/.exec(path) ?? [];
  if (action === 'bucket') return { status: 200, body: { name: rest } };
  if (action === 'object/upload/sign' && method === 'POST') return { status: 200, body: { url: `/object/upload/sign/${rest}?token=demo` } };
  if (action === 'object/sign' && method === 'POST') return { status: 200, body: { signedURL: `/object/sign/${rest}?token=demo` } };
  if (method === 'PUT' || method === 'POST') { stored.set(rest, data); return { status: 200, body: { Key: rest } }; }
  if (method === 'DELETE') return stored.delete(rest) ? { status: 200, body: {} } : { status: 404, body: {} };
  return stored.has(rest) ? { status: 200, file: stored.get(rest), key: rest } : { status: 404, body: {} };
}

http.createServer(async (request, response) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
  if (request.method === 'OPTIONS') return response.writeHead(204, cors).end();
  const parts = [];
  for await (const chunk of request) parts.push(chunk);
  const raw = Buffer.concat(parts);
  const url = new URL(request.url, 'http://demo');
  const token = (request.headers.authorization ?? '').replace('Bearer ', '');
  let who = { role: token === 'demo-service' ? 'service_role' : 'anon' };
  try { who = { role: 'authenticated', sub: JSON.parse(Buffer.from(token.split('.')[1], 'base64url')).sub }; } catch { /* signed out */ }
  let answer;
  const headers = {};
  try {
    const json = () => (raw.length ? JSON.parse(raw) : {});
    if (url.pathname.startsWith('/auth/v1/')) answer = await auth(url.pathname.slice(9), request.method, url.searchParams, json(), who);
    else if (url.pathname.startsWith('/storage/v1/')) answer = storage(decodeURIComponent(url.pathname.slice(12)), request.method, raw);
    else if (url.pathname.startsWith('/rest/v1/rpc/')) answer = await call(who, url.pathname.slice(13), json());
    else if (url.pathname.startsWith('/rest/v1/')) {
      const { rows, count } = await table(who, request.method, url.pathname.slice(9), url.searchParams, raw.length ? json() : null, request.headers.prefer ?? '');
      if (count !== undefined && count !== null) headers['content-range'] = `*/${count}`;
      answer = { status: request.method === 'POST' ? 201 : rows ? 200 : 204, body: rows };
    } else answer = { status: 404, body: {} };
    if (request.headers.accept?.includes('pgrst.object') && Array.isArray(answer.body)) {
      answer = answer.body.length === 1 ? { status: answer.status, body: answer.body[0] }
        : { status: 406, body: { code: 'PGRST116', message: 'Expected one row', details: `Results contain ${answer.body.length} rows` } };
    }
  } catch (error) {
    if (process.env.DEMO_LOG) console.error(request.method, request.url, error.message);
    answer = { status: error.code === '42501' ? 403 : 400, body: { code: error.code ?? 'XX000', message: error.message, details: null, hint: null } };
  }
  if (answer.file) return response.writeHead(200, { ...cors, 'content-type': { mp4: 'video/mp4', jpg: 'image/jpeg', pdf: 'application/pdf' }[answer.key.split('.').pop()] ?? 'application/octet-stream', 'content-length': answer.file.length }).end(answer.file);
  response.writeHead(answer.status, { ...cors, ...headers, 'content-type': 'application/json' });
  response.end(request.method === 'HEAD' || answer.body === undefined ? undefined : JSON.stringify(answer.body));
}).listen(PORT, '127.0.0.1', () => console.log(`RoamCut demo database on http://127.0.0.1:${PORT}. Every account's password is ${PASSWORD}.`));
