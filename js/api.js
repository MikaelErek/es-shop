// Клиент API. Если сервер недоступен (статика, PHP не запущен, вместо JSON пришёл HTML),
// каталог автоматически берётся из window.EC_FALLBACK, в консоль идёт предупреждение.
const Api = (() => {
  const BASE = 'api/';
  let offline = false;
  let warned = false;

  function goOffline(reason) {
    offline = true;
    if (!warned) {
      warned = true;
      console.warn('[ЭлектроКомпонент] Бэкенд недоступен, работаю на локальных данных (' + reason + ')');
    }
  }

  // Ответ считается валидным только если это JSON; иначе кидаем сетевую ошибку
  async function request(url, options) {
    let res;
    try { res = await fetch(url, options); }
    catch (e) { const err = new Error('network'); err.network = true; throw err; }
    if (!(res.headers.get('content-type') || '').includes('application/json')) {
      const err = new Error('not-json'); err.network = true; throw err;
    }
    const data = await res.json();
    if (!res.ok) {
      const err = new Error(data.message || 'Ошибка сервера');
      err.status = res.status; err.data = data;
      throw err;
    }
    return data;
  }

  // Локальная фильтрация: те же правила, что в api/products.php
  function localFilter(list, f) {
    const q = String(f.search || '').trim().toLowerCase();
    const has = v => v !== '' && v != null;
    return list.filter(p =>
      (!has(f.category) || p.category_id === +f.category) &&
      (!has(f.min_price) || p.price >= +f.min_price) &&
      (!has(f.max_price) || p.price <= +f.max_price) &&
      (!f.in_stock || p.stock > 0) &&
      (!q || (p.name + ' ' + p.short_desc).toLowerCase().includes(q))
    );
  }

  function localCatalog(filters) {
    const fb = window.EC_FALLBACK;
    const catName = new Map(fb.categories.map(c => [c.id, c.name]));
    const all = fb.products.map(p => ({ ...p, currency: 'RUB', category_name: catName.get(p.category_id), model_3d: null }));
    const items = localFilter(all, filters);
    return { items, count: items.length, categories: fb.categories };
  }

  return {
    get offline() { return offline; },

    async products(filters = {}) {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(filters)) {
        if (v === '' || v == null || v === false) continue;
        qs.set(k, v === true ? '1' : v);
      }
      try {
        const data = await request(BASE + 'products.php' + (qs.toString() ? '?' + qs : ''), { cache: 'no-store' });
        offline = false;
        return data;
      } catch (e) {
        if (!e.network && e.status !== 500) throw e;
        goOffline(e.message || 'ошибка сервера');
        return localCatalog(filters);
      }
    },

    session: () => request(BASE + 'account.php?session=1', { cache: 'no-store' }),
    createOrder(payload, preview = false) {
      return request(BASE + 'order.php' + (preview ? '?preview=1' : ''), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload)
      });
    },

    // Хотспоты платы (используется вьюером в части 3)
    board(productId) { return request(BASE + 'board.php?product_id=' + encodeURIComponent(productId)); }
  };
})();