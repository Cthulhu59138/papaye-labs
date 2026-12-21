// The browser supplies a single-use prompt. Keep it outside the login form
// and the narrow mobile toolbar, even when the dashboard replaces its shell.
function installation(app) {
  let prompt;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button text';
  button.textContent = 'Installer Papaye QG';

  function place() {
    if (prompt && !button.isConnected)
      app.querySelector('.login-card, .workspace-body')?.append(button);
  }
  const observer = new MutationObserver(place);
  function clear() {
    observer.disconnect();
    prompt = null;
    button.remove();
  }
  button.addEventListener('click', async () => {
    if (!prompt) return;
    const invitation = prompt;
    clear();
    try { await invitation.prompt(); }
    catch { /* The browser may have revoked the invitation. */ }
  });
  window.addEventListener('beforeinstallprompt', event => {
    if (!app.isConnected || window.matchMedia('(display-mode: standalone)').matches) return;
    event.preventDefault();
    prompt = event;
    observer.observe(app, {childList: true});
    place();
  });
  window.addEventListener('appinstalled', clear);
  return clear;
}

function start() {
  const app = document.getElementById('app');
  const clearInstall = installation(app);

  function offline() {
    if (!app.isConnected) return;
    clearInstall();
    app.hidden = true;
    // Reuse the dashboard's synchronous purge and cancellation of pending
    // edits. Detach the old shell so a late response cannot reveal it.
    window.dispatchEvent(new Event('pagehide'));
    app.replaceChildren();
    document.title = 'Hors connexion · Papaye QG';
    const main = document.createElement('main');
    main.className = 'boot-screen';
    main.tabIndex = -1;
    main.innerHTML = `<h1>Hors connexion</h1>
      <p role="status">Tes données privées sont masquées. Aucune demande ne sera renvoyée automatiquement.</p>
      <p>Après reconnexion, consulte le journal avant de renouveler une demande.</p>
      <p><a class="button primary" href="/qg/">Réessayer</a></p>`;
    document.body.replaceChildren(main);
    main.focus();
  }

  // Never unhide an old session on "online". Following the plain GET link
  // creates a fresh document that must pass the dashboard's session check.
  window.addEventListener('offline', offline);
  window.addEventListener('pageshow', () => {
    if (navigator.onLine === false) offline();
  });
  if (navigator.onLine === false) return offline();
  if (window.isSecureContext && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('/qg/sw.js', {scope: '/qg/', updateViaCache: 'none'})
      .catch(() => { /* Keep the normal web experience if registration is disabled. */ });
  }
}

start();
