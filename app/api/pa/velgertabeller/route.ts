import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Bygges inn ved deploy. Lest fra fil (ikke import), så bygget ikke feiler før første datahenting. Beskyttet av middleware.
export const dynamic = 'force-static';

export function GET() {
  let data: unknown = {};
  try { data = JSON.parse(readFileSync(join(process.cwd(), 'config/pa/velgertabeller.json'), 'utf8')); } catch { /* ikke hentet ennå */ }
  return Response.json(data, { headers: { 'Cache-Control': 'private, max-age=300' } });
}
