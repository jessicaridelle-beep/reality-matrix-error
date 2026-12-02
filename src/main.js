import { RealityEditor, assets, checkedSave } from './editor.js';
import { Simulation } from './simulation.js';
import { View } from './view.js';
import { places } from './layout.js';

const $ = id => document.getElementById(id);
const sim = new Simulation();
const entries = [];
const saveKey = 'reality-error-matrix-v1';
const recoveryKey = 'matrix-device-recovery';
let messageTimer;
let placing = false;
let view, editor;

function notify(message) {
  $('message').textContent = message;
  $('message').hidden = false;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => { $('message').hidden = true; }, 4200);
}

function log(stage, message) {
  const now = new Date().toLocaleTimeString([], { hour12: false });
  entries.push('[' + now + '] ' + stage.toUpperCase() + ' · ' + message);
  if (entries.length > 120) entries.shift();
  const panel = $('terminal');
  if (panel.closest('details').open) {
    panel.textContent = entries.join('\n');
    panel.scrollTop = panel.scrollHeight;
  }
}
function report(error) { log('Error', error.message); notify(error.message); }
function setPress(id, value) { $(id).setAttribute('aria-pressed', value); }
function setPlacing(enabled) {
  placing = enabled;
  setPress('place', placing);
  document.body.classList.toggle('placing', placing);
  if (placing) notify('Tap visible ground to set a spawn or move marker.');
}
const actions = new Set();

async function action(work) {
  if (actions.size) return;
  const token = {};
  actions.add(token);
  $('controls').setAttribute('aria-busy', 'true');
  try { await work(); }
  catch (error) { report(error); }
  finally {
    actions.delete(token);
    $('controls').removeAttribute('aria-busy');
    refresh();
  }
}

function apply(...ops) { return action(() => editor.change(() => ops)); }
function setting(key, value) { return apply({ type: 'set', key, value }); }
function promptChange(prompt) {
  return action(async () => { await editor.execute(prompt); notify('World change verified'); });
}

function updateOptions(select, list, empty, current) {
  const key = list.map(([value, name]) => value + ':' + name).join('|');
  if (select.dataset.options !== key) {
    select.dataset.options = key;
    select.replaceChildren(new Option(empty, ''), ...list.map(([value, name]) => new Option(name, value)));
  }
  select.value = current ?? '';
}
function setInput(id, value) { if (document.activeElement !== $(id)) $(id).value = String(value); }
const two = n => String(n).padStart(2, '0');

