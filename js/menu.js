(() => {
  const mobile = matchMedia('(max-width: 900px)');
  const bar = document.querySelector('.site-header .bar');
  const menu = document.querySelector('#mobile-menu');
  const opener = document.querySelector('#menu-open');
  const nav = bar.querySelector('nav');
  const themes = bar.querySelector('.theme-picker');
  const themeButton = themes.querySelector('summary');
  const root = document.documentElement;
  function showTheme() {
    const radio = themes.querySelector('[value="' + (root.dataset.theme || 'auto') + '"]');
    radio.checked = true;
    themeButton.firstElementChild.replaceWith(radio.nextElementSibling.cloneNode(true));
    themeButton.title = 'Оформление: ' + radio.parentElement.textContent.trim();
    themeButton.setAttribute('aria-label', themeButton.title);
  }
  showTheme();
  themes.addEventListener('change', event => {
    const theme = event.target.value;
    if (theme === 'auto') delete root.dataset.theme;
    else root.dataset.theme = theme;
    showTheme();
    try { localStorage.setItem('es-shop.theme', theme); }
    catch { /* Выбор останется активным до перезагрузки. */ }
  });
  function closeThemePicker() {
    themes.open = false;
    themeButton.focus({ preventScroll: true });
  }
  themes.addEventListener('click', event => {
    if (event.target.matches('input')) closeThemePicker();
  });
  themes.addEventListener('keydown', event => {
    if (event.key === 'Escape' || (event.target.matches('input') && event.key === 'Enter')) {
      event.preventDefault();
      closeThemePicker();
    }
  });
  function dismissTheme(event) {
    // Touching a label can briefly focus the dialog before the radio receives its click.
    if (event.type === 'focusin' && event.target === menu) return;
    if (!themes.contains(event.target)) themes.open = false;
  }
  document.addEventListener('click', dismissTheme);
  document.addEventListener('focusin', dismissTheme);

  const icons = [
    'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',
    'M2 4h3l3 12h11l3-9H6M10 20a1 1 0 1 1-2 0 1 1 0 0 1 2 0M20 20a1 1 0 1 1-2 0 1 1 0 0 1 2 0'
  ];
  nav.querySelectorAll('a').forEach((link,i) => {
    link.insertAdjacentHTML('afterbegin', '<svg class="menu-symbol" aria-hidden="true" viewBox="0 0 24 24"><path d="'+icons[i]+'"/></svg>');
  });

  function close() {
    themes.open = false;
    opener.setAttribute('aria-expanded','false');
    if (menu.open) menu.close();
  }
  function layout() {
    close();
    (mobile.matches ? menu : bar).append(nav,themes);
  }
  opener.onclick = () => {
    const page = location.hash.split('/')[1];
    const current = page==='account' ? '#/account' : ['cart','checkout'].includes(page) ? '#/cart' : '#/';
    for (const link of nav.querySelectorAll('a')) {
      if (link.hash===current) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    }
    opener.setAttribute('aria-expanded','true');
    menu.showModal();
    menu.scrollTop = 0;
  };
  menu.querySelector('button').onclick = close;
  menu.addEventListener('cancel', e => {
    e.preventDefault();
    if (themes.open) themes.open = false;
    else close();
  });
  menu.addEventListener('click', e => {
    if (e.target.closest('a') || (e.target===menu && e.clientX < menu.getBoundingClientRect().left)) close();
  });
  let start;
  menu.addEventListener('touchstart', e => {
    start = e.touches.length===1 ? e.touches[0] : null;
  }, {passive:true});
  menu.addEventListener('touchend', e => {
    if (!start) return;
    const end = e.changedTouches[0];
    const dx = end.clientX-start.clientX;
    if (dx > 65 && dx > 2*Math.abs(end.clientY-start.clientY)) close();
    start = null;
  }, {passive:true});
  window.addEventListener('hashchange', () => { if (menu.open) close(); });
  mobile.addEventListener('change',layout);
  layout();
})();
