/**
 * The part of PostgREST the app relies on, for the local server: joined selects, nested filters,
 * and answers formatted by PostgreSQL itself (dates as dates, amounts as numbers).
 * Call everything here inside a transaction that already has the signed-in user's role set.
 */
const SAFE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);

export class RestError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}

export const ident = (id) => {
  if (!SAFE.test(id)) throw new RestError(400, `Invalid identifier: ${id}`, 'PGRST100');
  return `"${id}"`;
};

/** Split on commas that are not inside brackets or quotes. */
export function splitTop(text) {
  const out = [];
  let cur = '';
  let depth = 0;
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    if (!quoted && ch === '(') depth++;
    if (!quoted && ch === ')') depth--;
    if (ch === ',' && depth === 0 && !quoted) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.filter(Boolean);
}

const OPS = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', like: 'LIKE', ilike: 'ILIKE' };
const unquote = (s) => (s.startsWith('"') && s.endsWith('"') ? s.slice(1, -1).replace(/\\(.)/g, '$1') : s);

export function filterSql(alias, column, raw, params) {
  // details->>projectId reads one value out of a JSON column.
  const json = column.match(/^([a-zA-Z0-9_]+)->>([a-zA-Z0-9_]+)$/);
  const col = json ? `${alias}.${ident(json[1])}->>'${json[2]}'` : `${alias}.${ident(column)}`;
  let value = raw;
  const negate = value.startsWith('not.');
  if (negate) value = value.slice(4);
  const dot = value.indexOf('.');
  const op = value.slice(0, dot);
  const rhs = value.slice(dot + 1);
  let sql;
  if (op === 'is') {
    if (!['null', 'true', 'false'].includes(rhs)) throw new RestError(400, `Unsupported value for "is": ${rhs}`, 'PGRST100');
    sql = `${col} IS ${rhs.toUpperCase()}`;
  } else if (op === 'in') {
    const items = splitTop(rhs.replace(/^\(/, '').replace(/\)$/, '')).map(unquote);
    sql = items.length ? `${col} IN (${items.map((i) => { params.push(i); return `$${params.length}`; }).join(',')})` : 'FALSE';
  } else if (op === 'cs' || op === 'ov') {
    params.push(rhs);
    sql = `${col} ${op === 'cs' ? '@>' : '&&'} $${params.length}`;
  } else if (OPS[op]) {
    params.push(op.endsWith('like') ? unquote(rhs).replace(/\*/g, '%') : unquote(rhs));
    sql = `${col} ${OPS[op]} $${params.length}`;
  } else {
    throw new RestError(400, `Unsupported filter: ${column}=${raw}`, 'PGRST100');
  }
  return negate ? `NOT (${sql})` : sql;
}

/** or=(a.eq.1,and(b.eq.2,c.is.null)) */
function logicSql(alias, joiner, body, params) {
  const inner = body.replace(/^\(/, '').replace(/\)$/, '');
  const parts = splitTop(inner).map((p) => {
    const group = p.match(/^(and|or)(\(.*\))$/s);
    if (group) return logicSql(alias, group[1].toUpperCase(), group[2], params);
    const dot = p.indexOf('.');
    return filterSql(alias, p.slice(0, dot), p.slice(dot + 1), params);
  });
  return `(${parts.join(` ${joiner} `)})`;
}

export function whereSql(alias, searchParams, params, extra = []) {
  const parts = [...extra];
  for (const [key, value] of searchParams.entries()) {
    if (RESERVED.has(key)) continue;
    if (key === 'or' || key === 'and') parts.push(logicSql(alias, key.toUpperCase(), value, params));
    else parts.push(filterSql(alias, key, value, params));
  }
  return parts.length ? `WHERE ${parts.join(' AND ')}` : '';
}

export function orderSql(alias, order) {
  if (!order) return '';
  return `ORDER BY ${order.split(',').map((p) => {
    const [col, ...mods] = p.split('.');
    return `${alias}.${ident(col)} ${mods.includes('desc') ? 'DESC' : 'ASC'}${mods.includes('nullsfirst') ? ' NULLS FIRST' : mods.includes('nullslast') ? ' NULLS LAST' : ''}`;
  }).join(', ')}`;
}

