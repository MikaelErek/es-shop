import { catalogModel } from './catalog3d.js';
// 3D-просмотр платы. Модуль подгружается лениво из app.js: import('./viewer3d.js').
// Система координат: 1 единица = 1 см, плата в плоскости XZ, Y вверх, центр в (0,0,0),
// длинная сторона вдоль X. Именно в ней заданы x, y, z в таблице board_components.
import * as THREE from './vendor/three.js';
import { OrbitControls, GLTFLoader, RoomEnvironment } from './vendor/three.js';
import { BOARD_FALLBACK } from './board-fallback.js';

const TOP = 0.08;                      // верхняя плоскость текстолита (толщина платы 0.16)
const BG = 0x121513;                   // фон вьюера по ТЗ
const PCB_COLORS = { 1: 0x0e6f8f, 2: 0x20242b, 3: 0x1d7a3e, 4: 0x1f3fa8 };   // по category_id

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

let current = null;                    // одновременно открыт только один вьюер

export function openViewer(product, trigger, draft) {
  if (current) return;
  current = createViewer(product, trigger, () => { current = null; }, draft);
}

// ---------- данные ----------
async function loadBoardData(product) {
  try {
    const res = await fetch('api/board.php?product_id=' + encodeURIComponent(product.id),
      { headers: { Accept: 'application/json' } });
    if (!(res.headers.get('content-type') || '').includes('application/json')) throw new Error('ответ не JSON');
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || res.status);
    return { components: data.components, model3d: product.model_3d || data.model_3d || null };
  } catch (e) {
    console.warn('[3D] board.php недоступен, использую локальные данные деталей:', e.message);
    return { components: BOARD_FALLBACK[product.id] || [], model3d: product.model_3d || null };
  }
}

// Размер платы в см из specs.size_mm вида «68.6×53.4»
function boardSize(product) {
  const m = /(\d+(?:\.\d+)?)\s*[×x]\s*(\d+(?:\.\d+)?)/.exec(product.specs?.size_mm || '');
  return m ? [parseFloat(m[1]) / 10, parseFloat(m[2]) / 10] : [5, 2.6];
}

// ---------- процедурная плата (когда model_3d = NULL) ----------
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1, ...o });
const METAL = { roughness: 0.3, metalness: 0.9 };

// Параллелепипед, поставленный основанием на y = 0 группы
function slab(w, h, d, color, o) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, o));
  mesh.position.y = h / 2;
  return mesh;
}

// Деталь подбирается по названию из БД: так процедурная плата совпадает с хотспотами
function buildPart(c, L) {
  const n = c.name, g = new THREE.Group();
  if (/usb/i.test(n)) {
    const big = /usb-b/i.test(n);
    g.add(slab(big ? 1.6 : 0.8, big ? 1.1 : 0.3, big ? 1.2 : 0.8, 0xb9bec7, METAL));
  } else if (/^dc/i.test(n)) g.add(slab(1.4, 0.9, 0.9, 0x15171c));
  else if (/кварц|crystal/i.test(n)) g.add(slab(0.6, 0.3, 0.3, 0xc7ccd4, METAL));
  else if (/кнопк|button|reset|boot/i.test(n)) {
    g.add(slab(0.35, 0.1, 0.35, 0x1b1e24));
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.12, 20), mat(0xe5e7eb));
    cap.position.y = 0.16;
    g.add(cap);
    if (/EN \/ BOOT/i.test(n)) {
      const second = slab(.35,.1,.35,0x1b1e24);
      second.position.z = 2;
      const other = cap.clone();
      other.position.z = 2;
      g.add(second, other);
    }
  } else if (/антенн/i.test(n)) {
    for (let i = -1.5; i <= 1.5; i += 1) {         // четыре полоски «меандра»
      const bar = slab(0.05, 0.02, 1.2, 0xd4af37, METAL);
      bar.position.x = i * 0.12;
      g.add(bar);
    }
  } else if (/светодиод|led/i.test(n)) g.add(slab(0.2, 0.08, 0.12, 0x86efac, { emissive: 0x22c55e, emissiveIntensity: 0.5 }));
  else if (/греб[её]нк|header/i.test(n)) g.add(slab(Math.min(L * 0.5, 3.4), 0.3, 0.25, 0x15171c));
  else if (/atmega/i.test(n)) g.add(slab(1.6, 0.35, 0.8, 0x14161a));
  else if (/esp32|wroom/i.test(n)) g.add(slab(2.2, 0.2, 1.8, 0xc9ced6, METAL));
  else if (/rp2040/i.test(n)) g.add(slab(0.7, 0.1, 0.7, 0x14161a));
  else if (/cp2102|ams1117|w25q|флеш|стабилиз/i.test(n)) g.add(slab(0.6, 0.12, 0.45, 0x14161a));
  else g.add(slab(0.5, 0.12, 0.5, 0x2b2f38));
  return g;
}

