import { lazy, Suspense, useState, type FormEvent } from 'react';
import { api, categories, classifications, json, percent, query, type Analytics, type Criterion, type Classification,
  type DocumentRecord, type Evaluation, type Mapping, type PageResult, type User } from './api';
import { Brand, Feedback, Icon, Pager, Panel, Source, Status, useApi } from './ui';

const PAGE_SIZE = 12;
const runDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'UTC' });
const CategoryChart = lazy(() => import('./chart'));

function formValues(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return Object.fromEntries(new FormData(event.currentTarget).entries());
}

export function Login({ onLogin }: { onLogin: (user: User) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    const values = formValues(event);
    setBusy(true);
    setError('');
    try {
      onLogin(await api<User>('/login', json('POST', values)));
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return <main className="login-shell"><div className="login-card">
    <Brand/><h1>Sign in to your workspace</h1>
    <p className="muted">Review regulatory requirements and trace them back to their sources.</p>
    <form className="stack" onSubmit={submit}>
      <label>Email<input name="email" type="email" autoComplete="username" required maxLength={254}/></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" required maxLength={128}/></label>
      <Feedback error={error}/><button className="primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'} <Icon name="arrow"/></button>
    </form>
  </div></main>;
}

export function Dashboard() {
  const { data, error, loading } = useApi<Analytics>('/analytics');
  if (!data) return <Feedback error={error} loading={loading}/>;
  const stats = [
    { label: 'Documents', value: data.documents, icon: 'library', link: 'library' },
    { label: 'Extracted criteria', value: data.criteria, icon: 'criteria', link: 'criteria' },
    { label: 'Approved mappings', value: data.approved, icon: 'mappings', link: 'mappings' },
    { label: 'Pending reviews', value: data.pending, icon: 'review', link: 'review' },
  ];
  return <>
    <div className="metrics">{stats.map(stat => <a className="metric" key={stat.label} href={'#' + stat.link}>
      <div className="metric-top"><span className="icon-tile"><Icon name={stat.icon}/></span><Icon name="arrow"/></div>
      <strong>{stat.value.toLocaleString()}</strong><span>{stat.label}</span>
    </a>)}</div>
    <div className="dashboard-grid">
      <Panel title="Requirements by category">
        {data.categories.length ? <Suspense fallback={<Feedback loading/>}><CategoryChart data={data.categories}/></Suspense> : <Feedback empty="Upload a document to see its requirements by category."/>}
      </Panel>
      <Panel title="Data quality">
        <dl className="quality">
          <div><dt>Ready documents</dt><dd>{data.quality.ready ?? 0}</dd></div>
          <div><dt>Processing</dt><dd>{data.quality.processing ?? 0}</dd></div>
          <div><dt>Failed extractions</dt><dd>{data.quality.failed ?? 0}</dd></div>
          <div><dt>Baseline extraction F1</dt><dd>{data.extraction_f1 === null ? 'Awaiting evaluation' : percent(data.extraction_f1)}</dd></div>
        </dl>
      </Panel>
    </div>
    <Panel title="Framework overlap" action={<a className="source-link" href="#mappings">View mappings <Icon name="arrow"/></a>}>
      {data.frameworks.length < 2 ? <Feedback empty="Add documents from two frameworks to start comparing requirements."/> :
        <div className="table-scroll"><table><caption>Approved overlapping or partially overlapping pairs</caption>
          <thead><tr><th scope="col">Framework</th>{data.frameworks.map(f => <th scope="col" key={f.id}>{f.name}</th>)}</tr></thead>
          <tbody>{data.frameworks.map(a => <tr key={a.id}><th scope="row">{a.name}</th>{data.frameworks.map(b => {
            const count = data.matrix.find(cell => cell.a === Math.min(a.id, b.id) && cell.b === Math.max(a.id, b.id))?.count ?? 0;
            return <td key={b.id} className={count ? 'matrix-active' : ''}>{a.id === b.id ? '—' : count}</td>;
          })}</tr>)}</tbody>
        </table></div>}
    </Panel>
  </>;
}

export function Upload() {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<DocumentRecord>();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;
    const values = new FormData(event.currentTarget);
    values.set('file', file);
    setBusy(true);
    setDone(undefined);
    setError('');
    try {
      setDone(await api<DocumentRecord>('/documents', { method: 'POST', body: values }));
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return <Panel title="Upload a regulatory document"><form className="stack form-width" onSubmit={submit}>
    <label>Framework name<input name="framework" placeholder="e.g. Northstar Controls" maxLength={120} required/></label>
    <label>Extraction method<select name="extractor"><option value="baseline">Rule-based baseline</option><option value="llm">Configured language model</option></select></label>
    <label className="upload-field"><Icon name="upload"/><span>Document</span><input name="file" type="file" accept=".pdf,.txt" required onChange={event => setFile(event.target.files?.[0] ?? null)}/><small>PDF or UTF-8 text · up to 5 MiB</small></label>
    <Feedback error={error || done?.error || undefined}/>
    {done && <p role="status"><Status>{done.status}</Status> {done.filename} · <a className="source-link" href="#library">Open library</a></p>}
    <button className="primary fit" disabled={busy || !file}>{busy ? 'Processing document…' : 'Upload and extract'}</button>
  </form></Panel>;
}

export function Library({ canUpload }: { canUpload: boolean }) {
  const [q, setQ] = useState('');
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const { data, error, loading } = useApi<PageResult<DocumentRecord>>('/documents' + query({ q, offset, limit: PAGE_SIZE }), revision);
  return <Panel title="Document library" action={canUpload && <a className="primary" href="#upload"><Icon name="upload"/> Upload</a>}>
    <div className="toolbar"><label>Search documents<input type="search" value={q} onChange={e => { setQ(e.target.value); setOffset(0); }}/></label><button onClick={() => setRevision(value => value + 1)}>Refresh status</button></div>
    <Feedback error={error} loading={loading} empty={data?.total === 0 ? 'No documents match this search.' : undefined}/>
    {!!data?.items.length && <div className="table-scroll"><table>
      <thead><tr><th>Document</th><th>Framework</th><th>Extraction</th><th>Status</th><th>Uploaded</th></tr></thead>
      <tbody>{data.items.map(doc => <tr key={doc.id}><th scope="row">{doc.filename}{doc.error && <small className="row-note">{doc.error}</small>}</th><td>{doc.framework}</td><td>{doc.extractor === 'llm' ? 'Language model' : 'Baseline'}</td><td><Status>{doc.status}</Status></td><td>{new Date(doc.created_at).toLocaleDateString()}</td></tr>)}</tbody>
    </table></div>}
    <Pager offset={offset} total={data?.total ?? 0} onChange={setOffset}/>
  </Panel>;
}

function CriterionEditor({ item, onSaved }: { item: Criterion; onSaved: () => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    const values = formValues(event);
    setBusy(true);
    setError('');
    try {
      await api('/criteria/' + item.id, json('PATCH', values));
      onSaved();
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return <form className="stack edit-form" onSubmit={submit}>
    <label>Requirement<textarea name="requirement" defaultValue={item.requirement} required maxLength={1200}/></label>
    <label>Category<select name="category" defaultValue={item.category}>{categories.map(value => <option key={value}>{value}</option>)}</select></label>
    <Feedback error={error}/><button className="primary fit" disabled={busy}>Save correction</button>
  </form>;
}

export function Criteria({ canEdit }: { canEdit: boolean }) {
  const [filters, setFilters] = useState({ q: '', category: '', framework: '', sort: 'newest' });
  const [offset, setOffset] = useState(0);
  const [editing, setEditing] = useState<number>();
  const [revision, setRevision] = useState(0);
  const { data, loading, error } = useApi<PageResult<Criterion>>('/criteria' + query({ ...filters, offset, limit: PAGE_SIZE }), revision);
  const { data: analytics } = useApi<Analytics>('/analytics');
  function filter(key: keyof typeof filters, value: string) {
    setFilters(current => ({ ...current, [key]: value }));
    setOffset(0);
  }
  return <Panel title="Requirements">
    <div className="toolbar">
      <label>Search<input type="search" value={filters.q} onChange={event => filter('q', event.target.value)}/></label>
      <label>Category<select value={filters.category} onChange={event => filter('category', event.target.value)}><option value="">All categories</option>{categories.map(value => <option key={value}>{value}</option>)}</select></label>
      <label>Framework<select value={filters.framework} onChange={event => filter('framework', event.target.value)}><option value="">All frameworks</option>{analytics?.frameworks.map(value => <option key={value.id}>{value.name}</option>)}</select></label>
      <label>Sort<select value={filters.sort} onChange={event => filter('sort', event.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="category">Category</option></select></label>
    </div>
    <Feedback loading={loading} error={error} empty={data?.total === 0 ? 'No criteria match these filters.' : undefined}/>
    {!!data?.items.length && <div className="table-scroll"><table>
      <thead><tr><th>ID</th><th>Requirement</th><th>Category</th><th>Source</th>{canEdit && <th>Action</th>}</tr></thead>
      <tbody>{data.items.map(item => <tr key={item.id}><th scope="row">{item.code}</th><td>{item.requirement}
        {item.edited && <small className="row-note">Human edited</small>}
        {editing === item.id && <CriterionEditor item={item} onSaved={() => { setEditing(undefined); setRevision(value => value + 1); }}/>}
      </td><td>{item.category}</td><td><Source item={item}/></td>{canEdit && <td><button onClick={() => setEditing(editing === item.id ? undefined : item.id)}>{editing === item.id ? 'Cancel' : 'Edit'}</button></td>}</tr>)}</tbody>
    </table></div>}
    <Pager offset={offset} total={data?.total ?? 0} onChange={setOffset}/>
  </Panel>;
}

function ReviewForm({ item, onReview }: { item: Mapping; onReview: () => void }) {
  const [classification, setClassification] = useState<Classification>(item.classification ?? item.suggestion);
  const [note, setNote] = useState(item.note ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(decision: string) {
    setBusy(true);
    setError('');
    try {
      await api('/mappings/' + item.id + '/review', json('POST', { decision, classification, note }));
      onReview();
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return <div className="review-form">
    <label>Reviewer classification<select value={classification} onChange={event => setClassification(event.target.value as Classification)}>{classifications.map(value => <option key={value}>{value}</option>)}</select></label>
    <label>Review note<input value={note} maxLength={1200} onChange={event => setNote(event.target.value)}/></label>
    <div className="actions"><button className="primary" disabled={busy} onClick={() => submit('approved')}>Approve</button><button disabled={busy} onClick={() => submit('rejected')}>Reject</button></div>
    <Feedback error={error}/>
  </div>;
}

export function Mappings({ queue, user }: { queue: boolean; user: User }) {
  const [offset, setOffset] = useState(0);
  const [classification, setClassification] = useState('');
  const [status, setStatus] = useState('');
  const [revision, setRevision] = useState(0);
  const [method, setMethod] = useState('cosine');
  const [notice, setNotice] = useState('');
  const [generateError, setGenerateError] = useState('');
  const [busy, setBusy] = useState(false);
  const { data, error, loading } = useApi<PageResult<Mapping>>('/mappings' + query({
    classification, status: queue ? 'pending' : status, offset, limit: PAGE_SIZE,
  }), revision);
  const canReview = user.role === 'administrator' || user.role === 'reviewer';
  const canGenerate = user.role === 'administrator' || user.role === 'analyst';
  async function generate() {
    setBusy(true);
    setNotice('');
    setGenerateError('');
    try {
      const result = await api<{ created: number }>('/mappings/generate', json('POST', { method }));
      setNotice(`${result.created} new comparisons generated.`);
      setOffset(0);
      setRevision(value => value + 1);
    } catch (problem) {
      setGenerateError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return <Panel title={queue ? 'Pending comparisons' : 'Cross-framework comparisons'}>
    <div className="toolbar">
      <label>Classification<select value={classification} onChange={event => { setClassification(event.target.value); setOffset(0); }}><option value="">All classifications</option>{classifications.map(value => <option key={value}>{value}</option>)}</select></label>
      {!queue && <label>Status<select value={status} onChange={event => { setStatus(event.target.value); setOffset(0); }}><option value="">All statuses</option><option>pending</option><option>approved</option><option>rejected</option></select></label>}
      {!queue && canGenerate && <><label>Similarity method<select value={method} onChange={event => setMethod(event.target.value)}><option value="cosine">Normalized token cosine</option><option value="jaccard">Keyword Jaccard</option><option value="embedding">Local embeddings</option></select></label><button className="primary" disabled={busy} onClick={generate}>{busy ? 'Comparing…' : 'Generate mappings'}</button></>}
    </div>
    {notice && <p role="status" className="feedback">{notice}</p>}
    <Feedback error={generateError || error} loading={loading} empty={data?.total === 0 ? 'No comparisons match these filters.' : undefined}/>
    <div className="mapping-list">{data?.items.map(item => <article className="mapping" key={item.id}>
      <div className="mapping-header"><Status>{item.status}</Status><strong>{percent(item.score)} similarity</strong><span className="muted">Suggested {item.suggestion} · {item.method}</span>{item.classification && <span>Reviewed as {item.classification}</span>}</div>
      <div className="evidence-grid">{[item.left, item.right].map(criterion => <div key={criterion.id}>
        <small>{criterion.framework} · {criterion.code}</small><p>{criterion.requirement}</p>
        <blockquote>{criterion.quote}</blockquote><Source item={criterion}/>
      </div>)}</div>
      {canReview && <ReviewForm item={item} onReview={() => { setOffset(0); setRevision(value => value + 1); }}/>}
    </article>)}</div>
    <Pager offset={offset} total={data?.total ?? 0} onChange={setOffset}/>
  </Panel>;
}

export function Assistant() {
  const [answer, setAnswer] = useState<{ answer: string; citations: Criterion[] }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function ask(event: FormEvent<HTMLFormElement>) {
    const values = formValues(event);
    setBusy(true);
    setError('');
    setAnswer(undefined);
    try {
      setAnswer(await api('/assistant', json('POST', values)));
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return <Panel title="Ask about your documents">
    <form onSubmit={ask} className="stack form-width">
      <label>Question<textarea name="question" minLength={3} maxLength={400} required placeholder="What are the requirements for audit logs?"/></label>
      <button className="primary fit" disabled={busy}>{busy ? 'Searching sources…' : 'Find evidence'}</button>
    </form>
    <Feedback error={error}/>
    {answer && <div className="answer" aria-live="polite"><p>{answer.answer}</p>{answer.citations.map(item => <div key={item.id}><blockquote>{item.quote}</blockquote><Source item={item}/></div>)}</div>}
  </Panel>;
}

export function Evaluations() {
  const { data, loading, error } = useApi<{items: Evaluation[]}>('/evaluations');
  return <Panel title="Benchmark results">
    <Feedback loading={loading} error={error} empty={data?.items.length === 0 ? 'Run the benchmark with --persist to display measured results here.' : undefined}/>
    {!!data?.items.length && <div className="table-scroll"><table>
      <thead><tr><th>Run (UTC)</th><th>Method</th><th>Metric</th><th>Result</th></tr></thead>
      <tbody>{data.items.map(item => <tr key={item.run + item.method + item.metric}><td><time dateTime={item.run}>{runDate.format(new Date(item.run))}</time></td><td>{item.method}</td><th scope="row">{item.metric.replaceAll('_', ' ')}</th><td>{item.metric.endsWith('_ms') ? item.value.toFixed(2) + ' ms' : percent(item.value)}</td></tr>)}</tbody>
    </table></div>}
  </Panel>;
}

export function Accounts() {
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const values = formValues(event);
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const account = await api<User>('/users', json('POST', values));
      setMessage(`Created ${account.email} (${account.role}).`);
      form.reset();
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return <Panel title="Create an account"><form className="stack form-width" onSubmit={submit}>
    <label>Email<input type="email" name="email" required maxLength={254}/></label>
    <label>Temporary password<input type="password" name="password" autoComplete="new-password" minLength={12} maxLength={128} required/></label>
    <div className="stack-field"><label htmlFor="account-role">Role</label><select id="account-role" name="role"><option>analyst</option><option>reviewer</option><option>administrator</option></select></div>
    <button className="primary fit" disabled={busy}>Create account</button>
    <Feedback error={error}/>{message && <p role="status">{message}</p>}
  </form></Panel>;
}