function refresh() {
  const s = sim.state;
  const info = view.renderer?.info;
  $('clock').textContent = two(Math.floor(s.clock / 60)) + ':' + two(Math.floor(s.clock % 60)) + (s.paused ? ' · paused' : '');
  $('citizen-count').textContent = s.citizens.length + ' citizens';
  $('fps').textContent = (view.fps ? Math.round(view.fps) : '—') + ' FPS';
  $('renderer').textContent = view.backend ?? 'Starting';
  $('pause').textContent = s.paused ? 'Resume' : 'Pause';
  $('matrix').textContent = s.matrix ? 'Exit Matrix' : 'Reveal Matrix';
  for (const [id, value] of Object.entries({ matrix: s.matrix, fly: s.flying, textures: s.textures, glitch: s.glitch })) setPress(id, value);
  $('rain').hidden = !s.matrix;
  $('physics').hidden = !s.matrix;
  document.body.classList.toggle('matrix', s.matrix);
  if (s.matrix) {
    const p = view.camera.position;
    $('physics').textContent = 'XYZ ' + [p.x,p.y,p.z].map(n => n.toFixed(1)).join('  ') +
      '\nGravity ' + s.gravity.toFixed(2) + ' m/s²  ·  ' + sim.boxes.length + ' colliders' +
      (view.selected ? '\nSelected #' + view.selected : '');
  }
  const savedSpeed = $('speed').querySelector('[data-custom]');
  if (savedSpeed) savedSpeed.remove();
  if (![1, 5, 20, 100].includes(s.speed)) {
    const option = new Option(s.speed + '×', s.speed);
    option.dataset.custom = 'true';
    $('speed').append(option);
  }
  setInput('speed', s.speed);
  setInput('weather', s.weather);
  setInput('gravity', s.gravity);
  setInput('population', s.citizens.length);
  $('undo').disabled = !sim.history.length;
  $('redo').disabled = !sim.forward.length;
  $('rewind').disabled = !sim.timeline.length || sim.timeline[0].seconds >= s.seconds;
  $('clear-target').disabled = !view.spawnPoint && !placing;
  updateOptions($('objects'), s.objects.map(o => [o.id, '#' + o.id + ' ' + o.label]), 'Select an object', view.selected);
  for (const id of ['move-object', 'duplicate', 'delete']) $(id).disabled = !view.selected || (id === 'move-object' && !view.spawnPoint);

  if ($('npc-panel').open) {
    updateOptions($('npc-list'), s.citizens.map(n => [n.id, n.name]), 'Choose a citizen', $('npc-list').value);
    const citizen = s.citizens.find(n => String(n.id) === $('npc-list').value);
    $('npc-info').textContent = citizen ? citizen.job + ' · ' + citizen.personality + ' · ' + citizen.task + ' → ' + citizen.destination +
      ' · ' + citizen.memory.length + ' memories' + (citizen.family ? ' · ' + citizen.family + ' family' : '') +
      (citizen.memory.length ? '\nRecent: ' + citizen.memory.at(-1).text : '') : '';
  }
  const loaded = [...view.store.states.values()];
  $('asset-status').textContent = loaded.filter(s => s === 'loaded').length + ' models loaded · ' +
    loaded.filter(s => s === 'error').length + ' failed · ' + loaded.filter(s => s === 'loading').length + ' loading';
  const geometry = info?.memory?.geometries ?? '—', textures = info?.memory?.textures ?? '—';
  const calls = info?.render?.drawCalls ?? info?.render?.calls ?? '—';
  const heap = performance.memory ? (performance.memory.usedJSHeapSize / 1048576).toFixed(1) + ' MB (JS heap)' : 'Unavailable in this browser';
  $('metrics').textContent = view.backend + ' · ' + view.mode + ' / ' + view.qualityName +
    '\n' + Math.round(view.fps) + ' FPS · ' + view.renderMs.toFixed(1) + ' ms render submission\n' +
    view.canvas.width + ' × ' + view.canvas.height + ' render resolution\n' +
    calls + ' draw calls · ' + geometry + ' geometries · ' + textures + ' textures\nMemory: ' + heap;
}

