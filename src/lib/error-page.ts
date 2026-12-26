// A server failure may be on an auth callback. Keep this document self-contained.
export function renderErrorPage(): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>This page didn’t load</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body { font: 430 19px/1.45 system-ui, -apple-system, sans-serif; background: #FFFFFF; color: #0B0B0B; margin: 0; padding: clamp(1.125rem, 3vw, 2.5rem); }
      .card { max-width: 44rem; }
      svg { display: block; height: 2.75rem; margin: 0 0 3.5rem; }
      h1 { font-size: clamp(2.25rem, 6vw, 4.375rem); font-weight: 800; line-height: 1.05; letter-spacing: -0.03em; margin: 0 0 1rem; }
      p { margin: 0 0 2rem; }
      .actions { display: flex; gap: 0.75rem; flex-wrap: wrap; }
      a, button { padding: 0.875rem 1.5rem; border-radius: 0; font: inherit; font-weight: 750; cursor: pointer; text-decoration: none; border: 3px solid #0B0B0B; }
      .primary { background: #0B0B0B; color: #FFFFFF; }
      .secondary { background: #FFFFFF; color: #0B0B0B; }
      :focus-visible { outline: 3px solid #0B0B0B; outline-offset: 3px; }
    </style>
  </head>
  <body>
    <div class="card">
      <svg viewBox="0 0 34 56" fill="#0B0B0B" aria-hidden="true"><path d="M3 14h6v32H3zM14 0h6v46h-6zM25 8h6v38h-6zM0 50h34v6H0z" /></svg>
      <h1>This page didn’t load</h1>
      <p>Something went wrong on our end. You can try refreshing or head back home.</p>
      <div class="actions">
        <button class="primary" onclick="location.reload()">Try again</button>
        <a class="secondary" href="/">Go home</a>
      </div>
    </div>
  </body>
</html>`;
}
