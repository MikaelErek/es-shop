const adminTabs = {
  products:'Товары и склад', promos:'Промокоды', stats:'Продажи', users:'Пользователи', log:'Журнал'
};

async function renderAdmin(area, tab, ctx) {
  const {user,request,submit,esc,money,toast,loadAll} = ctx;
  const catalog = tab==='products';
  const data = await request(null, catalog ? 'api/products.php' : 'api/account.php?section='+tab);
  const rows = data.rows;
  area.innerHTML = `<h2>${adminTabs[tab]}</h2><div class="admin-content"></div>`;
  const body = area.lastElementChild;

  async function save(payload) {
    await request(payload);
    toast('Изменения сохранены');
    if (catalog) await loadAll();
    if (area.isConnected) await renderAdmin(area,tab,ctx);
  }

  if (tab==='stats') {
    const end = Date.parse(data.today+'T00:00:00Z');
    const days = Array.from({length:14},(_,i)=>{
      const day = new Date(end-(13-i)*86400000).toISOString().slice(0,10);
      return rows.find(r=>r.day===day) || {day,amount:0,revenue:0};
    });
    const total = key => days.reduce((sum,d)=>sum+Number(d[key]),0);
    const count = total('amount'), revenue = total('revenue');
    const graph = (key,title,fmt) => {
      const max = Math.max(1,...days.map(d=>Number(d[key])));
      return `<section class="panel alt"><h3>${title}</h3>${days.map(d=>`<div class="sales-bar">
        <time datetime="${d.day}">${d.day.slice(5).split('-').reverse().join('.')}</time>
        <span><i style="width:${100*d[key]/max}%"></i></span><b>${fmt(+d[key])}</b></div>`).join('')}</section>`;
    };
    body.innerHTML = `<p>Выполненные заказы за 14 дней, включая доставку. Демо-оплата.</p>
      <div class="account-row"><strong>Заказов · ${count}</strong><strong>Сумма · ${money(revenue)}</strong>
      <strong>Средний чек · ${count?money(revenue/count):'—'}</strong></div>
      <div class="admin-columns">${graph('revenue','Сумма заказов',money)}${graph('amount','Количество',String)}</div>`;
    return;
  }
  if (tab==='log') {
    body.innerHTML = '<p>Последние 200 действий администраторов</p>'+ (rows.map(r=>`<article class="order-record">
      <time>${esc(r.created_at)}</time> · ${esc(r.actor)} · <b>${esc(r.event)}</b><p>${esc(r.details)}</p></article>`).join('') || 'Записей пока нет.');
    return;
  }
  if (tab==='users') {
    body.innerHTML = rows.map(r=>`<form class="account-row"><b>${esc(r.login)}</b>
      <span>${+r.is_admin?'Администратор':'Покупатель'}</span>
      ${+r.id===+user.id?'Ваш профиль':`<button type="submit" class="btn btn-outline">${+r.is_admin?'Снять права':'Назначить администратором'}</button>`}</form>`).join('');
    body.querySelectorAll('form').forEach((form,i)=>{
      const r = rows[i];
      if (+r.id!==+user.id) submit(form,async()=>{
        if (confirm(form.querySelector('button').textContent+' · '+r.login+'?'))
          await save({action:'role',id:r.id,is_admin:+r.is_admin?0:1});
      });
    });
    return;
  }
  const items = catalog ? data.items : rows;
  const summary = r => catalog ? r.name+' · '+r.stock+' шт.' :
    r.code+' · '+r.discount_percent+'% · '+(+r.active?'включён':'выключен');
  body.innerHTML = `<div class="admin-columns">
    <div class="admin-list"><button type="button" class="btn">+ ${catalog?'Новый товар':'Новый промокод'}</button>
      ${items.map(r=>`<button type="button" class="btn btn-outline">${esc(summary(r))}</button>`).join('')}
    </div><form class="panel board-fields"></form></div>`;
  const form = body.querySelector('form');
  const buttons = [...body.querySelectorAll('.admin-list button')];
  const field = (title,name,value,attrs='type="text"') => `<label class="field">${title}
    <input required name="${name}" value="${esc(value??'')}" ${attrs}></label>`;
  function edit(index) {
    const row = items[index-1] || {};
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(index===i)));
    if (catalog) {
      form.innerHTML = `${field('Название','name',row.name,'type="text" maxlength="150"')}
        <label class="field">Категория<select name="category_id">${data.categories.map(c=>
          `<option value="${c.id}" ${+c.id===+row.category_id?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label>
        <div class="form-grid">${field('Цена, ₽','price',row.price,'type="number" min="0" max="99999999.99" step=".01"')}
        ${field('Остаток, шт.','stock',row.stock??0,'type="number" min="0" max="99999999"')}</div>
        <label class="field">Описание<textarea name="short_desc" maxlength="300">${esc(row.short_desc||'')}</textarea></label>
        <h3>Характеристики</h3><p class="muted">Например, voltage · 3.3 В или interfaces · I2C, SPI</p>
        <div class="properties"></div><button type="button" class="btn btn-outline">+ Характеристика</button>`;
      const addPair = (key='',value='')=>{
        const pair=document.createElement('div');
        pair.className='property';
        pair.innerHTML = field('Параметр','key',key)+field('Значение','value',value)+
          '<button type="button" class="btn btn-outline" aria-label="Убрать характеристику">×</button>';
        pair.querySelector('button').onclick=()=>pair.remove();
        form.querySelector('.properties').append(pair);
      };
      form.querySelector('button').onclick=()=>addPair();
      Object.entries(row.specs||{}).forEach(([k,v])=>addPair(k,v));
    } else {
      form.classList.add('promo-editor');
      form.innerHTML = `<h3>${index?'Редактирование промокода':'Новый промокод'}</h3>
        ${field('Код','code',row.code,'type="text" maxlength="40" '+(index?'readonly':'placeholder="Например, START10"'))}
        <div class="form-grid">
          ${field('Скидка, %','discount_percent',row.discount_percent,'type="number" min="1" max="100"')}
          ${field('Минимум, шт.','min_qty',row.min_qty??1,'type="number" min="1" max="99999999"')}
        </div>
        <label class="promo-toggle">
          <input type="checkbox" role="switch" name="active" ${+row.active?'checked':''}>
          <span>Активен</span>
        </label>`;
    }
    form.insertAdjacentHTML('beforeend','<button type="submit" class="btn btn-block">Сохранить</button>');
    submit(form,async fd=>{
      const values=Object.fromEntries(fd);
      if (!catalog) return save({...values,action:'promo',edit:index>0,active:+fd.has('active')});
      const keys=fd.getAll('key').map(k=>k.trim()), vals=fd.getAll('value');
      if (new Set(keys).size!==keys.length) throw Error('Названия характеристик должны быть уникальными');
      const specs=Object.fromEntries(keys.map((k,i)=>[k,vals[i]]));
      await save({...values,action:'product',id:row.id||0,previous:row.stock,specs});
    });
  }
  buttons.forEach((btn,i)=>btn.onclick=()=>edit(i));
  edit(0);
}
