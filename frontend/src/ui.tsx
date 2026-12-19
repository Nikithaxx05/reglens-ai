import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, type Criterion } from './api';

const paths: Record<string, ReactNode> = {
  dashboard: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
  library: <><rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8M8 12h8M8 16h5"/></>,
  upload: <><path d="M12 16V4m-5 5 5-5 5 5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/></>,
  criteria: <><path d="M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1"/></>,
  mappings: <><circle cx="5" cy="12" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="19" cy="19" r="2"/><path d="m7 11 10-5M7 13l10 5"/></>,
  review: <><rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/></>,
  assistant: <><path d="M20 11a8 8 0 0 1-8 8H5l1-4a8 8 0 1 1 14-4Z"/><path d="M9 11h6"/></>,
  evaluation: <><path d="M4 4v16h16M8 15l4-5 3 2 5-6"/></>,
  accounts: <><circle cx="10" cy="8" r="3"/><path d="M4 20v-2a6 6 0 0 1 12 0v2m3-12v6m-3-3h6"/></>,
  arrow: <path d="M5 12h14m-5-5 5 5-5 5"/>,
  logout: <><path d="M11 5H5v14h6m-2-7h12m-4-4 4 4-4 4"/></>,
};

export function Icon({ name }: { name: string }) {
  return <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

export function useApi<T>(path: string, revision = 0) {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true });
  useEffect(() => {
    const controller = new AbortController();
    setState({ loading: true });
    api<T>(path, { signal: controller.signal }).then(
      data => setState({ data, loading: false }),
      error => { if (!controller.signal.aborted) setState({ error: error.message, loading: false }); },
    );
    return () => controller.abort();
  }, [path, revision]);
  return state;
}

export function Status({ children }: { children: string }) {
  return <span className={`status status-${children.toLowerCase().replaceAll(' ', '-')}`}>{children}</span>;
}

export function Panel({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return <section className="panel"><div className="panel-head"><h2>{title}</h2>{action}</div>{children}</section>;
}

export function Feedback({ error, loading, empty }: { error?: string; loading?: boolean; empty?: string }) {
  if (error) return <p role="alert" className="feedback error">{error}</p>;
  if (loading) return <p role="status" className="feedback">Loading…</p>;
  if (empty) return <p className="feedback">{empty}</p>;
  return null;
}

export function Pager({ offset, total, onChange, limit = 12 }: { offset: number; total: number; onChange: (offset: number) => void; limit?: number }) {
  if (!total) return null;
  return <nav className="pager" aria-label="Pagination">
    <span>{offset + 1}–{Math.min(total, offset + limit)} of {total}</span>
    <button disabled={offset === 0} onClick={() => onChange(Math.max(0, offset - limit))}>Previous</button>
    <button disabled={offset + limit >= total} onClick={() => onChange(offset + limit)}>Next</button>
  </nav>;
}

export function Source({ item }: { item: Criterion }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [content, setContent] = useState<{ text?: string; error?: string }>({});
  const [loading, setLoading] = useState(false);
  async function open() {
    dialog.current?.showModal();
    if (content.text !== undefined || loading) return;
    setLoading(true);
    try {
      setContent(await api<{ text: string }>(`/documents/${item.document_id}/pages/${item.page}`));
    } catch (error) {
      setContent({ error: (error as Error).message });
    } finally {
      setLoading(false);
    }
  }
  return <>
    <button type="button" className="source-link" onClick={open}>{item.filename} · p. {item.page}</button>
    <dialog ref={dialog} aria-label="Source evidence">
      <div className="dialog-head"><h2>Source evidence</h2><form method="dialog"><button autoFocus>Close</button></form></div>
      <p className="muted">{item.filename} · Page {item.page}</p>
      <blockquote>{item.quote}</blockquote>
      <Feedback error={content.error} loading={loading}/>
      {content.text && <pre className="source-text">{content.text}</pre>}
    </dialog>
  </>;
}

export function Brand() {
  return <div className="brand"><div className="brand-icon"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M3 12 8 5h8l5 7-5 7H8l-5-7Z" stroke="currentColor" strokeWidth="1.5"/><circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.5"/></svg></div><span>RegLens <strong>AI</strong></span></div>;
}
