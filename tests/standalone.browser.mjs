// Browser-only app acceptance tests. Run in an empty temporary standalone session:
// const tests = await import('./tests/standalone.browser.mjs');
// await tests.runStandaloneTests();
// OS installation and physical safe-area behaviour still need real devices.
export async function runStandaloneTests() {
  const results = [];
  const record = (test, passed, detail = null) => results.push({ test, passed: Boolean(passed), detail });
  const dialog = document.getElementById('app-menu-dialog');
  const opener = document.getElementById('app-menu-open');
  const close = document.getElementById('app-menu-close');
  const action = name => document.querySelector('[data-app-panel="' + name + '"]');
  const tick = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const snapshot = InfiniCalcSession.capture();
  try {
    record('app header is visible in standalone mode', !document.getElementById('app-shell-header').hidden);
    record('website header and install panel stay out of the app', getComputedStyle(document.querySelector('.page-header')).display === 'none' && getComputedStyle(document.getElementById('app-install')).display === 'none');
    record('approved icon is reused by app header', document.querySelector('#app-brand-mark img')?.getAttribute('src') === 'assets/icons/icon-192.png');
    record('three-dot control has an accessible name and 44px target', opener.getAttribute('aria-label') === 'Open application menu' && opener.getBoundingClientRect().width >= 44 && opener.getBoundingClientRect().height >= 44);
    record('primary calculator keeps raised casing and button shadows', getComputedStyle(document.getElementById('calculator')).boxShadow !== 'none' && getComputedStyle(document.querySelector('.fx-number-keypad button')).boxShadow !== 'none');
    opener.click(); await tick();
    record('overflow opens an actual modal dialog', dialog.open && dialog.matches(':modal'));
    record('overflow starts with a focused Close control', document.activeElement === close);
    record('all four app tasks are available', ['instructions','functions','about','updates'].every(name => Boolean(action(name))));
    action('instructions').click(); await tick();
    record('instructions are relocated rather than duplicated', document.querySelectorAll('.calculator-notes').length === 1 && document.getElementById('app-panel-instructions').contains(document.querySelector('.calculator-notes')));
    record('original expression and calculator help IDs remain present', Boolean(document.getElementById('expression-help')) && Boolean(document.getElementById('calculator-help')));
    record('app instructions explain the alternate functions menu', document.getElementById('expression-help').textContent.includes('More functions'));
    document.getElementById('app-menu-back').click(); action('about').click(); await tick();
    record('About displays the actual bundle version', document.getElementById('app-about-version').textContent.includes(INFINICALC_RELEASE.version));
    record('temporary development marker is retained in About', document.getElementById('app-about-marker').textContent.includes('PWA Update Test – Version 2'));
    document.getElementById('app-menu-back').click(); action('functions').click(); await tick();
    const alternates = [...document.querySelectorAll('#app-more-functions .alternate-select')];
    record('all 35 existing alternate selectors remain available', alternates.length === 35);
    record('alternate selectors retain choices and accessible labels', alternates.every(select => select.options.length >= 2 && select.getAttribute('aria-label')));
    record('alternate selectors have 44px menu targets', alternates.every(select => select.getBoundingClientRect().height >= 44));
    record('alternate rows no longer stretch the physical keypad', document.querySelectorAll('#calculator .alternate-select').length === 0);
    record('instructions, About and function panels do not mutate calculation state', JSON.stringify(InfiniCalcSession.capture()) === JSON.stringify(snapshot));
    close.click(); await tick();
    record('closing the app menu returns focus to overflow', !dialog.open && document.activeElement === opener);
    const rect = document.getElementById('calculator').getBoundingClientRect();
    const keys = [...document.querySelectorAll('#calculator button,#calculator select')].map(node => ({ node, rect: node.getBoundingClientRect() }));
    record('every primary key keeps a 24px target', keys.every(({rect}) => rect.width >= 23.99 && rect.height >= 23.99));
    record('all primary controls remain inside the casing', keys.every(({rect:r}) => r.left >= rect.left && r.right <= rect.right + 1 && r.top >= rect.top && r.bottom <= rect.bottom + 1));
    record('LCD remains available and internally scrollable', document.querySelector('.display-panel').getBoundingClientRect().height >= 56 && getComputedStyle(document.getElementById('screen-context')).overflowY === 'auto');
    record('visible calculation result stays inside the LCD', (() => { const r = document.querySelector('.result-row').getBoundingClientRect(), d = document.querySelector('.display-panel').getBoundingClientRect(); return r.top >= d.top && r.bottom <= d.bottom + 1; })());
    record('page retains zoom accessibility', !/user-scalable\s*=\s*no|maximum-scale|minimum-scale/.test(document.querySelector('meta[name=viewport]').content));
  } finally {
    if (dialog.open) close.click();
    InfiniCalcSession.restore(snapshot);
  }
  console.table(results.map(({test,passed}) => ({test,passed})));
  return results;
}
