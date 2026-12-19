// Справочник по маркировке. Варианты модулей различаются порядком контактов.
const renderHardware = (() => {
  const range = (prefix,n,start=0) => Array.from({length:n},(_,i)=>prefix+(i+start));
  // Физические контакты 1–40, вид со стороны компонентов, USB сверху.
  const pico = [
    'GP0','GP1','GND','GP2','GP3','GP4','GP5','GND','GP6','GP7',
    'GP8','GP9','GND','GP10','GP11','GP12','GP13','GND','GP14','GP15',
    'GP16','GP17','GND','GP18','GP19','GP20','GP21','GND','GP22','RUN',
    'GP26','GP27','AGND','GP28','ADC_VREF','3V3','3V3_EN','GND','VSYS','VBUS'
  ];
  const stm = [...range('PA',13),'PA15',...range('PB',2),...range('PB',8,3),...range('PB',4,12),'PC13','PC14','PC15'];
  const groups = {
    1:[range('D',14),range('A',6)],
    2:[range('D',14),range('A',8)],
    3:[range('D',54),range('A',16)],
    4:['36 39 34 35 32 33 25 26 27 14 12 13 23 22 1 3 21 19 18 5 17 16 4 2 15'.split(' ').map(n=>'GPIO'+n)],
    5:[[...range('GPIO',11),'GPIO20','GPIO21']],
    6:[[...range('D',9),'RX','TX'],['A0']],
    7:[pico],8:[pico],9:[[...stm,'PB11']],10:[stm],
    11:[['GND','TRIG','OUT','RESET','CTRL','THRES','DISCH','VCC']],
    12:[['1,2EN','1A','1Y','GND','GND','2Y','2A','VCC2','3,4EN','3A','3Y','GND','GND','4Y','4A','VCC1']],
    13:[['VCC','DATA','NC','GND']],
    14:[['VCC','GND','SCL','SDA','CSB','SDO']],
    15:[['VCC','TRIG','ECHO','GND']],
    16:[['VCC','GND','IN'],['NC','COM','NO']]
  };
  const rails = {
    1:'5V 3V3 GND VIN RESET AREF IOREF',2:'5V 3V3 GND VIN RESET AREF',3:'5V 3V3 GND VIN RESET AREF IOREF',
    4:'3V3 GND VIN EN',5:'3V3 GND 5V',6:'3V3 GND VIN EN RESET',
    9:'3V3 5V GND VBAT RESET SWDIO SWCLK',10:'3V3 5V GND VBAT RESET SWDIO SWCLK'
  };
  const common = {
    GND:'Общий провод · 0 В',AGND:'Аналоговая земля · 0 В','3V3':'Линия питания 3,3 В','5V':'Линия питания 5 В',
    VIN:'Вход питания. Диапазон зависит от стабилизатора и ревизии платы.',
    RESET:'Сброс, активный низкий уровень',RUN:'Сброс RP2040 при низком уровне',
    EN:'Разрешение работы микроконтроллера',AREF:'Опорное напряжение АЦП',IOREF:'Опорный уровень логики платы · 5 В',
    VBUS:'Питание USB · 5 В',VSYS:'Вход системного питания',VBAT:'Резервное питание часов',
    '3V3_EN':'Управление стабилизатором 3,3 В',ADC_VREF:'Опорное напряжение АЦП',
    SWDIO:'Линия данных отладчика',SWCLK:'Тактовый сигнал отладчика',
    VCC:'Питание компонента',VCC1:'Питание логики · номинально 5 В',VCC2:'Питание нагрузки, отдельно от логики',
    OUT:'Выход таймера',CTRL:'Управление порогами компараторов',THRES:'Пороговый вход',DISCH:'Разряд времязадающего конденсатора',
    DATA:'Двунаправленная линия данных с подтяжкой',NC:'Не подключён',
    SCL:'Тактовый сигнал I²C / SPI',SDA:'Данные I²C / вход SPI',CSB:'Выбор SPI, высокий уровень для I²C',
    SDO:'Выход SPI / выбор адреса I²C',ECHO:'Импульс длительности эха · выход 5 В',
    IN:'Вход управления реле. Активный уровень зависит от модуля.',COM:'Общий контакт переключателя',NO:'Нормально разомкнутый контакт'
  };
  const aliases = {
    1:{D0:'RX',D1:'TX',D10:'SS',D11:'MOSI',D12:'MISO',D13:'SCK',A4:'SDA',A5:'SCL'},
    3:{D0:'RX0',D1:'TX0',D14:'TX3',D15:'RX3',D16:'TX2',D17:'RX2',D18:'TX1',D19:'RX1',D20:'SDA',D21:'SCL',D50:'MISO',D51:'MOSI',D52:'SCK',D53:'SS'},
    4:{GPIO21:'SDA',GPIO22:'SCL',GPIO1:'TX0',GPIO3:'RX0',GPIO36:'VP',GPIO39:'VN'},
    5:{GPIO20:'RX',GPIO21:'TX',GPIO9:'BOOT'},
    6:{D0:'GPIO16',D1:'GPIO5 · SCL',D2:'GPIO4 · SDA',D3:'GPIO0',D4:'GPIO2',D5:'GPIO14',D6:'GPIO12',D7:'GPIO13',D8:'GPIO15',RX:'GPIO3',TX:'GPIO1'},
    7:{GP0:'UART0 TX',GP1:'UART0 RX',GP4:'I²C0 SDA',GP5:'I²C0 SCL',GP26:'ADC0',GP27:'ADC1',GP28:'ADC2'},
    9:{PA9:'USART1 TX',PA10:'USART1 RX',PB6:'I²C1 SCL',PB7:'I²C1 SDA',PA5:'SPI1 SCK',PA6:'SPI1 MISO',PA7:'SPI1 MOSI'}
  };
  aliases[2]=aliases[1]; aliases[8]=aliases[7]; aliases[10]=aliases[9];

  function describe(id,pin,voltage) {
    if (pin==='TRIG') return id===11?'Вход запуска таймера':'Вход запуска измерения';
    if (pin==='NC' && id===16) return 'Нормально замкнутый контакт';
    if (pin==='VCC') return 'Питание · '+voltage;
    if (common[pin]) return common[pin];
    if (id===12) return pin.endsWith('EN')?'Разрешение пары каналов':pin.endsWith('A')?'Логический вход канала':'Силовой выход канала';
    let role = 'Цифровой ввод / вывод';
    if (/^A\d/.test(pin)) role = 'Вход АЦП · предел зависит от опорного напряжения и схемы платы';
    if (id===4 && ['GPIO34','GPIO35','GPIO36','GPIO39'].includes(pin)) role='Только вход';
    if ([7,8].includes(id) && /^GP2[678]$/.test(pin)) role='GPIO / аналоговый вход';
    if (id===5 && ['GPIO2','GPIO8','GPIO9'].includes(pin)) role='GPIO · влияет на загрузку';
    const alt = aliases[id]?.[pin];
    return [role,alt,'Логика платы: '+voltage].filter(Boolean).join(' · ');
  }

  // Не переносим сведения от старого товара после замены модели в каталоге.
  function profile(p) {
    const ref = window.EC_FALLBACK.products.find(r=>r.id===p.id);
    if (!ref || p.name!==ref.name || ['voltage','mcu','interfaces','package'].some(k=>ref.specs[k]!==p.specs?.[k])) return 0;
    return p.id;
  }
  function compare(a,b) {
    const [board,part]=[profile(a),profile(b)].sort((x,y)=>x-y);
    if (!board || board>10 || part<=10) return ['Нет проверенной пары','Выберите одну плату и один компонент с известными характеристиками.'];
    const five=board<=3;
    const logic=five?'5 В':'3,3 В';
    const match='Совпадают уровни сигналов';
    const adapt='Требуется согласование уровней';
    const check='Проверьте схему';
    switch(part) {
      case 11: return [five?check:adapt,'NE555 требует отдельной проверки питания и выходного уровня. Не подавайте выход таймера на GPIO выше допустимого напряжения '+logic+'.'];
      case 12: return [check,'L293D принимает управляющие сигналы '+logic+'. Для логики VCC1 нужно 5 В. Питание двигателя VCC2 и ток нагрузки проверяются отдельно.'];
      case 13: return [match,'DHT22 работает с GPIO при питании датчика и подтяжке DATA к '+logic+'. Проверьте наличие резистора подтяжки.'];
      case 14: return five ? [adapt,'BME280 рассчитан на низковольтную логику. Нужны питание 3,3 В и преобразователь уровней I²C или SPI, если их нет на модуле.'] :
        [match,'Доступны I²C и SPI. Для BME280 используйте питание и уровни шины 3,3 В. Проверьте подтяжки на конкретном модуле.'];
      case 15: return five ? [match,'Питание HC-SR04 и логика платы 5 В. Для TRIG и ECHO нужны два свободных цифровых контакта.'] :
        [adapt,'HC-SR04 питается от 5 В. Выход ECHO 5 В нельзя подключать напрямую к входу 3,3 В. Нужен делитель или согласователь.'];
      case 16: return [check,'Питание реле 5 В. Уточните допустимый ток, порог IN и активный уровень модуля для логики '+logic+'. Катушку нельзя питать от GPIO.'];
    }
  }

  return function renderHardware(app,product,all,esc) {
    const id=profile(product);
    const panel=document.createElement('section');
    panel.className='hardware';
    const peers=all.filter(p=>p.id!==product.id && (!id || !profile(p) || (id<=10)!==(profile(p)<=10)));
    panel.innerHTML=`<div class="compatibility panel alt">
      <h2>Проверить совместимость</h2>
      <label class="field">${!id?'Второй товар':id<=10?'Компонент':'Плата'}
      <select><option value="">Выберите товар</option>
      ${peers.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label>
      <div role="status"></div>
      <p class="muted">Предварительная проверка пары по питанию и сигналам. Сверьте ревизию, ток и схему подключения с документацией.</p>
    </div>`;
    app.querySelector('.product').after(panel);
    const choice=panel.querySelector('select');
    choice.onchange=()=>{
      const other=peers.find(p=>p.id===+choice.value);
      const result=panel.querySelector('[role=status]');
      result.replaceChildren();
      if (!other) return;
      const [title,body]=compare(product,other);
      result.innerHTML=`<div class="note"><strong>${esc(title)}</strong>${esc(body)}</div>`;
    };
    if (!id) {
      panel.insertAdjacentHTML('afterbegin','<p>Для этой модели пока нет подтверждённой распиновки.</p>');
      return;
    }
    const map=document.createElement('section');
    map.className='pin-map';
    const isPico=id===7 || id===8;
    const dual=isPico || id===11 || id===12;
    const numbered=dual || id===13;
    const hint=isPico?'Вид со стороны компонентов, USB сверху.':
      id===13?'Вид спереди, выводы вниз. Нумерация слева направо.':
      numbered?'Вид сверху. Нумерация от метки против часовой стрелки.':
      'Контакты сгруппированы по функции. Положение на плате уточняйте по маркировке.';
    const rows=[...groups[id]];
    if (rails[id]) rows.push(rails[id].split(' '));
    const labels=isPico?['USB ↑']:dual?['Метка корпуса ↑']:id<=10?['Цифровые линии','Аналоговые входы']:['Распиновка','Контакты реле'];
    map.innerHTML=`<h2>Интерактивная распиновка</h2><p class="muted">${hint}</p>
      <div class="pin-readout" role="status"></div>
      <p class="mono">${id===12?'VCC1 · 5 В / VCC2 · 4,5–36 В':(id<=10?'Логика':'Питание')+' · '+esc(product.specs.voltage)}</p>
      ${rows.map((pins,i)=>`<div class="pin-group"><h3>${rails[id] && i===rows.length-1?'Питание и управление':labels[i]}</h3>
      <div class="pin-row${dual?' dual-row':''}">${pins.map((pin,n)=>{
        const name=(numbered?(n+1)+' · ':'')+pin;
        const position=dual?'style="grid-area:'+Math.min(n+1,pins.length-n)+' / '+(n<pins.length/2?1:2)+'"':'';
        const description=describe(id,pin,product.specs.voltage);
        return `<button type="button" class="pad" ${position} aria-pressed="false" data-info="${esc(description)}"
          aria-label="${esc(name+' · '+description)}">${esc(name)}</button>`;
      }).join('')}</div></div>`).join('')}`;
    panel.prepend(map);
    const output=map.querySelector('.pin-readout');
    let active;
    function inspect(btn) {
      if (!btn || btn===active) return;
      active?.setAttribute('aria-pressed','false');
      active=btn;
      active.setAttribute('aria-pressed','true');
      output.innerHTML=`<b>${esc(btn.textContent)}</b> ${esc(btn.dataset.info)}`;
    }
    for (const event of ['pointerover','focusin','click'])
      map.addEventListener(event,e=>inspect(e.target.closest('.pad')));
    inspect(map.querySelector('.pad'));
  };
})();
