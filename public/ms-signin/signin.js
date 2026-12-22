// Microsoft sends the sign-in answer here, inside the popup the app opened (src/lib/msgraph.ts).
// Pass it to the app over a BroadcastChannel (window.opener may be cut off by the sign-in pages),
// take the one-time code out of the address bar, and close.
(() => {
  const p = new URLSearchParams(location.search);
  const answer = {
    state: p.get('state'),
    code: p.get('code'),
    error: p.get('error'),
    description: p.get('error_description'),
  };
  history.replaceState(null, '', location.pathname);
  const msg = document.getElementById('msg');
  if (!answer.state) {
    msg.textContent = 'Nothing to do here. You can close this window.';
    return;
  }
  new BroadcastChannel('ms-signin').postMessage(answer);
  msg.textContent = answer.code ? 'Signed in. You can close this window.' : 'Sign-in didn’t finish. You can close this window.';
  setTimeout(() => window.close(), 400);
})();
