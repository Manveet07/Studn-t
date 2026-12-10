export default function NotFoundPage() {
  return (
    <main className="sx-room sx-room--center">
      <h1 className="sx-room__title">Page not found</h1>
      <p className="sx-muted">The page you requested does not exist.</p>
      <a className="sx-btn sx-btn--primary" href="/index.html">Go home</a>
    </main>
  );
}
