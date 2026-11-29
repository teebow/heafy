{
  // ---------- utilitaires ----------
  const KEY = 'heafy-practice-v1';
  const $ = (id) => document.getElementById(id);
  const uid = () => Math.random().toString(36).slice(2, 10);
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fmtDay = (k) => new Date(k + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  const DEFAULT_EX = [
    ['Warmups', 'Ex. 01 · 1 note par corde (cross-picking)'],
    ['Warmups', 'Ex. 02 · 2 notes par corde'],
    ['Warmups', 'Ex. 03 · 3 notes par corde'],
    ['Warmups', 'Ex. 04 · 3 notes, ordre varié'],
    ['Warmups', 'Ex. 05 · 4 doigts'],
    ['Rythmique', 'Riff de la semaine'],
    ['Rythmique', 'Endurance aller-retour'],
    ['Trémolo', 'Trémolo picking'],
    ['Solos', 'Lick / solo en cours'],
  ].map(([group, name]) => ({ id: uid(), group, name, target: null }));

  const DEFAULT_BLOCKS = [
    { key: 'warm', name: 'Warmups (module 2)', min: 8 },
    { key: 'rhy', name: 'Rythmique (module 3)', min: 12 },
    { key: 'lead', name: 'Lead', min: 10 },
    { key: 'music', name: 'Musique : backing track', min: 5 },
  ];

  const load = () => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && Array.isArray(s.exercises) && Array.isArray(s.logs)) return { practice: {}, blocks: DEFAULT_BLOCKS, bpm: 80, sub: 1, ...s };
    } catch (e) { /* stockage indisponible */ }
    return { exercises: DEFAULT_EX, logs: [], practice: {}, blocks: DEFAULT_BLOCKS, sel: DEFAULT_EX[0].id, bpm: 80, sub: 1 };
  };
  let state = load();
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { toast('Sauvegarde impossible sur cet appareil'); }
  };
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) { /* ignore */ }

  // ---------- toast + annuler ----------
  let undoFn = null, toastT = 0;
  const toast = (msg, undo) => {
    $('toastMsg').textContent = msg;
    undoFn = undo || null;
    $('toastBtn').hidden = !undo;
    $('toast').classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(() => $('toast').classList.remove('on'), undo ? 5000 : 2200);
  };
  $('toastBtn').addEventListener('click', () => { if (undoFn) undoFn(); undoFn = null; $('toast').classList.remove('on'); });

  // ---------- audio ----------
  let ac = null;
  const audio = () => {
    if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === 'suspended') ac.resume();
    return ac;
  };
  const tone = (t, freq, vol, dur) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ac.destination);
    o.start(t); o.stop(t + dur + 0.01);
  };
  const chime = () => { try { const a = audio(); [0, 0.18, 0.36].forEach((d) => tone(a.currentTime + d, 880, 0.4, 0.15)); } catch (e) { /* ignore */ } };

  // ---------- écran allumé ----------
  let wake = null;
  const wantWake = () => timer.running || metro.on;
  const syncWake = async () => {
    try {
      if (wantWake() && !wake && 'wakeLock' in navigator) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); }
      if (!wantWake() && wake) { await wake.release(); wake = null; }
    } catch (e) { wake = null; }
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncWake(); });

  // ---------- métronome ----------
  const metro = { on: false, next: 0, tick: 0, id: 0 };
  const flash = (when) => {
    const ms = Math.max(0, (when - ac.currentTime) * 1000);
    setTimeout(() => { $('bpm').classList.add('beat'); setTimeout(() => $('bpm').classList.remove('beat'), 80); }, ms);
  };
  const schedule = () => {
    const sub = state.sub || 1;
    const step = 60 / state.bpm / sub;
    while (metro.next < ac.currentTime + 0.12) {
      const onBeat = metro.tick % sub === 0;
      const beat = Math.floor(metro.tick / sub);
      if (onBeat) { tone(metro.next, beat % 4 === 0 ? 1650 : 1100, 0.6, 0.04); flash(metro.next); }
      else tone(metro.next, 750, 0.22, 0.03);
      metro.next += step; metro.tick++;
    }
  };
  const toggleMetro = () => {
    const a = audio();
    metro.on = !metro.on;
    if (metro.on) { metro.next = a.currentTime + 0.06; metro.tick = 0; metro.id = setInterval(schedule, 25); }
    else clearInterval(metro.id);
    $('metro').textContent = metro.on ? 'Stop métronome' : 'Métronome';
    $('metro').classList.toggle('primary', metro.on);
    syncWake();
  };
  $('metro').addEventListener('click', toggleMetro);

  // ---------- chrono de séance ----------
  const timer = { i: 0, left: state.blocks[0].min * 60, running: false, last: 0, id: 0, acc: 0 };
  const leadName = () => (new Date().getDate() % 2 ? 'Lead : trémolo (module 5)' : 'Lead : solos (module 4)');
  const blockName = (b) => (b.key === 'lead' ? leadName() : b.name);
  const renderTimer = () => {
    const b = state.blocks[timer.i];
    const done = timer.i >= state.blocks.length;
    $('blkName').innerHTML = done ? '<b>Séance terminée</b>' : `Bloc ${timer.i + 1}/${state.blocks.length} · <b>${esc(blockName(b))}</b>`;
    const s = done ? 0 : Math.max(0, Math.ceil(timer.left));
    $('clock').textContent = `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
    $('segs').innerHTML = state.blocks.map((bl, k) => {
      const cls = k < timer.i ? 'seg done' : 'seg';
      const w = k === timer.i ? (1 - timer.left / (bl.min * 60)) * 100 : 0;
      return `<div class="${cls}" style="--w:${bl.min}"><i style="width:${k < timer.i ? 100 : w}%"></i></div>`;
    }).join('');
    $('tPlay').textContent = done ? 'Recommencer' : timer.running ? 'Pause' : timer.left < state.blocks[timer.i].min * 60 ? 'Reprendre' : 'Démarrer';
  };
  const addPractice = (sec) => {
    const k = dayKey();
    state.practice[k] = (state.practice[k] || 0) + sec;
  };
  const tickTimer = () => {
    const now = performance.now();
    const dt = (now - timer.last) / 1000;
    timer.last = now;
    timer.left -= dt;
    timer.acc += dt;
    if (timer.acc >= 10) { addPractice(timer.acc); timer.acc = 0; save(); }
    if (timer.left <= 0) {
      chime();
      timer.i++;
      if (timer.i >= state.blocks.length) { stopTimer(); toast('Séance terminée. Note tes tempos.'); }
      else { timer.left = state.blocks[timer.i].min * 60; toast(`Bloc suivant : ${blockName(state.blocks[timer.i])}`); }
    }
    renderTimer();
  };
  const stopTimer = () => {
    timer.running = false; clearInterval(timer.id);
    if (timer.acc > 0) { addPractice(timer.acc); timer.acc = 0; save(); }
    syncWake(); renderTimer();
  };
  const resetTimer = () => { stopTimer(); timer.i = 0; timer.left = state.blocks[0].min * 60; renderTimer(); };
  $('tPlay').addEventListener('click', () => {
    audio();
    if (timer.i >= state.blocks.length) { resetTimer(); }
    if (timer.running) { stopTimer(); return; }
    timer.running = true; timer.last = performance.now(); timer.id = setInterval(tickTimer, 250);
    syncWake(); renderTimer();
  });
  $('tNext').addEventListener('click', () => {
    if (timer.i >= state.blocks.length) return;
    timer.i++;
    if (timer.i >= state.blocks.length) stopTimer();
    else timer.left = state.blocks[timer.i].min * 60;
    renderTimer();
  });
  $('tReset').addEventListener('click', resetTimer);

  // ---------- saisie BPM ----------
  const exById = (id) => state.exercises.find((e) => e.id === id);
  const logsOf = (id) => state.logs.filter((l) => l.exId === id).sort((a, b) => a.ts - b.ts);
  const bestClean = (id) => logsOf(id).filter((l) => l.clean).reduce((m, l) => Math.max(m, l.bpm), 0);

  const suggestion = (id) => {
    const ls = logsOf(id);
    if (!ls.length) return 'Premier passage : trouve le tempo où tu réussis <b>3 fois sur 3</b> sans crispation, même s\'il est lent.';
    const last2 = ls.slice(-2);
    const lastClean = [...ls].reverse().find((l) => l.clean);
    if (last2.length === 2 && last2.every((l) => !l.clean)) {
      const t = Math.max(30, last2[1].bpm - 10);
      return `Deux essais ratés de suite : redescends à <b>${t} BPM</b> et arrête de monter pour aujourd'hui.`;
    }
    if (lastClean) {
      const ex = exById(id);
      const nxt = lastClean.bpm + 5;
      const tgt = ex && ex.target ? ` · cible ${ex.target}` : '';
      return `Dernier tempo propre : <b>${lastClean.bpm}</b>. Prochain palier : <b>${nxt} BPM</b>${tgt}. Fais des bursts de 4 notes au-dessus si tu veux sentir la vitesse.`;
    }
    return `Pas encore de tempo propre. Redescends jusqu'à réussir 3 fois sur 3.`;
  };

  const renderSel = () => {
    const groups = [...new Set(state.exercises.map((e) => e.group))];
    $('exSel').innerHTML = groups.map((g) => `<optgroup label="${esc(g)}">${state.exercises.filter((e) => e.group === g).map((e) => `<option value="${esc(e.id)}"${e.id === state.sel ? ' selected' : ''}>${esc(e.name)}</option>`).join('')}</optgroup>`).join('');
    if (!exById(state.sel) && state.exercises[0]) state.sel = state.exercises[0].id;
  };
  const renderBpm = () => {
    $('bpm').firstChild.textContent = state.bpm;
    [...$('subs').children].forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.s) === state.sub)));
    $('hint').innerHTML = state.sel ? suggestion(state.sel) : 'Ajoute un exercice dans l\'onglet Exercices.';
  };
  const setBpm = (v) => { state.bpm = clamp(Math.round(v), 30, 320); save(); renderBpm(); };
  document.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => setBpm(state.bpm + Number(b.dataset.d))));
  $('subs').addEventListener('click', (e) => { const b = e.target.closest('[data-s]'); if (!b) return; state.sub = Number(b.dataset.s); save(); renderBpm(); });
  $('exSel').addEventListener('change', (e) => {
    state.sel = e.target.value;
    const lc = [...logsOf(state.sel)].reverse().find((l) => l.clean);
    if (lc) state.bpm = lc.bpm + 5;
    save(); renderBpm();
  });
  $('save').addEventListener('click', () => {
    if (!state.sel) return;
    const entry = { id: uid(), exId: state.sel, bpm: state.bpm, clean: $('clean').checked, note: $('note').value.trim(), ts: Date.now() };
    state.logs.push(entry);
    if (!state.practice[dayKey()]) state.practice[dayKey()] = 0;
    $('note').value = '';
    const wasClean = entry.clean;
    $('clean').checked = false;
    if (wasClean) state.bpm = entry.bpm + 5;
    save(); renderAll();
    toast(wasClean ? `${entry.bpm} BPM propre noté. Palier suivant prêt.` : `${entry.bpm} BPM noté.`, () => { state.logs = state.logs.filter((l) => l.id !== entry.id); save(); renderAll(); });
  });

  const renderToday = () => {
    const k = dayKey();
    const ls = state.logs.filter((l) => dayKey(new Date(l.ts)) === k).sort((a, b) => b.ts - a.ts);
    const mins = Math.round((state.practice[k] || 0) / 60);
    $('todayLog').innerHTML = (ls.length ? ls.map((l) => {
      const ex = exById(l.exId);
      return `<li><span>${esc(ex ? ex.name : 'Exercice supprimé')}${l.note ? `<br><span class="mute">${esc(l.note)}</span>` : ''}</span><span class="row" style="gap:6px;flex-wrap:nowrap"><span class="num">${l.bpm}</span><span class="tag${l.clean ? ' ok' : ''}">${l.clean ? 'propre' : 'essai'}</span></span></li>`;
    }).join('') : '<li class="mute">Rien de noté pour l\'instant.</li>') + `<li class="mute"><span>Temps de pratique chronométré</span><span class="num">${mins} min</span></li>`;
  };

  // ---------- progrès ----------
  const practicedDays = () => {
    const days = new Set(Object.entries(state.practice).filter(([, s]) => s >= 60).map(([k]) => k));
    state.logs.forEach((l) => days.add(dayKey(new Date(l.ts))));
    return days;
  };
  const renderStats = () => {
    const days = practicedDays();
    const d = new Date();
    if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
    let streak = 0;
    while (days.has(dayKey(d))) { streak++; d.setDate(d.getDate() - 1); }
    const now = new Date();
    const monday = new Date(now); monday.setHours(0, 0, 0, 0); monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    const weekSec = Object.entries(state.practice).filter(([k]) => new Date(k + 'T12:00') >= monday).reduce((s, [, v]) => s + v, 0);
    const last30 = Array.from({ length: 30 }, (_, i) => { const x = new Date(); x.setDate(x.getDate() - i); return dayKey(x); }).filter((k) => days.has(k)).length;
    $('sStreak').textContent = streak;
    $('sWeek').textContent = Math.round(weekSec / 60);
    $('sDays').textContent = last30;

    // carte des 12 semaines, colonnes = semaines (lundi en haut)
    const start = new Date(monday); start.setDate(start.getDate() - 7 * 11);
    const today = dayKey();
    $('heat').innerHTML = Array.from({ length: 84 }, (_, i) => {
      const x = new Date(start); x.setDate(start.getDate() + i);
      const k = dayKey(x);
      if (x > now) return '<i style="visibility:hidden"></i>';
      const m = (state.practice[k] || 0) / 60;
      const lvl = m >= 25 ? 3 : m >= 10 ? 2 : days.has(k) ? 1 : 0;
      return `<i class="${lvl ? 'l' + lvl : ''}${k === today ? ' today' : ''}" title="${fmtDay(k)} : ${Math.round(m)} min"></i>`;
    }).join('');
  };

  const charts = [];
  const drawChart = (svg, exId) => {
    const W = svg.clientWidth, H = svg.clientHeight;
    if (!W || !H) return;
    const ls = logsOf(exId);
    const byDay = ls.reduce((m, l) => {
      const k = dayKey(new Date(l.ts));
      const cur = m[k] || { k, clean: 0, all: 0 };
      cur.all = Math.max(cur.all, l.bpm);
      if (l.clean) cur.clean = Math.max(cur.clean, l.bpm);
      return { ...m, [k]: cur };
    }, {});
    const pts = Object.values(byDay).sort((a, b) => (a.k < b.k ? -1 : 1));
    const ex = exById(exId);
    const vals = pts.flatMap((p) => [p.all, p.clean]).filter(Boolean).concat(ex && ex.target ? [ex.target] : []);
    const lo = Math.floor((Math.min(...vals) - 5) / 10) * 10, hi = Math.ceil((Math.max(...vals) + 5) / 10) * 10;
    const t0 = new Date(pts[0].k + 'T12:00').getTime(), t1 = new Date(pts[pts.length - 1].k + 'T12:00').getTime();
    const L = 34, R = 10, T = 10, B = 22;
    const x = (k) => (t1 === t0 ? (W + L - R) / 2 : L + ((new Date(k + 'T12:00').getTime() - t0) / (t1 - t0)) * (W - L - R));
    const y = (v) => T + (1 - (v - lo) / (hi - lo || 1)) * (H - T - B);
    const ticks = [lo, Math.round((lo + hi) / 2), hi];
    const cleanPts = pts.filter((p) => p.clean);
    const line = cleanPts.map((p) => `${x(p.k).toFixed(1)},${y(p.clean).toFixed(1)}`).join(' ');
    const tgt = ex && ex.target ? `<line x1="${L}" x2="${W - R}" y1="${y(ex.target)}" y2="${y(ex.target)}" stroke="#a59ea3" stroke-dasharray="4 4"/><text x="${W - R}" y="${y(ex.target) - 4}" text-anchor="end" fill="#a59ea3" font-size="11">cible ${ex.target}</text>` : '';
    const lbl = W > 300 ? [pts[0], pts[pts.length - 1]].filter((p, i, a) => i === 0 || p.k !== a[0].k).map((p, i) => `<text x="${x(p.k)}" y="${H - 6}" fill="#a59ea3" font-size="11" text-anchor="${i ? 'end' : 'start'}">${new Date(p.k + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</text>`).join('') : '';
    svg.innerHTML =
      ticks.map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#3a3439"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" fill="#a59ea3" font-size="11">${v}</text>`).join('') +
      tgt +
      pts.map((p) => `<circle cx="${x(p.k)}" cy="${y(p.all)}" r="3" fill="none" stroke="#a59ea3" stroke-opacity=".6"/>`).join('') +
      (cleanPts.length > 1 ? `<polyline points="${line}" fill="none" stroke="#e5383b" stroke-width="2.5" stroke-linejoin="round"/>` : '') +
      cleanPts.map((p) => `<circle cx="${x(p.k)}" cy="${y(p.clean)}" r="4" fill="#e5383b"/>`).join('') + lbl;
  };

  const renderExCards = () => {
    charts.splice(0).forEach((ro) => ro.disconnect());
    $('exCards').innerHTML = state.exercises.map((e) => {
      const ls = logsOf(e.id);
      const best = bestClean(e.id);
      const first = ls.find((l) => l.clean);
      const gain = first && best ? best - first.bpm : 0;
      const pct = e.target && best ? clamp((best / e.target) * 100, 0, 100) : 0;
      return `<div class="card">
        <div class="exhead"><div><div class="mute">${esc(e.group)}</div><h2 style="margin:0">${esc(e.name)}</h2></div>
        <div style="text-align:right"><div class="num">${best || '–'}</div><div class="mute">${best ? 'meilleur propre' : 'pas encore'}</div></div></div>
        ${e.target ? `<div class="bar"><i style="width:${pct}%"></i></div><div class="mute">${Math.round(pct)} % de la cible (${e.target} BPM)</div>` : ''}
        ${gain > 0 ? `<div class="mute">+${gain} BPM depuis le premier tempo propre</div>` : ''}
        <div class="fig">${ls.length ? `<svg data-ex="${esc(e.id)}" role="img" aria-label="Évolution du tempo"></svg>` : '<div class="empty">Aucun tempo noté pour cet exercice.</div>'}</div>
        ${ls.length ? `<details><summary>Historique (${ls.length})</summary><ul class="log">${[...ls].reverse().map((l) => `<li><span>${fmtDay(dayKey(new Date(l.ts)))}${l.note ? `<br><span class="mute">${esc(l.note)}</span>` : ''}</span><span class="row" style="gap:6px;flex-wrap:nowrap"><span class="num">${l.bpm}</span><span class="tag${l.clean ? ' ok' : ''}">${l.clean ? 'propre' : 'essai'}</span><button class="sm ghost" data-del="${esc(l.id)}" aria-label="Supprimer">×</button></span></li>`).join('')}</ul></details>` : ''}
      </div>`;
    }).join('');
    $('exCards').querySelectorAll('svg[data-ex]').forEach((s) => {
      const ro = new ResizeObserver(() => drawChart(s, s.dataset.ex));
      ro.observe(s); charts.push(ro);
    });
  };
  $('exCards').addEventListener('click', (e) => {
    const b = e.target.closest('[data-del]');
    if (!b) return;
    const gone = state.logs.find((l) => l.id === b.dataset.del);
    state.logs = state.logs.filter((l) => l.id !== b.dataset.del);
    save(); renderAll();
    toast('Entrée supprimée', () => { state.logs.push(gone); save(); renderAll(); });
  });

  // ---------- exercices ----------
  const renderExList = () => {
    $('exList').innerHTML = state.exercises.map((e) => `<div class="exedit ex" data-id="${esc(e.id)}">
      <div class="grp">${esc(e.group)}</div>
      <input type="text" data-f="name" value="${esc(e.name)}" aria-label="Nom">
      <div class="tg"><input type="number" data-f="target" value="${e.target || ''}" placeholder="Cible" inputmode="numeric" min="20" max="400" aria-label="Tempo cible"><span class="mute">BPM</span></div>
      <button class="sm ghost" data-rm>Suppr.</button></div>`).join('');
    $('blkEdit').innerHTML = state.blocks.map((b, i) => `<div class="exedit" style="grid-template-columns:minmax(0,1fr) 92px"><span>${esc(b.key === 'lead' ? 'Lead (trémolo / solos un jour sur deux)' : b.name)}</span><input type="number" data-blk="${i}" value="${b.min}" min="1" max="60" inputmode="numeric" aria-label="Minutes"></div>`).join('') +
      `<p class="mute" style="margin:8px 0 0">Total : ${state.blocks.reduce((s, b) => s + b.min, 0)} min</p>`;
  };
  $('exList').addEventListener('change', (e) => {
    const row = e.target.closest('[data-id]'); if (!row) return;
    const ex = exById(row.dataset.id); if (!ex) return;
    if (e.target.dataset.f === 'name') ex.name = e.target.value.trim() || ex.name;
    if (e.target.dataset.f === 'target') { const v = parseInt(e.target.value, 10); ex.target = v >= 20 && v <= 400 ? v : null; }
    save(); renderSel(); renderBpm(); renderExCards();
  });
  $('exList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-rm]'); if (!b) return;
    if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = 'Sûr ?'; b.classList.add('primary'); setTimeout(() => { if (b.isConnected) { b.dataset.armed = ''; b.textContent = 'Suppr.'; b.classList.remove('primary'); } }, 3000); return; }
    const id = b.closest('[data-id]').dataset.id;
    const snap = { ex: state.exercises.slice(), logs: state.logs.slice() };
    state.exercises = state.exercises.filter((x) => x.id !== id);
    state.logs = state.logs.filter((l) => l.exId !== id);
    save(); renderAll();
    toast('Exercice supprimé', () => { state.exercises = snap.ex; state.logs = snap.logs; save(); renderAll(); });
  });
  $('blkEdit').addEventListener('change', (e) => {
    const i = e.target.dataset.blk; if (i === undefined) return;
    const v = clamp(parseInt(e.target.value, 10) || 1, 1, 60);
    state.blocks = state.blocks.map((b, k) => (k === Number(i) ? { ...b, min: v } : b));
    save(); if (!timer.running) resetTimer(); renderExList();
  });
  $('addEx').addEventListener('click', () => {
    const name = $('newName').value.trim(); if (!name) { $('newName').focus(); return; }
    const t = parseInt($('newTarget').value, 10);
    const ex = { id: uid(), group: 'Perso', name, target: t >= 20 && t <= 400 ? t : null };
    state.exercises.push(ex); state.sel = ex.id;
    $('newName').value = ''; $('newTarget').value = '';
    save(); renderAll(); toast('Exercice ajouté');
  });

  // ---------- export / import ----------
  $('exp').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `heafy-practice-${dayKey()}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $('impBtn').addEventListener('click', () => $('imp').click());
  $('imp').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const s = JSON.parse(await f.text());
      if (!Array.isArray(s.exercises) || !Array.isArray(s.logs)) throw new Error('format');
      const prev = state;
      state = { practice: {}, blocks: DEFAULT_BLOCKS, bpm: 80, sub: 1, ...s };
      save(); resetTimer(); renderAll();
      toast('Données importées', () => { state = prev; save(); renderAll(); });
    } catch (err) { toast('Fichier non reconnu'); }
    e.target.value = '';
  });

  // ---------- navigation ----------
  const show = (v) => {
    document.querySelectorAll('.view').forEach((s) => s.classList.toggle('on', s.id === 'v-' + v));
    document.querySelectorAll('nav button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.v === v)));
    if (v === 'progres') { renderStats(); renderExCards(); }
    window.scrollTo(0, 0);
  };
  document.querySelector('nav').addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) show(b.dataset.v); });

  const renderAll = () => { renderSel(); renderBpm(); renderToday(); renderStats(); renderExCards(); renderExList(); };
  $('today').textContent = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  renderAll(); renderTimer();
  window.addEventListener('pagehide', () => { if (timer.acc > 0) { addPractice(timer.acc); timer.acc = 0; } save(); });

  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
