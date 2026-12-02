import Dashboard from '@/components/Dashboard';

export const metadata = { title: 'WA Kritisk infrastruktur' };

export default function Side() {
  return <Dashboard sektor="kritisk" />;
}
