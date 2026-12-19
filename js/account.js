async function showAccount(app, tab, {esc, money, PAYMENT, DELIVERY, toast, loadAll}) {
  const root = document.createElement('section');
  app.replaceChildren(root);
  root.textContent = 'Загрузка кабинета…';
  const labels = {new:'Принят',paid_demo:'Принят (демо-оплата)',processing:'В сборке',
    assembled:'Собран',shipped:'Отправлен',done:'Выполнен',cancelled:'Отменён'};
  async function request(body, url='api/account.php') {
    const res = await fetch(url, body ? {method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(body)} : {});
    if (!res.headers.get('content-type')?.includes('application/json'))
      throw Error('Для работы кабинета нужен сервер PHP и MySQL.');
    const data = await res.json();
    if (!res.ok) throw Error(data.message);
    return data;
  }
  function submit(form, fn) {
    form.onsubmit = async e => {
      e.preventDefault();
      const btn = form.querySelector('[type=submit]');
      btn.disabled = true;
      try { await fn(new FormData(form)); }
      catch (err) { toast(err.message); }
      finally { btn.disabled = false; }
    };
  }
  function home() {
    if (location.hash === '#/account') showAccount(app, '', {esc,money,PAYMENT,DELIVERY,toast,loadAll});
    else location.hash = '#/account';
  }
  try {
    const {user,orders} = await request(null,'api/account.php'+(tab==='orders'?'?admin=1':''));
    if (!root.isConnected) return;
    if (!user) {
      const reg = tab === 'register';
      root.innerHTML = `<form class="account-login panel">
        <h1>${reg?'Регистрация':'Личный кабинет'}</h1>
        <p class="muted">Войдите до оформления заказа, чтобы следить за сборкой и доставкой.</p>
        <label class="field">Логин<input type="text" name="login" autocomplete="username" required minlength="3" maxlength="40"></label>
        <label class="field">Пароль<input type="password" name="password" required minlength="8" autocomplete="${reg?'new':'current'}-password"></label>
        ${reg?'<p>Пароль от 8 символов</p>':''}
        <button class="btn btn-block" type="submit">${reg?'Зарегистрироваться':'Войти'}</button>
        <p><a href="#/account${reg?'':'/register'}">${reg?'Уже есть аккаунт? Войти':'Создать аккаунт'}</a></p></form>`;
      submit(root.firstChild, async fd => {
        await request({action:reg?'register':'login',...Object.fromEntries(fd)});
        home();
      });
      return;
    }
    const admin = user.is_admin && tab==='orders';
    const board = user.is_admin && tab==='board';
    root.innerHTML = `<div class="account-row"><h1>Личный кабинет</h1>
      <form>${esc(user.login)} <button type="submit" class="btn btn-ghost">Выйти</button></form></div>
      ${user.is_admin?`<div class="account-tabs">${[['','Мои заказы'],['orders','Все заказы'],['board','3D-схемы'],...Object.entries(adminTabs)]
        .map(([key,title])=>`<a ${key===(tab||'')?'aria-current="page"':''} href="#/account${key?'/'+key:''}">${title}</a>`).join('')}</div>`:''}
      <div id="workspace"></div>`;
    submit(root.querySelector('form'),async()=>{ await request({action:'logout'}); home(); });
    const area = root.querySelector('#workspace');
    if (board) return await editor(area);
    if (user.is_admin && Object.hasOwn(adminTabs,tab))
      return await renderAdmin(area,tab,{user,request,submit,esc,money,toast,loadAll});
    area.innerHTML = `<h2>${admin?'Все заказы':'История заказов'}</h2>` +
      (orders.map(o=>`<article class="order-record">
        <div class="account-row mono"><b>${esc(o.public_number)}</b><time>${esc(o.created_at)}</time>
        <strong>${labels[o.status]}</strong><b>${money(o.total)}</b></div>
        <p>Оплата — ${PAYMENT[o.payment_method]} · Доставка — ${DELIVERY[o.delivery_method]?.label}</p>
        <details><summary>Состав заказа</summary>${o.items.map(i=>`<p>${esc(i.name)} × ${i.qty} по ${money(i.price_at_order)}</p>`).join('')}</details>
        ${admin && o.status!=='cancelled'?`<form class="account-row" data-id="${o.id}"><label class="field">Статус <select name="status">
        ${Object.entries(labels).filter(([k])=>k!=='paid_demo'||o.status===k).map(([k,v])=>
          `<option value="${k}" ${o.status===k?'selected':''}>${v}</option>`).join('')}</select></label>
        <button type="submit" class="btn btn-outline">Обновить</button></form>`:''}</article>`).join('') ||
        '<p>Заказов пока нет. <a href="#/">Перейти в каталог</a></p>');
    function filterOrders() {
      const search = area.querySelector('#order-search');
      if (!search) return;
      const term = search.value.trim().toLowerCase();
      const status = area.querySelector('#order-status').value;
      let count = 0;
      area.querySelectorAll('.order-record').forEach((el,i)=>{
        const order = orders[i];
        el.hidden = !order.public_number.toLowerCase().includes(term) || !!(status && status!==order.status);
        if (!el.hidden) count++;
      });
      area.querySelector('output').textContent = 'Найдено: '+count;
    }
    if (admin && orders.length) {
      area.querySelector('h2').insertAdjacentHTML('afterend',`<div class="account-row">
        <label class="field">Номер заказа<input type="search" id="order-search"></label>
        <label class="field">Статус<select id="order-status"><option value="">Все статусы</option>
        ${Object.entries(labels).map(([key,title])=>`<option value="${key}">${title}</option>`).join('')}</select></label>
        <output></output></div>`);
      area.querySelector('#order-search').oninput = filterOrders;
      area.querySelector('#order-status').onchange = filterOrders;
      filterOrders();
    }
    area.querySelectorAll('form').forEach(f=>submit(f,async fd=>{
      const status = fd.get('status');
      const badge = f.parentNode.querySelector('strong');
      if (badge.textContent===labels[status]) return;
      if (status==='cancelled' && !confirm('Отменить заказ и вернуть товары на склад? Возобновить заказ будет нельзя.')) return;
      await request({action:'status',id:f.dataset.id,status});
      f.querySelector('[value=paid_demo]')?.remove();
      badge.textContent=labels[status];
      orders.find(order=>+order.id===+f.dataset.id).status=status;
      filterOrders();
      if (status==='cancelled') { f.remove(); await loadAll(); }
      toast('Статус обновлён');
    }));
  } catch(err) { root.textContent=err.message; }

  async function editor(area) {
    const {items} = await request(null,'api/products.php');
    if (!items.length) { area.textContent='Каталог пуст'; return; }
    area.innerHTML=`<form class="board-fields"><label class="field">Товар<select id="product-choice">
      ${items.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label>
      <div class="board-grid"><div><div class="part-list"></div>
      <button type="button" class="btn btn-ghost" id="add-part">+ Добавить компонент</button></div>
      <div class="panel" id="fields"></div></div>
      <div class="account-row"><button type="button" class="btn btn-outline" id="preview">Посмотреть в 3D</button>
      <button type="submit" class="btn">Сохранить схему</button></div></form>`;
    const form=area.firstChild, choice=form.querySelector('select'), list=form.querySelector('.part-list');
    const fields=form.querySelector('#fields');
    const props=[['name','Название',100],['role','Роль',150],['power','Потребление',150],
      ['voltage','Напряжение',80],['purpose','Назначение',400],['typical_use','Применение',300]];
    let product, parts, index, dirty=false;
    async function load() {
      if (dirty && !confirm('Перейти к другому товару без сохранения?')) {
        choice.value=product.id; return;
      }
      const next=items.find(p=>p.id===+choice.value);
      form.inert=true;
      try {
        const data=await Api.board(next.id);
        product=next; parts=data.components; dirty=false; draw(0);
      } catch(e) {
        if (!product) throw e;
        choice.value=product.id; toast(e.message);
      } finally { form.inert=false; }
    }
    function draw(i) {
      index=i;
      list.innerHTML=parts.map((p,j)=>`<button type="button" ${i===j?'aria-current="true"':''}>${j+1}. ${esc(p.name||'Без названия')}</button>`).join('');
      Array.from(list.children).forEach((b,j)=>b.onclick=()=>draw(j));
      const p=parts[i];
      if (!p) { fields.textContent='На плате пока нет компонентов.'; return; }
      fields.innerHTML=props.map(([key,title,max])=>`<label class="field">${title}${max>150?
        `<textarea name="${key}" maxlength="${max}">${esc(p[key])}</textarea>`:
        `<input type="text" name="${key}" maxlength="${max}" value="${esc(p[key])}" ${key==='name'?'required':''}>`}</label>`).join('')+
        `<p>Положение метки в сантиметрах от центра платы. Y задаёт высоту.</p>
        <div class="axes">${['x','y','z'].map(k=>`<label class="field">${k.toUpperCase()}<input type="number" required min="-999" max="999" step="0.001" name="${k}" value="${p.position[k]}"></label>`).join('')}</div>
        <button type="button" class="btn btn-ghost">Удалить компонент</button>`;
      fields.querySelector('button').onclick=()=>{
        parts.splice(i,1); dirty=true; draw(Math.max(0,i-1));
      };
    }
    fields.oninput=({target:t})=>{
      dirty=true;
      if (t.type==='number') parts[index].position[t.name]=t.valueAsNumber;
      else parts[index][t.name]=t.value;
      if(t.name==='name') list.children[index].textContent=(index+1)+'. '+t.value;
    };
    form.querySelector('#add-part').onclick=()=>{
      parts.push({name:'',position:{x:0,y:0.5,z:0}}); dirty=true; draw(parts.length-1);
      fields.querySelector('input').focus();
    };
    const preview=form.querySelector('#preview');
    preview.onclick=async()=>{
      try {
        const mod=await import('./viewer3d.js');
        mod.openViewer(product,preview,{components:parts,model3d:product.model_3d});
      } catch { toast('Не удалось загрузить 3D-просмотр'); }
    };
    choice.onchange=load;
    submit(form,async()=>{
      const invalid=parts.findIndex(p=>!p.name.trim()||Object.values(p.position).some(v=>!Number.isFinite(v)||Math.abs(v)>999));
      if(invalid>=0){ draw(invalid); throw Error('Проверьте название и координаты'); }
      form.inert=true;
      try {
        await request({action:'board',id:product.id,parts});
        dirty=false; toast('Схема сохранена');
      } finally { form.inert=false; }
    });
    await load();
  }
}
