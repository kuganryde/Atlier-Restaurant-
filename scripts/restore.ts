// Restore the restaurant's data from a nightly backup bundle (made by the n8n backup workflow or
// GET /api/agent/export).
//
//   npx tsx scripts/restore.ts <bundle.json> [--data-dir DIR] [--force]
//
// Stop the app first. The target directory defaults to $DATA_DIR, then ./data. It refuses to touch a
// directory that already holds bookings unless --force is given, and --force first copies what is
// there into a pre-restore-<time> folder so nothing is lost by mistake.
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

// The only files a bundle may contain. Anything else (including path tricks) is refused.
export const DATA_FILES = ['reservations.jsonl', 'reservation-events.jsonl', 'waitlist.jsonl', 'newsletter.jsonl', 'inquiries.jsonl', 'admin.jsonl'] as const;

export interface Bundle {
  exportedAt?: string;
  sha256?: string;
  files: Record<string, string>;
}

export class RestoreError extends Error {}

export function parseBundle(raw: string): Bundle {
  let b: unknown;
  try {
    b = JSON.parse(raw);
  } catch {
    throw new RestoreError('That file is not valid JSON.');
  }
  const o = b as Partial<Bundle>;
  if (!o || typeof o !== 'object' || !o.files || typeof o.files !== 'object') throw new RestoreError('That file is not a backup bundle (no "files").');
  for (const [name, content] of Object.entries(o.files)) {
    if (!(DATA_FILES as readonly string[]).includes(name)) throw new RestoreError(`Refusing unexpected file name in the bundle: ${name}`);
    if (typeof content !== 'string') throw new RestoreError(`File ${name} is not text.`);
  }
  if (typeof o.files['reservations.jsonl'] !== 'string') throw new RestoreError('The bundle has no reservations.jsonl.');
  return { exportedAt: o.exportedAt, sha256: o.sha256, files: o.files as Record<string, string> };
}

/** The same digest the export computes, so a damaged or edited bundle is noticed. */
export const digestOf = (files: Record<string, string>) => crypto.createHash('sha256').update(JSON.stringify(files)).digest('hex');

export function restoreBundle(bundle: Bundle, dir: string, opts: { force?: boolean } = {}) {
  if (bundle.sha256 && bundle.sha256 !== digestOf(bundle.files) && !opts.force) {
    throw new RestoreError('The bundle fails its checksum, so it may be damaged or edited. Use --force to restore it anyway.');
  }
  const existing = path.join(dir, 'reservations.jsonl');
  const hasData = fs.existsSync(existing) && fs.statSync(existing).size > 0;
  let savedTo: string | null = null;
  if (hasData) {
    if (!opts.force) throw new RestoreError(`${dir} already holds bookings. Nothing was changed. Use --force to replace them (they are copied aside first).`);
    savedTo = path.join(dir, `pre-restore-${new Date().toISOString().replace(/[:.]/g, '-')}`);
    fs.mkdirSync(savedTo, { recursive: true, mode: 0o700 });
    for (const f of DATA_FILES) if (fs.existsSync(path.join(dir, f))) fs.copyFileSync(path.join(dir, f), path.join(savedTo, f));
  }
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const counts: Record<string, number> = {};
  for (const f of DATA_FILES) {
    const content = bundle.files[f] ?? '';
    // A torn last line (the export can run mid-write) is dropped, never restored half-written.
    const lines = content.split('\n').filter(Boolean).filter((l) => {
      try {
        JSON.parse(l);
        return true;
      } catch {
        return false;
      }
    });
    fs.writeFileSync(path.join(dir, f), lines.length ? lines.join('\n') + '\n' : '', { mode: 0o600 });
    counts[f] = lines.length;
  }
  return { counts, savedTo };
}

// ---- command line ----
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const di = args.indexOf('--data-dir');
  const dir = path.resolve(di >= 0 ? args[di + 1] : process.env.DATA_DIR || 'data');
  const file = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--data-dir');
  if (!file) {
    console.error('Usage: npx tsx scripts/restore.ts <bundle.json> [--data-dir DIR] [--force]');
    process.exit(2);
  }
  try {
    const bundle = parseBundle(fs.readFileSync(file, 'utf8'));
    const r = restoreBundle(bundle, dir, { force });
    console.log(`Restored into ${dir}${bundle.exportedAt ? ` (backup taken ${bundle.exportedAt})` : ''}`);
    for (const [f, n] of Object.entries(r.counts)) console.log(`  ${f}: ${n} records`);
    if (r.savedTo) console.log(`The previous data was copied to ${r.savedTo}`);
    console.log('Start the app again to use it.');
  } catch (err) {
    console.error(err instanceof RestoreError ? err.message : err);
    process.exit(1);
  }
}