// Декоративные ряды штыревых контактов по длинным краям: InstancedMesh = один draw call на все штыри
function pinRows(L, W, count) {
  const g = new THREE.Group();
  const pitch = 0.254, n = count ?? Math.max(2, Math.floor((L - 1.2) / pitch)), span = (n - 1) * pitch;
  const pins = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 0.45, 0.06), mat(0xd4af37, METAL), n * 2);
  const m4 = new THREE.Matrix4();
  let k = 0;
  for (const side of [-1, 1]) {
    const z = side * (W / 2 - 0.13);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(span + 0.25, 0.2, 0.25), mat(0x15171c, { roughness: 0.7 }));
    strip.position.set(0, TOP + 0.1, z);
    g.add(strip);
    for (let i = 0; i < n; i++) { m4.setPosition(-span / 2 + i * pitch, TOP + 0.22, z); pins.setMatrixAt(k++, m4); }
  }
  pins.instanceMatrix.needsUpdate = true;
  pins.frustumCulled = false;
  g.add(pins);
  return g;
}

// Название на шелкографии: CanvasTexture (его освобождаем в dispose)
function silkscreen(text, L, W) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 96;
  const g = cv.getContext('2d');
  g.fillStyle = '#F3F4F6'; g.font = '600 44px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 256, 48, 480);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const w = Math.min(L * 0.45, 3);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 96 / 512),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0.8, TOP + 0.004, W / 2 - 0.9);
  return mesh;
}

function buildProcedural(product, L, W, comps) {
  const root = new THREE.Group();
  root.add(new THREE.Mesh(new THREE.BoxGeometry(L, TOP * 2, W),
    mat(PCB_COLORS[product.category_id] ?? 0x1d7a3e, { roughness: 0.55, metalness: 0.05 })));
  root.add(pinRows(L, W, { 4: 15, 7: 20 }[product.id]));
  if (W >= 4) root.add(silkscreen(product.name, L, W));
  const byIndex = comps.map(c => {
    const g = buildPart(c, L);
    g.position.set(c.position.x, TOP, c.position.z);
    root.add(g);
    return g;
  });
  if (!comps.length) {                 // у товара нет описания деталей: просто чип в центре
    const chip = slab(0.9, 0.15, 0.9, 0x14161a);
    chip.position.y += TOP;
    root.add(chip);
  }
  return { root, byIndex, candidates: null };
}

// ---------- внешняя модель .glb ----------
// Модель масштабируется до длины платы из specs, центрируется по XZ, низ ставится на y = -TOP.
// Хотспоты привязываются к ближайшей небольшой детали модели.
async function loadGlb(url, L, W) {
  const gltf = await new GLTFLoader().loadAsync(url);
  const model = gltf.scene;
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
  const k = Math.max(L, W) / Math.max(size.x, size.z, 1e-6);
  model.scale.setScalar(k);
  model.position.set(-ctr.x * k, -TOP - box.min.y * k, -ctr.z * k);
  const root = new THREE.Group();
  root.add(model);
  return { root, byIndex: null, candidates: model };
}

