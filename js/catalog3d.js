import * as T from './vendor/three.js';

// Размеры в см. Для модулей без size_mm выбраны типовые исполнения.
const dimensions = {
  11: [.98, .64], 12: [1.97, .64], 13: [1.51, 2.5],
  14: [1.55, 1.2], 15: [4.5, 2], 16: [4.3, 1.7]
};

export function catalogModel(product, size, label) {
  const id = Number(product.id);
  if (![2,3,5,6,8,9,10,11,12,13,14,15,16].includes(id)) return null;
  const [L,W] = dimensions[id] || size;
  const root = new T.Group(), components = [], byIndex = [];
  const dark = 0x191d24, silver = 0xc6cbd1, gold = 0xe4b655, white = 0xf7f4e9;
  const blue = 0x115cbb, red = 0xcf3437;
  const colors = {2:blue,3:0x007c96,5:dark,6:dark,8:0x127545,9:blue,10:dark,14:0x63369b,15:blue,16:0x173b70};
  // Координата y задаёт основание детали относительно поверхности.
  function add(geometry, x,z,y,h,color) {
    const metal = color === silver || color === gold;
    const mesh = new T.Mesh(geometry, new T.MeshStandardMaterial({
      color, metalness: metal ? .75 : .08, roughness: metal ? .32 : .62
    }));
    mesh.position.set(x,y+h/2,z);
    root.add(mesh);
    return mesh;
  }
  const box = (x,z,y,w,d,h,c) => add(new T.BoxGeometry(w,h,d),x,z,y,h,c);
  const disk = (x,z,y,r,h,c) => add(new T.CylinderGeometry(r,r,h,40),x,z,y,h,c);
  function mark(mesh,name,role,purpose) {
    const {x,y,z} = mesh.position;
    const height = mesh.geometry.parameters.height;
    components.push({name,role,purpose,position:{x,y:y+height/2+.02,z}});
    byIndex.push(mesh);
  }
  function print(text,x,z,y,w) {
    const m = label(text,w/.45,0);
    m.position.set(x,y+.003,z);
    root.add(m);
  }
  function row(x,z,n,vertical=false,socket=false,pitch=.254) {
    const span = n*pitch;
    const base = box(x,z,socket ? 0 : -.29,vertical ? .23:span,vertical?span:.23,socket ? .65:.15,dark);
    for(let i=0;i<n;i++) {
      const offset = (i-(n-1)/2)*pitch;
      const a=x+(vertical?0:offset), b=z+(vertical?offset:0);
      if(socket) {
        box(a,b,.65,.14,.14,.01,0x555962);
        box(a,b,.66,.1,.1,.01,0x060609);
      } else {
        disk(a,b,0,.092,.018,gold);
        box(a,b,-.73,.06,.06,.89,silver);
      }
    }
    return base;
  }
  function usb(type,w,d,h) {
    const x=-L/2+w/2-.08;
    mark(box(x,0,0,w,d,h,silver),type,'Разъём','Питание и обмен данными с компьютером.');
    box(x-w/2-.006,0,h*.13,.02,d*.86,h*.74,dark);
    box(x-w/2-.02,0,h*.36,.02,d*.65,h*.19,white);
  }
  function key(x,z,name='RESET') {
    const boot = name !== 'RESET';
    mark(box(x,z,0,.32,.32,.1,silver),name,'Кнопка',name==='KEY'?'Пользовательский ввод.':boot?'Выбор режима загрузки.':'Перезапуск микроконтроллера.');
    disk(x,z,.1,.11,.1,boot?white:dark);
  }
  function cpu(x,z,w,name,n) {
    mark(box(x,z,0,w,w,.12,dark),name,'Микроконтроллер','Выполняет программу и управляет периферией платы.');
    print(name,x,z,.12,w*.92);
    disk(x-w*.36,z-w*.35,.12,.033,.008,silver);
    for(let i=0;i<n;i++) for(const s of [-1,1]) {
      const t=(i-(n-1)/2)*w*.87/n;
      box(x+t,z+s*(w/2+.05),0,.028,.12,.055,silver);
      box(x+s*(w/2+.05),z+t,0,.12,.028,.055,silver);
    }
  }
  function radio(x,w,d,name) {
    mark(box(x,0,0,w,d,.23,silver),name,'Радиомодуль','Металлический экран закрывает радиочастотную часть модуля.');
    print(name,x,0,.23,w*.88);
  }
  if(colors[id]) box(0,0,-.14,L,W,.14,colors[id]);
  if([2,5,6,8,9,10].includes(id)) {
    const n = {2:15,5:8,6:15,8:20,9:20,10:20}[id];
    for(const side of [-1,1]) row(0,side*(W/2-.135),n);
  }
  switch(id) {
    case 2:
      usb('Mini USB-B',.95,.76,.39);
      cpu(.32,0,.7,'ATmega328P',8);
      key(-.74,0);
      box(1.18,0,0,.33,.24,.1,silver);
      for(const z of [-.4,0,.4]) box(-.27,z,0,.12,.08,.06,red);
      for(const x of [1.78,2.034]) {
        box(x,0,0,.25,.76,.16,dark);
        for(const z of [-.254,0,.254]) box(x,z,.16,.06,.06,.52,gold);
      }
      break;
    case 3:
      for(const x of [-1.4,1.28,3.37]) row(x,-2.4,x<0?10:8,false,true);
      for(const x of [-.95,1.25,3.38]) row(x,2.4,8,false,true);
      for(const x of [4.6,4.854]) row(x,0,18,true,true);
      cpu(1,0,1.4,'ATmega2560',25);
      cpu(-2.37,-1.1,.7,'ATmega16U2',8);
      mark(box(-4.4,-1.15,0,1.6,1.2,1.1,silver),'USB-B','Разъём','Связь с компьютером через USB-контроллер.');
      box(-5.21,-1.15,.16,.03,.94,.78,dark);
      mark(box(-4.4,1.75,0,1.42,.91,.96,dark),'DC','Разъём питания','Подключение внешнего источника питания.');
      for(const x of [-3.08,-2.34]) disk(x,1.52,0,.31,.61,silver);
      key(-4.5,-2.2);
      print('MEGA 2560',-1,1.06,0,2);
      break;
    case 5:
      usb('USB-C',.66,.9,.32);
      cpu(.12,0,.5,'ESP32-C3',0);
      for(const s of [-1,1]) key(.59,s*.38,s>0?'BOOT':'RESET');
      mark(box(.93,0,0,.24,.63,.15,red),'Антенна','Керамическая антенна','Передаёт и принимает радиосигнал.');
      break;
    case 6:
      usb('Micro USB',.65,.76,.29);
      key(-2.35,-.83);
      key(-2.35,.83,'FLASH');
      mark(box(-1.48,0,0,.54,1,.16,dark),'CH340','USB–UART','Преобразует USB в последовательный интерфейс.');
      box(1.44,0,0,2.6,1.65,.09,0x18344b);
      radio(1.09,1.79,1.55,'ESP-12E');
      for(let i=0;i<6;i++) {
        box(2.39,-.6+i*.23,.09,.5,.045,.018,gold);
        if(i<5) box(i%2?2.16:2.62,-.485+i*.23,.09,.04,.23,.018,gold);
      }
      break;
    case 8:
      usb('Micro USB',.62,.76,.28);
      key(-1.48,-.29,'BOOTSEL');
      cpu(-.42,0,.7,'RP2040',0);
      radio(1.05,1.48,1.29,'CYW43439');
      for(const z of [-.36,0,.36]) disk(2.35,z,0,.09,.02,gold);
      box(-1.39,.34,0,.39,.34,.09,dark);
      break;
    case 9:
    case 10: {
      const black=id===10;
      usb(black?'USB-C':'Micro USB',.68,black?.91:.76,.31);
      cpu(0,0,.72,black?'STM32F411':'STM32F103',12);
      key(-1.55,.4);
      if(black) {
        key(-1.55,-.4,'BOOT');
        key(1.58,.38,'KEY');
      } else {
        for(const z of [-.24,.24]) box(1.57,z,0,.74,.26,.44,0xf6c529);
      }
      box(-.92,0,0,.37,.24,.13,silver);
      mark(box(2.47,0,0,.25,1,.26,dark),'SWD','Отладочный разъём','Подключение программатора и отладчика.');
      for(let i=0;i<4;i++) box(2.87,(i-1.5)*.254,.1,.64,.06,.06,gold);
      break;
    }
    case 11:
    case 12: {
      const timer=id===11, n=timer?4:8, name=timer?'NE555':'L293D';
      mark(box(0,0,0,L,W,.36,dark),name,'Корпус DIP-'+n*2,timer?'Таймер для формирования импульсов.':'Драйвер для управления двигателями.');
      print(name,0,0,.36,L*.65);
      mark(disk(-L/2+.11,.21,.36,.055,.008,0x656871),'Метка вывода 1','Ориентация','Точка указывает на первый вывод корпуса.');
      for(const s of [-1,1]) for(let i=0;i<n;i++) {
        const x=(i-(n-1)/2)*.254;
        box(x,s*.35,.15,.105,.1,.04,silver);
        box(x,s*.38,-.31,.055,.04,.48,silver);
      }
      break;
    }
    case 13:
      mark(box(0,0,0,L,W,.73,white),'DHT22','Датчик','Измеряет температуру и относительную влажность воздуха.');
      box(0,-.14,.73,1.28,1.84,.01,0x40464a);
      for(let i=0;i<=9;i++) box(0,-1.05+i*.203,.74,1.33,.065,.09,white);
      for(let i=-2;i<=2;i++) box(i*.32,-.14,.74,.078,1.9,.092,white);
      box(0,1,.73,1.31,.29,.02,0x717980);
      print('DHT22',0,1,.75,1);
      for(let i=0;i<4;i++) {
        const pin=box((i-1.5)*.254,1.62,.29,.061,.78,.04,silver);
        if(i===1) mark(pin,'DATA','Сигнальный вывод','Передаёт цифровые показания датчика.');
      }
      break;
    case 14:
      row(0,.46,6);
      mark(box(0,.46,.019,1.5,.19,.07,dark),'Контактный ряд','Питание и связь','Шесть выводов для питания и обмена данными по I²C или SPI.');
      mark(box(.21,-.1,0,.29,.26,.11,silver),'BME280','Сенсор','Измеряет давление, влажность и температуру.');
      disk(.28,-.15,.11,.026,.005,dark);
      for(let i=0;i<3;i++) box(-.28,-.32+i*.19,0,.21,.11,.06,dark);
      disk(-.6,-.39,0,.115,.01,gold);
      disk(-.6,-.39,.01,.08,.01,dark);
      print('BME280',.26,-.44,0,.82);
      break;
    case 15:
      for(const s of [-1,1]) {
        const x=s*1.31;
        mark(disk(x,0,0,.8,1.17,silver),s<0?'Излучатель':'Приёмник','Ультразвуковой преобразователь',s<0?'Посылает серию звуковых импульсов.':'Регистрирует отражённый сигнал.');
        disk(x,0,1.17,.685,.012,dark);
        for(let i=-9;i<=9;i++) {
          const t=i*.068, span=2*Math.sqrt(.43-t*t);
          box(x+t,0,1.185,.012,span,.01,silver);
          box(x,t,1.196,span,.012,.01,silver);
        }
      }
      print('HC-SR04',0,-.59,0,.94);
      box(0,0,0,.78,.32,.19,silver);
      mark(box(0,.85,0,1,.24,.23,dark),'Trig / Echo','Разъём','Сигналы запуска измерения и длительности эха.');
      for(let i=0;i<4;i++) box((i-1.5)*.254,1.23,.09,.056,.6,.06,gold);
      break;
    case 16:
      mark(box(.09,0,0,1.91,1.54,1.54,blue),'Реле 5 В','Электромеханическое реле','Катушка перемещает контакт внутри корпуса.');
      print('SRD-05VDC-SL-C',.09,0,1.54,1.74);
      mark(box(1.62,0,0,.92,1.55,1,0x198dba),'Клеммник','Три контакта','Общий, нормально открытый и нормально закрытый контакты.');
      for(const z of [-.5,0,.5]) {
        disk(1.62,z,1,.19,.03,silver);
        box(1.62,z,1.03,.31,.042,.01,dark);
        box(2.09,z,.19,.03,.31,.38,dark);
      }
      row(-1.99,0,3,true);
      mark(box(-1.37,0,0,.47,.61,.27,dark),'Оптопара','Управление','Передаёт сигнал управления с помощью света.');
      for(const s of [-1,1]) box(-1.37,s*.54,0,.19,.12,.09,s>0?red:0x50db70);
      break;
  }
  return {root,components,byIndex};
}