let catalog = null;
/** Foreign keys and columns. Read once: the schema does not change while the server runs. */
async function loadCatalog(db) {
  if (catalog) return catalog;
  const fks = (await db.query(`
    SELECT c.conrelid::regclass::text AS src, a.attname AS col, c.confrelid::regclass::text AS dst, fa.attname AS ref
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    JOIN pg_attribute fa ON fa.attrelid = c.confrelid AND fa.attnum = c.confkey[1]
    WHERE c.contype = 'f' AND array_length(c.conkey, 1) = 1 AND c.connamespace = 'public'::regnamespace`)).rows
    .map((r) => ({ ...r, src: r.src.replace(/^public\./, ''), dst: r.dst.replace(/^public\./, '') }));
  const tables = new Set((await db.query(`SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public'`)).rows.map((r) => r.t));
  catalog = { fks, tables };
  return catalog;
}

let seq = 0;
/** Column expressions for a select list, plus conditions that !inner joins add to the parent. */
export async function selectSql(db, table, alias, list) {
  const cat = await loadCatalog(db);
  const cols = [];
  const required = [];
  for (const token of splitTop(list || '*')) {
    const embed = token.match(/^(?:([a-zA-Z0-9_]+):)?([a-zA-Z0-9_]+)((?:![a-zA-Z0-9_]+)*)\((.*)\)$/s);
    if (!embed) {
      if (token === '*') { cols.push(`${alias}.*`); continue; }
      const [name, source] = token.includes(':') ? token.split(':') : [token, token];
      cols.push(`${alias}.${ident(source.trim())} AS ${ident(name.trim())}`);
      continue;
    }
    const [, outName, target, hintText, inner] = embed;
    const hints = hintText.split('!').filter(Boolean);
    const isInner = hints.includes('inner');
    const hint = hints.find((h) => h !== 'inner' && h !== 'left');
    let one = cat.fks.filter((f) => f.src === table && (cat.tables.has(target) ? f.dst === target : f.col === target));
    let many = cat.fks.filter((f) => f.src === target && f.dst === table);
    if (hint) { one = one.filter((f) => f.col === hint); many = many.filter((f) => f.col === hint); }
    if (one.length + many.length === 0) throw new RestError(400, `Could not find a relationship between '${table}' and '${target}' in the schema cache`, 'PGRST200');
    if (one.length + many.length > 1 && !(hint && one.length === 1)) throw new RestError(300, `Could not embed because more than one relationship was found for '${table}' and '${target}'`, 'PGRST201');
    const child = `e${++seq}`;
    const fk = one[0] || many[0];
    const rel = one[0] ? fk.dst : target;
    const on = one[0] ? `${child}.${ident(fk.ref)} = ${alias}.${ident(fk.col)}` : `${child}.${ident(fk.col)} = ${alias}.${ident(fk.ref)}`;
    const key = ident(outName || target);
    if (inner.trim() === 'count') {
      cols.push(`(SELECT json_build_array(json_build_object('count', count(*))) FROM public.${ident(rel)} ${child} WHERE ${on}) AS ${key}`);
    } else {
      const sub = await selectSql(db, rel, child, inner);
      const from = `SELECT ${sub.cols.join(', ')} FROM public.${ident(rel)} ${child} WHERE ${[on, ...sub.required].join(' AND ')}`;
      cols.push(one[0] ? `(SELECT row_to_json(x) FROM (${from} LIMIT 1) x) AS ${key}` : `(SELECT COALESCE(json_agg(x), '[]'::json) FROM (${from}) x) AS ${key}`);
    }
    if (isInner) required.push(`EXISTS (SELECT 1 FROM public.${ident(rel)} ${child} WHERE ${on})`);
  }
  return { cols, required };
}

const asRows = (value) => (typeof value === 'string' ? JSON.parse(value) : value) || [];

export async function read(db, table, searchParams, { count, head }) {
  const sel = await selectSql(db, table, 't', searchParams.get('select'));
  const params = [];
  const where = whereSql('t', searchParams, params, sel.required);
  const total = count ? Number((await db.query(`SELECT count(*) AS c FROM public.${ident(table)} t ${where}`, params)).rows[0].c) : null;
  if (head) return { rows: null, total };
  const limit = searchParams.get('limit') === null ? 1000 : Math.min(1000, Number(searchParams.get('limit')));
  const offset = Number(searchParams.get('offset') || 0);
  const q = await db.query(
    `SELECT COALESCE(json_agg(r), '[]'::json) AS rows FROM (SELECT ${sel.cols.join(', ')} FROM public.${ident(table)} t ${where} ${orderSql('t', searchParams.get('order'))} LIMIT ${limit} OFFSET ${offset}) r`,
    params
  );
  return { rows: asRows(q.rows[0].rows), total };
}

