// Приложение: роутинг по location.hash и экраны каталога, карточки, корзины, оформления.
(() => {
  'use strict';

  const SCRIPT_SRC = document.currentScript.src;      // для динамического импорта вьюера
  const $app = document.getElementById('app');
  const $count = document.getElementById('cart-count');
  const $toast = document.getElementById('toast');

  // Ориентировочная стоимость доставки для показа. Окончательную сумму считает сервер.
  const DELIVERY = {
    pickup:  { label: 'Самовывоз', cost: 0 },
    courier: { label: 'Курьер',    cost: 350 },
    post:    { label: 'Почта',     cost: 250 }
  };
  const PAYMENT = {
    demo_card: 'Демо-оплата картой (имитация)',
    cash:      'Наличными при получении',
    invoice:   'Счёт для юрлиц'
  };
  const SPEC_LABELS = {
    mcu: 'Микроконтроллер', freq_mhz: 'Частота, МГц', memory: 'Память', gpio: 'GPIO',
    interfaces: 'Интерфейсы', voltage: 'Напряжение', size_mm: 'Размеры, мм', type: 'Тип', package: 'Корпус'
  };
  const FIELDS = [
    ['customer_name', 'Имя и фамилия', 'text', 'name'],
    ['phone', 'Телефон', 'tel', 'tel'],
    ['email', 'Email', 'email', 'email'],
    ['city', 'Город', 'text', 'address-level2'],
    ['address', 'Адрес', 'text', 'street-address'],
    ['zip', 'Индекс', 'text', 'postal-code']
  ];
  // Правила зеркалят серверные (api/order.php). Возвращают true или текст ошибки.
  const RULES = {
    customer_name: v => (v.length >= 2 && v.length <= 100) || 'Укажите имя (от 2 символов)',
    phone: v => {
      const d = v.replace(/\D/g, '');
      return (/^\+?[0-9\s\-()]{10,20}$/.test(v) && d.length >= 10 && d.length <= 15) || 'Некорректный телефон';
    },
    email: v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) || 'Некорректный email',
    city: v => (v.length >= 2 && v.length <= 100) || 'Укажите город',
    address: v => (v.length >= 5 && v.length <= 255) || 'Укажите адрес (от 5 символов)',
    zip: v => /^\d{5,6}$/.test(v) || 'Индекс — 5 или 6 цифр'
  };

  const state = {
    byId: new Map(), categories: [],
    filters: { search: '', category: '', min_price: '', max_price: '', in_stock: false },
    step: 1, form: { delivery_method: 'pickup', payment_method: 'demo_card' }, errors: {},
    lastOrder: null
  };

  // ---------- утилиты ----------
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (v, cur = 'RUB') => new Intl.NumberFormat('ru-RU', {
    style: 'currency', currency: cur,
    minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2
  }).format(v);

  let toastTimer;
  function toast(msg) {
    $toast.textContent = msg;
    $toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $toast.classList.remove('show'), 3200);
  }

  // Артикул в стиле даташита: префикс категории + номер товара
  const PREFIX = { arduino: 'ARDUINO', esp: 'ESP32', pico: 'RASPBERRY', stm32: 'STM32', ics: 'IC', sensors: 'SENSORS', modules: 'MODULES' };
  const partNo = p => {
    const slug = (state.categories.find(c => c.id === p.category_id) || {}).slug;
    return `${PREFIX[slug] || 'XX'}-${String(p.id).padStart(3, '0')}`;
  };

  // Рисованная микросхема вместо фото: число выводов зависит от GPIO (ресурсов не нужно)
  const chip = p => {
    const gpio = +(p.specs && p.specs.gpio) || 12;
    const side = Math.max(3, Math.min(9, Math.round(gpio / 4)));
    let pins = '';
    for (let i = 0; i < side; i++) {
      const x = 22 + i * (156 / Math.max(side - 1, 1));
      pins += `<path d="M${x} 14v14M${x} 92v14" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>`;
    }
    return `<svg viewBox="0 0 200 120" aria-hidden="true" focusable="false">
      <rect x="10" y="28" width="180" height="64" rx="4" fill="var(--card)" stroke="currentColor" stroke-width="2.5"/>${pins}
      <circle cx="26" cy="44" r="4" fill="currentColor"/>
      <text x="100" y="66" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="12" fill="currentColor">${esc(partNo(p))}</text></svg>`;
  };

  // До трёх ключевых строк характеристик для карточки каталога
  const SPEC_ROWS = [['Ядро', 'mcu'], ['Частота', 'freq_mhz'], ['Питание', 'voltage'], ['Тип', 'type'], ['Корпус', 'package']];
  const cardSpecs = p => SPEC_ROWS
    .filter(([, k]) => p.specs && p.specs[k] != null && p.specs[k] !== '')
    .slice(0, 3)
    .map(([l, k]) => `<dt>${l}</dt><dd>${esc(k === 'freq_mhz' ? p.specs[k] + ' МГц' : p.specs[k])}</dd>`).join('');

  const stockHtml = p => p.stock <= 0
    ? `<span class="stock out">Нет в наличии</span>`
    : p.stock < 10
      ? `<span class="stock low">Осталось ${p.stock} шт.</span>`
      : `<span class="stock">В наличии: ${p.stock} шт.</span>`;

  const cartLines = () => Cart.items
    .map(i => ({ p: state.byId.get(i.id), qty: i.qty }))
    .filter(l => l.p);                       // товар мог исчезнуть из каталога

  const subtotal = lines => lines.reduce((s, l) => s + l.p.price * l.qty, 0);

  // После перерисовки возвращаем фокус на заголовок (для скринридеров и клавиатуры)
  function finishRender(title) {
    document.title = title + ' — ЭлектроКомпонент';
    const h1 = $app.querySelector('h1');
    if (h1) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); }
    window.scrollTo({ top: 0, left: 0, behavior: pageTransition ? 'instant' : 'auto' });
  }

  async function loadAll() {
    const r = await Api.products({});
    acceptCatalog(r, true);
  }

  function acceptCatalog(r, full) {
    if (full) state.byId.clear();
    for (const p of r.items) state.byId.set(p.id, p);
    if (full && !Api.offline) Cart.retain(state.byId);
    state.categories = r.categories;
  }

  // ---------- роутер ----------
  function route(catalogTop = 0) {
    const [, page, arg] = location.hash.split('/');
    if (page !== 'checkout') { state.step = 1; state.errors = {}; }
    switch (page) {
      case 'account': return showAccount($app, arg, {esc, money, PAYMENT, DELIVERY, toast, loadAll});
      case 'product':  return viewProduct(+arg);
      case 'cart':     return openCart();
      case 'checkout': return beginCheckout();
      case 'done':     return viewDone(arg);
      default:         return viewCatalog(catalogTop);
    }
  }

  // ---------- каталог ----------
  let reqId = 0;                       // защита от «гонки» ответов при быстром вводе

  function viewCatalog(restoreTop = 0) {
    const f = state.filters;
    $app.innerHTML = `
      <section class="intro">
        <h1>Платы, датчики,<br>модули — <em>в наличии</em></h1>
        <p>Arduino, ESP32, Pico и STM32. Цена, напряжение и память видны сразу, без открытия карточки.</p>
      </section>
      <div id="offline-note"></div>
      <div class="filters">
        <div class="chips" role="group" aria-label="Фильтр по категории">
          ${[{ id: '', name: 'Все' }, ...state.categories].map(c =>
            `<button type="button" class="chip" data-action="set-cat" data-cat="${c.id}" aria-pressed="${String(c.id) === String(f.category)}">${esc(c.name)}</button>`).join('')}
          <span id="found" class="count" aria-live="polite"></span>
        </div>
        <form id="filters" class="refine" role="search" aria-label="Поиск и цена">
          <label class="field grow">Поиск
            <input type="search" name="search" value="${esc(f.search)}" placeholder="Например, ESP32"></label>
          <label class="field">Цена от, ₽
            <input type="number" name="min_price" min="0" step="10" inputmode="numeric" value="${esc(f.min_price)}"></label>
          <label class="field">Цена до, ₽
            <input type="number" name="max_price" min="0" step="10" inputmode="numeric" value="${esc(f.max_price)}"></label>
          <label class="check"><input type="checkbox" name="in_stock"${f.in_stock ? ' checked' : ''}> Только в наличии</label>
          <button type="button" class="btn btn-ghost" data-action="reset-filters">Сбросить</button>
        </form>
      </div>
      <div id="list" class="grid"></div>`;
    finishRender('Каталог');
    return refreshList(restoreTop);
  }

  async function refreshList(restoreTop = 0) {
    const my = ++reqId;
    const filters = state.filters;
    const full = !Object.values(filters).some(Boolean);
    const $list = document.getElementById('list');
    if (!$list) return;
    $list.setAttribute('aria-busy', 'true');
    let res;
    try { res = await Api.products(filters); }
    catch (e) {
      if (my === reqId) $list.innerHTML = `<p class="error" role="alert">${esc(e.message)}</p>`;
      return;
    }
    if (my !== reqId || !document.getElementById('list')) return;   // устаревший ответ

    acceptCatalog(res, full);
    document.getElementById('offline-note').innerHTML = Api.offline
      ? `<div class="note"><strong>Демо-режим без сервера</strong>Показан локальный каталог. Запустите PHP-сервер, чтобы работать с MySQL.</div>` : '';
    document.getElementById('found').textContent = `${res.items.length} поз.`;

    $list.innerHTML = res.items.length ? res.items.map(p => `
      <article class="card">
        <div class="art">${chip(p)}</div>
        <div class="card-body">
          <h2 class="card-title"><a href="#/product/${p.id}">${esc(p.name)}</a></h2>
          <span class="card-cat">${esc(p.category_name)}</span>
          <dl class="spec">${cardSpecs(p)}</dl>
          <div class="card-foot">
            <div><div class="price">${money(p.price, p.currency)}</div>${stockHtml(p)}</div>
            <button class="btn" data-action="add" data-id="${p.id}"${p.stock ? '' : ' disabled'}
                    aria-label="В корзину: ${esc(p.name)}">В корзину</button>
          </div>
        </div>
      </article>`).join('') : `
      <div class="empty" style="grid-column:1/-1">
        <h2>Ничего не найдено</h2>
        <p class="muted">Попробуйте изменить запрос или сбросить фильтры.</p>
        <button class="btn btn-outline" data-action="reset-filters">Сбросить фильтры</button>
      </div>`;
    $list.removeAttribute('aria-busy');
    // Только после заполнения списка страница достаточно высокая для прокрутки.
    if (restoreTop) window.scrollTo({ top: restoreTop, behavior: 'instant' });
  }

  function readFilters() {
    const fd = new FormData(document.getElementById('filters'));
    state.filters = {
      search: String(fd.get('search') || ''), category: state.filters.category,
      min_price: String(fd.get('min_price') || ''), max_price: String(fd.get('max_price') || ''),
      in_stock: fd.get('in_stock') === 'on'
    };
  }

  // ---------- карточка товара ----------
  function viewProduct(id) {
    const p = state.byId.get(id);
    if (!p) {
      $app.innerHTML = `<div class="empty"><h1>Товар не найден</h1><a class="btn" href="#/">В каталог</a></div>`;
      return finishRender('Не найдено');
    }
    const specs = Object.entries(p.specs || {}).map(([k, v]) =>
      `<tr><th scope="row">${esc(SPEC_LABELS[k] || k)}</th><td>${esc(v)}</td></tr>`).join('');
    $app.innerHTML = `
      <p class="crumbs"><a href="#/">← Каталог</a> / ${esc(p.category_name)} / ${esc(partNo(p))}</p>
      <div class="product">
        <div class="product-visual art"><span class="pn">${esc(partNo(p))}</span>${chip(p)}</div>
        <section aria-labelledby="pt">
          <h1 id="pt">${esc(p.name)}</h1>
          <p>${esc(p.short_desc)}</p>
          <div class="price">${money(p.price, p.currency)}</div>
          ${stockHtml(p)}
          <div class="buy">
            <label class="field">Кол-во
              <input type="number" id="qty" min="1" max="${Math.min(p.stock, 99) || 1}" value="1" inputmode="numeric"${p.stock ? '' : ' disabled'}></label>
            <button class="btn" data-action="add" data-id="${p.id}"${p.stock ? '' : ' disabled'}>В корзину</button>
          </div>
          <button class="btn btn-outline btn-block" data-action="open3d" data-id="${p.id}">
            Посмотреть характеристики в 3D</button>
          ${specs ? `<h2 style="margin-top:24px;font-size:1.25rem">Характеристики</h2><table class="specs"><tbody>${specs}</tbody></table>` : ''}
        </section>
      </div>`;
    renderHardware($app, p, [...state.byId.values()], esc);
    finishRender(p.name);
  }

  // 3D-вьюер грузим лениво: Three.js не нужен, пока пользователь не нажал кнопку
  async function open3d(p, trigger) {
    try {
      const mod = await import(new URL('viewer3d.js', SCRIPT_SRC).href);
      mod.openViewer(p, trigger);
    } catch (e) {
      console.warn('[3D] Вьюер недоступен (нет js/viewer3d.js или страница открыта через file://)', e);
      toast('3D-просмотр недоступен. Откройте магазин через php -S и проверьте js/viewer3d.js.');
    }
  }

  // ---------- корзина ----------
  let promo = null;
  const orderItems = () => Cart.items.map(i => ({ product_id: i.id, qty: i.qty }));
  const eligible = lines => promo && lines.reduce((n, l) => n + l.qty, 0) >= promo.min_qty;
  const discountCents = lines => eligible(lines)
    ? Math.round(Math.round(subtotal(lines) * 100) * promo.percent / 100) : 0;

  function promoRow(lines) {
    if (!promo) return '';
    if (!eligible(lines)) return `<p class="muted">Промокод ${esc(promo.code)} действует от ${promo.min_qty} шт. Скидка пока не применяется.</p>`;
    return `<div class="sum-row"><span>Скидка ${esc(promo.code)} (${promo.percent}%)</span><span>−${money(discountCents(lines) / 100)}</span></div>`;
  }

  function celebratePoliteh() {
    const dialog = document.createElement('dialog');
    dialog.className = 'promo-party';
    dialog.setAttribute('aria-labelledby', 'party-title');
    dialog.innerHTML = `
      <form method="dialog" class="panel">
        <div class="party-stars" aria-hidden="true">✦ ★ ✦</div>
        <h2 id="party-title">Спасибо за внимания!</h2>
        <button class="btn" autofocus>Закрыть</button>
      </form>`;
    document.body.append(dialog);
    const close = () => dialog.close();
    dialog.addEventListener('click', e => { if (e.target === dialog) close(); });
    window.addEventListener('hashchange', close);
    dialog.addEventListener('close', () => {
      window.removeEventListener('hashchange', close);
      dialog.remove();
      document.querySelector('#promo-form button')?.focus({ preventScroll: true });
    }, { once: true });
    dialog.showModal();

    if (reduceMotion()) return;
    const colors = ['#ff874d', '#ffcc4d', '#54dca0', '#87baff', '#ff85ac'];
    for (let i = 0; i < 56; i++) {
      const piece = document.createElement('i');
      piece.setAttribute('aria-hidden', 'true');
      piece.style.left = Math.random() * 100 + '%';
      piece.style.background = colors[i % colors.length];
      dialog.append(piece);
      const drift = Math.random() * 180 - 90;
      piece.animate([
        { transform: 'translateY(0) rotate(0)' },
        { transform: `translate(${drift}px, 110vh) rotate(${360 + Math.random() * 720}deg)` }
      ], { duration: 1400 + Math.random() * 1100, delay: Math.random() * 550 })
        .onfinish = () => piece.remove();
    }
  }

  async function applyPromo(form) {
    if (promo) {
      promo = null;
      return viewCart();
    }
    const button = form.querySelector('button');
    const error = form.querySelector('[role="alert"]');
    const input = form.elements.promo;
    button.disabled = input.readOnly = true;
    error.textContent = '';
    try {
      const result = await Api.createOrder({ promo_code: input.value.trim(), items: orderItems() }, true);
      if (!form.isConnected) return;
      promo = result;
      viewCart();
      if (promo.code.toUpperCase() === 'POLITEH' && eligible(cartLines())) {
        celebratePoliteh();
      }
    } catch (e) {
      error.textContent = e.network ? 'Для проверки промокода нужен сервер.' : e.message;
    } finally {
      button.disabled = input.readOnly = false;
    }
  }

  async function openCart() {
    try { await loadAll(); }
    catch { toast('Не удалось обновить каталог'); }
    if (location.hash === '#/cart') viewCart();
  }

  const unavailable = lines => !lines.length || lines.some(l => l.qty > l.p.stock)
    || lines.length !== Cart.items.length;
  const snapshot = () => JSON.stringify(cartLines().map(({p, qty}) => [p.id, p.price, qty]));

  async function beginCheckout() {
    const before = snapshot();
    try {
      const {user} = await Api.session();
      if (location.hash !== '#/checkout') return;
      if (!user) {
        toast('Войдите в аккаунт для оформления заказа');
        location.hash = '#/account';
        return;
      }
      await loadAll();
      if (location.hash !== '#/checkout') return;
      if (Api.offline) throw Error();
      if (unavailable(cartLines()) || before !== snapshot()) {
        toast('Состав, цена или наличие изменились. Проверьте корзину.');
        location.hash = '#/cart';
        return;
      }
      viewCheckout();
    } catch {
      if (location.hash !== '#/checkout') return;
      toast('Оформление недоступно. Корзина сохранена.');
      location.hash = '#/cart';
    }
  }

  function viewCart() {
    const lines = cartLines();
    if (!lines.length) {
      promo = null;
      $app.innerHTML = `<h1 class="page-title">Корзина</h1>
        <div class="empty"><h2>Корзина пуста</h2>
          <p class="muted">Добавьте плату или датчик из каталога.</p>
          <a class="btn" href="#/">Перейти в каталог</a></div>`;
      return finishRender('Корзина');
    }
    $app.innerHTML = `<h1 class="page-title">Корзина</h1>
      <div class="layout">
        <section class="panel" aria-label="Товары в корзине">
          ${lines.map(({ p, qty }) => `
            <div class="line">
              <div>
                <a class="line-name" href="#/product/${p.id}">${esc(p.name)}</a>
                <div class="muted">${money(p.price, p.currency)} за шт.</div>
                ${qty > p.stock ? `<p class="error">На складе только ${p.stock} шт.</p>` : ''}
              </div>
              <div class="price">${money(p.price * qty, p.currency)}</div>
              <div class="qty" role="group" aria-label="Количество: ${esc(p.name)}">
                <button class="btn btn-outline" data-action="dec" data-id="${p.id}" aria-label="Меньше">−</button>
                <output aria-live="polite">${qty}</output>
                <button class="btn btn-outline" data-action="inc" data-id="${p.id}" aria-label="Больше"${qty >= Math.min(p.stock, 99) ? ' disabled' : ''}>+</button>
              </div>
              <button class="btn btn-ghost" data-action="remove" data-id="${p.id}" aria-label="Удалить ${esc(p.name)}">Удалить</button>
            </div>`).join('')}
        </section>
        <aside class="panel alt" aria-label="Итог">
          <h2>Итого</h2>
          <div class="sum-row"><span>Товары (${Cart.count()} шт.)</span><span>${money(subtotal(lines))}</span></div>
          <form id="promo-form" class="field">
            <label for="promo">Промокод</label>
            <input id="promo" name="promo" maxlength="40" required value="${esc(promo?.code || '')}" ${promo ? 'readonly' : ''}>
            <button class="btn btn-outline" type="submit">${promo ? 'Убрать промокод' : 'Применить'}</button>
            <span role="alert" class="error"></span>
          </form>
          ${promoRow(lines)}
          ${eligible(lines) ? `<div class="sum-row sum-total"><span>Со скидкой</span><span>${money(subtotal(lines) - discountCents(lines) / 100)}</span></div>` : ''}
          <p class="muted">Доставка рассчитывается на следующем шаге.</p>
          ${unavailable(lines) ? '<button class="btn btn-block" disabled>Проверьте наличие товаров</button>'
            : '<a class="btn btn-block" href="#/checkout">Оформить заказ</a>'}
          <button class="btn btn-ghost btn-block" data-action="clear-cart">Очистить корзину</button>
        </aside>
      </div>`;
    finishRender('Корзина');
  }

  // ---------- оформление ----------
  function steps() {
    return `<ol class="steps" aria-label="Шаги оформления">
      <li${state.step === 1 ? ' aria-current="step"' : ''}>1. Данные и доставка</li>
      <li${state.step === 2 ? ' aria-current="step"' : ''}>2. Оплата</li></ol>`;
  }

  function summaryHtml(lines) {
    const d = DELIVERY[state.form.delivery_method] || DELIVERY.pickup;
    const sub = subtotal(lines);
    return `<aside class="panel alt" aria-label="Состав заказа">
      <h2>Ваш заказ</h2>
      ${lines.map(({ p, qty }) => `<div class="sum-row"><span>${esc(p.name)} × ${qty}</span><span>${money(p.price * qty)}</span></div>`).join('')}
      ${promoRow(lines)}
      <div class="sum-row"><span>Доставка: ${d.label}</span><span>${money(d.cost)}</span></div>
      <div class="sum-row sum-total"><span>Итого</span><span>${money(sub + d.cost - discountCents(lines) / 100)}</span></div>
    </aside>`;
  }

  function viewCheckout() {
    const lines = cartLines();
    if (unavailable(lines)) { location.hash = '#/cart'; return; }
    state.step === 1 ? stepContacts(lines) : stepPayment(lines);
  }

  function updateDeliveryFields() {
    for (const name of ['address', 'zip']) {
      const input = document.getElementById('f-' + name);
      input.disabled = state.form.delivery_method === 'pickup';
      input.closest('.field').style.display = input.disabled ? 'none' : '';
    }
  }

  function stepContacts(lines) {
    const field = ([name, label, type, ac]) => {
      const err = state.errors[name];
      return `<div class="field${name === 'address' ? ' span2' : ''}">
        <label for="f-${name}">${label}</label>
        <input id="f-${name}" name="${name}" type="${type}" autocomplete="${ac}" required
               value="${esc(state.form[name] || '')}"
               ${err ? `aria-invalid="true" aria-describedby="e-${name}"` : ''}>
        ${err ? `<p class="error" id="e-${name}">${esc(err)}</p>` : ''}</div>`;
    };
    $app.innerHTML = `<h1 class="page-title">Оформление заказа</h1>${steps()}
      <div class="layout">
        <form id="contacts" class="panel" novalidate>
          <div class="form-grid">${FIELDS.map(field).join('')}</div>
          <fieldset style="margin-top:16px"><legend>Способ доставки</legend>
            ${Object.entries(DELIVERY).map(([k, d]) => `
              <label class="option"><input type="radio" name="delivery_method" value="${k}"${state.form.delivery_method === k ? ' checked' : ''}>
              <span>${d.label} — ${d.cost ? money(d.cost) : 'бесплатно'}</span></label>`).join('')}
          </fieldset>
          <p class="error" id="e-delivery_method">${esc(state.errors.delivery_method || '')}</p>
          <button class="btn" type="submit">Далее: оплата</button>
        </form>
        ${summaryHtml(lines)}
      </div>`;
    updateDeliveryFields();
    finishRender('Оформление');
    const bad = $app.querySelector('[aria-invalid="true"]');
    if (bad) bad.focus();
  }

  let paymentSnapshot;
  let submitting = false;

  function stepPayment(lines) {
    paymentSnapshot = snapshot();
    $app.innerHTML = `<h1 class="page-title">Оплата</h1>${steps()}
      <div class="layout">
        <form id="payment" class="panel" novalidate>
          <!-- Плашка обязательна по ТЗ: оплата только имитируется, полей карты нет -->
          <div class="note" role="note"><strong>Демонстрационный режим, оплата не производится</strong>
            Данные карты не запрашиваются и никуда не передаются.</div>
          <fieldset><legend>Способ оплаты</legend>
            ${Object.entries(PAYMENT).map(([k, l]) => `
              <label class="option"><input type="radio" name="payment_method" value="${k}"${state.form.payment_method === k ? ' checked' : ''}>
              <span>${l}</span></label>`).join('')}
          </fieldset>
          <p class="error" id="pay-error" role="alert"></p>
          <div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:8px">
            <button type="button" class="btn btn-outline" data-action="back-step">← Назад</button>
            <button type="submit" class="btn" id="pay-btn">Подтвердить заказ (демо)</button>
          </div>
        </form>
        ${summaryHtml(lines)}
      </div>`;
    finishRender('Оплата');
  }

  async function submitContacts(form) {
    const fd = new FormData(form);
    FIELDS.forEach(([n]) => { state.form[n] = String(fd.get(n) || '').trim(); });
    state.form.delivery_method = String(fd.get('delivery_method') || 'pickup');
    state.errors = {};
    for (const [n] of FIELDS) {
      if (form.elements[n].disabled) continue;
      const r = RULES[n](state.form[n]);
      if (r !== true) state.errors[n] = r;
    }
    if (Object.keys(state.errors).length) { toast('Проверьте выделенные поля'); return viewCheckout(); }
    state.step = 2;
    viewCheckout();
  }

  async function submitPayment(form) {
    if (submitting) return;
    if (location.hash !== '#/checkout' || paymentSnapshot !== snapshot() || unavailable(cartLines())) {
      toast('Корзина изменилась. Проверьте состав заказа.');
      location.hash = '#/cart';
      return;
    }
    state.form.payment_method = String(new FormData(form).get('payment_method') || 'demo_card');
    const btn = document.getElementById('pay-btn');
    const err = document.getElementById('pay-error');
    btn.disabled = true; btn.textContent = 'Оформляем…'; err.textContent = '';
    const lines = cartLines();
    const items = orderItems();
    const payload = { ...state.form, items, expected_subtotal: Math.round(subtotal(lines) * 100) };
    if (eligible(lines)) {
      payload.promo_code = promo.code;
      payload.expected_discount = discountCents(lines);
    }
    try {
      submitting = true;
      const res = await Api.createOrder(payload);
      if (!res?.public_number) throw Error('Проверьте историю заказов перед повторной попыткой.');
      state.lastOrder = { ...res, items: lines.map(l => ({ name: l.p.name, qty: l.qty })) };
      promo = null;
      if (JSON.stringify(items) === JSON.stringify(orderItems())) Cart.clear();
      for (const {p, qty} of lines) p.stock = Math.max(0, p.stock - qty);
      state.form = { delivery_method: 'pickup', payment_method: 'demo_card' };
      location.hash = '#/done/' + encodeURIComponent(res.public_number);
    } catch (e) {
      btn.disabled = false; btn.textContent = 'Подтвердить заказ (демо)';
      if (['invalid_promo', 'promo_changed'].includes(e.data?.error)) {
        promo = null;
        toast(e.message);
        location.hash = '#/cart';
        return;
      }
      if (e.status === 422 && e.data?.fields) {          // ошибки валидации с сервера
        state.errors = e.data.fields; state.step = 1;
        toast('Сервер отклонил данные, исправьте поля');
        return viewCheckout();
      }
      if (e.status === 401) {
        toast(e.message);
        location.hash = '#/account';
        return;
      }
      if (e.status === 409 || e.data?.error === 'product_not_found') {
        toast(e.message);
        location.hash = '#/cart';
        return;
      }
      err.textContent = e.network || e.status >= 500 || e instanceof SyntaxError
        ? 'Нет подтверждения от сервера. Корзина сохранена. Проверьте историю заказов перед повторной попыткой.'
        : e.message || 'Не удалось оформить заказ';
    } finally {
      submitting = false;
    }
  }

  // ---------- подтверждение ----------
  function viewDone(number) {
    const o = state.lastOrder && state.lastOrder.public_number === number ? state.lastOrder : null;
    if (!o) {
      $app.innerHTML = '<h1>Нет подтверждения заказа</h1><a href="#/account">Проверить историю заказов</a>';
      return finishRender('История заказов');
    }
    $app.innerHTML = `<section class="done">
      <h1>Заказ оформлен</h1>
      <p>Номер вашего заказа:</p>
      <div class="order-no">${esc(number || '—')}</div>
      <p>Сумма: <strong>${money(o.total, o.currency)}</strong>. <a href="#/account">История заказов</a></p>
      <p class="muted">${o.items.map(i => esc(i.name) + ' × ' + i.qty).join(', ')}</p>
      <div class="note" role="note"><strong>Демонстрационный режим, оплата не производится</strong>Это учебный заказ, товар никто не отправит.</div>
      <a class="btn" href="#/">Вернуться в каталог</a></section>`;
    finishRender('Заказ оформлен');
  }

  // ---------- события ----------
  let debounce;
  $app.addEventListener('input', e => {
    if (e.target.form?.id !== 'filters') return;
    readFilters();
    clearTimeout(debounce);
    debounce = setTimeout(refreshList, 250);
  });
  $app.addEventListener('change', e => {
    if (e.target.form?.id === 'filters') { readFilters(); refreshList(); }
    // Смена доставки сразу обновляет сводку на шаге 1
    if (e.target.name === 'delivery_method') {
      state.form.delivery_method = e.target.value;
      updateDeliveryFields();
      const aside = $app.querySelector('aside.panel');
      if (aside) aside.outerHTML = summaryHtml(cartLines());
    }
  });
  $app.addEventListener('submit', e => {
    e.preventDefault();
    if (e.target.id === 'promo-form') applyPromo(e.target);
    if (e.target.id === 'contacts') submitContacts(e.target);
    if (e.target.id === 'payment') submitPayment(e.target);
  });

  $app.addEventListener('click', e => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const id = +el.dataset.id;
    const p = state.byId.get(id);
    if (!p && !['reset-filters', 'clear-cart', 'back-step', 'set-cat'].includes(el.dataset.action)) {
      toast('Товар больше недоступен');
      return;
    }
    switch (el.dataset.action) {
      case 'add': {
        const qtyInput = document.getElementById('qty');
        const want = qtyInput ? Math.max(1, parseInt(qtyInput.value, 10) || 1) : 1;
        const added = Cart.add(id, want, p.stock);
        if (added && added < want) toast(`Добавлено ${added} из ${want} шт. Достигнут доступный лимит.`);
        else toast(added ? `Добавлено: ${p.name}` : 'Больше нет на складе');
        break;
      }
      case 'inc': Cart.setQty(id, (Cart.items.find(i => i.id === id)?.qty || 0) + 1, p.stock); viewCart(); refocus(el); break;
      case 'dec': Cart.setQty(id, (Cart.items.find(i => i.id === id)?.qty || 2) - 1, p.stock); viewCart(); refocus(el); break;
      case 'remove': Cart.remove(id); viewCart(); toast('Товар удалён'); break;
      case 'clear-cart': Cart.clear(); viewCart(); break;
      case 'open3d': open3d(p, el); break;
      case 'set-cat': state.filters.category = el.dataset.cat; viewCatalog(); break;
      case 'back-step': state.step = 1; viewCheckout(); break;
      case 'reset-filters':
        state.filters = { search: '', category: '', min_price: '', max_price: '', in_stock: false };
        viewCatalog();
        break;
    }
  });

  // Возвращаем фокус на ту же кнопку +/− после перерисовки корзины
  function refocus(el) {
    const sel = `[data-action="${el.dataset.action}"][data-id="${el.dataset.id}"]`;
    document.querySelector(sel)?.focus();
  }

  document.addEventListener('cart:change', e => {
    $count.textContent = Cart.count();
    if (!e.detail?.external) return;
    if (location.hash === '#/cart') viewCart();
    if (location.hash === '#/checkout') {
      toast('Корзина изменена в другой вкладке. Проверьте заказ.');
      location.hash = '#/cart';
    }
  });
  const root = document.documentElement;
  const reduceMotion = () => root.dataset.theme === 'contrast' ||
    matchMedia('(prefers-reduced-motion: reduce)').matches;

  let pageTransition;
  let catalogScrollY = 0;
  history.scrollRestoration = 'manual';
  const sections = ['', 'account', 'cart'];
  window.addEventListener('hashchange', event => {
    pageTransition?.skipTransition();
    pageTransition = null;
    delete root.dataset.slide;
    const [, page, id] = location.hash.split('/');
    const from = sections.indexOf(new URL(event.oldURL).hash.split('/')[1] || '');
    const to = sections.indexOf(page || '');
    const switching = from >= 0 && to >= 0 && from !== to;
    const openingProduct = page === 'product' && state.byId.has(+id);
    const returningToCatalog = !page && $app.querySelector('.product');
    if (openingProduct && from === 0) catalogScrollY = window.scrollY;
    const restoreTop = returningToCatalog ? catalogScrollY : 0;
    if (!openingProduct) catalogScrollY = 0;
    if ((!switching && !openingProduct && !returningToCatalog) || !document.startViewTransition ||
        reduceMotion()) {
      route(restoreTop);
      return;
    }
    if (switching) root.dataset.slide = to > from ? 'forward' : 'back';
    const transition = document.startViewTransition(() => {
      if (pageTransition !== transition) return;
      if (switching && page === 'account') window.scrollTo({ top: 0, behavior: 'instant' });
      return route(restoreTop);
    });
    pageTransition = transition;
    transition.finished.finally(() => {
      if (pageTransition !== transition) return;
      pageTransition = null;
      delete root.dataset.slide;
    });
  });

  // ---------- старт ----------
  (async function init() {
    $count.textContent = Cart.count();
    try { await loadAll(); }
    catch (e) {
      console.error('[init]', e);
      $app.innerHTML = `<div class="empty"><h1>Не удалось загрузить каталог</h1><p class="error">${esc(e.message)}</p></div>`;
      return;
    }
    route();
  })();
})();
