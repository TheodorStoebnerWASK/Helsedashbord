import { datastatus } from '@/lib/pa/datastatus';

export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json(datastatus());
}