function bindControls() {
  $('controls').inert = false;
  $('matrix').disabled = false;
  $('interact').disabled = false;
  for (const asset of assets) $('assets').append(new Option(asset.replaceAll('-', ' '), asset));
  $('command-form').addEventListener('submit', event => { event.preventDefault(); const text = $('command').value.trim(); if (text) promptChange(text); });
  $('command').addEventListener('keydown', event => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) $('command-form').requestSubmit(); });
  for (const b of document.querySelectorAll('[data-prompt]')) b.onclick = () => { $('command').value = b.dataset.prompt; promptChange(b.dataset.prompt); };
  $('place').onclick = () => { setPlacing(!placing); refresh(); };
  $('clear-target').onclick = () => { view.clearAnchor(); setPlacing(false); refresh(); };
  $('matrix').onclick = () => setting('matrix', !sim.state.matrix);
  $('fly').onclick = () => setting('flying', !sim.state.flying);
  $('pause').onclick = () => setting('paused', !sim.state.paused);
  $('noon').onclick = () => setting('clock', 720);
  $('night').onclick = () => setting('clock', 1380);
  $('weather').onchange = e => setting('weather', e.target.value);
  for (const id of ['gravity', 'speed']) $(id).onchange = e => setting(id, Number(e.target.value));
  $('textures').onclick = () => setting('textures', !sim.state.textures);
  $('glitch').onclick = () => setting('glitch', !sim.state.glitch);
  $('quality').onchange = e => { view.setQuality(e.target.value); refresh(); };
  $('objects').onchange = e => { view.selected = Number(e.target.value) || null; refresh(); };
  for (const [button, name] of [['delete','delete'], ['duplicate','duplicate'], ['move-object','move']]) {
    $(button).onclick = () => apply({ type: 'edit', action: name, id: view.selected });
  }
  $('catalog-form').onsubmit = event => {
    event.preventDefault();
    const query = $('catalog-query').value.trim();
    if (query) action(async () => { await editor.change(() => [{ type: 'find-asset', query }]); notify('External model imported and placed'); });
  };
  $('spawn-asset').onclick = () => apply({ type: 'spawn', asset: $('assets').value });
  $('apply-population').onclick = () => apply({ type: 'population', count: $('population').valueAsNumber });
  $('reset-memories').onclick = () => apply({ type: 'reset-memories', id: Number($('npc-list').value) || undefined });
  $('npc-panel').ontoggle = refresh;
  $('npc-list').onchange = refresh;
  $('terminal-panel').ontoggle = () => { if ($('terminal-panel').open) log('Debugging', 'Terminal opened'); };
  $('verify').onclick = () => action(() => {
    try { view.verify(sim.state); }
    catch (error) {
      log('Debugging', 'Verification found a mismatch. Rebuilding scene state · ' + error.message);
      view.syncWorld(true);
      view.verify(sim.state);
      log('Debugging', 'Scene state repaired and checked');
    }
    log('Verification', 'Scene objects, population and environment match the current world.');
    notify('Scene verification passed');
  });
  $('reset').onclick = () => action(async () => {
    await editor.change(() => [{ type: 'reset' }]);
    view.clearAnchor(); setPlacing(false); view.selected = null;
    view.camera.position.set(-3.2, 1.68, 10.1); view.yaw = .14; view.pitch = -.09;
  });
  for (const id of ['undo', 'redo', 'rewind']) $(id).onclick = () => action(() => {
    const done = id === 'rewind' ? sim.rewind(10) : sim[id]();
    if (!done) throw new Error('No matching world snapshot is available.');
    view.syncWorld(true); view.verify(sim.state);
    log('Verification', id + ' restored a snapshot');
    notify(id[0].toUpperCase() + id.slice(1) + ' complete');
  });
  $('save').onclick = () => action(() => {
    localStorage.setItem(saveKey, JSON.stringify(sim.snapshot()));
    log('World', 'Snapshot saved to this browser');
    notify('World saved');
  });
  $('load').onclick = () => action(() => {
    const data = localStorage.getItem(saveKey);
    if (!data) throw new Error('This browser has no local world save.');
    return restore(data);
  });
  $('export').onclick = () => action(() => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(sim.snapshot(), null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url; link.download = 'reality-error-world.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  $('import').onclick = () => $('file').click();
  $('file').onchange = e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) action(async () => {
      if (file.size > 1_000_000) throw new Error('Snapshot exceeds 1 MB.');
      await restore(await file.text());
    });
  };
  $('connect').onclick = () => action(connect);
  $('disconnect').onclick = () => {
    editor.endpoint = null;
    $('editor-mode').textContent = 'Limited offline mode';
    $('ai-status').textContent = 'Limited offline mode. Citizens use local rules and memory.';
    log('AI', 'Disconnected from the model endpoint');
  };
  $('interact').onclick = () => view.interact();
  $('zoom-in').onclick = () => view.changeZoom(8);
  $('zoom-out').onclick = () => view.changeZoom(-8);
}

