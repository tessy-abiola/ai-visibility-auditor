import { useEffect, useMemo, useState } from 'react';

const api = async (path, options = {}) => {
  const token = localStorage.getItem('auditor-token');
  const res = await fetch(path, {
    ...options,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(options.headers || {}) }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
};

function ScoreRing({ score }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setShown(score); return; }
    let frame; const start = performance.now();
    const tick = (now) => {
      const t = Math.min((now - start) / 1100, 1);
      setShown(Math.round(score * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [score]);
  const r = 52, c = 2 * Math.PI * r;
  return (
    <div className="ring" role="img" aria-label={`Score ${score} out of 100`}>
      <svg viewBox="0 0 128 128">
        <circle cx="64" cy="64" r={r} className="ring-bg" />
        <circle cx="64" cy="64" r={r} className="ring-value" strokeDasharray={c}
          strokeDashoffset={c - (shown / 100) * c} />
      </svg>
      <div className="ring-text"><strong>{shown}</strong><span>/ 100</span></div>
    </div>
  );
}

export default function App() {
  const [url, setUrl] = useState('');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [user, setUser] = useState(() => { try { return JSON.parse(localStorage.getItem('auditor-user') || 'null'); } catch { return null; } });
  const [history, setHistory] = useState([]);
  const [copied, setCopied] = useState(false);

  const loadHistory = async () => {
    if (!localStorage.getItem('auditor-token')) return;
    try { setHistory((await api('/api/audits')).audits); } catch { /* session may have expired */ }
  };
  useEffect(() => {
    loadHistory();
    const shared = new URLSearchParams(location.search).get('report');
    if (shared) api(`/api/audits/${shared}`).then(setReport).catch(e => setError(e.message));
  }, []);

  const runAudit = async (e) => {
    e.preventDefault(); setLoading(true); setError(''); setCopied(false);
    try {
      const data = await api('/api/audits', { method: 'POST', body: JSON.stringify({ url }) });
      setReport(data); setFilter('all');
      history.replaceState(null, '', `?report=${data.id}`);
      loadHistory();
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  };

  const signInDemo = async () => {
    setError('');
    try {
      const data = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: 'demo@edvaron.test', password: 'demo1234' }) });
      localStorage.setItem('auditor-token', data.token);
      localStorage.setItem('auditor-user', JSON.stringify(data.user));
      setUser(data.user); loadHistory();
    } catch (err) { setError(err.message); }
  };
  const signOut = () => {
    localStorage.removeItem('auditor-token'); localStorage.removeItem('auditor-user');
    setUser(null); setHistory([]);
  };
  const openHistory = async (id) => {
    try { setReport(await api(`/api/audits/${id}`)); history.replaceState(null, '', `?report=${id}`); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    catch (err) { setError(err.message); }
  };

  const visibleChecks = useMemo(() => !report ? [] :
    report.checks.filter(c => filter === 'all' || c.status === filter), [report, filter]);

  return (
    <div className="shell"><a className="skip-link" href="#main">Skip to main content</a>
      <header className="topbar">
        <div className="brand"><img className="brand-logo" src="/edvaron-symbol.svg" alt="Edvaron logo" /><div><strong>AI Visibility Auditor</strong><small>by Edvaron · SEO · AEO · GEO</small></div></div>
        {user ? <div className="account"><span>{user.name}</span><button type="button" className="ghost" onClick={signOut}>Sign out</button></div>
          : <button type="button" className="ghost" onClick={signInDemo}>Use demo account</button>}
      </header>

      <main id="main" tabIndex="-1">
        <section className="hero">
          <p className="eyebrow">Can search engines and AI tools understand your business?</p>
          <h1>Find out why your website is not being found, understood or cited.</h1>
          <p className="lede">Enter a website. The auditor checks discoverability, content clarity, structured data and AI readiness, then gives you the fixes in priority order.</p>
          <form className="audit-form" onSubmit={runAudit} aria-busy={loading}>
            <label className="sr-only" htmlFor="url">Website address</label>
            <input id="url" type="text" inputMode="url" autoComplete="url" autoCapitalize="none" spellCheck="false" aria-describedby="url-hint" value={url} onChange={e => setUrl(e.target.value)} placeholder="yourbusiness.com" required />
            <button type="submit" disabled={loading}>{loading ? 'Auditing…' : 'Run free audit'}</button>
          </form>
          <p id="url-hint" className="url-hint">Enter a public website address. You do not need to type https://</p>
          {loading && <p className="status" role="status">Auditing your website. This usually takes a few seconds.</p>}
          <div className="examples">Try:
            {['edvaron.netlify.app', 'testimony-abiola.netlify.app', 'example.com'].map(site =>
              <button key={site} type="button" className="chip" aria-label={`Use example website ${site}`} onClick={() => setUrl(site)}>{site}</button>)}
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="hero-stats">
            <div><strong>20</strong><span>weighted checks</span></div>
            <div><strong>5</strong><span>visibility categories</span></div>
            <div><strong>1</strong><span>priority fix list</span></div>
          </div>
          {!user && <p className="note">Guest audits work immediately. Use the demo account to save your audit history.</p>}
        </section>

        {history.length > 0 && (
          <section className="panel">
            <h2>Saved audits</h2>
            <div className="history">
              {history.map(item => (
                <button type="button" key={item.id} aria-label={`Open saved audit for ${item.hostname}, score ${item.score} out of 100`} onClick={() => openHistory(item.id)}>
                  <span>{item.hostname}</span><strong>{item.score}</strong>
                  <small>{new Date(item.created_at).toLocaleDateString()}</small>
                </button>
              ))}
            </div>
          </section>
        )}

        {report && (
          <>
            <section className="panel report-head">
              <ScoreRing score={report.score} />
              <div>
                <p className="eyebrow">{report.hostname}</p>
                <h2>{report.grade} AI visibility</h2>
                <p>{report.summary.passed} checks passed, {report.summary.warnings} need attention and {report.summary.failed} failed, out of {report.summary.totalChecks} checks. Homepage responded in {report.responseMs}ms.</p>
                <div className="actions">
                  <button type="button" className="secondary" onClick={async () => { try { await navigator.clipboard.writeText(location.href); setCopied(true); } catch { setError('Copying was blocked by the browser. Copy the address from the browser bar to share this report.'); } }}>
                    {copied ? 'Report link copied' : 'Copy shareable report link'}
                  </button>
                  <a className="secondary link-button" href={report.finalUrl} target="_blank" rel="noreferrer" aria-label={`Open ${report.hostname} in a new tab`}>Open website</a>
                </div>
              </div>
              <div className="categories">
                {report.categories.map(cat => (
                  <div key={cat.name}><div className="cat-row"><span>{cat.name}</span><strong>{cat.score}</strong></div>
                    <div className="bar" role="progressbar" aria-label={`${cat.name} score`} aria-valuemin="0" aria-valuemax="100" aria-valuenow={cat.score}><span style={{ width: `${cat.score}%` }} /></div>
                    <small>{cat.passed} of {cat.total} checks passed</small></div>
                ))}
              </div>
            </section>

            <section className="panel">
              <h2>Fix these first</h2>
              {report.priorityFixes.length === 0 ? <p>Excellent. No priority fixes were found.</p> : (
                <ol className="fixes">
                  {report.priorityFixes.map(fix => (
                    <li key={fix.id}><span className={`badge ${fix.status}`}>{fix.priority}</span>
                      <div><strong>{fix.label}</strong><p>{fix.fix}</p><small>{fix.evidence}</small></div></li>
                  ))}
                </ol>
              )}
            </section>

            <section className="panel">
              <div className="section-head"><h2>All checks</h2>
                <div className="filters" role="group" aria-label="Filter checks by result">
                  {[['all', 'All'], ['pass', 'Passed'], ['warn', 'Warnings'], ['fail', 'Failed']].map(([value, label]) =>
                    <button type="button" key={value} aria-pressed={filter === value} className={filter === value ? 'active' : ''} onClick={() => setFilter(value)}>{label}</button>)}
                </div>
              </div>
              <div className="checks">
                {visibleChecks.map(c => (
                  <article key={c.id} className="check-card">
                    <div className="check-top"><span className={`badge ${c.status}`}>{c.status === 'pass' ? 'Pass' : c.status === 'warn' ? 'Warning' : 'Fail'}</span><small>{c.category} · {c.points}/{c.max} pts</small></div>
                    <h3>{c.label}</h3><p>{c.evidence}</p>
                    {c.status !== 'pass' && <p className="fix"><strong>Fix:</strong> {c.fix}</p>}
                  </article>
                ))}
              </div>
            </section>
          </>
        )}

        <section className="how">
          <article><h2>1. Discoverability</h2><p>Indexing, robots.txt, sitemap, canonical URLs and internal linking.</p></article>
          <article><h2>2. Content clarity</h2><p>Titles, headings, depth and whether a visitor can tell what you do.</p></article>
          <article><h2>3. AI readiness</h2><p>Structured data, llms.txt, AI crawler rules and answer-ready content.</p></article>
        </section>
      </main>
      <footer>Built by Testimony Abiola · React, Node.js, Express and SQLite · Concept product with seeded demo account, no client data.</footer>
    </div>
  );
}
