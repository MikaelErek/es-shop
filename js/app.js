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

  // Иконка-заглушка вместо фото (ресурсов не нужно)
  const chip = () => `<svg viewBox="0 0 28 28" aria-hidden="true" focusable="false">
    <rect x="6" y="6" width="16" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="1.6"/>
    <path d="M10 2v4M14 2v4M18 2v4M10 22v4M14 22v4M18 22v4M2 10h4M2 14h4M2 18h4M22 10h4M22 14h4M22 18h4"
          stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`;

  const stockHtml = p => p.stock > 0
    ? `<span class="stock">В наличии: ${p.stock} шт.</span>`
    : `<span class="stock out">Нет в наличии</span>`;

  const cartLines = () => Cart.items
    .map(i => ({ p: state.byId.get(i.id), qty: i.qty }))
    .filter(l => l.p);                       // товар мог исчезнуть из каталога

  const subtotal = lines => lines.reduce((s, l) => s + l.p.price * l.qty, 0);

  // После перерисовки возвращаем фокус на заголовок (для скринридеров и клавиатуры)
  function finishRender(title) {
    document.title = title + ' — ЭлектроКомпонент';
    const h1 = $app.querySelector('h1');
    if (h1) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); }
    window.scrollTo(0, 0);
  }

  async function loadAll() {
    const r = await Api.products({});
    state.byId = new Map(r.items.map(p => [p.id, p]));
    state.categories = r.categories;
  }

  // ---------- роутер ----------
  function route() {
    const [, page, arg] = location.hash.split('/');
    if (page !== 'checkout') { state.step = 1; state.errors = {}; }
    switch (page) {
      case 'product':  return viewProduct(+arg);
      case 'cart':     return viewCart();
      case 'checkout': return viewCheckout();
      case 'done':     return viewDone(decodeURIComponent(arg || ''));
      default:         return viewCatalog();
    }
  }

  // ---------- каталог ----------
  let reqId = 0;                       // защита от «гонки» ответов при быстром вводе

  function viewCatalog() {
    const f = state.filters;
    $app.innerHTML = `
      <h1>Каталог электронных компонентов</h1>
      <div id="offline-note"></div>
      <form id="filters" class="filters" role="search" aria-label="Фильтры каталога">
        <label class="field grow">Поиск
          <input type="search" name="search" value="${esc(f.search)}" placeholder="Например, ESP32"></label>
        <label class="field">Категория
          <select name="category"><option value="">Все</option>
            ${state.categories.map(c => `<option value="${c.id}"${String(c.id) === String(f.category) ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select></label>
        <label class="field">Цена от, ₽
          <input type="number" name="min_price" min="0" step="10" inputmode="numeric" value="${esc(f.min_price)}"></label>
        <label class="field">Цена до, ₽
          <input type="number" name="max_price" min="0" step="10" inputmode="numeric" value="${esc(f.max_price)}"></label>
        <label class="check"><input type="checkbox" name="in_stock"${f.in_stock ? ' checked' : ''}> Только в наличии</label>
        <button type="button" class="btn btn-ghost" data-action="reset-filters">Сбросить</button>
      </form>
      <p id="found" class="muted" aria-live="polite"></p>
      <div id="list" class="grid"></div>`;
    finishRender('Каталог');
    refreshList();
  }

  async function refreshList() {
    const my = ++reqId;
    const $list = document.getElementById('list');
    if (!$list) return;
    $list.setAttribute('aria-busy', 'true');
    let res;
    try { res = await Api.products(state.filters); }
    catch (e) {
      if (my === reqId) $list.innerHTML = `<p class="error" role="alert">${esc(e.message)}</p>`;
      return;
    }
    if (my !== reqId || !document.getElementById('list')) return;   // устаревший ответ

    document.getElementById('offline-note').innerHTML = Api.offline
      ? `<div class="note"><strong>Демо-режим без сервера</strong>Показан локальный каталог. Запустите PHP-сервер, чтобы работать с MySQL.</div>` : '';
    document.getElementById('found').textContent = `Найдено товаров: ${res.items.length}`;

    $list.innerHTML = res.items.length ? res.items.map(p => `
      <article class="card">
        <div class="card-visual">${chip()}</div>
        <div class="card-body">
          <span class="card-cat">${esc(p.category_name)}</span>
          <h2 class="card-title"><a href="#/product/${p.id}">${esc(p.name)}</a></h2>
          <p class="card-desc">${esc(p.short_desc)}</p>
          <div class="price">${money(p.price, p.currency)}</div>
          ${stockHtml(p)}
          <button class="btn" data-action="add" data-id="${p.id}"${p.stock ? '' : ' disabled'}
                  aria-label="В корзину: ${esc(p.name)}">В корзину</button>
        </div>
      </article>`).join('') : `
      <div class="empty" style="grid-column:1/-1">
        <h2>Ничего не найдено</h2>
        <p class="muted">Попробуйте изменить запрос или сбросить фильтры.</p>
        <button class="btn btn-outline" data-action="reset-filters">Сбросить фильтры</button>
      </div>`;
    $list.removeAttribute('aria-busy');
  }

  function readFilters() {
    const fd = new FormData(document.getElementById('filters'));
    state.filters = {
      search: String(fd.get('search') || ''), category: String(fd.get('category') || ''),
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
      <p class="crumbs"><a href="#/">← Каталог</a> / ${esc(p.category_name)}</p>
      <div class="product">
        <div class="product-visual">${chip()}</div>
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
          ${specs ? `<h2 style="margin-top:24px">Характеристики</h2><table class="specs"><tbody>${specs}</tbody></table>` : ''}
        </section>
      </div>`;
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
  function viewCart() {
    const lines = cartLines();
    if (!lines.length) {
      $app.innerHTML = `<h1>Корзина</h1>
        <div class="empty"><h2>Корзина пуста</h2>
          <p class="muted">Добавьте плату или датчик из каталога.</p>
          <a class="btn" href="#/">Перейти в каталог</a></div>`;
      return finishRender('Корзина');
    }
    $app.innerHTML = `<h1>Корзина</h1>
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
          <p class="muted">Доставка рассчитывается на следующем шаге.</p>
          <a class="btn btn-block" href="#/checkout">Оформить заказ</a>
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
      <div class="sum-row"><span>Доставка: ${d.label}</span><span>${money(d.cost)}</span></div>
      <div class="sum-row sum-total"><span>Итого</span><span>${money(sub + d.cost)}</span></div>
    </aside>`;
  }

  function viewCheckout() {
    const lines = cartLines();
    if (!lines.length) { location.hash = '#/cart'; return; }
    state.step === 1 ? stepContacts(lines) : stepPayment(lines);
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
    $app.innerHTML = `<h1>Оформление заказа</h1>${steps()}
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
    finishRender('Оформление');
    const bad = $app.querySelector('[aria-invalid="true"]');
    if (bad) bad.focus();
  }

  function stepPayment(lines) {
    $app.innerHTML = `<h1>Оплата</h1>${steps()}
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
      const r = RULES[n](state.form[n]);
      if (r !== true) state.errors[n] = r;
    }
    if (Object.keys(state.errors).length) { toast('Проверьте выделенные поля'); return viewCheckout(); }
    state.step = 2;
    viewCheckout();
  }

  // Локальное оформление: только если сервера нет вообще
  function localOrder(lines) {
    const d = DELIVERY[state.form.delivery_method];
    return {
      public_number: `EC-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 1e6)).padStart(6, '0')}`,
      total: subtotal(lines) + d.cost, currency: 'RUB', local: true
    };
  }

  async function submitPayment(form) {
    state.form.payment_method = String(new FormData(form).get('payment_method') || 'demo_card');
    const btn = document.getElementById('pay-btn');
    const err = document.getElementById('pay-error');
    btn.disabled = true; btn.textContent = 'Оформляем…'; err.textContent = '';
    const lines = cartLines();
    // Цену не отправляем: сервер возьмёт её из БД
    const payload = { ...state.form, items: Cart.items.map(i => ({ product_id: i.id, qty: i.qty })) };
    try {
      let res;
      try { res = await Api.createOrder(payload); }
      catch (e) {
        if (!e.network) throw e;
        console.warn('[заказ] Сервер недоступен, заказ оформлен локально и не сохранён в БД');
        res = localOrder(lines);
      }
      state.lastOrder = { ...res, email: state.form.email, items: lines.map(l => ({ name: l.p.name, qty: l.qty })) };
      Cart.clear();
      state.form = { delivery_method: 'pickup', payment_method: 'demo_card' };
      location.hash = '#/done/' + encodeURIComponent(res.public_number);
    } catch (e) {
      btn.disabled = false; btn.textContent = 'Подтвердить заказ (демо)';
      if (e.status === 422 && e.data?.fields) {          // ошибки валидации с сервера
        state.errors = e.data.fields; state.step = 1;
        toast('Сервер отклонил данные, исправьте поля');
        return viewCheckout();
      }
      if (e.status === 409) {                            // остатки изменились
        await loadAll();
        toast(e.message);
        location.hash = '#/cart';
        return;
      }
      err.textContent = e.message || 'Не удалось оформить заказ';
    }
  }

  // ---------- подтверждение ----------
  function viewDone(number) {
    const o = state.lastOrder && state.lastOrder.public_number === number ? state.lastOrder : null;
    $app.innerHTML = `<section class="done">
      <h1>Заказ оформлен</h1>
      <p>Номер вашего заказа:</p>
      <div class="order-no">${esc(number || '—')}</div>
      ${o ? `<p>Сумма: <strong>${money(o.total, o.currency)}</strong>. Подтверждение придёт на ${esc(o.email)}.</p>
             <p class="muted">${o.items.map(i => esc(i.name) + ' × ' + i.qty).join(', ')}</p>
             ${o.local ? '<div class="note"><strong>Заказ не сохранён на сервере</strong>Магазин работает в статическом режиме.</div>' : ''}` : ''}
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
      const aside = $app.querySelector('aside.panel');
      if (aside) aside.outerHTML = summaryHtml(cartLines());
    }
  });
  $app.addEventListener('submit', e => {
    e.preventDefault();
    if (e.target.id === 'contacts') submitContacts(e.target);
    if (e.target.id === 'payment') submitPayment(e.target);
  });

  $app.addEventListener('click', e => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const id = +el.dataset.id;
    const p = state.byId.get(id);
    if (!p && !['reset-filters', 'clear-cart', 'back-step'].includes(el.dataset.action)) {
      toast('Товар больше недоступен');
      return;
    }
    switch (el.dataset.action) {
      case 'add': {
        const qtyInput = document.getElementById('qty');
        const want = qtyInput ? Math.max(1, parseInt(qtyInput.value, 10) || 1) : 1;
        const added = Cart.add(id, want, p.stock);
        toast(added ? `Добавлено: ${p.name}` : 'Больше нет на складе');
        break;
      }
      case 'inc': Cart.setQty(id, (Cart.items.find(i => i.id === id)?.qty || 0) + 1, p.stock); viewCart(); refocus(el); break;
      case 'dec': Cart.setQty(id, (Cart.items.find(i => i.id === id)?.qty || 2) - 1, p.stock); viewCart(); refocus(el); break;
      case 'remove': Cart.remove(id); viewCart(); toast('Товар удалён'); break;
      case 'clear-cart': Cart.clear(); viewCart(); break;
      case 'open3d': open3d(p, el); break;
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

  document.addEventListener('cart:change', () => { $count.textContent = Cart.count(); });
  window.addEventListener('hashchange', route);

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