async function connect() {
  const url = new URL($('endpoint').value.trim());
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash ||
      !(url.protocol === 'https:' || local && url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(location.hostname))) {
    throw new Error('Use an HTTPS planning endpoint. Local development also accepts loopback HTTP.');
  }
  const probe = new URL(url.href);
  probe.pathname = probe.pathname.replace(/\/$/, '') + '/health';
  const response = await fetch(probe, { signal: AbortSignal.timeout(6000) });
  const result = await response.json();
  if (!response.ok || result.status !== 'ready') throw new Error('The model endpoint is unavailable or unconfigured.');
  editor.endpoint = url.href;
  $('editor-mode').textContent = 'Model-connected Reality Editor';
  $('ai-status').textContent = 'Planning endpoint connected. Citizen behavior continues to use the local simulation.';
  log('AI', 'Connected to ' + url.origin);
  notify('AI planner connected');
}

async function restore(text, keepHistory = true) {
  const next = checkedSave(JSON.parse(text));
  await view.prepare(next);
  const old = sim.snapshot();
  sim.restore(next);
  try { view.syncWorld(true); view.verify(next); }
  catch (error) { sim.restore(old); view.syncWorld(true); throw error; }
  if (keepHistory) sim.pushChange(old);
  log('Verification', 'Snapshot loaded · ' + next.citizens.length + ' citizens · ' + next.objects.length + ' objects');
  notify('World loaded');
}

function bindMovement() {
  const keys = new Set(), pointers = new Map(), joystick = $('joystick');
  const knob = joystick.firstElementChild;
  const axis = { f: 0, a: 0 };
  let joyId, pinch = 0, tapped = false;
  const controlKeys = ['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'];
  addEventListener('keydown', event => {
    if (event.target.closest('input, textarea, select, button, summary') || event.metaKey || event.ctrlKey) return;
    const k = event.key.toLowerCase();
    if (controlKeys.includes(k)) { event.preventDefault(); keys.add(k); }
    if (!event.repeat && k === 'e') view.interact();
    if (!event.repeat && k === 'escape') setPlacing(false);
  });
  addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
  function center() { axis.a = axis.f = 0; knob.style.transform = ''; joyId = undefined; }
  addEventListener('blur', () => { keys.clear(); center(); pointers.clear(); pinch = 0; });
  function dragJoy(e) {
    if (joyId !== e.pointerId) return;
    const rect = joystick.getBoundingClientRect(), radius = rect.width * .33;
    const dx = (e.clientX - rect.left - rect.width / 2) / radius, dy = (e.clientY - rect.top - rect.height / 2) / radius;
    const length = Math.max(1, Math.hypot(dx, dy));
    axis.a = dx / length; axis.f = -dy / length;
    knob.style.transform = 'translate(' + axis.a * radius + 'px,' + -axis.f * radius + 'px)';
  }
  joystick.onpointerdown = e => {
    if (joyId !== undefined) return;
    joyId = e.pointerId;
    joystick.setPointerCapture(joyId);
    dragJoy(e);
  };
  joystick.onpointermove = dragJoy;
  joystick.onlostpointercapture = joystick.onpointercancel = joystick.onpointerup = e => { if (joyId === e.pointerId) center(); };
  const canvas = view.canvas;
  const pinchDistance = () => { const [a,b] = pointers.values(); return Math.hypot(a.x - b.x, a.y - b.y); };
  canvas.onpointerdown = e => {
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, movement: 0 });
    if (pointers.size === 1) tapped = true;
    if (pointers.size >= 2) { tapped = false; pinch = pinchDistance(); }
  };
  canvas.onpointermove = e => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    p.movement += Math.hypot(dx, dy);
    if (pointers.size > 1) {
      const current = pinchDistance();
      if (pinch) view.changeZoom((current - pinch) * .1);
      pinch = current;
    } else {
      if (p.movement > 6) tapped = false;
      if (!tapped) view.look(dx, dy);
    }
  };
  canvas.onpointerup = e => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = 0;
    if (tapped && !pointers.size) {
      try { view.tap(e.clientX, e.clientY, placing); if (placing) setPlacing(false); refresh(); }
      catch (error) { report(error); }
    }
    tapped = false;
  };
  canvas.onlostpointercapture = canvas.onpointercancel = e => { pointers.delete(e.pointerId); if (pointers.size < 2) pinch = 0; tapped = false; };
  canvas.onwheel = e => { e.preventDefault(); view.changeZoom(-Math.sign(e.deltaY) * 4); };
  canvas.oncontextmenu = e => e.preventDefault();
  const pressed = (a, b) => Number(keys.has(a) || keys.has(b));
  return dt => view.move(dt, axis.f + pressed('w','arrowup') - pressed('s','arrowdown'), axis.a + pressed('d','arrowright') - pressed('a','arrowleft'));
}