async function returning(db, table, searchParams, sql, params) {
  const sel = await selectSql(db, table, 't', searchParams.get('select'));
  const q = await db.query(`WITH t AS (${sql} RETURNING ${ident(table)}.*) SELECT COALESCE(json_agg(r), '[]'::json) AS rows FROM (SELECT ${sel.cols.join(', ')} FROM t) r`, params);
  return asRows(q.rows[0].rows);
}

export async function insert(db, table, searchParams, body, prefer) {
  const rows = Array.isArray(body) ? body : [body];
  if (!rows.length || !rows[0]) return [];
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const list = cols.map(ident).join(', ');
  let conflict = '';
  const target = searchParams.get('on_conflict');
  if (prefer.includes('resolution=merge-duplicates')) {
    const keys = target ? target.split(',').map((c) => c.trim()) : ['id'];
    conflict = `ON CONFLICT (${keys.map(ident).join(', ')}) DO UPDATE SET ${cols.map((c) => `${ident(c)} = EXCLUDED.${ident(c)}`).join(', ')}`;
  } else if (prefer.includes('resolution=ignore-duplicates')) conflict = 'ON CONFLICT DO NOTHING';
  const sql = cols.length
    ? `INSERT INTO public.${ident(table)} (${list}) SELECT ${list} FROM json_populate_recordset(NULL::public.${ident(table)}, $1::json) ${conflict}`
    : `INSERT INTO public.${ident(table)} DEFAULT VALUES`;
  const params = cols.length ? [JSON.stringify(rows)] : [];
  if (prefer.includes('return=representation')) return returning(db, table, searchParams, sql, params);
  // Without "return" the caller needs no read access to the new row, same as the real service.
  await db.query(sql, params);
  return null;
}

export async function update(db, table, searchParams, body, prefer) {
  const cols = Object.keys(body || {});
  if (!cols.length) return [];
  const params = [JSON.stringify(body)];
  const where = whereSql(ident(table), searchParams, params);
  const sql = `UPDATE public.${ident(table)} SET ${cols.map((c) => `${ident(c)} = v.${ident(c)}`).join(', ')} FROM json_populate_record(NULL::public.${ident(table)}, $1::json) v ${where}`;
  if (!prefer.includes('return=representation')) { await db.query(sql, params); return null; }
  return returning(db, table, searchParams, sql, params);
}

export async function remove(db, table, searchParams, prefer) {
  const params = [];
  const where = whereSql(ident(table), searchParams, params);
  const sql = `DELETE FROM public.${ident(table)} ${where}`;
  if (!prefer.includes('return=representation')) { await db.query(sql, params); return null; }
  return returning(db, table, searchParams, sql, params);
}

export async function rpc(db, name, body) {
  const meta = (await db.query(
    `SELECT p.proretset, p.prorettype::regtype::text AS ret, p.proargnames AS names, p.proargtypes::regtype[]::text[] AS types
     FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = $1 LIMIT 1`, [name])).rows[0];
  if (!meta) throw new RestError(404, `Could not find the function public.${name} in the schema cache`, 'PGRST202');
  const params = [];
  const args = Object.keys(body).map((k) => {
    const type = meta.types[(meta.names || []).indexOf(k)];
    if (!type) throw new RestError(404, `Could not find the function public.${name}(${Object.keys(body).join(', ')}) in the schema cache`, 'PGRST202');
    const v = body[k];
    const isJson = type === 'json' || type === 'jsonb';
    params.push(v === null || v === undefined ? null : isJson ? JSON.stringify(v) : Array.isArray(v) ? `{${v.map((x) => JSON.stringify(String(x))).join(',')}}` : String(v));
    return `${ident(k)} := $${params.length}::text::${type}`;
  });
  const call = `public.${ident(name)}(${args.join(', ')})`;
  if (meta.ret === 'void') { await db.query(`SELECT ${call}`, params); return null; }
  const q = await db.query(meta.proretset
    ? `SELECT COALESCE(json_agg(r), '[]'::json) AS out FROM ${call} r`
    : `SELECT json_build_array(${call}) AS out`, params);
  const out = asRows(q.rows[0].out);
  return meta.proretset ? out : out[0] ?? null;
}
