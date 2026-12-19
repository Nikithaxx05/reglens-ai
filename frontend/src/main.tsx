import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api, type User } from './api';
import { Accounts, Assistant, Criteria, Dashboard, Evaluations, Library, Login, Mappings, Upload } from './pages';
import { Brand, Feedback, Icon } from './ui';
import './style.css';

const pages = [
  { id: 'dashboard', title: 'Overview', group: 'Workspace', description: 'Track your frameworks, requirements, and review activity.' },
  { id: 'library', title: 'Document library', group: 'Workspace', description: 'Browse sources and monitor extraction status.' },
  { id: 'upload', title: 'Upload document', group: 'Workspace', description: 'Add a framework source and extract its obligations.' },
  { id: 'criteria', title: 'Criteria explorer', group: 'Workspace', description: 'Search structured requirements and inspect their source evidence.' },
  { id: 'mappings', title: 'Framework mappings', group: 'Analysis', description: 'Compare requirements across frameworks with linked evidence.' },
  { id: 'review', title: 'Review queue', group: 'Analysis', description: 'Review suggested relationships and record a decision.' },
  { id: 'assistant', title: 'Knowledge assistant', group: 'Analysis', description: 'Find source passages that address a regulatory question.' },
  { id: 'evaluation', title: 'Evaluation', group: 'Analysis', description: 'Inspect measured results from the synthetic benchmark.' },
  { id: 'accounts', title: 'Manage accounts', group: 'Administration', description: 'Create accounts and assign workspace roles.' },
];

function Workspace({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [route, setRoute] = useState(location.hash.slice(1));
  const [error, setError] = useState('');
  useEffect(() => {
    function onRoute() { setRoute(location.hash.slice(1)); }
    window.addEventListener('hashchange', onRoute);
    return () => window.removeEventListener('hashchange', onRoute);
  }, []);
  const demo = user.role === 'visitor';
  const canEdit = user.role === 'administrator' || user.role === 'analyst';
  const visible = pages.filter(page => (page.id !== 'upload' || canEdit) &&
    (page.id !== 'accounts' || user.role === 'administrator'));
  const current = visible.find(page => page.id === route) ?? visible[0];
  const content = {
    dashboard: <Dashboard/>, library: <Library canUpload={canEdit}/>, upload: <Upload/>,
    criteria: <Criteria canEdit={canEdit}/>, mappings: <Mappings key="all" user={user} queue={false}/>,
    review: <Mappings key="queue" user={user} queue/>, assistant: <Assistant/>,
    evaluation: <Evaluations/>, accounts: <Accounts/>,
  }[current.id];
  async function logout() {
    try {
      await api('/logout', { method: 'POST' });
      onLogout();
    } catch (problem) {
      setError((problem as Error).message);
    }
  }
  return <div className="shell">
    <a className="skip" href="#workspace-main" onClick={event => {
      event.preventDefault();
      document.getElementById('workspace-main')?.focus();
    }}>Skip to content</a>
    <aside className="sidebar">
      <Brand/>
      <nav aria-label="Workspace navigation">{[...new Set(visible.map(page => page.group))].map(group =>
        <div className="nav-group" key={group}><p>{group}</p>{visible.filter(page => page.group === group).map(page =>
          <a key={page.id} href={'#' + page.id} aria-current={page.id === current.id ? 'page' : undefined}><Icon name={page.id}/>{page.title}</a>)}</div>)}
      </nav>
      <div className="sidebar-footer">Educational prototype</div>
    </aside>
    <div className="app-content">
      <header className="topbar"><span>{demo ? 'Portfolio demo · synthetic data' : 'Regulatory intelligence'}</span><div className="account">
        <span className="avatar" aria-hidden="true">{user.email.slice(0, 2).toUpperCase()}</span>
        <span className="identity">{user.email}<small>{user.role}</small></span>
        {!demo && <button aria-label="Sign out" title="Sign out" onClick={logout}><Icon name="logout"/></button>}
      </div></header>
      <main className="workspace" id="workspace-main" tabIndex={-1}>
        <div className="page-head"><div><h1>{current.title}</h1><p>{current.description}</p></div>
          {current.id === 'dashboard' && canEdit && <a className="primary" href="#upload"><Icon name="upload"/> Upload document</a>}</div>
        <Feedback error={error}/>{content}
      </main>
    </div>
  </div>;
}

function App() {
  const [user, setUser] = useState<User | null>();
  useEffect(() => {
    api<User>('/me').then(setUser, () => setUser(null));
  }, []);
  if (user === undefined) return <Feedback loading/>;
  return user ? <Workspace user={user} onLogout={() => setUser(null)}/> : <Login onLogin={setUser}/>;
}

createRoot(document.getElementById('root')!).render(<App/>);
