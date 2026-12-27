import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cookies } from 'next/headers';
import { neon } from '@neondatabase/serverless';
import type { Commit } from '../types';

/**
 * Hosted demo (KNOVRA_DEMO=1): every visitor gets a private copy of the sample project in the
 * server's temporary folder. That folder can vanish at any time, so records a visitor saves are
 * also kept in Postgres and replayed into a fresh copy.
 */
export const DEMO = process.env.KNOVRA_DEMO === '1';
export const DEMO_COOKIE = 'knovra_demo';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HOME = path.join(os.tmpdir(), 'knovra-demo');
const ASSETS = path.join(process.cwd(), 'demo');
const MAX_COPIES = 30; // the temporary folder is small
const MAX_RECORDS = 100;
const MAX_TOTAL = 5000;

export interface DemoRecord {
  id: string;
  kind: string;
  title: string;
  body: string;
  created_at: string;
  supersedes: string | null;
}

function sql() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set for the hosted demo');
  return neon(url);
}

export function demoVisitor(): string {
  const id = cookies().get(DEMO_COOKIE)?.value ?? '';
  if (!UUID.test(id)) throw new Error('This demo cannot start without cookies. Allow them for this site and reload.');
  return id;
}

export async function loadRecords(visitor: string): Promise<DemoRecord[]> {
  const rows = await sql()`SELECT id, kind, title, body, created_at, supersedes FROM demo_memories WHERE visitor = ${visitor} ORDER BY created_at`;
  return rows.map((r) => ({ ...(r as DemoRecord), created_at: new Date(r.created_at as string).toISOString() }));
}

export async function saveRecords(visitor: string, records: DemoRecord[]) {
  const db = sql();
  await db`DELETE FROM demo_memories WHERE created_at < now() - interval '30 days'`;
  const [{ n }] = await db`SELECT count(*)::int AS n FROM demo_memories`;
  if (n >= MAX_TOTAL) throw new Error('The demo cannot hold any more records right now. Try again another day.');
  for (const r of records) {
    await db`INSERT INTO demo_memories (visitor, id, kind, title, body, created_at, supersedes)
      VALUES (${visitor}, ${r.id}, ${r.kind}, ${r.title}, ${r.body}, ${r.created_at}, ${r.supersedes}) ON CONFLICT DO NOTHING`;
  }
}

export function assertRoom(saved: number) {
  if (saved >= MAX_RECORDS) throw new Error(`This demo cannot hold more than ${MAX_RECORDS} records per visitor.`);
}

/** Synchronous on purpose: no other request can run between creating a copy and opening it. */
export function demoProject(visitor: string): string {
  const home = path.join(HOME, visitor);
  const root = path.join(home, 'knovra');
  if (fs.existsSync(path.join(root, '.knovra', 'local.sqlite'))) {
    fs.utimesSync(home, new Date(), new Date());
    return root;
  }
  fs.mkdirSync(HOME, { recursive: true });
  const copies = fs.readdirSync(HOME).map((name) => ({ name, used: fs.statSync(path.join(HOME, name)).mtimeMs }));
  for (const old of copies.sort((a, b) => b.used - a.used).slice(MAX_COPIES - 1)) {
    fs.rmSync(path.join(HOME, old.name), { recursive: true, force: true });
  }
  fs.cpSync(path.join(ASSETS, 'project', 'knovra'), root, { recursive: true, preserveTimestamps: true });
  fs.mkdirSync(path.join(root, '.knovra'), { recursive: true, mode: 0o700 });
  fs.copyFileSync(path.join(ASSETS, 'template.sqlite'), path.join(root, '.knovra', 'local.sqlite'));
  return root;
}

export function demoCommits(limit: number): Commit[] {
  return (JSON.parse(fs.readFileSync(path.join(ASSETS, 'history.json'), 'utf8')) as Commit[]).slice(0, limit);
}
