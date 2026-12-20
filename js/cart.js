// Корзина: хранится в localStorage как [{id, qty}]. Цены и названия сюда не пишем:
// они берутся из каталога, а итог всё равно пересчитывает сервер.
const Cart = (() => {
  const KEY = 'ec_cart_v1';
  const MAX_QTY = 99;
  let items = load();

  // Данные из localStorage считаем недоверенными: проверяем форму каждой записи
  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(raw)
        ? raw.filter(i => Number.isInteger(i?.id) && Number.isInteger(i?.qty) && i.qty > 0 && i.qty <= MAX_QTY)
        : [];
    } catch { return []; }
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(items)); }
    catch (e) { console.warn('[корзина] localStorage недоступен, корзина живёт до перезагрузки', e); }
    document.dispatchEvent(new CustomEvent('cart:change'));
  }

  // Синхронизация между вкладками
  window.addEventListener('storage', e => {
    if (e.key !== KEY && e.key !== null) return;
    items = load();
    document.dispatchEvent(new CustomEvent('cart:change', { detail: { external: true } }));
  });

  return {
    get items() { return items.map(i => ({ ...i })); },
    count: () => items.reduce((s, i) => s + i.qty, 0),
    // Возвращает сколько реально добавлено (может быть меньше из-за остатка на складе)
    add(id, qty = 1, stock = MAX_QTY) {
      const limit = Math.min(stock, MAX_QTY);
      const row = items.find(i => i.id === id);
      const before = row ? row.qty : 0;
      const next = Math.min(before + qty, limit);
      if (next <= before) return 0;
      row ? (row.qty = next) : items.push({ id, qty: next });
      save();
      return next - before;
    },
    setQty(id, qty, stock = MAX_QTY) {
      const row = items.find(i => i.id === id);
      if (!row) return;
      row.qty = Math.max(1, Math.min(qty, stock, MAX_QTY));
      save();
    },
    retain(products) {
      const valid = items.filter(i => products.has(i.id));
      if (valid.length === items.length) return;
      items = valid;
      save();
    },
    remove(id) { items = items.filter(i => i.id !== id); save(); },
    clear() { items = []; save(); }
  };
})();