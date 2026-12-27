// RoamCut. Author: Ajay Reddy Gopu
// Builds src/types.ts from the migrations, using an in-process Postgres.
// The output has the same shape as `supabase gen types typescript`.
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const migrations = new URL('supabase/migrations/', root);
const db = await PGlite.create({ extensions: { btree_gist, pgcrypto } });
await db.exec(readFileSync(new URL('tests/supabase-stub.sql', root), 'utf8'));
for (const f of readdirSync(migrations).filter((f) => f.endsWith('.sql')).sort()) {
  await db.exec(readFileSync(new URL(f, migrations), 'utf8'));
}
const rows = async (sql) => (await db.query(sql)).rows;

const enums = await rows(`
  select t.typname as name, json_agg(e.enumlabel order by e.enumsortorder) as labels
  from pg_type t join pg_enum e on e.enumtypid = t.oid
  where t.typnamespace = 'public'::regnamespace group by 1 order by 1`);
const enumNames = new Set(enums.map((e) => e.name));

const NUMBERS = new Set(['int2', 'int4', 'int8', 'float4', 'float8', 'numeric']);
function ts(type) {
  if (type.startsWith('_')) return `${wrap(ts(type.slice(1)))}[]`;
  if (enumNames.has(type)) return `Database['public']['Enums']['${type}']`;
  if (NUMBERS.has(type)) return 'number';
  if (type === 'bool') return 'boolean';
  if (type === 'json' || type === 'jsonb') return 'Json';
  if (type === 'void') return 'undefined';
  return 'string';
}
const wrap = (t) => (t.includes(' ') ? `(${t})` : t);

const columns = await rows(`
  select c.table_name as t, c.column_name as c, c.udt_name as type,
         c.is_nullable = 'YES' as nullable,
         c.column_default is not null or c.is_identity = 'YES' as has_default,
         c.is_generated = 'ALWAYS' or c.identity_generation = 'ALWAYS' as locked
  from information_schema.columns c
  join information_schema.tables tb using (table_schema, table_name)
  where c.table_schema = 'public' and tb.table_type = 'BASE TABLE'
  order by 1, c.ordinal_position`);
const fks = await rows(`
  select con.conname as name, rel.relname as t, ref.relname as ref,
    (select json_agg(a.attname order by k.n) from unnest(con.conkey) with ordinality k(num, n)
      join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.num) as cols,
    (select json_agg(a.attname order by k.n) from unnest(con.confkey) with ordinality k(num, n)
      join pg_attribute a on a.attrelid = con.confrelid and a.attnum = k.num) as refcols,
    exists (select 1 from pg_index i where i.indrelid = con.conrelid and i.indisunique
      and i.indpred is null and i.indkey::int2[] = con.conkey) as one
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  join pg_class ref on ref.oid = con.confrelid
  where con.contype = 'f' and rel.relnamespace = 'public'::regnamespace
    and ref.relnamespace = 'public'::regnamespace order by 2, 1`);
const functions = await rows(`
  select p.proname as name, p.proretset as is_set, rt.typname as ret,
    p.proargnames as names, p.proargmodes::text[] as modes, p.pronargs as nin, p.pronargdefaults as ndef,
    (select json_agg(t.typname order by a.n)
       from unnest(coalesce(p.proallargtypes, p.proargtypes::oid[])) with ordinality a(oid, n)
       join pg_type t on t.oid = a.oid) as types
  from pg_proc p join pg_type rt on rt.oid = p.prorettype
  where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' order by 1`);

const out = [
  '// RoamCut. Author: Ajay Reddy Gopu',
  '// Generated from supabase/migrations by `npm run gen:types`. Do not edit.',
  'export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];',
  '',
  'export type Database = {',
  '  public: {',
  '    Tables: {',
];
for (const table of [...new Set(columns.map((c) => c.t))]) {
  const cols = columns.filter((c) => c.t === table);
  const block = (name, line) => {
    out.push(`        ${name}: {`);
    for (const c of cols) out.push(`          ${line(c, `${ts(c.type)}${c.nullable ? ' | null' : ''}`)}`);
    out.push('        };');
  };
  out.push(`      ${table}: {`);
  block('Row', (c, t) => `${c.c}: ${t};`);
  block('Insert', (c, t) =>
    c.locked ? `${c.c}?: never;` : `${c.c}${c.nullable || c.has_default ? '?' : ''}: ${t};`);
  block('Update', (c, t) => (c.locked ? `${c.c}?: never;` : `${c.c}?: ${t};`));
  out.push('        Relationships: [');
  for (const fk of fks.filter((f) => f.t === table)) {
    out.push(
      `          { foreignKeyName: '${fk.name}'; columns: ${JSON.stringify(fk.cols)}; ` +
      `isOneToOne: ${fk.one}; referencedRelation: '${fk.ref}'; referencedColumns: ${JSON.stringify(fk.refcols)} },`,
    );
  }
  out.push('        ];', '      };');
}
out.push('    };', '    Views: { [_ in never]: never };', '    Functions: {');
for (const f of functions) {
  const args = [];
  const table = [];
  (f.types ?? []).forEach((type, i) => {
    const optional = f.modes?.[i] !== 't' && i >= f.nin - f.ndef;
    (f.modes?.[i] === 't' ? table : args).push(`${f.names[i]}${optional ? '?' : ''}: ${ts(type)}`);
  });
  const ret = table.length ? `{ ${table.join('; ')} }` : ts(f.ret);
  out.push(
    `      ${f.name}: { Args: ${args.length ? `{ ${args.join('; ')} }` : 'never'}; ` +
    `Returns: ${ret}${f.is_set ? '[]' : ''} };`,
  );
}
out.push('    };', '    Enums: {');
for (const e of enums) out.push(`      ${e.name}: ${e.labels.map((l) => `'${l}'`).join(' | ')};`);
out.push('    };', '    CompositeTypes: { [_ in never]: never };', '  };', '};', '');

writeFileSync(new URL('src/types.ts', root), out.join('\n'));
await db.close();
console.log(`Wrote src/types.ts (${new Set(columns.map((c) => c.t)).size} tables)`);