function disposeMaterial(m, seen) {
  if (!m || seen.has(m)) return;
  seen.add(m);
  for (const v of Object.values(m)) if (v && v.isTexture) v.dispose();
  m.dispose();
}
function disposeTree(obj, seen = new Set()) {
  obj.traverse(o => {
    o.geometry?.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => disposeMaterial(m, seen));
    if (o.isInstancedMesh) o.dispose();
  });
}

// ---------- вьюер ----------
function createViewer(product, trigger, onClosed, draft) {
  const reduceMotion = document.documentElement.dataset.theme === 'contrast' ||
    matchMedia('(prefers-reduced-motion: reduce)').matches;
  let closed = false, ready = false, raf = 0, selected = -1, autoTimer = 0;
  let renderer, scene, camera, controls, ro, outline, pmrem, envTex;
  let comps = [];
  const hotspots = [];                 // { el, pos, part }
  const originals = new Set();         // материалы, замененные клонами при подсветке
  const HINT = '<p class="v-empty">Выберите деталь в списке или нажмите на метку на плате.</p>';

  // --- DOM оверлея ---
  const overlay = document.createElement('div');
  overlay.className = 'v-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'v-title');
  overlay.innerHTML = `
    <header class="v-head">
      <h2 id="v-title" tabindex="-1">${esc(product.name)} <span>— 3D-просмотр</span></h2>
      <div class="v-tools">
        <button type="button" class="v-btn" data-v="reset">Сбросить вид</button>
        <button type="button" class="v-btn v-close" data-v="close" aria-label="Закрыть 3D-просмотр">×</button>
      </div>
    </header>
    <div class="v-stage" tabindex="0" role="group" aria-label="Интерактивная 3D-модель платы" aria-describedby="v-help">
      <div class="v-labels"></div>
      <p class="v-status" role="status">Загрузка…</p>
      <p class="v-hint" aria-hidden="true">Тяните — вращение · колесо или щипок — масштаб</p>
    </div>
    <p id="v-help" class="visually-hidden">Клавиши: стрелки — вращение, плюс и минус — масштаб,
      Home — сбросить вид, Escape — закрыть. Детали платы перечислены в списке справа.</p>
    <aside class="v-side" aria-label="Детали платы">
      <section><h3>Детали платы</h3><ul class="v-list"></ul></section>
      <section class="v-detail" aria-live="polite">${HINT}</section>
    </aside>`;
  document.body.appendChild(overlay);
  const $ = s => overlay.querySelector(s);
  const stage = $('.v-stage'), labels = $('.v-labels'), status = $('.v-status');
  const list = $('.v-list'), detail = $('.v-detail'), title = $('#v-title');

  // Фон недоступен для фокуса и скринридера; прокрутку страницы блокируем
  const inerted = [...document.body.children].filter(el => el !== overlay && el.tagName !== 'SCRIPT' && !el.hasAttribute('inert'));
  inerted.forEach(el => el.setAttribute('inert', ''));
  const prevOverflow = document.documentElement.style.overflow;
  document.documentElement.style.overflow = 'hidden';
  title.focus();

  // --- рендер по требованию ---
  function requestRender() {
    if (!raf && !closed && !document.hidden) raf = requestAnimationFrame(frame);
  }
  function frame() {
    raf = 0;
    if (closed || document.hidden || !ready) return;
    const moving = controls.update();              // при изменении сам шлёт 'change' → requestRender
    renderer.render(scene, camera);
    updateHotspots();
    if (moving || controls.autoRotate) requestRender();
  }
  // Пауза в скрытой вкладке: rAF отменяется, при возврате рисуем кадр
  function onVisibility() {
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else requestRender();
  }

  // --- хотспоты ---
  const v3 = new THREE.Vector3();
  function updateHotspots() {
    const w = stage.clientWidth, h = stage.clientHeight;
    for (const hs of hotspots) {
      v3.copy(hs.pos).project(camera);             // 3D → нормализованные координаты экрана
      const visible = v3.z < 1 && Math.abs(v3.x) < 1.1 && Math.abs(v3.y) < 1.1;
      hs.el.classList.toggle('is-hidden', !visible);
      if (visible) {
        hs.el.style.transform = `translate(${((v3.x + 1) / 2 * w).toFixed(1)}px, ${((1 - v3.y) / 2 * h).toFixed(1)}px) translate(-50%, -50%)`;
      }
    }
  }

  // --- подсветка активной детали: emissive + контур ---
  function setGlow(part, on) {
    if (!part) return;
    part.obj.traverse(o => {
      if (!o.isMesh) return;
      const arr = Array.isArray(o.material) ? o.material : [o.material];
      arr.forEach((orig, k) => {
        if (!('emissive' in orig)) return;
        let m = orig;
        if (!m.userData.own) {                     // клон, чтобы не подсветить соседей с общим материалом
          m = orig.clone();
          m.userData.own = true;
          m.userData.e0 = orig.emissive.clone();
          m.userData.i0 = orig.emissiveIntensity;
          originals.add(orig);
          if (Array.isArray(o.material)) o.material[k] = m; else o.material = m;
        }
        if (on) { m.emissive.set(0xe8703a); m.emissiveIntensity = 0.9; }
        else { m.emissive.copy(m.userData.e0); m.emissiveIntensity = m.userData.i0; }
      });
    });
  }

  function select(i) {
    if (i === selected) i = -1;                    // повторный клик снимает выделение
    if (selected >= 0) setGlow(hotspots[selected]?.part, false);
    selected = i;
    list.querySelectorAll('.v-item').forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
    hotspots.forEach((h, k) => h.el.classList.toggle('is-active', k === i));
    if (i < 0) {
      detail.innerHTML = HINT;
    } else {
      const c = comps[i];
      detail.innerHTML = `<h3>${i + 1}. ${esc(c.name)}</h3><p class="v-role">${esc(c.role)}</p>
        <dl><dt>Назначение</dt><dd>${esc(c.purpose)}</dd>
        ${c.power ? '<dt>Потребление / допустимый ток</dt><dd>' + esc(c.power) + '</dd>' : ''}
        ${c.voltage ? '<dt>Напряжение</dt><dd>' + esc(c.voltage) + '</dd>' : ''}
        ${c.typical_use ? '<dt>Типовое применение</dt><dd>' + esc(c.typical_use) + '</dd>' : ''}</dl>`;
    }
    const part = i >= 0 ? hotspots[i]?.part : null;
    if (outline) {
      outline.visible = !!part;
      if (part) { setGlow(part, true); outline.box.copy(part.box).expandByScalar(0.05); }
    }
    if (controls) controls.autoRotate = false;
    requestRender();
  }

  function renderList() {
    list.innerHTML = comps.length
      ? comps.map((c, i) => `<li><button type="button" class="v-item" data-i="${i}" aria-pressed="false">
          <span class="v-num" aria-hidden="true">${i + 1}</span>
          <span>${esc(c.name)}<small>${esc(c.role)}</small></span></button></li>`).join('')
      : '<li class="v-empty">Для этого товара описание деталей пока не добавлено.</li>';
  }

  // --- камера ---
  const off = new THREE.Vector3(), sph = new THREE.Spherical();
  function nudge(dTheta, dPhi, zoom) {             // вращение/зум с клавиатуры
    if (!ready) return;
    off.copy(camera.position).sub(controls.target);
    sph.setFromVector3(off);
    sph.theta += dTheta;
    sph.phi = clamp(sph.phi + dPhi, controls.minPolarAngle, controls.maxPolarAngle);
    sph.radius = clamp(sph.radius * zoom, controls.minDistance, controls.maxDistance);
    off.setFromSpherical(sph);
    camera.position.copy(controls.target).add(off);
    controls.autoRotate = false;
    controls.update();
    requestRender();
  }
  function resetView() {
    if (!ready) return;
    controls.reset();                              // возвращает позицию, цель и зум, сохранённые saveState()
    controls.autoRotate = false;
    requestRender();
  }

  // --- сборка 3D-сцены ---
  async function setup3d(data) {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.domElement.setAttribute('aria-hidden', 'true');
    stage.prepend(renderer.domElement);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(BG);
    camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);

    // Окружение для отражений на металле
    pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    envTex = pmrem.fromScene(room, 0.04).texture;
    scene.environment = envTex;
    room.dispose?.();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x2e332f, 0.5));
    const sun = new THREE.DirectionalLight(0xffffff, 1.1);
    sun.position.set(4, 8, 5);
    scene.add(sun);
    const grid = new THREE.GridHelper(24, 24, 0x2e332f, 0x1c201d);
    scene.add(grid);

    const [L, W] = boardSize(product);
    let built, note = '';
    if (data.model3d) {
      try { built = await loadGlb(data.model3d, L, W); }
      catch (e) {
        console.warn('[3D] Не удалось загрузить', data.model3d, e);
        note = 'Файл модели не загрузился, показана упрощённая плата.';
      }
      if (closed) { if (built) disposeTree(built.root); return; }
    }
    if (!built) built = data.catalog || buildProcedural(product, L, W, comps);
    scene.add(built.root);
    built.root.updateMatrixWorld(true);

    // Описание «детали» = объект сцены + его габаритный бокс (для контура и привязки)
    const mk = obj => {
      const box = new THREE.Box3().setFromObject(obj), s = box.getSize(new THREE.Vector3());
      return { obj, box, vol: s.x * s.y * s.z };
    };
    let pool = [];
    if (built.candidates) {                        // .glb: ищем ближайший небольшой меш
      const total = new THREE.Box3().setFromObject(built.root).getSize(new THREE.Vector3());
      const limit = total.x * total.y * total.z * 0.25;
      built.candidates.traverse(o => { if (o.isMesh) pool.push(mk(o)); });
      pool = pool.filter(p => p.vol <= limit);
    }
    const nearest = p => pool.reduce((best, cur) => {
      if (!best) return cur;
      const d = cur.box.distanceToPoint(p), bd = best.box.distanceToPoint(p);
      return d < bd - 1e-6 || (Math.abs(d - bd) <= 1e-6 && cur.vol < best.vol) ? cur : best;
    }, null);

    comps.forEach((c, i) => {
      const pos = new THREE.Vector3(c.position.x, c.position.y, c.position.z);
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'v-hotspot';
      el.dataset.i = i;
      el.tabIndex = -1;                            // клавиатурный доступ даёт список; метка только для мыши и касания
      el.setAttribute('aria-hidden', 'true');
      el.innerHTML = `${i + 1}<span class="v-tip">${esc(c.name)}</span>`;
      labels.appendChild(el);
      hotspots.push({ el, pos, part: built.byIndex ? mk(built.byIndex[i]) : nearest(pos) });
    });

    outline = new THREE.Box3Helper(new THREE.Box3(), 0xe8703a);
    outline.visible = false;
    scene.add(outline);

    // Камера и лимиты: без пролёта под плату, зум в разумных пределах
    controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.2, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minPolarAngle = 0.12;
    controls.maxPolarAngle = 1.45;
    controls.rotateSpeed = 0.8;
    controls.zoomSpeed = 0.8;
    controls.addEventListener('change', requestRender);
    controls.addEventListener('end', requestRender);
    controls.addEventListener('start', () => { controls.autoRotate = false; requestRender(); });

    const w = stage.clientWidth || 800, h = stage.clientHeight || 500, aspect = w / h;
    const bounds = new THREE.Box3().setFromObject(built.root);
    const extent = bounds.getSize(new THREE.Vector3());
    grid.position.y = Math.min(-.5, bounds.min.y - .1);
    if (data.catalog) bounds.getCenter(controls.target);
    const size = Math.max(L, W);
    const dist = data.catalog ? extent.length() * 1.55 / Math.min(1, aspect) : Math.max(size * 1.5 + 2, (L * 1.5) / Math.max(aspect, 0.3));   // в портрете отъезжаем дальше
    camera.position.setFromSphericalCoords(dist, 1.0, 0.6).add(controls.target);
    controls.minDistance = Math.max(.5, dist * 0.3);
    controls.maxDistance = dist * 2.2;
    controls.update();
    controls.saveState();

    // Авто-вращение: только без prefers-reduced-motion и не дольше 8 секунд
    if (!reduceMotion) {
      controls.autoRotate = true;
      controls.autoRotateSpeed = 1.5;
      autoTimer = setTimeout(() => { controls.autoRotate = false; }, 8000);
    }

    ro = new ResizeObserver(() => {
      const cw = stage.clientWidth, ch = stage.clientHeight;
      if (!cw || !ch) return;
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));   // ≤ 2 по ТЗ
      renderer.setSize(cw, ch, false);
      camera.aspect = cw / ch;
      camera.updateProjectionMatrix();
      requestRender();
    });
    ro.observe(stage);

    ready = true;
    status.textContent = note;
    status.hidden = !note;
    if (selected >= 0) { const s = selected; selected = -1; select(s); }   // выбор, сделанный до готовности сцены
    requestRender();
  }

  // --- закрытие: освобождаем всё, что держит GPU ---
  function close() {
    if (closed) return;
    closed = true;
    cancelAnimationFrame(raf);
    clearTimeout(autoTimer);
    document.removeEventListener('keydown', onKeydown, true);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('hashchange', close);
    ro?.disconnect();
    controls?.dispose();
    if (scene) disposeTree(scene);
    const seen = new Set();
    originals.forEach(m => disposeMaterial(m, seen));
    envTex?.dispose();
    pmrem?.dispose();
    if (renderer) { renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove(); }
    overlay.remove();
    inerted.forEach(el => el.removeAttribute('inert'));
    document.documentElement.style.overflow = prevOverflow;
    onClosed();
    (trigger?.isConnected ? trigger : document.getElementById('app'))?.focus();   // возвращаем фокус
  }

  // --- события: ESC, фокус-трап, клики, клавиши на сцене ---
  function onKeydown(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key !== 'Tab') return;
    const f = [...overlay.querySelectorAll('button:not([disabled]):not([tabindex="-1"]), [tabindex="0"]')]
      .filter(el => el.getClientRects().length);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1], a = document.activeElement;
    if (!overlay.contains(a)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && (a === first || a === title)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
  }
  document.addEventListener('keydown', onKeydown, true);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('hashchange', close);

  overlay.addEventListener('click', e => {
    const act = e.target.closest('[data-v]')?.dataset.v;
    if (act === 'close') return close();
    if (act === 'reset') return resetView();
    const item = e.target.closest('.v-item, .v-hotspot');
    if (item) select(+item.dataset.i);
  });

  stage.addEventListener('keydown', e => {
    const step = 0.12;
    const map = {
      ArrowLeft: () => nudge(step, 0, 1), ArrowRight: () => nudge(-step, 0, 1),
      ArrowUp: () => nudge(0, -step, 1), ArrowDown: () => nudge(0, step, 1),
      '+': () => nudge(0, 0, 0.88), '=': () => nudge(0, 0, 0.88),
      '-': () => nudge(0, 0, 1.14), '_': () => nudge(0, 0, 1.14),
      Home: resetView, 0: resetView
    };
    if (map[e.key]) { e.preventDefault(); map[e.key](); }
  });

  // --- старт ---
  (async () => {
    const data = draft ?? await loadBoardData(product);
    if (closed) return;
    if (!draft && !data.model3d && !data.components.length) {
      data.catalog = catalogModel(product, boardSize(product), silkscreen);
    }
    comps = data.catalog?.components ?? data.components;
    renderList();
    try { await setup3d(data); }
    catch (e) {
      console.error('[3D] Не удалось запустить сцену:', e);
      if (!closed) status.textContent = 'Не удалось запустить 3D (возможно, нет WebGL). Описание деталей доступно в списке справа.';
    }
  })();

  return { close };
}
