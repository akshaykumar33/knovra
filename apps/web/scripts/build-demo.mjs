/**
 * Prepares the hosted demo: a copy of this public repository, a ready-made index of it,
 * and a snapshot of its Git history (the server has no Git and no .git folder).
 * Run from anywhere: node apps/web/scripts/build-demo.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { candidates } from '../../../packages/local/src/files.mjs';
import { Knovra } from '../../../packages/local/src/index.mjs';

const web = path.resolve(import.meta.dirname, '..');
const repo = path.resolve(web, '../..');
const demo = path.join(web, 'demo');
const project = path.join(demo, 'project', 'knovra');

fs.rmSync(path.join(demo, 'project'), { recursive: true, force: true });
fs.rmSync(path.join(demo, 'template.sqlite'), { force: true });
for (const file of candidates(repo).files.filter((f) => !f.startsWith('apps/web/demo/'))) {
  const target = path.join(project, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(repo, file), target);
}

// Indexed outside the repository: inside it, Git reports this generated folder as ignored.
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'knovra-build-'));
const workspace = path.join(temp, 'knovra');
fs.cpSync(project, workspace, { recursive: true });
const engine = new Knovra(workspace);
const run = engine.index();
for (const record of JSON.parse(fs.readFileSync(path.join(demo, 'seed-memories.json'), 'utf8'))) engine.remember(record);
engine.close();
fs.copyFileSync(path.join(workspace, '.knovra', 'local.sqlite'), path.join(demo, 'template.sqlite'));
fs.rmSync(temp, { recursive: true, force: true });
if (run.files < 100) throw new Error(`Only ${run.files} files were indexed; the demo copy looks incomplete.`);
console.log(`demo: ${run.files} files indexed`);

if (fs.existsSync(path.join(repo, '.git'))) {
  const format = '%x1e%H%x1f%h%x1f%an%x1f%aI%x1f%s%x1f%b%x1f';
  const out = execFileSync('git', ['-C', repo, 'log', '-n80', '--no-merges', '--numstat', `--format=${format}`], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  const count = (n) => (n === '-' ? null : Number(n));
  const commits = out
    .split('\x1e')
    .filter((r) => r.trim())
    .map((record) => {
      const [hash, shortHash, author, date, subject, body, stats = ''] = record.split('\x1f');
      const files = stats
        .split(/\r?\n/)
        .filter((line) => line.includes('\t'))
        .map((line) => {
          const [added, removed, ...rest] = line.split('\t');
          return { path: rest.join('\t'), added: count(added), removed: count(removed) };
        });
      return { hash, shortHash, author, date, subject, body: body.trim(), files };
    });
  fs.writeFileSync(path.join(demo, 'history.json'), JSON.stringify(commits, null, 1) + '\n');
  console.log(`demo: ${commits.length} commits saved`);
}

if (process.env.DATABASE_URL) {
  const { neon } = await import('@neondatabase/serverless');
  const sql = neon(process.env.DATABASE_URL);
  await sql`CREATE TABLE IF NOT EXISTS demo_memories (
    visitor uuid NOT NULL, id text NOT NULL, kind text NOT NULL, title text NOT NULL, body text NOT NULL,
    created_at timestamptz NOT NULL, supersedes text, PRIMARY KEY (visitor, id))`;
  await sql`CREATE INDEX IF NOT EXISTS demo_memories_created ON demo_memories (created_at)`;
  console.log('demo: memory table ready');
}
