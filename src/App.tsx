import { useEffect, useState } from 'react';
import { ensureSeed } from './db';
import { ToastHost, useRoute } from './ui';
import Projects from './screens/Projects';
import ProjectForm from './screens/ProjectForm';
import ProjectDetail from './screens/ProjectDetail';
import MaterialForm from './screens/MaterialForm';
import TimeForm from './screens/TimeForm';
import InvoiceNew from './screens/InvoiceNew';
import InvoiceView from './screens/InvoiceView';
import { CrewList, PersonForm } from './screens/Crew';
import { BusinessSettings, CategorySettings, InvoiceSettings, MarkupSettings, SettingsHome, TaxSettings, YearSummary } from './screens/Settings';

function Screen({ r }: { r: string[] }) {
  const [a, b, c, d] = r;
  if (!a) return <Projects />;
  if (a === 'project') {
    if (b === 'new') return <ProjectForm id={null} />;
    if (c === 'edit') return <ProjectForm id={b} />;
    if (c === 'material' && d === 'new') return <MaterialForm projectId={b} id={null} />;
    if (c === 'time' && d === 'new') return <TimeForm projectId={b} id={null} />;
    if (c === 'invoice' && d === 'new') return <InvoiceNew projectId={b} />;
    return <ProjectDetail key={b} id={b} />;
  }
  if (a === 'material' && b) return <MaterialForm key={b} projectId={null} id={b} />;
  if (a === 'time' && b) return <TimeForm key={b} projectId={null} id={b} />;
  if (a === 'invoice' && b) return <InvoiceView key={b} id={b} />;
  if (a === 'crew') return b ? <PersonForm key={b} id={b === 'new' ? null : b} /> : <CrewList />;
  if (a === 'settings') {
    switch (b) {
      case 'business': return <BusinessSettings />;
      case 'markup': return <MarkupSettings />;
      case 'tax': return <TaxSettings />;
      case 'invoices': return <InvoiceSettings />;
      case 'categories': return <CategorySettings />;
      case 'summary': return <YearSummary />;
      default: return <SettingsHome />;
    }
  }
  return <Projects />;
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const r = useRoute();
  useEffect(() => {
    ensureSeed().then(() => setReady(true)).catch((e) => setError(String(e?.message ?? e)));
    // Ask the browser to keep this app's data even when the device is low on space.
    navigator.storage?.persist?.().catch(() => {});
  }, []);
  if (error) return <div className="empty">The app couldn't open its storage on this device: {error}</div>;
  if (!ready) return null;
  return (
    <>
      <Screen key={r.join('/')} r={r} />
      <ToastHost />
    </>
  );
}