function digitalRain() {
  const canvas = $('rain');
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  let columns = [], next = 0;
  const alphabet = '01世界時空現実行列変換メモリ∆ᚱᚨᛁᚾ';
  return elapsed => {
    if (canvas.hidden || elapsed < next) return;
    next = elapsed + .06;
    const width = Math.ceil(innerWidth / 2), height = Math.ceil(innerHeight / 2);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width; canvas.height = height;
      columns = Array.from({ length: Math.ceil(width / 9) }, () => Math.random() * height / 9);
    }
    ctx.fillStyle = '#00000032'; ctx.fillRect(0, 0, width, height);
    ctx.font = '9px monospace'; ctx.fillStyle = '#54fb9c';
    columns.forEach((y, x) => {
      ctx.fillText(alphabet.charAt(Math.floor(Math.random() * alphabet.length)), x * 9, y * 9);
      columns[x] = y > height / 9 && Math.random() > .94 ? 0 : y + 1;
    });
  };
}

$('toggle-controls').onclick = () => {
  $('controls').hidden = !$('controls').hidden;
  $('toggle-controls').textContent = $('controls').hidden ? 'Show controls' : 'Hide controls';
  $('toggle-controls').setAttribute('aria-expanded', !$('controls').hidden);
};
$('fullscreen').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else {
      await document.documentElement.requestFullscreen();
      if (screen.orientation?.lock) {
        try { await screen.orientation.lock('landscape'); }
        catch { log('Controls', 'The browser controls landscape rotation.'); }
      }
    }
  } catch { notify('This browser blocked fullscreen. Rotate the device for landscape.'); }
};
document.addEventListener('fullscreenchange', () => { $('fullscreen').textContent = document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen'; });
if (matchMedia('(max-width: 580px) and (orientation: portrait)').matches) $('toggle-controls').click();

async function start() {
  view = new View(sim, $('city'), log);
  editor = new RealityEditor(sim, view, log);
  await view.init();
  try {
    const recovered = sessionStorage.getItem(recoveryKey);
    if (recovered) {
      sessionStorage.removeItem(recoveryKey);
      const recovery = JSON.parse(recovered);
      await restore(JSON.stringify(recovery.snapshot), false);
      log('Recovery', recovery.message);
    }
  } catch (error) { log('Recovery', error.message); }
  bindControls();
  const controls = bindMovement(), rain = digitalRain();
  $('boot').hidden = true;
  refresh();
  let last = performance.now(), elapsed = 0, nextRefresh = 0;
  function frame(now) {
    try {
      const rawDt = (now - last) / 1000;
      const dt = Math.min(.045, Math.max(0, rawDt));
      last = now;
      elapsed += dt;
      view.sample(rawDt);
      controls(dt);
      if (!editor.busy && !actions.size) sim.tick(dt);
      view.draw(dt, elapsed);
      rain(elapsed);
      if (elapsed >= nextRefresh) { nextRefresh = elapsed + .45; refresh(); }
      requestAnimationFrame(frame);
    } catch (error) {
      $('boot').textContent = 'Rendering stopped · ' + error.message;
      $('boot').hidden = false;
      view.rendererFailure(error.message, view.backend === 'WebGPU');
    }
  }
  requestAnimationFrame(frame);
}

start().catch(error => {
  $('boot').textContent = 'City failed to start · ' + error.message;
  $('controls').inert = false;
  $('terminal-panel').open = true;
  report(error);
});
