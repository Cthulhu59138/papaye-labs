// Only the canonical launch page has a fallback. Never handle subresources,
// arbitrary routes, commands, API calls, query strings or other origins.
const offlinePage = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#174e40">
<meta name="robots" content="noindex,nofollow">
<title>Hors connexion · Papaye QG</title>
<style>
body{margin:0;background:#faf8f5;color:#30271f;font:1rem/1.6 system-ui,sans-serif}
main{max-width:30rem;margin:12vh auto;padding:1.5rem}
h1,strong{color:#174e40}a{display:inline-block;padding:.8rem 1.2rem;background:#174e40;color:white;border-radius:.6rem;font-weight:600}
a:focus-visible{outline:3px solid #b84320;outline-offset:4px}
</style>
</head>
<body><main>
<strong>Papaye QG</strong>
<h1>Hors connexion</h1>
<p>Le QG est inaccessible. Tes données privées restent masquées.</p>
<p>Une fois la connexion rétablie, consulte le journal avant de renouveler une demande.</p>
<a href="/qg/">Réessayer</a>
</main></body>
</html>`;

self.addEventListener('fetch', event => {
  const {request} = event;
  if (request.method !== 'GET' || request.mode !== 'navigate' ||
      request.url !== self.location.origin + '/qg/') return;

  event.respondWith(fetch(request, {cache: 'no-store'}).catch(() => new Response(offlinePage, {
    status: 503,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff'
    }
  })));
});
