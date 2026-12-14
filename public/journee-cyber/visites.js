(() => {
  if (navigator.globalPrivacyControl === true || navigator.doNotTrack === '1') return;
  function countVisiblePage() {
    if (document.visibilityState !== 'visible' || document.prerendering) return;
    document.removeEventListener('visibilitychange',countVisiblePage);
    document.removeEventListener('prerenderingchange',countVisiblePage);
    // A fixed fragment labels the dedicated NFC link, without singling out a tag or person.
    const nfc = location.hash === '#nfc';
    void fetch('https://asus-tuf.tailcd3741.ts.net:8443/api/cyber/visits' + (nfc ? '/nfc' : ''),{
      method:'POST', credentials:'omit', referrerPolicy:'no-referrer',
      redirect:'error', cache:'no-store', keepalive:true,
    }).catch(() => {});
  }
  document.addEventListener('visibilitychange',countVisiblePage);
  document.addEventListener('prerenderingchange',countVisiblePage);
  countVisiblePage();
})();
