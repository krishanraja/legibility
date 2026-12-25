// A server failure may be on an auth callback. Keep this document self-contained.
export function renderErrorPage(): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>This page didn't load</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body { font: 430 19px/1.45 system-ui, -apple-system, sans-serif; background: #FFFFFF; color: #0B0B0B; display: grid; place-items: center; min-height: 100vh; margin: 0; padding: 1.5rem; }
      .card { max-width: 36rem; width: 100%; text-align: center; padding: 2rem; }
      h1 { font-size: 2.25rem; font-weight: 800; line-height: 1; letter-spacing: -0.03em; margin: 0 0 1rem; }
      p { margin: 0 0 2rem; }
      .actions { display: flex; gap: 0.75rem; justify-content: center; flex-wrap: wrap; }
      a, button { padding: 0.875rem 1.5rem; border-radius: 0; font: inherit; font-weight: 750; cursor: pointer; text-decoration: none; border: 3px solid #0B0B0B; }
      .primary { background: #0B0B0B; color: #FFFFFF; }
      .secondary { background: #FFFFFF; color: #0B0B0B; }
      :focus-visible { outline: 3px solid #0B0B0B; outline-offset: 3px; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>This page didn't load</h1>
      <p>Something went wrong on our end. You can try refreshing or head back home.</p>
      <div class="actions">
        <button class="primary" onclick="location.reload()">Try again</button>
        <a class="secondary" href="/">Go home</a>
      </div>
    </div>
  </body>
</html>`;
}
