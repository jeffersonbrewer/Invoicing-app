import { useEffect, useState, type ReactNode } from 'react';

// ---------- Routing (hash based, so it works from any static host and offline) ----------

export function useRoute(): string[] {
  const read = () => window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const [parts, setParts] = useState(read);
  useEffect(() => {
    const on = () => { setParts(read()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return parts;
}

export function go(path: string, replace = false): void {
  const h = '#/' + path.replace(/^\//, '');
  if (replace) window.location.replace(h);
  else window.location.hash = h;
}

export function back(fallback: string): void {
  if (window.history.length > 1 && sessionStorage.getItem('navigated')) window.history.back();
  else go(fallback, true);
}
window.addEventListener('hashchange', () => sessionStorage.setItem('navigated', '1'));

// ---------- Icons (inline stroke SVG) ----------

const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
export const Icon = {
  plus: (s = 18) => <svg width={s} height={s} viewBox="0 0 24 24" {...P} strokeWidth={2.2} aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>,
  back: (s = 22) => <svg width={s} height={s} viewBox="0 0 24 24" {...P} strokeWidth={2.2} aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>,
  edit: (s = 22) => <svg width={s} height={s} viewBox="0 0 24 24" {...P} aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z" /></svg>,
  folder: (s = 24) => <svg width={s} height={s} viewBox="0 0 24 24" {...P} aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>,
  crew: (s = 24) => <svg width={s} height={s} viewBox="0 0 24 24" {...P} aria-hidden="true"><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5" /><circle cx="17" cy="9" r="2.5" /><path d="M17 14c2.3 0 4 1.5 4.5 4" /></svg>,
  gear: (s = 24) => <svg width={s} height={s} viewBox="0 0 24 24" {...P} aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" /></svg>,
  leaf: (s = 26) => <svg width={s} height={s} viewBox="0 0 24 24" {...P} strokeWidth={1.8} aria-hidden="true"><path d="M5 21c0-8 5-14 15-16-1 10-7 15-15 16z" /><path d="M5 21l8-8" /></svg>,
  camera: (s = 20) => <svg width={s} height={s} viewBox="0 0 24 24" {...P} aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>,
  image: (s = 20) => <svg width={s} height={s} viewBox="0 0 24 24" {...P} aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M21 17l-5-5-9 8" /></svg>,
  lock: (s = 20) => <svg width={s} height={s} viewBox="0 0 24 24" {...P} aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>,
  share: (s = 20) => <svg width={s} height={s} viewBox="0 0 24 24" {...P} aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5" /><path d="M5 13v7h14v-7" /></svg>,
  cloud: (s = 26) => <svg width={s} height={s} viewBox="0 0 24 24" {...P} aria-hidden="true"><path d="M7 18a5 5 0 0 1-.5-10A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9" /><path d="M12 12v8M9 15l3-3 3 3" /></svg>,
  clock: (s = 20) => <svg width={s} height={s} viewBox="0 0 24 24" {...P} aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>,
};

// ---------- Layout pieces ----------

export function NavBar(props: { title: string; left?: ReactNode; right?: ReactNode }) {
  return (
    <div className="navbar">
      <div>{props.left}</div>
      <h1 className="ellipsis">{props.title}</h1>
      <div className="end">{props.right}</div>
    </div>
  );
}

export function BackLink({ to, label }: { to: string; label: string }) {
  return <button className="navlink" onClick={() => back(to)}>{Icon.back()}{label}</button>;
}

export function TabBar({ active }: { active: 'projects' | 'crew' | 'settings' }) {
  return (
    <nav className="tabbar" aria-label="Main">
      <div className="tabbar-inner">
        <a href="#/" className={active === 'projects' ? 'on' : ''}>{Icon.folder()}Projects</a>
        <a href="#/crew" className={active === 'crew' ? 'on' : ''}>{Icon.crew()}Crew</a>
        <a href="#/settings" className={active === 'settings' ? 'on' : ''}>{Icon.gear()}Settings</a>
      </div>
    </nav>
  );
}

export function Seg<T extends string>(props: { value: T; options: Array<[T, string]>; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="seg" role="group" aria-label={props.label}>
      {props.options.map(([v, l]) => (
        <button key={v} type="button" className={props.value === v ? 'on' : ''} aria-pressed={props.value === v} onClick={() => props.onChange(v)}>{l}</button>
      ))}
    </div>
  );
}

// ---------- Blobs as images ----------

export function useBlobUrl(blob: Blob | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) { setUrl(null); return; }
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

export function BlobImg({ blob, alt }: { blob: Blob | null | undefined; alt: string }) {
  const url = useBlobUrl(blob);
  return url ? <img src={url} alt={alt} /> : null;
}

// ---------- Toast ----------

let toastSetter: ((m: string | null) => void) | null = null;
export function toast(message: string): void {
  toastSetter?.(message);
}
export function ToastHost() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    toastSetter = setMsg;
    return () => { toastSetter = null; };
  }, []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 2600);
    return () => clearTimeout(t);
  }, [msg]);
  return msg ? <div className="toast" role="status">{msg}</div> : null;
}

/** Hidden file input opened by a button. capture opens the camera directly on phones. */
export function PickPhoto(props: { capture?: boolean; multiple?: boolean; accept?: string; onFiles: (files: File[]) => void; children: ReactNode; className?: string }) {
  return (
    <label className={props.className ?? 'btn small'} style={{ cursor: 'pointer' }}>
      {props.children}
      <input
        type="file"
        accept={props.accept ?? 'image/*'}
        capture={props.capture ? 'environment' : undefined}
        multiple={props.multiple}
        style={{ display: 'none' }}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (files.length) props.onFiles(files);
        }}
      />
    </label>
  );
}

export function relativeDay(ts: number): string {
  const days = Math.floor((Date.now() - ts) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
  return `${Math.floor(days / 30)} months ago`;
}
