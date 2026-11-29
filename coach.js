/* Fitko · Tréner – panel trénera nad tabuľkami klientov (specs/003-coach-panel).
 * Zoznam klientov → panel klienta: cviky × týždne na jednej ploche, insighty, snapshot
 * a rozpracovaný ďalší týždeň ako posledný stĺpec, ktorý sa jedným klikom pošle klientovi.
 * Každý klient = jeho Apps Script (rola „coach“ = meno + heslo trénera). */
(function () {
  'use strict';

  const C = window.FitkoCalc;
  // Verzia panela = ?v= v odkaze na tento skript (trener.html); porovnáva sa s version.json.
  const PANEL_VERSION = (() => { try { return Number(new URL(document.currentScript.src).searchParams.get('v')) || 0; } catch (_) { return 0; } })();
  const KEY = { cred: 'fitko.coach', clients: 'fitko.coach.clients', settings: 'fitko.coach.settings', view: 'fitko.coach.view' };
  const draftKey = (id) => 'fitko.coach.draft.' + id;
  const seenKey = (id) => 'fitko.coach.seen.' + id;
  const DAY_NAMES = ['Ne', 'Po', 'Ut', 'St', 'Št', 'Pi', 'So'];
  const PCT_OPTIONS = [0, 2.5, 5, 7.5, 10];
  const STEP_OPTIONS = [1, 1.25, 2, 2.5, 5, 10];
  const FIELDS = ['sets', 'weight', 'rpe', 'note'];

  // ---------------------------------------------------------------------------
  // Pomocné funkcie
  // ---------------------------------------------------------------------------
  function load(key, fallback) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (_) { return fallback; }
  }
  function save(key, v) {
    try { if (v == null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(v)); } catch (_) { /* nič */ }
  }
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const norm = (s) => String(s || '').toUpperCase().replace(/\s+/g, ' ').trim();
  const pad = (n) => String(n).padStart(2, '0');
  const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const todayIso = () => isoDate(new Date());
  const isoPlus = (iso, days) => { const [y, m, d] = iso.split('-').map(Number); return isoDate(new Date(y, m - 1, d + days)); };
  const splitParts = (name) => String(name || '').split(/\s+\+\s+/).map((p) => p.trim()).filter(Boolean);
  const matchKey = (s) => norm(s).replace(/\(.*?\)/g, ' ').replace(/\s+-\s+.*$/, '').replace(/\bOF CHOICE\b/g, ' ').replace(/\bDUMB+ELLS?\b/g, 'DB').replace(/\s+/g, ' ').trim();
  const nameKey = (name) => splitParts(name).map(matchKey).join(' + ');
  const cap = (s) => { const t = String(s || '').trim().toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); };
  const nice = (name) => splitParts(name).map(cap).join(' + ');
  const fmtKg = (n) => (Math.round(n * 100) / 100).toString().replace('.', ',');
  const hasAny = (f) => Boolean(f && (f.sets || f.weight || f.rpe));
  // klient na cvik niečo zapísal (aj len poznámku) – taký cvik tréner nesmie vymazať ani vymeniť
  const touched = (f) => Boolean(hasAny(f) || (f && String(f.note || '').trim()));
  const prettySets = (s) => (s ? String(s).replace(/\s*[xX×]\s*/g, '×').replace(/BOTH/gi, ' obe').replace(/\s+/g, ' ').trim() : '');
  const prettyNum = (s) => String(s || '').replace(/(\d)\.(\d)/g, '$1,$2');
  const isNumW = (s) => /^[\d.,\s–-]+$/.test(String(s || '').trim()) && /\d/.test(String(s || ''));
  const sameFields = (a, b) => FIELDS.every((k) => String((a || {})[k] || '').trim() === String((b || {})[k] || '').trim());
  const idFor = (url) => { let h = 0; for (const ch of String(url)) h = (h * 31 + ch.charCodeAt(0)) | 0; return 'c' + (h >>> 0).toString(36); };
  const plural = (n, one, few, many) => (n === 1 ? one : n >= 2 && n <= 4 ? few : many);

  function parseDate(raw) {
    const s = String(raw || '').trim();
    if (!s) return null;
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = s.match(/^(\d{1,2})\.\s*(\d{1,2})\.?\s*(\d{4})?$/);
    if (m) {
      const day = +m[1], mon = +m[2] - 1;
      if (m[3]) return isoDate(new Date(+m[3], mon, day));
      const now = new Date();
      let best = null;
      for (const y of [now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1]) {
        const d = new Date(y, mon, day);
        if (!best || Math.abs(d - now) < Math.abs(best - now)) best = d;
      }
      return isoDate(best);
    }
    return null;
  }
  const dateOf = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
  function formatDate(iso, withDay = true) {
    if (!iso) return '';
    const date = dateOf(iso);
    return withDay ? `${DAY_NAMES[date.getDay()]} ${date.getDate()}.${date.getMonth() + 1}.` : `${date.getDate()}.${date.getMonth() + 1}.`;
  }
  const daysBetween = (a, b) => Math.round((dateOf(b) - dateOf(a)) / 86400000);
  const daysAgo = (iso) => Math.round((new Date(new Date().toDateString()) - dateOf(iso)) / 86400000);
  function doneSummary(d) {
    const parts = [];
    if (d.sets) parts.push(d.sets === 'Ok' ? 'Ok' : prettySets(d.sets));
    if (d.weight) parts.push(prettyNum(d.weight) + (isNumW(d.weight) ? ' kg' : ''));
    if (d.rpe) parts.push('RPE ' + prettyNum(d.rpe));
    return parts.join(' · ');
  }
  // Potvrdenie priamo v paneli (namiesto systémového okna prehliadača).
  function confirmBox(text, okLabel, cancelLabel) {
    return new Promise((resolve) => {
      const el = document.createElement('div');
      el.className = 'modal-bg';
      el.innerHTML = `<div class="modal" role="alertdialog" aria-modal="true"><p>${esc(text)}</p><div class="pacts"><button class="btn small ghost" data-m="0">${esc(cancelLabel || 'Zrušiť')}</button><button class="btn small" data-m="1">${esc(okLabel || 'Áno')}</button></div></div>`;
      const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } };
      const done = (v) => { el.remove(); document.removeEventListener('keydown', key, true); resolve(v); };
      el.addEventListener('click', (e) => { const b = e.target.closest('[data-m]'); if (b) done(b.dataset.m === '1'); else if (e.target === el) done(false); });
      document.addEventListener('keydown', key, true);
      document.body.appendChild(el);
      el.querySelector('[data-m="1"]').focus();
    });
  }

  function toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('show'), 3200);
  }

  // Rozloženie hárku podľa hlavičiek (rovnako ako apka): WEEK n / DAY n / EXERCISE n × 9 stĺpcov.
  function parsePlan(rows) {
    const weeks = [];
    let week = null;
    let layout = { exCols: [3, 12, 21, 30, 39, 48], date: 1, note: 2, time: 57, sesh: 59 };
    for (const c of rows) {
      const cells = c.map((v) => String(v || '').trim());
      const exCols = [];
      cells.forEach((v, i) => { if (/^EXERCISE\s*\d+$/i.test(v)) exCols.push(i); });
      if (exCols.length) {
        const first = exCols[0];
        const dIdx = cells.findIndex((v, i) => /^DATE$/i.test(v) && i < first);
        const nIdx = cells.findIndex((v, i) => /^NOTES$/i.test(v) && i < first);
        const tIdx = cells.findIndex((v) => /^WORKOUT TIME$/i.test(v));
        const sIdx = cells.map((v, i) => (/^SESH RPE$/i.test(v) ? i : -1)).filter((i) => i >= 0);
        layout = { exCols, date: dIdx > 0 ? dIdx : 1, note: nIdx, time: tIdx, sesh: sIdx.length > 1 ? sIdx[1] : -1 };
      }
      const a = cells[0] || '';
      const w = a.match(/^WEEK\s*(\d+)/i);
      if (w) { week = { n: +w[1], days: [] }; weeks.push(week); continue; }
      const d = a.match(/^DAY\s*(\d+)/i);
      if (!week || !d) continue;
      const at = (i) => (i >= 0 ? cells[i] || '' : '');
      const day = { n: +d[1], date: parseDate(at(layout.date)), note: at(layout.note), time: at(layout.time), sesh: at(layout.sesh), slots: layout.exCols.map((col) => col + 1), exercises: [] };
      for (const col of layout.exCols) {
        const name = at(col);
        if (!name) continue;
        const v = (k) => at(col + k);
        day.exercises.push({
          col: col + 1, name,
          planned: { sets: v(1), weight: v(2), rpe: v(3), note: v(4) },
          done: { sets: v(5), weight: v(6), rpe: v(7), note: v(8) },
        });
      }
      week.days.push(day);
    }
    return weeks;
  }

  // ---------------------------------------------------------------------------
  // Stav
  // ---------------------------------------------------------------------------
  const oldCfg = load(KEY.cred, {}) || {};
  const state = {
    cred: { user: oldCfg.user || '', pass: oldCfg.pass || '' },
    clients: load(KEY.clients, null) || (oldCfg.scriptUrl ? [{ id: idFor(oldCfg.scriptUrl), scriptUrl: oldCfg.scriptUrl }] : []),
    data: {}, // id -> { loading, error, d }
    history: {}, // id -> { loading, sheets: [{ name, weeks }] }
    view: 'clients',
    clientId: null,
    focus: null, // insight, ktorý zvýrazňuje riadky
    drawer: null, // { kind: 'ex', key } | { kind: 'body' }
    pop: null, // { kind: 'note' | 'cell', r, w, top, left }
    busy: {},
    openNotes: new Set(), // riadky návrhu s otvorenou poznámkou
    openSwap: new Set(), // riadky návrhu s výmenou cviku
    loginError: null,
    localSettings: load(KEY.settings, { pct: 5, steps: {} }),
  };
  save('fitko.coach.draft', null); // náhľad zo spec 002 už neexistuje
  if (oldCfg.scriptUrl) save(KEY.cred, state.cred); // migrácia starého nastavenia
  save(KEY.clients, state.clients);

  const client = () => state.clients.find((c) => c.id === state.clientId) || null;
  const dataOf = (id) => (state.data[id] && state.data[id].d) || null;

  // ---------------------------------------------------------------------------
  // Komunikácia so skriptom klienta
  // ---------------------------------------------------------------------------
  // Sieťové a serverové chyby po slovensky (namiesto „Failed to fetch“ či „Unexpected token“).
  async function fetchJson(url, opts) {
    let res;
    try { res = await fetch(url, opts); } catch (_) { throw new Error('Bez spojenia so skriptom – skontroluj internet a skús znova'); }
    try { return await res.json(); } catch (_) { throw new Error(`Skript odpovedal chybou${res.status && res.status !== 200 ? ` (HTTP ${res.status})` : ''} – skús znova neskôr alebo skontroluj jeho nasadenie`); }
  }
  async function apiGet(c, sheet) {
    const url = new URL(c.scriptUrl);
    url.searchParams.set('token', state.cred.pass);
    url.searchParams.set('user', state.cred.user);
    if (sheet) url.searchParams.set('sheet', sheet);
    const data = await fetchJson(url.toString());
    if (!data.ok) throw new Error(data.error || 'Chyba skriptu');
    if (data.role !== 'coach') throw new Error('Tieto údaje nie sú prihlásenie trénera');
    return data;
  }
  async function apiPost(c, body) {
    const d = dataOf(c.id);
    return fetchJson(c.scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...body, sheet: d && d.sheet, token: state.cred.pass, user: state.cred.user }),
    });
  }

  async function loadClient(c, quiet) {
    const prev = state.data[c.id] || {};
    state.data[c.id] = { ...prev, loading: true, error: null };
    if (!quiet) render();
    try {
      const r = await apiGet(c);
      const d = {
        sheet: r.sheet, title: r.title || 'Klient', weeks: parsePlan(r.rows.map((x) => x.c)),
        weights: (r.weights || []).slice().sort((a, b) => (a.date < b.date ? -1 : 1)),
        photos: ((r.photos && r.photos.list) || []).slice().sort((a, b) => (a.date < b.date ? -1 : 1)),
        settings: r.settings ? { pct: Number(r.settings.pct), steps: r.settings.steps || {} } : null,
        version: Number(r.version) || (r.settings ? 2 : 1),
        historyNames: (r.history || []).filter((n) => n !== r.sheet),
      };
      state.data[c.id] = { loading: false, error: null, d };
      if (c.title !== d.title || c.sheet !== d.sheet) { c.title = d.title; c.sheet = d.sheet; save(KEY.clients, state.clients); }
    } catch (e) {
      state.data[c.id] = { ...prev, loading: false, error: e.message || String(e), errorAt: Date.now() };
    }
    render();
    return state.data[c.id];
  }
  const loadAll = () => Promise.all(state.clients.map((c) => loadClient(c, true))).then(render);

  // Staršie bloky (skryté hárky) pre graf cviku – raz za otvorenie klienta.
  async function loadHistory(c) {
    const d = dataOf(c.id);
    if (!d || state.history[c.id]) return;
    state.history[c.id] = { loading: true, sheets: [] };
    const sheets = [];
    for (const name of d.historyNames) {
      try {
        const r = await apiGet(c, name);
        const weeks = parsePlan(r.rows.map((x) => x.c));
        if (weeks.length) sheets.push({ name, weeks });
      } catch (_) { /* hárok preskočíme */ }
    }
    state.history[c.id] = { loading: false, sheets };
    render();
  }

  // ---------------------------------------------------------------------------
  // Model plochy: riadky = deň + cvik, stĺpce = týždne
  // ---------------------------------------------------------------------------
  const weekHasEx = (w) => w.days.some((d) => d.exercises.length);
  function weekRange(w) {
    const dates = w.days.map((d) => d.date).filter(Boolean);
    if (!dates.length) return '';
    const a = formatDate(dates[0], false), b = formatDate(dates[dates.length - 1], false);
    return a === b ? a : `${a} – ${b}`;
  }
  function currentWeekIdx(d) {
    const t = todayIso();
    const i = d.weeks.findIndex((w) => w.days.some((x) => x.date === t));
    if (i >= 0 && weekHasEx(d.weeks[i])) return i;
    for (let k = d.weeks.length - 1; k >= 0; k--) {
      const dates = d.weeks[k].days.map((x) => x.date).filter(Boolean);
      if (weekHasEx(d.weeks[k]) && dates.length && dates[0] <= t) return k;
    }
    for (let k = d.weeks.length - 1; k >= 0; k--) if (weekHasEx(d.weeks[k])) return k;
    return -1;
  }
  const weekStarted = (w) => w.days.some((x) => x.exercises.some((e) => touched(e.done)));
  const lastPlannedIdx = (d) => d.weeks.reduce((m, w, i) => (weekHasEx(w) ? i : m), -1);

  // Všetky záznamy cvikov chronologicky (pre „posledný výkon“ a návrh).
  function entries(d) {
    const out = [];
    d.weeks.forEach((w, wi) => w.days.forEach((day) => day.exercises.forEach((e) => {
      out.push({ wi, week: w.n, day: day.n, date: day.date, name: e.name, key: nameKey(e.name), planned: e.planned, done: e.done });
    })));
    return out;
  }
  function lastBefore(d, name, wi, dayN) {
    const k = nameKey(name);
    const list = entries(d).filter((x) => x.key === k && hasAny(x.done) && (x.wi < wi || (x.wi === wi && x.day < dayN)));
    return list[list.length - 1] || null;
  }

  // Kľúč riadku: deň + cvik; druhý výskyt rovnakého cviku v ten istý deň dostane #2…
  function occKey(day, e) {
    const k = nameKey(e.name);
    const n = day.exercises.filter((x) => nameKey(x.name) === k && x.col < e.col).length;
    return `${day.n}|${k}${n ? '#' + (n + 1) : ''}`;
  }
  function buildModel(d) {
    const cols = d.weeks.map((w, wi) => ({ w, wi })).filter(({ w }) => weekHasEx(w));
    const rows = new Map();
    cols.forEach(({ w, wi }) => w.days.forEach((day) => day.exercises.forEach((e) => {
      const key = occKey(day, e);
      let r = rows.get(key);
      if (!r) { r = { key, day: day.n, name: e.name, cells: {} }; rows.set(key, r); }
      r.cells[w.n] = { e, day, w, wi };
      r.name = e.name;
      r.order = e.col; // poradie podľa posledného týždňa, v ktorom cvik je
      r.lastWi = wi;
    })));
    const list = [...rows.values()].sort((a, b) => a.day - b.day || b.lastWi - a.lastWi || a.order - b.order);
    for (const r of list) {
      const done = cols.map(({ w }) => r.cells[w.n]).filter((c) => c && hasAny(c.e.done)).map((c) => ({ planned: c.e.planned, done: c.e.done }));
      r.trend = C.trend(r.name, done);
    }
    const days = [...new Set(list.map((r) => r.day))].sort((a, b) => a - b);
    return { cols, rows: list, days };
  }

  const noteId = (w, day, e) => `${w}|${day}|${e.col}|${e.done.note}`;
  function insightsOf(c, d, model) {
    const seen = new Set(load(seenKey(c.id), []));
    const g = { up: [], same: [], down: [], fatigue: [], notes: [], unseen: [], pain: [] };
    const painFrom = isoPlus(todayIso(), -21);
    const painTop = painFlag(d);
    // cviky, ktoré už v pláne nie sú (posledný odcvičený týždeň ich nemá), sa do trendov nerátajú
    const doneWis = model.cols.filter(({ w }) => w.days.some((x) => x.exercises.some((e) => hasAny(e.done)))).map(({ wi }) => wi);
    const lastDoneWi = doneWis.length ? Math.max(...doneWis) : -1;
    for (const r of model.rows) {
      const live = r.lastWi >= lastDoneWi;
      if (!live) { /* len poznámky */ } else if (r.trend.kind === 'up') g.up.push(r.key);
      else if (r.trend.kind === 'down') g.down.push(r.key);
      else if (r.trend.kind === 'same') g.same.push(r.key);
      if (live && r.trend.fatigue) g.fatigue.push(r.key);
      for (const cell of Object.values(r.cells)) {
        const id = noteId(cell.w.n, cell.day.n, cell.e);
        if (cell.e.done.note && !seen.has(id)) { if (!g.notes.includes(r.key)) g.notes.push(r.key); g.unseen.push(id); }
        const nt = String(cell.e.done.note || '');
        if (nt && (!cell.day.date || cell.day.date >= painFrom) && PAIN_ANY.test(nt) && !g.pain.includes(r.key) && (!painTop || painTop.label === 'bolesť' || PAIN.find(([l]) => l === painTop.label)[1].test(nt))) g.pain.push(r.key);
      }
    }
    return g;
  }
  function markNotesSeen(c) {
    const d = dataOf(c.id);
    if (!d) return;
    const ids = [];
    d.weeks.forEach((w) => w.days.forEach((day) => day.exercises.forEach((e) => { if (e.done.note) ids.push(noteId(w.n, day.n, e)); })));
    save(seenKey(c.id), ids);
  }

  // Stav týždňa: koľko tréningových dní má niečo zapísané, posledný tréning, čo čaká.
  // ----- Kalendár a stav klienta (v27) -----
  const weekStart = (w) => w.days.map((x) => x.date).filter(Boolean)[0] || null;
  const weekEnd = (w) => { const ds = w.days.map((x) => x.date).filter(Boolean); return ds.length ? ds[ds.length - 1] : null; };
  // „teraz“ = týždeň, ktorého prvý deň je najviac 6 dní pred dneškom
  function isNowWeek(w) {
    const t = todayIso();
    const d = client() && dataOf(client().id);
    const weeks = d ? d.weeks : [w];
    const cur = weeks.filter((x) => { const f = weekStart(x); return f && f <= t && t < isoPlus(f, 7); }).pop();
    return Boolean(cur && cur.n === w.n);
  }
  // Má klient plán na tento týždeň? (posledný naplánovaný týždeň už skončil → chýba)
  function planStatus(d) {
    const lp = lastPlannedIdx(d);
    if (lp < 0) return { missing: true, n: (d.weeks[0] && d.weeks[0].n) || 1, empty: true };
    const f = weekStart(d.weeks[lp]);
    if (f && isoPlus(f, 7) <= todayIso()) return { missing: true, n: expectedTarget(d, lp) };
    return { missing: false, until: weekEnd(d.weeks[lp]) };
  }
  // Dochádzka: odcvičené / naplánované tréningy s dátumom do dneška za posledné týždne
  function adherence(d, weeks = 3) {
    const t = todayIso(), from = isoPlus(t, -7 * weeks);
    let due = 0, done = 0;
    for (const w of d.weeks) for (const x of w.days) {
      if (!x.exercises.length || !x.date || x.date >= t || x.date < from) continue;
      due++;
      if (x.exercises.some((e) => hasAny(e.done))) done++;
    }
    return { done, due };
  }
  // Bolesti z poznámok klienta za posledné 3 týždne (koleno, chrbát…)
  const PAIN = [['koleno', /kolen|koleno/i], ['chrbát', /chrb|kríž|driek/i], ['rameno', /ramen|rameno/i], ['krk', /\bkrk/i], ['lakeť', /lak[ťt]/i], ['zápästie', /zápäst/i], ['bedro', /bedr/i], ['členok', /členk|členok/i]];
  const PAIN_ANY = /bol(í|ia|el|ela|elo|esť|est)|boles|zranen|natiahn|pich/i;
  function painFlag(d) {
    const from = isoPlus(todayIso(), -21);
    const cnt = {};
    for (const w of d.weeks) for (const x of w.days) {
      if (x.date && x.date < from) continue;
      for (const e of x.exercises) {
        const n = String(e.done.note || '');
        if (!n) continue;
        if (!PAIN_ANY.test(n)) continue;
        const part = PAIN.find(([, re]) => re.test(n));
        const k = part ? part[0] : 'bolesť';
        cnt[k] = (cnt[k] || 0) + 1;
      }
    }
    const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
    return top ? { label: top[0], count: top[1] } : null;
  }

  function weekStatus(d) {
    const wi = currentWeekIdx(d);
    if (wi < 0) return null;
    const w = d.weeks[wi];
    const days = w.days.filter((x) => x.exercises.length);
    const doneDays = days.filter((x) => x.exercises.some((e) => hasAny(e.done)));
    const next = days.find((x) => !x.exercises.some((e) => hasAny(e.done)) && (!x.date || x.date >= todayIso()));
    let last = null;
    // odcvičené dopredu (dátum plánu v budúcnosti) = dnes
    d.weeks.forEach((ww) => ww.days.forEach((x) => { const dt = x.date && x.date > todayIso() ? todayIso() : x.date; if (dt && x.exercises.some((e) => hasAny(e.done)) && (!last || dt > last)) last = dt; }));
    const nextDue = next && (!next.date || next.date >= todayIso()) ? next : null;
    return { w, done: doneDays.length, total: days.length, next: nextDue, last };
  }
  function weightStatus(d) {
    const ws = d.weights;
    if (!ws.length) return null;
    const last = ws[ws.length - 1];
    const ref = ws.filter((x) => x.date <= isoPlus(last.date, -7)).pop();
    const avg = (from) => { const v = ws.filter((x) => x.date >= from).map((x) => x.kg); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    // trend za 4 týždne (nie šum týždeň na týždeň) a koľko dní sa nevážil
    const inWin = ws.filter((x) => x.date <= isoPlus(last.date, -21) && x.date >= isoPlus(last.date, -42));
    const ref28 = inWin.length ? inWin[inWin.length - 1] : (ws[0].date <= isoPlus(last.date, -14) && ws[0].date >= isoPlus(last.date, -42) ? ws[0] : null);
    const refDays = ref28 ? daysBetween(ref28.date, last.date) : null;
    return { last, refDays, diff: ref ? last.kg - ref.kg : null, d28: ref28 ? Math.round((last.kg - ref28.kg) * 10) / 10 : null, ago: daysAgo(last.date), avg7: avg(isoPlus(todayIso(), -6)), avg30: avg(isoPlus(todayIso(), -29)), recent: ws.filter((x) => x.date >= isoPlus(todayIso(), -29)) };
  }

  // ---------------------------------------------------------------------------
  // Nastavenia progresie (cieľ %, krok pri cviku) – v tabuľke, pri starom skripte lokálne
  // ---------------------------------------------------------------------------
  const settingsOf = (d) => (d && d.settings) || state.localSettings;
  const stepFor = (d, name) => Number(settingsOf(d).steps[nameKey(name)]) || (/\b(DB|DUMB+ELLS?|JEDNORU\w*)\b/i.test(name) ? 2 : 2.5);
  async function saveSetting(c, key, value) {
    const d = dataOf(c.id);
    const st = settingsOf(d);
    if (key === 'progres_percent') st.pct = value; else st.steps[key.slice(5)] = value;
    render();
    if (!d || !d.settings) { save(KEY.settings, state.localSettings); return; }
    try {
      const out = await apiPost(c, { op: 'setting', key, value });
      if (!out.ok) throw new Error(out.error);
    } catch (err) { toast('Nastavenie sa neuložilo do tabuľky: ' + err.message); }
  }

  // ---------------------------------------------------------------------------
  // Rozpracovaný týždeň (posledný stĺpec)
  // ---------------------------------------------------------------------------
  function getDraft(c) {
    const d = c && dataOf(c.id);
    const dr = c && load(draftKey(c.id), null);
    return dr && d && dr.sheet === d.sheet && d.weeks.some((w) => w.n === dr.from) ? dr : null;
  }
  const putDraft = (c, dr) => {
    const prev = load(draftKey(c.id), null);
    if (!dr || !prev || prev.from !== dr.from || prev.target !== dr.target) { state.openSwap.clear(); state.openNotes.clear(); }
    save(draftKey(c.id), dr);
  };

  function expectedTarget(d, wi) {
    for (let k = wi + 1; k < d.weeks.length; k++) if (!weekHasEx(d.weeks[k])) return d.weeks[k].n;
    return Math.max(...d.weeks.map((w) => w.n)) + 1;
  }

  // Okolnosti pre návrh (R7): koľko dní cvik necvičil, vynechané tréningy za 2 týždne, poznámka klienta.
  function missedRecent(d) {
    const t = todayIso(), from = isoPlus(t, -14);
    let n = 0;
    for (const w of d.weeks) for (const x of w.days) if (x.exercises.length && x.date && x.date < t && x.date >= from && !x.exercises.some((e) => hasAny(e.done))) n++;
    return n;
  }
  function ctxFor(d, date, note) {
    return { gapDays: date ? daysAgo(date) : 0, missedRecent: missedRecent(d), note: note || '' };
  }

  // Dni pre nový / upravovaný týždeň: dni zo zdrojového týždňa; deň, ktorý je v ňom prázdny
  // (tréner ho ešte nenaplánoval), sa doplní z posledného staršieho týždňa, ktorý ho má.
  // Doplní sa len deň, ktorého riadok v týždni existuje (inak by ho nebolo kam zapísať).
  function templateDays(d, wi) {
    return d.weeks[wi].days.map((day) => {
      if (day.exercises.length) return { day, tplWi: wi, borrowed: null };
      for (let k = wi - 1; k >= 0; k--) {
        const od = d.weeks[k].days.find((x) => x.n === day.n && x.exercises.length);
        if (od) return { day: od, tplWi: k, borrowed: d.weeks[k].n };
      }
      return null;
    }).filter(Boolean);
  }

  // Dátumy dní, ktoré v cieľovom týždni chýbajú: prvý týždeň (zvolí tréner) a dni doplnené zo
  // staršieho týždňa (ich dátum + 7 dní za každý týždeň). Skript v4 ich zapíše len do prázdnej bunky.
  function draftDates(d, dr) {
    if (dr.first) {
      const used = new Set((dr.extra || []).filter((x) => x.fields.name.trim()).map((x) => String(x.day)));
      return Object.fromEntries(Object.entries(dr.dates || {}).filter(([k, v]) => v && used.has(String(k))));
    }
    const wi = d.weeks.findIndex((w) => w.n === dr.from);
    if (wi < 0) return {};
    const target = dr.target || expectedTarget(d, wi);
    const out = {};
    const rowsNow = draftRows(client(), d, dr);
    for (const { day, borrowed } of templateDays(d, wi)) {
      if (!borrowed || !day.date) continue;
      if (!rowsNow.some((r) => r.day.n === day.n && r.borrowed && !r.skip)) continue; // celý deň vynechaný
      const own = d.weeks[wi].days.find((x) => x.n === day.n);
      if (own && own.date) continue;
      out[day.n] = isoPlus(day.date, 7 * (target - borrowed));
    }
    return out;
  }
  // Predvolené dátumy prvého týždňa: najbližší pondelok, potom každý druhý deň (Po, St, Pi…)
  function defaultFirstDates(w) {
    const t = dateOf(todayIso());
    const add = (t.getDay() + 6) % 7 === 0 ? 0 : 7 - ((t.getDay() + 6) % 7);
    const mon = isoPlus(todayIso(), add);
    const out = {};
    const step = w.days.length <= 3 ? 2 : 1;
    w.days.forEach((x, i) => { if (!x.date) out[x.n] = isoPlus(mon, Math.min(6, i * step)); });
    return out;
  }

  // Návrhy pre cviky zdrojového týždňa (rovnaké pravidlá ako spec 002 – calc.js).
  function draftRows(c, d, dr) {
    const wi = d.weeks.findIndex((w) => w.n === dr.from);
    const pct = settingsOf(d).pct / 100;
    const out = [];
    for (const { day, tplWi, borrowed } of templateDays(d, wi)) {
      for (const e of day.exercises) {
        const src = hasAny(e.done) ? { planned: e.planned, done: e.done, wi: tplWi, day: day.n, week: d.weeks[tplWi].n } : lastBefore(d, e.name, tplWi, day.n);
        const prev = src ? lastBefore(d, e.name, src.wi, src.day) : null;
        const srcDate = src && d.weeks[src.wi] ? (d.weeks[src.wi].days.find((x) => x.n === src.day) || {}).date : null;
        const s = C.withContext(C.suggest({
          name: e.name, planned: e.planned, done: src ? src.done : {},
          prevMissed: prev ? C.missed(e.name, prev.planned, prev.done) : false,
          step: stepFor(d, e.name), pct,
        }), e.planned, ctxFor(d, srcDate, src && src.done.note));
        const key = `${day.n}|${e.col}`;
        let st = dr.rows[key] || {};
        // na tomto mieste je medzitým iný cvik → staré úpravy k nemu nepatria
        if (st.name && nameKey(st.name) !== nameKey(e.name)) st = {};
        const fields = st.edited && st.fields ? { ...st.fields } : dr.mode === 'copy' ? { ...e.planned } : { ...s.fields };
        const locked = Boolean(dr.edit && !borrowed && touched(e.done)); // úprava týždňa: klient už cvik zapísal
        out.push({ key, day, e, src, s, st, fields, skip: Boolean(st.skip) && !locked, locked, borrowed, rowKey: occKey(day, e) });
      }
    }
    return out;
  }
  // nový názov cviku pri „vymeniť“ (inak null)
  const newName = (r) => (r.locked ? null : r.fields.name && r.fields.name.trim() && nameKey(r.fields.name) !== nameKey(r.e.name) ? r.fields.name.trim().toUpperCase() : null);
  function draftChanges(drows, dr) {
    return drows.filter((r) => (r.borrowed ? !r.skip : r.skip || !sameFields(r.fields, r.e.planned) || newName(r))).length + (dr.extra || []).filter((x) => x.fields.name.trim()).length;
  }
  function freeSlot(d, dr, dayN) {
    const wi = d.weeks.findIndex((x) => x.n === dr.from);
    const day = wi >= 0 && d.weeks[wi].days.find((x) => x.n === dayN);
    if (!day) return null;
    const tpl = templateDays(d, wi).find((x) => x.day.n === dayN);
    const used = new Set((tpl ? tpl.day.exercises : []).map((e) => e.col).concat((dr.extra || []).filter((x) => x.day === dayN).map((x) => x.col)));
    return day.slots.find((col) => !used.has(col)) || null;
  }
  function doneSignature(d, from) {
    const wi = d.weeks.findIndex((w) => w.n === from);
    return JSON.stringify([d.weeks[wi - 1], d.weeks[wi]].filter(Boolean).map((w) => w.days.map((x) => x.exercises.map((e) => [e.col, e.name, e.done]))));
  }

  // Záloha vymazaného týždňa (len v tomto prehliadači) – „obnoviť“, kým je týždeň prázdny.
  const clearedKey = (id) => 'fitko.coach.cleared.' + id;
  function clearedFor(c, d) {
    const b = load(clearedKey(c.id), null);
    if (!b || !b.rows || !b.rows.length || (b.sheet && b.sheet !== d.sheet)) return null;
    const w = d.weeks.find((x) => x.n === b.n);
    if (!w || weekHasEx(w)) return null; // týždeň medzitým nanovo naplánovaný → pôvodný plán sa nemieša
    // obnoviť sa dá to, čo je v tabuľke ešte prázdne
    const rows = b.rows.filter((r) => { const day = w.days.find((x) => x.n === r.day); return day && !day.exercises.some((e) => e.col === r.col); });
    return rows.length ? { ...b, rows } : null;
  }
  async function restoreWeek(c) {
    const d = dataOf(c.id);
    const b = d && clearedFor(c, d);
    if (!b || state.busy.clear) return;
    state.busy.clear = true;
    render();
    try {
      const out = await apiPost(c, { op: 'applyWeek', from: b.n, target: b.n, rows: b.rows });
      if (!out.ok) throw new Error(out.error || 'Chyba skriptu');
      const failed = b.rows.filter((r, i) => !(out.results && out.results[i] && out.results[i].ok));
      save(clearedKey(c.id), failed.length ? { ...b, rows: failed } : null);
      await loadClient(c, true);
      toast(failed.length ? `T${b.n}: ${failed.length} ${plural(failed.length, 'cvik sa neobnovil', 'cviky sa neobnovili', 'cvikov sa neobnovilo')} (bunka už nie je prázdna)` : `T${b.n} je obnovený`);
    } catch (err) {
      toast('Nepodarilo sa obnoviť: ' + err.message);
    } finally {
      state.busy.clear = false;
      render();
    }
  }

  async function clearWeek(c, n) {
    if (state.busy.clear) return;
    state.busy.clear = true;
    try { await clearWeekInner(c, n); } finally { state.busy.clear = false; render(); }
  }
  async function clearWeekInner(c, n) {
    await loadClient(c, true); // čerstvé dáta: klient mohol medzitým začať cvičiť
    const d = dataOf(c.id);
    const w = d && d.weeks.find((x) => x.n === n);
    if (!w) return;
    if (weekStarted(w)) { toast(`T${n} už klient cvičil – vymazať sa nedá`); return; }
    const rows = [];
    for (const day of w.days) for (const e of day.exercises) rows.push({ day: day.n, col: e.col, expect: e.name, fields: { name: '', sets: '', weight: '', rpe: '', note: '' } });
    const backup = [];
    for (const day of w.days) for (const e of day.exercises) backup.push({ day: day.n, col: e.col, expect: '', fields: { name: e.name, sets: e.planned.sets, weight: e.planned.weight, rpe: e.planned.rpe, note: e.planned.note } });
    if (!rows.length) return;
    if (!(await confirmBox(`Vymazať celý plán T${n}? ${plural(rows.length, 'Zmaže sa', 'Zmažú sa', 'Zmaže sa')} ${rows.length} ${plural(rows.length, 'cvik', 'cviky', 'cvikov')} – dni a dátumy ostanú, týždeň potom pripravíš odznova.`, 'Vymazať', 'Nechať'))) return;
    if (!d.settings) { toast('Na vymazanie treba aktualizovať Apps Script klienta'); return; }
    render();
    try {
      const out = await apiPost(c, { op: 'applyWeek', from: n, target: n, rows });
      if (!out.ok) throw new Error(out.error || 'Chyba skriptu');
      const failed = (out.results || []).filter((x) => !x.ok).length;
      const okRows = backup.filter((b, i) => out.results && out.results[i] && out.results[i].ok);
      if (okRows.length) save(clearedKey(c.id), { n, sheet: d.sheet, rows: okRows, at: Date.now() });
      await loadClient(c, true);
      toast(failed ? `T${n}: ${failed} ${plural(failed, 'cvik sa nevymazal', 'cviky sa nevymazali', 'cvikov sa nevymazalo')} (tabuľka sa medzitým zmenila)` : `T${n} je prázdny – môžeš ho pripraviť odznova`);
    } catch (err) {
      toast('Nepodarilo sa vymazať: ' + err.message);
    } finally {
      state.busy.clear = false;
      render();
    }
  }

  async function sendDraft(c, retry) {
    let d = dataOf(c.id);
    let dr = getDraft(c);
    if (!d || !dr || state.busy.send) return;
    state.busy.send = true;
    render();
    const lastN = () => { const dd = dataOf(c.id); return dd ? dd.weeks.reduce((m, w) => (weekHasEx(w) ? Math.max(m, w.n) : m), 0) : 0; };
    let beforeLast = lastN();
    let expectN = null;
    try {
      // Klient mohol medzitým zapísať výsledky – načítaj aktuálne dáta a porovnaj.
      const sig = doneSignature(d, dr.from);
      await loadClient(c, true);
      d = dataOf(c.id);
      dr = getDraft(c);
      if (!d || !dr) throw new Error(state.data[c.id].error || 'Nepodarilo sa načítať tabuľku');
      if (!retry && doneSignature(d, dr.from) !== sig) { dr.stale = true; putDraft(c, dr); return; }
      beforeLast = lastN();
      const fwi = d.weeks.findIndex((w) => w.n === dr.from);
      // 3) druhé zariadenie / Excel medzitým naplánoval ďalší týždeň → neplánuj duplicitne
      if (!dr.edit && !dr.target && d.weeks.some((w, i) => i > fwi && weekHasEx(w))) { dr.stale = 'planned'; putDraft(c, dr); return; }
      expectN = dr.target ? null : expectedTarget(d, fwi);
      dr.stale = false;
      {
        const fw = d.weeks.find((w) => w.n === dr.from);
        const tw0 = dr.target ? d.weeks.find((w) => w.n === dr.target) : null;
        let moved = false;
        for (const x of dr.extra || []) {
          // obsadené iným cvikom (nie naším už zapísaným novým cvikom)
          const taken = (w) => { const day = w && w.days.find((q) => q.n === x.day); return Boolean(day && day.exercises.some((e) => e.col === x.col && nameKey(e.name) !== nameKey(x.fields.name))); };
          if (!taken(fw) && !taken(tw0)) continue;
          const others = { ...dr, extra: (dr.extra || []).filter((q) => q !== x) };
          const col = freeSlot(d, others, x.day);
          if (col && !(tw0 && (tw0.days.find((q) => q.n === x.day) || { exercises: [] }).exercises.some((e) => e.col === col))) { x.col = col; moved = true; }
        }
        if (moved) putDraft(c, dr);
      }
      const failedKeys = new Set((dr.failed || []).map((f) => f.key));
      const want = (k, changed) => (retry ? failedKeys.has(k) : changed);
      const send = [];
      const tw = dr.target ? d.weeks.find((w) => w.n === dr.target) : null;
      if (tw) {
        // Týždeň už v tabuľke je (úprava alebo opakovanie po chybe): pošli len to, čo sa od tabuľky
        // líši, a ako `expect` daj názov, ktorý v bunke naozaj je – nič sa nezapíše dvakrát a
        // neprepíšu sa ani úpravy urobené po čiastočnom zlyhaní.
        const cellAt = (dayN, col) => { const dd = tw.days.find((x) => x.n === dayN); return (dd && dd.exercises.find((x) => x.col === col)) || null; };
        // orig = čo v bunke má byť podľa toho, čo tréner videl ('' = prázdna bunka). Keď je tam iný
        // cvik, pošle sa expect = orig a skript zápis odmietne (constitution II) – nič sa neprepíše.
        const push = (key, dayN, col, want2, orig) => {
          const cur = cellAt(dayN, col);
          const curName = cur ? cur.name : '';
          const known = !cur || nameKey(curName) === nameKey(orig) || (want2 && nameKey(curName) === nameKey(want2.name));
          const expect = known ? curName : orig;
          if (!want2) {
            if (cur) send.push({ key, day: dayN, col, expect, fields: { name: '', sets: '', weight: '', rpe: '', note: '' } });
            return;
          }
          if (cur && nameKey(cur.name) === nameKey(want2.name) && sameFields(want2, cur.planned)) return;
          const fields = { sets: want2.sets, weight: want2.weight, rpe: want2.rpe, note: want2.note };
          if (!cur || nameKey(cur.name) !== nameKey(want2.name)) fields.name = want2.name;
          send.push({ key, day: dayN, col, expect, fields });
        };
        for (const r of draftRows(c, d, dr)) if (!retry || failedKeys.has(r.key) || (dr.rows[r.key] && dr.rows[r.key].afterFail)) push(r.key, r.day.n, r.e.col, r.skip ? null : { ...r.fields, name: newName(r) || r.e.name }, r.borrowed ? '' : r.e.name);
        for (const x of dr.extra || []) if (x.fields.name.trim() && (!retry || failedKeys.has('x:' + x.id) || x.afterFail)) push('x:' + x.id, x.day, x.col, { ...x.fields, name: x.fields.name.trim().toUpperCase() }, '');
      } else for (const r of draftRows(c, d, dr)) {
        if (r.borrowed) {
          if (!r.skip && want(r.key, true)) send.push({ key: r.key, day: r.day.n, col: r.e.col, expect: '', fields: { name: newName(r) || r.e.name, sets: r.fields.sets, weight: r.fields.weight, rpe: r.fields.rpe, note: r.fields.note } });
          continue;
        }
        if (r.skip) {
          if (want(r.key, true)) send.push({ key: r.key, day: r.day.n, col: r.e.col, expect: r.e.name, fields: { name: '', sets: '', weight: '', rpe: '', note: '' } });
          continue;
        }
        if (want(r.key, !sameFields(r.fields, r.e.planned) || Boolean(newName(r)))) {
          const fields = { sets: r.fields.sets, weight: r.fields.weight, rpe: r.fields.rpe, note: r.fields.note };
          if (newName(r)) fields.name = newName(r);
          send.push({ key: r.key, day: r.day.n, col: r.e.col, expect: r.e.name, fields });
        }
      }
      if (!tw) for (const x of dr.extra || []) {
        const k = 'x:' + x.id;
        if (x.fields.name.trim() && want(k, true)) {
          send.push({ key: k, day: x.day, col: x.col, expect: '', fields: { name: x.fields.name.trim().toUpperCase(), sets: x.fields.sets, weight: x.fields.weight, rpe: x.fields.rpe, note: x.fields.note } });
        }
      }
      let out;
      try {
        const dates = d.version >= 4 ? draftDates(d, dr) : {};
        if (!send.length && dr.target) { const adopted = dr.adopted; putDraft(c, null); toast(adopted ? `Týždeň ${dr.target} je u klienta ✓` : 'Bez zmien – tabuľka ostala, ako bola'); return; }
        out = await apiPost(c, { op: 'applyWeek', from: dr.from, target: dr.target || undefined, rows: send.map(({ key, ...rest }) => rest), ...(Object.keys(dates).length ? { dates } : {}) });
      } catch (err) {
        // Spojenie spadlo – ak sa týždeň už vytvoril, ďalší pokus nesmie vytvoriť druhý.
        await loadClient(c, true);
        const dd = dataOf(c.id);
        const tw2 = dd && expectN != null ? dd.weeks.find((w) => w.n === expectN) : null;
        const srcW = dd && dd.weeks.find((w) => w.n === dr.from);
        // týždeň sa vytvoril naším odoslaním, ak má presne to, čo sme poslali (kópia zdroja + naše riadky), nie Excel
        const want = new Map();
        if (srcW) for (const x of srcW.days) for (const e of x.exercises) want.set(`${x.n}|${e.col}`, e.name);
        for (const r of send) if (r.fields && r.fields.name !== undefined) want.set(`${r.day}|${r.col}`, r.fields.name);
        const ours = tw2 && weekHasEx(tw2) && [...want.entries()].every(([k, nm]) => {
          const [dn, col] = k.split('|').map(Number);
          const y = tw2.days.find((q) => q.n === dn);
          const f = y && y.exercises.find((q) => q.col === col);
          return nm ? Boolean(f && nameKey(f.name) === nameKey(nm)) : !f;
        });
        if (dd && lastN() > beforeLast && !dr.target && ours) {
          dr.target = expectN;
          dr.adopted = true;
          dr.failed = send.map((x) => ({ key: x.key, error: 'Spojenie sa prerušilo' }));
          putDraft(c, dr);
        }
        throw err;
      }
      if (!out.ok) throw new Error(/Neznáma operácia/.test(out.error || '') ? 'Apps Script je starý – aktualizuj ho podľa README' : out.error);
      dr.target = out.week;
      const failed = (out.results || []).map((res, i) => (res.ok ? null : { key: send[i].key, error: res.error })).filter(Boolean);
      if (failed.length) {
        dr.failed = failed;
        putDraft(c, dr);
        await loadClient(c, true);
        toast(`Týždeň ${out.week} je v tabuľke, ${failed.length} ${plural(failed.length, 'cvik sa nezapísal', 'cviky sa nezapísali', 'cvikov sa nezapísalo')}`);
        return;
      }
      const wasEdit = dr.edit && !dr.first;
      putDraft(c, null);
      await loadClient(c, true);
      toast(wasEdit ? `Týždeň ${out.week} upravený – klient ho vidí ✓` : `Týždeň ${out.week} je u klienta ✓`);
    } catch (err) {
      toast('Nepodarilo sa odoslať: ' + err.message);
    } finally {
      state.busy.send = false;
      render();
    }
  }

  // Úprava budúcej, ešte neodcvičenej bunky – uloží sa hneď (operácia „plan“).
  async function saveCell(c, weekN, dayN, col, fields) {
    const d = dataOf(c.id);
    const w = d.weeks.find((x) => x.n === weekN);
    const day = w && w.days.find((x) => x.n === dayN);
    const e = day && day.exercises.find((x) => x.col === col);
    if (!e) return;
    state.busy.cell = true;
    render();
    try {
      const out = await apiPost(c, { op: 'plan', week: weekN, day: dayN, col, expect: e.name, fields });
      if (!out.ok) throw new Error(out.error);
      Object.assign(e.planned, fields);
      const p0 = state.pop;
      state.pop = null;
      setTimeout(() => focusPopAnchor(p0), 0);
      toast('Uložené do tabuľky ✓');
    } catch (err) {
      toast('Neuložené: ' + err.message);
    } finally {
      state.busy.cell = false;
      render();
    }
  }

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  const app = document.getElementById('app');
  const layer = document.getElementById('layer');
  const ICON = {
    refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v6h-6"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    logout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4H5v16h4M14 17l5-5-5-5M19 12H9"/></svg>',
  };

  function render() {
    // zachovaj fokus, kurzor a posun mriežky aj stránky
    const act = document.activeElement;
    const barEl = document.getElementById('bar');
    const inUi = act && (app.contains(act) || layer.contains(act) || (barEl && barEl.contains(act)));
    const focusId = inUi && act.id ? act.id : null;
    // tlačidlá bez id (vynechať, späť na návrh…) – nájdeme ich po prekreslení podľa data-* atribútov
    const focusSel = inUi && !act.id && act.dataset && act.dataset.a
      ? Object.entries(act.dataset).map(([k, v]) => `[data-${k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())}="${CSS.escape(v)}"]`).join('') : null;
    const sel = focusId && typeof act.selectionStart === 'number' ? [act.selectionStart, act.selectionEnd] : null;
    const gw = app.querySelector('.gridwrap');
    const gx = gw ? gw.scrollLeft : null;
    const gy = gw ? gw.scrollTop : null;
    const sx = window.scrollX, sy = window.scrollY;
    const dw = layer.querySelector('.drawer');
    const dsy = dw ? dw.scrollTop : 0;

    { const cc = client(); state.shownDraft = cc && state.view === 'client' ? draftSig(getDraft(cc)) : ''; }
    let html;
    if (!state.clients.length) html = renderNoClients();
    else if (!state.cred.pass) html = renderLogin();
    else if (state.view === 'client' && client()) html = renderClient(client());
    else html = renderClients();
    app.innerHTML = html;
    layer.innerHTML = renderLayer();
    renderBar();
    document.body.classList.toggle('sheet-open', Boolean(state.drawer));

    const gw2 = app.querySelector('.gridwrap');
    if (gw2) {
      const cid = state.view === 'client' ? state.clientId : null;
      if (cid && state.gridAt !== cid) {
        // posledný odcvičený týždeň vľavo (hneď za stĺpcom cvikov), za ním plán a „+“
        const done = [...gw2.querySelectorAll('thead th.wk[data-done]')].pop();
        const exc = gw2.querySelector('thead th.exc');
        gw2.scrollLeft = done && exc ? Math.max(0, gw2.scrollLeft + done.getBoundingClientRect().left - gw2.getBoundingClientRect().left - exc.offsetWidth) : gw2.scrollWidth;
        state.gridAt = cid;
      }
      else if (gx != null) { gw2.scrollLeft = gx; gw2.scrollTop = gy; }
    } else if (state.view !== 'client') state.gridAt = null;
    const dw2 = layer.querySelector('.drawer');
    if (dw2) dw2.scrollTop = dsy;
    window.scrollTo(sx, sy);
    if (focusId) {
      const el = document.getElementById(focusId);
      if (el) {
        el.focus({ preventScroll: true });
        if (sel && el.setSelectionRange) try { el.setSelectionRange(sel[0], sel[1]); } catch (_) { /* nič */ }
      }
    } else if (focusSel) {
      const bar = document.getElementById('bar');
      const el = app.querySelector(focusSel) || layer.querySelector(focusSel) || (bar && bar.querySelector(focusSel));
      if (el) el.focus({ preventScroll: true });
    }
  }

  function addClientForm() {
    return `<ol class="steps">
        <li>Klient v apke Fitko otvorí <b>Nastavenia</b> a klikne <b>„Skopírovať odkaz pre trénera“</b>.</li>
        <li>Pošle ti odkaz (správa, e-mail…).</li>
        <li>Odkaz otvoríš – alebo ho vložíš sem:</li>
      </ol>
      <form id="add-form" class="addform" autocomplete="off">
        <input id="add-link" placeholder="https://…/trener.html#s=…" aria-label="Odkaz od klienta">
        <button class="btn small" type="submit">Pridať</button>
      </form>
      <p class="hint">Na prihlásenie použiješ svoje trénerské meno a heslo – rovnaké ako pri ostatných klientoch.</p>`;
  }
  function renderNoClients() {
    return `<div class="login"><h1>Fitko · Tréner</h1><p>Zatiaľ tu nemáš žiadneho klienta.</p><div class="card">${addClientForm()}</div></div>`;
  }
  function addClientFromLink(raw) {
    const s = String(raw || '').trim();
    let url = s;
    const m = s.match(/#s=([^&\s]+)/);
    if (m) { try { url = decodeURIComponent(escape(atob(m[1]))); } catch (_) { url = ''; } }
    if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url)) { toast('Toto nevyzerá ako odkaz od klienta z apky Fitko'); return false; }
    if (state.clients.some((x) => x.scriptUrl === url)) { toast('Tento klient už v zozname je'); return true; }
    const c = { id: idFor(url), scriptUrl: url };
    state.clients.push(c);
    save(KEY.clients, state.clients);
    toast('Klient pridaný');
    if (state.cred.pass) loadClient(c);
    return true;
  }

  function renderLogin() {
    return `<div class="login">
      <h1>Fitko · Tréner</h1>
      <p>Prehľad a plánovanie tréningov tvojich klientov. Všetko, čo tu zmeníš, je hneď aj v ich tabuľke.</p>
      ${state.loginError ? `<div class="banner err"><div>${esc(state.loginError)}</div></div>` : ''}
      <form id="login-form" class="form card" autocomplete="on">
        <div class="field"><label for="lg-user">Meno</label><input id="lg-user" name="user" autocomplete="username" value="${esc(state.cred.user)}"></div>
        <div class="field"><label for="lg-pass">Heslo</label><input id="lg-pass" name="pass" type="password" autocomplete="current-password"></div>
        <button class="btn" type="submit" ${state.busy.login ? 'disabled' : ''}>${state.busy.login ? 'Prihlasujem…' : 'Prihlásiť sa'}</button>
      </form>
    </div>`;
  }

  // ----- Zoznam klientov -----
  function clientCard(c) {
    const st = state.data[c.id] || {};
    const d = st.d;
    const title = (d && d.title) || c.title || 'Klient';
    const head = `<div class="ccard-top"><div class="avatar">${esc(title.trim().charAt(0).toUpperCase() || '?')}</div><div class="ccard-id"><div class="ccard-name">${esc(title)}</div><div class="ccard-sub">${esc(((d && d.sheet) || c.sheet || '').trim())}</div></div></div>`;
    if (!d) {
      if (st.error) {
        return { score: 50, html: `<div class="ccard err">${head}<div class="banner err"><div>${esc(st.error)}</div></div><div class="ccard-actions"><button class="btn small ghost" data-a="retry" data-id="${c.id}">Skúsiť znova</button><button class="btn small ghost" data-a="remove" data-id="${c.id}">Odstrániť</button></div></div>` };
      }
      return { score: 0, html: `<div class="ccard">${head}<div class="ccard-sub">Načítavam…</div></div>` };
    }
    const model = buildModel(d);
    const g = insightsOf(c, d, model);
    const ws = weekStatus(d);
    const wst = weightStatus(d);
    const idle = ws && ws.last ? daysAgo(ws.last) : null;
    const flags = [];
    const ps = planStatus(d);
    const adh = adherence(d);
    const pain = painFlag(d);
    if (st.error) flags.push(['warn', 'neaktuálne – obnovenie zlyhalo']);
    if (ps.missing) flags.push(['down', ps.empty ? 'bez plánu' : `T${ps.n} bez plánu`]);
    if (pain) flags.push(['down', `⚠ ${pain.label} ×${pain.count}`]);
    if (adh.due >= 2 && adh.done / adh.due < 0.75) flags.push(['warn', `${adh.done}/${adh.due} tréningov`]);
    if (idle != null && idle >= 5) flags.push(['warn', `${idle} dní pauza`]);
    const un = (keys) => new Set(keys.map((x) => x.split('|')[1].split('#')[0])).size;
    const nd = un(g.down), ns = un(g.same), nu = un(g.up);
    if (g.down.length) flags.push(['down', `↓ ${nd} ${plural(nd, 'klesá', 'klesajú', 'klesá')}`]);
    if (g.fatigue.length) flags.push(['warn', `únava ${g.fatigue.length}`]);
    if (g.unseen.length) flags.push(['notes', `${g.unseen.length} ${plural(g.unseen.length, 'nová poznámka', 'nové poznámky', 'nových poznámok')}`]);
    if (g.same.length) flags.push(['', `→ ${ns} ${plural(ns, 'stagnuje', 'stagnujú', 'stagnuje')}`]);
    if (g.up.length) flags.push(['up', `↑ ${nu} hore`]);
    const score = (ps.missing ? 1000 : 0) + (pain ? 30 : 0) + (adh.due >= 2 && adh.done / adh.due < 0.75 ? 20 : 0) + (idle >= 5 ? 40 : 0) + g.down.length * 10 + g.fatigue.length * 8 + g.unseen.length * 5 + g.same.length * 2;
    const html = `<button class="ccard" data-a="open" data-id="${c.id}">${head}
      <div class="ccard-stats">
        ${ws ? `<div class="st"><b class="num">${ws.done}<small>/${ws.total}</small></b><span>T${ws.w.n}</span></div>` : ''}
        ${wst ? `<div class="st"><b class="num">${esc(fmtKg(wst.last.kg))}<small> kg</small></b><span>váha${wst.d28 ? ` <i class="${wst.d28 < 0 ? 'dn' : 'upw'}">${wst.d28 > 0 ? '↑ +' : '↓ −'}${esc(fmtKg(Math.abs(wst.d28)))}</i>` : ''}${wst.ago > 3 ? ` · pred ${wst.ago} d` : ''}</span></div>` : ''}
        ${idle != null ? `<div class="st"><b class="num">${idle <= 0 ? 'dnes' : idle === 1 ? 'včera' : idle + '<small> d</small>'}</b><span>${idle <= 1 ? 'tréning' : 'od tréningu'}</span></div>` : ''}
      </div>
      ${flags.length ? `<div class="flags">${flags.map(([cls, t]) => `<span class="flag ${cls}">${esc(t)}</span>`).join('')}</div>` : ''}
    </button>`;
    return { score, html };
  }

  function renderClients() {
    const cards = state.clients.map(clientCard).sort((a, b) => b.score - a.score).map((x) => x.html).join('');
    return `
      <div class="topbar">
        <h1>Klienti</h1>
        <button class="icon-btn" data-a="reload-all" aria-label="Obnoviť">${ICON.refresh}</button>
        <button class="icon-btn" data-a="logout" aria-label="Odhlásiť">${ICON.logout}</button>
      </div>
      <div class="clients">${cards}
        <button class="ccard add-client" data-a="add-client"><span class="plus">+</span><b>Pridať klienta</b></button>
      </div>
      <div class="app-version">Fitko · Tréner · verzia ${PANEL_VERSION || '?'}</div>`;
  }

  // ----- Panel klienta -----
  function sparkline(list) {
    if (list.length < 2) return '';
    const W = 200, H = 26, vals = list.map((x) => x.kg);
    let mn = Math.min(...vals), mx = Math.max(...vals);
    if (mx - mn < 1) { mn -= 0.5; mx += 0.5; }
    const x = (i) => 2 + (i * (W - 4)) / (vals.length - 1), y = (v) => 3 + (1 - (v - mn) / (mx - mn)) * (H - 6);
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="${vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/><circle cx="${x(vals.length - 1)}" cy="${y(vals[vals.length - 1])}" r="2.5"/></svg>`;
  }

  function renderClient(c) {
    const st = state.data[c.id] || {};
    const d = st.d;
    const model = d ? buildModel(d) : null;
    const top = `<div class="topbar phead"><button class="icon-btn" data-a="clients" aria-label="Späť na klientov">${ICON.back}</button>
      <h1>${esc((d && d.title) || c.title || 'Klient')}<span class="sub">${d ? esc(d.sheet.trim()) : ''}${st.loading ? ' · načítavam…' : ''}</span></h1>
      <button class="icon-btn" data-a="reload" aria-label="Obnoviť">${ICON.refresh}</button></div>`;
    if (!d) return top + (st.error ? `<div class="banner err"><div>${esc(st.error)}</div><button data-a="reload">Skúsiť znova</button></div>` : '<div class="empty"><div class="spinner"></div>Načítavam tabuľku…</div>');
    const staleBanner = st.error ? `<div class="banner err"><div><b>Obnovenie zlyhalo:</b> ${esc(st.error)}${/[.!?]$/.test(st.error) ? '' : '.'} Vidíš dáta z posledného načítania.</div><button data-a="reload">Skúsiť znova</button></div>` : '';
    const g = insightsOf(c, d, model);
    const dr = getDraft(c);

    // Snapshot: tréningy, ranná váha, fotky
    const ws = weekStatus(d);
    const wst = weightStatus(d);
    const lastPhoto = d.photos[d.photos.length - 1];
    const wd = wst && wst.d28 != null ? wst.d28 : null;
    const ps = planStatus(d);
    const adh = adherence(d);
    const snap = `<div class="snap">
      <div class="tile hero ${ps.missing ? 'alarm' : ''}"><div class="in"><span class="tile-k">Tréningy${ws ? ` · T${ws.w.n}` : ''}</span>
        <span class="tile-v gtext">${ws ? `${ws.done}<small>/${ws.total}</small>` : '–'}</span>
        <span class="tile-s">${[ps.missing ? `<b class="miss">T${ps.n} bez plánu</b>` : '', adh.due ? `${adh.done}/${adh.due} za 3 týždne` : '', ws && ws.next ? `ďalší Deň ${ws.next.n}${ws.next.date ? ' · ' + esc(formatDate(ws.next.date)) : ''}` : '', ws && ws.last ? `naposledy ${esc(formatDate(ws.last))}` : ''].filter(Boolean).join(' · ')}</span></div></div>
      <button class="tile" data-a="body"><div class="row"><span class="tile-k">Váha</span>${wd ? `<span class="tchip ${wd < 0 ? 'dn' : ''}" title="za ${wst.refDays} dní">${wd > 0 ? '↑ +' : '↓ −'}${esc(fmtKg(Math.abs(wd)))} kg</span>` : ''}</div>
        <span class="tile-v">${wst ? `${esc(fmtKg(wst.last.kg))}<small> kg · ${esc(formatDate(wst.last.date, false))}</small>` : '–'}</span>
        ${wst ? `<span class="tile-s">${wd != null ? (wst.refDays >= 25 ? 'zmena za 4 týždne' : `zmena za ${wst.refDays} dní`) : ''}${wst.ago > 3 ? `${wd != null ? ' · ' : ''}<b class="miss">nevážil sa ${wst.ago} ${plural(wst.ago, 'deň', 'dni', 'dní')}</b>` : ''}</span>` : ''}
        ${wst ? sparkline(wst.recent) : ''}</button>
      <button class="tile" data-a="body"><div class="row"><span class="tile-k">Fotky</span>${lastPhoto ? `<span class="tchip">${lastPhoto.count}</span>` : ''}</div>
        <span class="tile-v">${lastPhoto ? esc(formatDate(lastPhoto.date, false)) : '–'}</span></button>
    </div>`;

    const uniq = (keys) => new Set(keys.map((x) => x.split('|')[1].split('#')[0])).size; // cvik na 3 dni = 1
    const chip = (k, cls, label) => (g[k].length ? `<button class="ins ${cls} ${state.focus === k ? 'on' : ''}" data-a="focus" data-k="${k}"><b>${k === 'notes' ? g.unseen.length : uniq(g[k])}</b> ${label}</button>` : '');
    const ins = `<div class="insights">
      ${chip('up', 'up', 'hore')}
      ${chip('same', 'same', plural(g.same.length, 'stagnuje', 'stagnujú', 'stagnuje'))}
      ${chip('down', 'down', plural(g.down.length, 'klesá', 'klesajú', 'klesá'))}
      ${(() => { const pf = painFlag(d); return pf && g.pain.length ? `<button class="ins down ${state.focus === 'pain' ? 'on' : ''}" data-a="focus" data-k="pain">⚠ ${esc(pf.label)} <b>×${pf.count}</b></button>` : ''; })()}
      ${chip('fatigue', 'warn', 'únava')}
      ${chip('notes', 'note', plural(g.unseen.length, 'nová poznámka', 'nové poznámky', 'nových poznámok'))}
    </div>`;

    const lp = lastPlannedIdx(d);
    const nextN = lp >= 0 ? expectedTarget(d, lp) : null;
    const lpW = lp >= 0 ? d.weeks[lp] : null;
    const unstarted = lpW && !lpW.days.some((x) => x.exercises.some((e) => hasAny(e.done)));
    const actions = '';
    void nextN;
    const tb = `<div class="toolbar"><div class="legend">
        ${!dr && clearedFor(c, d) ? `<div class="plan-hint">T${clearedFor(c, d).n} si vymazal. <button class="link" data-a="restore-week">Obnoviť pôvodný plán</button></div>` : ''}
        ${!dr && ps.missing && !ps.empty ? `<div class="plan-hint warn"><b>T${ps.n} ešte nemá plán</b> – pridaj ho cez „+“ vpravo v tabuľke.</div>` : ''}
        ${!dr && !ps.missing && unstarted ? `<div class="plan-hint"><b>T${lpW.n} je naplánovaný</b> – ešte necvičené.</div>` : ''}</div>
      ${actions}</div>`;

    return top + staleBanner + snap + ins + (dr ? draftBanners(d, dr) : '') + tb + (model.rows.length || dr ? `<div class="gridwrap">${renderGrid(c, d, model, g, dr)}</div>` : emptyPlan(d)) +
      `<div class="app-version">Fitko · Tréner · verzia ${PANEL_VERSION || '?'}</div>`;
  }

  // Nový klient: tabuľka má týždne a dni, ale žiadne cviky → prvý týždeň priamo v paneli.
  function emptyPlan(d) {
    const w = d.weeks.find((x) => x.days.length);
    if (!w) return '<div class="empty">V tabuľke chýbajú týždne (riadky „WEEK 1“, „DAY 1“…). Skopíruj do nej šablónu bloku a obnov panel.</div>';
    return `<div class="empty first"><h2>Prvý týždeň</h2><p>Tabuľka je pripravená (${w.days.length} ${plural(w.days.length, 'deň', 'dni', 'dní')}), zatiaľ bez cvikov.</p>
      <button class="btn" data-a="first-week" data-w="${w.n}">Naplánovať T${w.n}</button></div>`;
  }

  function draftBanners(d, dr) {
    let out = '';
    if (!d.settings) out += '<div class="banner warn"><div><b>Na odoslanie treba aktualizovať Apps Script klienta</b> (návod v README). Týždeň si môžeš pripraviť aj teraz – ostane uložený v prehliadači.</div></div>';
    if (dr.stale) out += `<div class="banner warn"><div>${dr.stale === 'planned' ? '<b>Ďalší týždeň medzitým niekto naplánoval</b> (Excel alebo iné zariadenie). Tento návrh zahoď a uprav ten týždeň cez „upraviť“.' : '<b>Tabuľka sa medzitým zmenila</b> (nové výsledky klienta alebo iný cvik). Návrh sa prepočítal – skontroluj ho a odošli znova.'}</div></div>`;
    if (dr.failed && dr.failed.length) {
      const rowsNow = draftRows(client(), d, dr);
      const nameOf = (key) => {
        if (key.startsWith('x:')) { const x = (dr.extra || []).find((q) => 'x:' + q.id === key); return 'nový cvik ' + nice(x ? x.fields.name : ''); }
        const r = rowsNow.find((q) => q.key === key);
        return `Deň ${key.split('|')[0]} · ${nice(r ? r.e.name : '')}`;
      };
      out += `<div class="banner err"><div><b>${dr.edit ? 'Tieto zmeny sa nezapísali:' : `Týždeň ${dr.target} je v tabuľke, ale tieto cviky sa nezapísali:`}</b><ul class="failed">${dr.failed.map((f) => `<li>${esc(nameOf(f.key))} – ${esc(f.error || 'chyba')}</li>`).join('')}</ul></div></div>`;
    }
    return out;
  }

  // Vývoj cviku v aktuálnom bloku: zmena sily (1RM), rekordy po týždňoch, návrh na ďalší týždeň.
  function rowStats(d, r, cols) {
    const done = cols.map((col) => r.cells[col.w.n]).filter((x) => x && hasAny(x.e.done));
    const pts = done.map((x) => {
      const e = x.e;
      const wSrc = String(e.done.weight || '').trim() ? e.done.weight : e.planned.weight; // bez váhy = podľa plánu
      const wp = C.parseWeight(String(wSrc).split(/\s+a\s+/)[0]);
      const kg = wp && wp.lo ? wp.lo : 0;
      const ds = String(e.done.sets).split(/\s+a\s+/)[0];
      const ps = C.parseSets(ds);
      const reps = C.topReps(ps && ps.ok ? String(e.planned.sets).split(/\s+a\s+/)[0] : ds);
      return { w: x.w.n, x, kg, reps, vol: C.totalKg(C.volume(e.name, e.planned, e.done)), e1: C.e1rm(kg, reps) };
    });
    const rec = {};
    pts.forEach((p, i) => { const q = C.record(pts.slice(0, i).filter((z) => z.kg), p); if (q) rec[p.w] = q; });
    const withKg = pts.filter((p) => p.e1);
    const block = withKg.length > 1 ? withKg[withKg.length - 1].e1 / withKg[0].e1 - 1 : null;
    const lp = pts[pts.length - 1], pp = pts[pts.length - 2];
    const recentE = lp && pp && lp.e1 && pp.e1 ? lp.e1 / pp.e1 - 1 : null;
    const recentV = lp && pp && lp.vol && pp.vol ? lp.vol / pp.vol - 1 : null;
    const fv = pts.find((p) => p.vol > 0);
    const blockV = fv && lp && lp.vol > 0 && fv !== lp ? lp.vol / fv.vol - 1 : null;
    const best = pts.reduce((m, p) => Math.max(m, p.kg), 0);
    let tip = null;
    const last = done[done.length - 1];
    if (last) {
      const lb = lastBefore(d, last.e.name, last.wi, last.day.n);
      const prev = lb ? { e: { name: last.e.name, planned: lb.planned, done: lb.done } } : null;
      const sg = C.withContext(C.suggest({ name: last.e.name, planned: last.e.planned, done: last.e.done, prevMissed: prev ? C.missed(prev.e.name, prev.e.planned, prev.e.done) : false, step: stepFor(d, last.e.name), pct: settingsOf(d).pct / 100 }), last.e.planned, ctxFor(d, last.day.date, last.e.done.note));
      const nw = C.parseWeight(String(sg.fields.weight).split(/\s+a\s+/)[0]);
      const lw = pts[pts.length - 1].kg;
      const dw = nw && nw.lo && lw && !(nw.hi > nw.lo && lw >= nw.lo && lw <= nw.hi) ? Math.round((nw.lo - lw) * 100) / 100 : 0;
      const target = /cieľ (\d+×\d+) opak/.exec(sg.reason);
      if (sg.review || sg.rule === 'R0') tip = ['warn', 'skontroluj'];
      else if (dw > 0) tip = ['up', `pridaj +${fmtKg(dw)} kg`];
      else if (dw < 0) tip = ['down', `uber −${fmtKg(-dw)} kg`];
      else if (target) tip = ['up', `cieľ ${target[1]}`];
      else if (sg.rule === 'R7') tip = ['warn', 'drž'];
      else if (sg.rule === 'R6' || sg.rule === 'R5') tip = ['up', 'pridaj opak.'];
      else tip = ['same', 'drž'];
      tip.push(sg.reason);
    }
    return { rec, block, blockV, recentE, recentV, best, tip };
  }

  // Objem cviku: v kg, a keď kg chýba (vlastná váha), v opakovaniach.
  function volOf(name, planned, done) {
    const parts = C.volume(name, planned, done).filter(Boolean);
    const kg = parts.filter((x) => x.unit === 'kg').reduce((a, x) => a + x.value, 0);
    if (kg > 0) return { value: kg, unit: 'kg' };
    const reps = parts.reduce((a, x) => a + x.value, 0);
    return reps > 0 ? { value: reps, unit: 'opak.' } : null;
  }
  // Odhad objemu plánu: pri rozsahu opakovaní („3x8-10“) počítaj s minulým výkonom (v rozsahu),
  // nie so spodnou hranicou – inak by návrh vyzeral ako pokles.
  function planVolume(name, f0, src) {
    let f = f0;
    const wp = C.parseWeight(String(f0.weight || ''));
    const sw = src && C.parseWeight(String(src.done.weight || ''));
    if (splitParts(name).length === 1 && wp && wp.hi > wp.lo && sw && sw.lo >= wp.lo && sw.lo <= wp.hi) f = { ...f0, weight: String(sw.lo) };
    const p = C.parseSets(f.sets);
    if (splitParts(name).length === 1 && p && p.sets && p.sets.some((x) => x.max > x.min) && src) {
      const ds = C.parseSets(src.done.sets);
      const got = C.topReps(ds && ds.ok ? src.planned.sets : src.done.sets);
      if (got) {
        const reps = p.sets.map((x) => Math.min(x.max, Math.max(x.min, got)));
        return volOf(name, f, { sets: reps.join(', '), weight: f.weight });
      }
    }
    return volOf(name, f, f);
  }

  function cellHtml(r, col, prevCol) {
    const cell = r.cells[col.w.n];
    if (!cell) return '<td class="cell empty"></td>';
    const e = cell.e;
    let notes = '';
    // span s role=button: v neodcvičenej bunke je značka vnútri tlačidla bunky (button v buttone nejde)
    if (e.done.note) notes += `<span class="notebtn nb-client" role="button" tabindex="0" data-a="note" data-r="${esc(r.key)}" data-w="${col.w.n}" aria-label="Poznámka klienta">!</span>`;
    if (e.planned.note) notes += `<span class="notebtn nb-coach" role="button" tabindex="0" data-a="note" data-r="${esc(r.key)}" data-w="${col.w.n}" aria-label="Poznámka trénera">T</span>`;
    if (!hasAny(e.done) && cell.day.date && cell.day.date < todayIso()) {
      // minulý deň bez zápisu = vynechané (nie budúci plán; needá sa upraviť)
      return `<td class="cell miss"><span class="w">vynechané${notes ? `<span class="nts">${notes}</span>` : ''}</span><span class="s">plán ${esc(prettyNum(e.planned.weight) || '–')}${isNumW(e.planned.weight) ? ' kg' : ''} · ${esc(prettySets(e.planned.sets))}</span>${e.done.note ? `<span class="cn">„${esc(e.done.note)}“</span>` : ''}</td>`;
    }
    if (!hasAny(e.done)) {
      return `<td class="cell plan"><button class="cellbtn" data-a="cell" data-r="${esc(r.key)}" data-w="${col.w.n}" aria-label="Upraviť plán">
        <span class="w">${esc(prettyNum(e.planned.weight) || '–')}${isNumW(e.planned.weight) ? ' kg' : ''}${notes ? `<span class="nts">${notes}</span>` : ''}</span>
        <span class="s">plán ${esc(prettySets(e.planned.sets))}${e.planned.rpe ? ' · RPE ' + esc(prettyNum(e.planned.rpe)) : ''}</span>${e.planned.note ? `<span class="pn">${esc(e.planned.note)}</span>` : ''}</button></td>`;
    }
    const vo = volOf(e.name, e.planned, e.done);
    const v = vo ? vo.value : 0;
    const pc = prevCol && r.cells[prevCol.w.n];
    const pvo = pc && hasAny(pc.e.done) ? volOf(pc.e.name, pc.e.planned, pc.e.done) : null;
    const pv = pvo && vo && pvo.unit === vo.unit ? pvo.value : 0;
    const cls = pv && v ? (v > pv * 1.005 ? 'up' : v < pv * 0.995 ? 'down' : '') : '';
    const vl = v ? `<span class="v">objem <b>${esc(C.formatVolume(v))}</b>${vo.unit === 'kg' ? '' : ' opak.'}${pv ? ` <span class="p ${cls}">${esc(C.formatPct(v / pv - 1))}</span>` : ''}</span>` : '';
    const shownW = e.done.weight || e.planned.weight || ''; // bez váhy = podľa plánu (ako výpočet objemu)
    const rc = r.stats && r.stats.rec[col.w.n];
    return `<td class="cell ${cls} ${rc ? 'rec' : ''}"><span class="w">${esc(prettyNum(shownW) || '–')}${isNumW(shownW) ? ' kg' : ''}${rc ? `<span class="trophy" role="button" tabindex="0" data-a="why" data-t="Rekord: ${esc(C.recordChip(rc))}" title="rekord: ${esc(C.recordChip(rc))}">🏆</span>` : ''}${notes ? `<span class="nts">${notes}</span>` : ''}</span>
      <span class="s">${esc(e.done.sets === 'Ok' ? 'Ok' : prettySets(e.done.sets))}${e.done.rpe ? ' · RPE ' + esc(prettyNum(e.done.rpe)) : ''}</span>${vl}${e.done.note ? `<span class="cn">„${esc(e.done.note)}“</span>` : ''}</td>`;
  }

  function shortWhy(r, pct) {
    const s = r.s;
    const target = /cieľ (\d+×\d+) opak/.exec(s.reason);
    if (s.rule === 'R0') return 'nedá sa vyhodnotiť – skontroluj';
    if (s.review) return /nedá dosiahnuť/.test(s.reason) ? 'cieľ sa nedá dosiahnuť – vyber' : 'krok je veľký – vyber';
    if (s.rule === 'R1') return 'bez zápisu – ponechané';
    if (s.rule === 'R2') return 'váha podľa seba';
    if (s.rule === 'R3') return /2× po sebe/.test(s.reason) ? '2× nezvládnuté → ľahšie' : 'nezvládnuté – ponechané';
    if (s.rule === 'R4') return 'RPE nad plánom – ponechané';
    if (s.rule === 'R7') return s.reason.length > 46 ? s.reason.slice(0, 44) + '…' : s.reason;
    if (target) return `cieľ ${target[1]} opak.`;
    if (s.rule === 'R5') return `ľahké → +${fmtKg(pct * 2)} % objemu`;
    if (s.rule === 'R6') return `splnené → +${fmtKg(pct)} % objemu`;
    return '';
  }

  function draftCell(d, dr, dRow) {
    const key = dRow.key;
    const id = `dr-${key.replace('|', '-')}`;
    if (dRow.skip) {
      return `<td class="draft skipped"><div class="dcell"><span class="muted">vynechané</span><button class="link" data-a="unskip" data-k="${key}">vrátiť</button></div></td>`;
    }
    const f = dRow.fields, base = dRow.e.planned;
    // zmena váhy oproti minulému výkonu (ako „pridaj / uber“ v mriežke), inak oproti plánu
    const srcW = dRow.src && dRow.src.done.weight ? dRow.src.done.weight : base.weight;
    const wNew = C.parseWeight(String(f.weight).split(/\s+a\s+/)[0]), wOld = C.parseWeight(String(srcW).split(/\s+a\s+/)[0]);
    const inRange = wNew && wOld && wNew.hi > wNew.lo && wOld.lo >= wNew.lo && wOld.lo <= wNew.hi;
    const dw = wNew && wOld && wNew.lo && wOld.lo && !inRange ? wNew.lo - wOld.lo : 0;
    const lv = dRow.src ? volOf(dRow.e.name, dRow.src.planned, dRow.src.done) : null;
    const nvo = planVolume(dRow.e.name, f, dRow.src);
    const nv = nvo ? nvo.value : 0;
    const lastDone = lv && nvo && lv.unit === nvo.unit ? lv.value : 0;
    const volLine = nv ? `<span class="v">objem <b>${esc(C.formatVolume(nv))}</b>${nvo.unit === 'kg' ? '' : ' opak.'}${lastDone ? ` <span class="p ${nv > lastDone * 1.005 ? 'up' : nv < lastDone * 0.995 ? 'down' : ''}">${esc(C.formatPct(nv / lastDone - 1))}</span>` : ''}</span>` : '';
    const from = dRow.borrowed ? `<span class="why fill">doplnené z T${dRow.borrowed}</span>` : '';
    const why = from + (dRow.st.edited ? '<span class="why">upravené</span>'
      : dr.mode === 'copy' ? (dRow.borrowed ? '' : `<span class="why">${dr.edit ? 'aktuálny plán' : `kópia T${dr.from}`}</span>`)
      : `<span class="why ${dRow.s.review ? 'rev' : ''}" role="button" tabindex="0" data-a="why" data-t="${esc(dRow.s.reason)}" title="${esc(dRow.s.reason)}">${dw ? `<span class="d ${dw > 0 ? 'up' : 'down'}">${dw > 0 ? '+' : '−'}${esc(fmtKg(Math.abs(dw)))} kg</span> ` : ''}${esc(shortWhy(dRow, settingsOf(d).pct))}</span>`);
    const inp = (k, cls, label, ph) => `<input id="${id}-${k}" class="${cls} ${String(f[k] || '') !== String(base[k] || '') ? 'chg' : ''}" data-dk="${key}" data-f="${k}" value="${esc(f[k] || '')}" placeholder="${esc(ph)}" aria-label="${esc(label + ' – ' + nice(dRow.e.name))}" autocomplete="off">`;
    const renamed = f.name && nameKey(f.name) !== nameKey(dRow.e.name);
    const showName = renamed || state.openSwap.has(key);
    const showNote = f.note || state.openNotes.has(key);
    const alts = dr.mode === 'suggest' && !dRow.st.edited && dRow.s.review && (dRow.s.alternatives || []).length
      ? `<span class="alts">${dRow.s.alternatives.slice(0, 3).map((a, i) => `<button class="alt" data-a="alt" data-k="${key}" data-i="${i}">${esc(a.label)}${a.pct != null ? ` <b>${esc(C.formatPct(a.pct))}</b>` : ''}</button>`).join('')}</span>` : '';
    return `<td class="draft"><div class="dcell">
      ${showName ? `<input id="${id}-name" class="nameinput chg" data-dk="${key}" data-f="name" value="${esc(f.name != null ? f.name : nice(dRow.e.name))}" placeholder="nový cvik" aria-label="Vymeniť cvik – ${esc(nice(dRow.e.name))}" autocomplete="off">` : ''}
      <div class="dline">${inp('weight', 'wt', 'Váha', isNumW(base.weight) || !base.weight && dRow.src && dRow.src.done.weight ? 'kg' : '–')}${inp('sets', 'sets', 'Série', '3x10')}${inp('rpe', 'rpe', 'RPE', 'RPE')}</div>
      ${showNote ? inp('note', 'note', 'Poznámka pre klienta', 'poznámka pre klienta') : ''}
      ${volLine}${why}${alts}
      <span class="dacts">${showNote ? '' : `<button class="link muted" data-a="dnote" data-k="${key}">+ pozn.</button>`}${showName || dRow.locked ? '' : `<button class="link muted" data-a="swap" data-k="${key}">vymeniť</button>`}${dr.mode === 'copy' && !dRow.st.edited && dRow.s && dRow.s.fields ? `<button class="link muted" data-a="row-sug" data-k="${key}">návrh</button>` : ''}${dRow.st.edited ? `<button class="link" data-a="unedit" data-k="${key}">späť na ${dr.mode === 'copy' ? (dr.edit ? 'plán' : 'kópiu') : 'návrh'}</button>` : ''}${dRow.locked ? '' : `<button class="link muted" data-a="skip" data-k="${key}">vynechať</button>`}</span>
    </div></td>`;
  }

  function renderGrid(c, d, model, g, dr) {
    const allCols = model.cols;
    const hideN = dr ? (dr.edit ? dr.from : dr.target) : null;
    const cols = hideN ? allCols.filter(({ w }) => w.n !== hideN) : allCols;
    const lpIdx = lastPlannedIdx(d);
    const lpUnstarted = lpIdx >= 0 && !d.weeks[lpIdx].days.some((x) => x.exercises.some((e) => hasAny(e.done)));
    const drows = dr ? draftRows(c, d, dr) : [];
    const dByRow = new Map(drows.map((x) => [x.rowKey, x]));
    const target = dr ? dr.target || expectedTarget(d, d.weeks.findIndex((w) => w.n === dr.from)) : null;
    const focusSet = state.focus ? g[state.focus] : null;
    const srcWeek = dr ? d.weeks.find((w) => w.n === dr.from) : null;
    const srcDates = srcWeek ? srcWeek.days.map((x) => x.date).filter(Boolean) : [];
    const draftRange = !srcDates.length ? '' : dr && dr.edit ? weekRange(srcWeek) : srcDates.length === 1 ? formatDate(isoPlus(srcDates[0], 7), false) : `${formatDate(isoPlus(srcDates[0], 7), false)} – ${formatDate(isoPlus(srcDates[srcDates.length - 1], 7), false)}`;
    const st = settingsOf(d);
    void lpUnstarted;
    const nextN = lpIdx >= 0 ? expectedTarget(d, lpIdx) : null;
    const wkActs = (w) => (!dr && !weekStarted(w) && !(weekEnd(w) && weekEnd(w) < todayIso()) ? `<span class="wkacts"><button class="link" data-a="edit-week" data-w="${w.n}">upraviť</button><button class="link muted" data-a="clear-week" data-w="${w.n}">vymazať</button></span>` : '');
    const head = `<thead><tr><th class="exc">Cvik</th>${cols.map(({ w, wi }) => `<th class="wk ${isNowWeek(w) ? 'cur' : ''}" ${weekStarted(w) ? 'data-done="1"' : ''}><b>T${w.n}</b>${esc(weekRange(w))}${isNowWeek(w) ? ' · teraz' : weekStart(w) && weekStart(w) > todayIso() && !weekStarted(w) ? ' · naplánovaný' : ''}${wkActs(w)}</th>`).join('')}
      ${!dr && nextN ? `<th class="addcol"><button class="addwk" data-a="add-ask" aria-label="Pridať týždeň ${nextN}" title="Pridať týždeň ${nextN}">+</button></th>` : ''}
      ${dr ? `<th class="draft"><div class="draft-head"><b>T${target} · ${dr.first ? 'nový' : dr.edit ? 'úprava' : 'nový'}</b><span>${esc(draftRange)}</span>
        ${dr.first ? '' : `<div class="seg" role="group" aria-label="Predvyplnenie"><button class="${dr.mode === 'copy' ? 'on' : ''}" data-a="mode" data-m="copy">${dr.edit ? 'Plán' : `Kópia T${dr.from}`}</button><button class="${dr.mode === 'suggest' ? 'on' : ''}" data-a="mode" data-m="suggest">Návrh</button></div>`}
        ${dr.mode === 'suggest' ? `<label class="pct">cieľ objemu <select id="dr-pct" data-pct="1">${PCT_OPTIONS.map((v) => `<option value="${v}" ${Number(st.pct) === v ? 'selected' : ''}>+${String(v).replace('.', ',')} %</option>`).join('')}</select></label>` : ''}
      </div></th>` : ''}</tr></thead>`;
    const nCols = cols.length + 2; // + stĺpec nového týždňa alebo „+“
    const fromW = dr ? d.weeks.find((w) => w.n === dr.from) : null;
    const dayList = [...new Set(model.days.concat(dr ? (dr.extra || []).map((x) => x.day) : []))].sort((a, b) => a - b);
    const freeDays = fromW ? fromW.days.map((x) => x.n).filter((n) => !dayList.includes(n) && !draftRows(c, d, dr).some((r) => r.day.n === n)) : [];
    const body = dayList.map((dayN) => {
      const rows = model.rows.filter((r) => r.day === dayN);
      const latest = allCols.length ? rows.map((r) => r.cells[allCols[allCols.length - 1].w.n]).find(Boolean) : null;
      // deň v týždni: z posledného týždňa, kde má tento deň dátum
      const dd = d.weeks.slice().reverse().map((w) => w.days.find((x) => x.n === dayN && x.date)).find(Boolean);
      const dayDate = (latest && latest.day.date) || (dd && dd.date);
      const dayCell = ({ w }) => {
        const x = w.days.find((q) => q.n === dayN);
        if (!x || !x.exercises.length) return '<td></td>';
        const done = x.exercises.filter((e) => hasAny(e.done)).length, all = x.exercises.length;
        const past = x.date && x.date < todayIso();
        const mark = done === all ? '<b class="dok">✓</b>' : done ? `<b class="dpart">${done}/${all}</b>` : past ? '<b class="dmiss">✗ vynechal</b>' : '';
        const bits = [x.time ? esc(x.time) : '', x.sesh ? 'RPE ' + esc(prettyNum(x.sesh)) : ''].filter(Boolean).join(' · ');
        return `<td class="dstat">${mark}${bits ? ` <span>${bits}</span>` : ''}${x.note ? `<i title="${esc(x.note)}">„${esc(x.note)}“</i>` : ''}</td>`;
      };
      const dd2 = dr && d.version >= 4 ? (dr.first ? (dr.dates || {})[dayN] : draftDates(d, dr)[dayN]) : null;
      const dateTd = !dr ? '<td></td>'
        : dr.first && d.version >= 4 && fromW && !(fromW.days.find((x) => x.n === dayN) || {}).date ? `<td class="draft ddate"><input type="date" data-ddate="${dayN}" value="${esc(dd2 || '')}" aria-label="Dátum – Deň ${dayN}"></td>`
          : `<td class="draft ddate">${dd2 ? `<span>${esc(formatDate(dd2))}</span>` : ''}</td>`;
      let out = `<tr class="dayrow"><th class="exc">Deň ${dayN}${dayDate ? ` · ${DAY_NAMES[dateOf(dayDate).getDay()]}` : dd2 ? ` · ${DAY_NAMES[dateOf(dd2).getDay()]}` : ''}</th>${cols.map(dayCell).join('')}${dateTd}</tr>`;
      out += rows.map((r) => {
        const cls = focusSet ? (focusSet.includes(r.key) ? 'hl' : 'dim') : '';
        const latestCell = allCols.slice().reverse().map(({ w }) => r.cells[w.n]).find(Boolean);
        const t = r.trend;
        r.stats = rowStats(d, r, allCols);
        const sx = r.stats;
        // hore = zmena sily za blok; stagnácia / pokles = zmena oproti minulému týždňu
        const tp = t.kind === 'up' ? (sx.block > 0 ? sx.block : sx.blockV) : t.kind === 'down' ? Math.min(0, sx.recentE == null ? 0 : sx.recentE, sx.recentV == null ? 0 : sx.recentV) : sx.recentE;
        const lastDoneCell = allCols.slice().reverse().map(({ w }) => r.cells[w.n]).find((x) => x && hasAny(x.e.done));
        const missedTxt = t.kind === 'down' && /nezvládnut/.test(t.why) && lastDoneCell ? prettySets(lastDoneCell.e.done.sets) : '';
        const trendTxt = missedTxt ? `nezvládol ${missedTxt}` : tp != null ? C.formatPct(tp) : t.kind === 'up' ? 'hore' : t.kind === 'down' ? 'klesá' : 'stagnuje';
        const trendHtml = t.kind === 'none' ? '' : `<span class="trend ${t.kind}" role="button" tabindex="0" data-a="why" data-t="${esc(t.why)}" title="${esc(t.why)}">${t.kind === 'up' ? '↑' : t.kind === 'down' ? '↓' : '→'} ${esc(trendTxt)}</span>`;
        const dRow = dByRow.get(r.key);
        return `<tr class="${cls}"><th class="exc"><button class="exname" data-a="ex" data-r="${esc(r.key)}">${esc(nice(r.name))}</button>
          <div class="exmeta">${trendHtml}${t.fatigue ? '<span class="trend down" title="RPE rastie pri rovnakej váhe">únava</span>' : ''}${sx.best ? `<span class="best" title="rekord">🏆 ${esc(fmtKg(sx.best))} kg</span>` : ''}</div>
          <div class="exmeta"><span>${esc(prettySets(latestCell.e.planned.sets))}${latestCell.e.planned.rpe ? ' · RPE ' + esc(prettyNum(latestCell.e.planned.rpe)) : ''}</span>${!dr && sx.tip ? `<span class="tip ${sx.tip[0]}" role="button" tabindex="0" data-a="why" data-t="${esc(sx.tip[2])}" title="${esc(sx.tip[2])}">${esc(sx.tip[1])}</span>` : ''}</div>
          ${t.why && t.kind !== 'none' ? `<div class="why2">${esc(t.why)}</div>` : ''}</th>
          ${cols.map((col, i) => cellHtml(r, col, cols[i - 1])).join('')}
          ${dr ? (dRow ? draftCell(d, dr, dRow) : '<td class="draft none"></td>') : '<td class="addcol"></td>'}</tr>`;
      }).join('');
      if (dr) {
        out += (dr.extra || []).filter((x) => x.day === dayN).map((x) => {
          const id = `x-${x.id}`;
          const inp = (k, cls, ph) => `<input id="${id}-${k}" class="${cls} chg" data-x="${x.id}" data-f="${k}" value="${esc(x.fields[k] || '')}" placeholder="${esc(ph)}" autocomplete="off">`;
          return `<tr class="newrow"><th class="exc">${inp('name', 'nameinput', 'Názov nového cviku')}<div class="exmeta"><span class="trend up">nový cvik</span><button class="link muted" data-a="drop-extra" data-x="${x.id}">odstrániť</button></div></th>
            ${cols.map(() => '<td class="cell empty"></td>').join('')}
            <td class="draft"><div class="dcell"><div class="dline">${inp('weight', 'wt', 'kg')}<span class="unit">kg</span></div><div class="dline">${inp('sets', 'sets', '3x10')}${inp('rpe', 'rpe', 'RPE')}</div>${inp('note', 'note', 'poznámka pre klienta')}<span class="why">nový cvik</span></div></td></tr>`;
        }).join('');
        const slot = freeSlot(d, dr, dayN);
        const canAdd = slot && d.version >= 3;
        out += `<tr class="addrow"><th class="exc">${canAdd ? `<button class="link" data-a="add-extra" data-day="${dayN}">+ cvik do Dňa ${dayN}</button>` : `<span class="muted small">${slot ? 'Nový cvik: treba aktualizovať Apps Script' : 'Deň je plný'}</span>`}</th><td colspan="${nCols - 1}"></td></tr>`;
      }
      return out;
    }).join('') + (dr && freeDays.length && d.version < 3 ? `<tr class="addrow"><th class="exc"><span class="muted small">Nové cviky: treba aktualizovať Apps Script klienta (README).</span></th><td colspan="${nCols - 1}"></td></tr>` : '') + (dr && freeDays.length && d.version >= 3 ? `<tr class="addrow"><th class="exc"><span class="muted small">Ďalší deň:</span> ${freeDays.map((n) => `<button class="link" data-a="add-extra" data-day="${n}">+ Deň ${n}</button>`).join(' ')}</th><td colspan="${nCols - 1}"></td></tr>` : '');
    return `<table class="g">${head}<tbody>${body}</tbody></table>`;
  }

  function barText(c, d, dr) {
    const n = draftChanges(draftRows(c, d, dr), dr);
    if (dr.failed && dr.failed.length) {
      const after = Object.values(dr.rows || {}).filter((x) => x && x.afterFail).length + (dr.extra || []).filter((x) => x.afterFail).length;
      return after ? `+ ${after} ${plural(after, 'nová úprava', 'nové úpravy', 'nových úprav')}` : 'ostatné sú v tabuľke';
    }
    return n ? `${n} ${plural(n, 'zmena', 'zmeny', 'zmien')}` : 'bez zmien';
  }
  function renderBar() {
    let bar = document.getElementById('bar');
    const c = client();
    const d = c && dataOf(c.id);
    const dr = d && state.view === 'client' && state.cred.pass ? getDraft(c) : null;
    if (!dr) { if (bar) bar.remove(); document.body.classList.remove('has-bar'); return; }
    if (!bar) { bar = document.createElement('div'); bar.id = 'bar'; bar.className = 'bar'; document.body.appendChild(bar); }
    document.body.classList.add('has-bar');
    const target = dr.target || expectedTarget(d, d.weeks.findIndex((w) => w.n === dr.from));
    const failed = dr.failed && dr.failed.length;
    const busy = state.busy.send;
    bar.innerHTML = `<div class="bar-in"><div class="info"><b>${failed ? `T${target}: ${dr.failed.length} ${plural(dr.failed.length, 'cvik čaká', 'cviky čakajú', 'cvikov čaká')}` : dr.first ? `Prvý týždeň T${target}` : dr.edit ? `Úprava T${target}` : `Nový T${target}`}</b><span id="bar-sub">${esc(barText(c, d, dr))}</span></div>
      <button class="btn ghost" data-a="discard" ${busy ? 'disabled' : ''}>Zahodiť</button>
      <button class="btn" data-a="${failed ? 'retry-send' : 'send'}" ${busy || !d.settings ? 'disabled' : ''}>${busy ? 'Odosielam…' : failed ? 'Odoslať chýbajúce' : dr.edit ? 'Uložiť a poslať klientovi' : 'Odoslať klientovi'}</button></div>`;
  }

  // ----- Vrstva: poznámka, úprava bunky, detail cviku, telo -----
  const rowByKey = (d, key) => buildModel(d).rows.find((r) => r.key === key);

  function renderLayer() {
    if (state.drawer && state.drawer.kind === 'add') {
      return `<div class="drawer-bg" data-a="close-drawer"></div><aside class="drawer" role="dialog" aria-modal="true" tabindex="-1" aria-label="Pridať klienta">
        <div class="drawer-head"><h2>Pridať klienta</h2><button class="icon-btn" data-a="close-drawer" aria-label="Zavrieť">${ICON.close}</button></div>
        ${addClientForm()}</aside>`;
    }
    const c = client();
    const d = c && dataOf(c.id);
    if (!d || state.view !== 'client' || !state.cred.pass) return '';
    let out = '';
    if (state.pop && state.pop.kind === 'add') {
      const p = state.pop;
      const lp = lastPlannedIdx(d);
      const st = settingsOf(d);
      if (lp >= 0) {
        const from = d.weeks[lp].n, n = expectedTarget(d, lp);
        out += `<div class="pop addpop" style="top:${Math.round(p.top)}px;left:${Math.round(p.left)}px" role="dialog" aria-label="Pridať týždeň">
          <b>Pridať T${n}</b>
          <button class="btn ghost" data-a="add-week" data-m="copy">Kópia T${from}</button>
          <div class="addprog"><button class="btn" data-a="add-week" data-m="suggest">S progresom</button>
            <select id="add-pct" aria-label="Cieľ objemu">${PCT_OPTIONS.map((v) => `<option value="${v}" ${Number(st.pct) === v ? 'selected' : ''}>+${String(v).replace('.', ',')} %</option>`).join('')}</select></div>
          <span class="hint">S progresom: váhy a opakovania sa prepočítajú podľa výkonov v T${from}.</span></div>`;
      }
    } else if (state.pop) {
      const p = state.pop;
      const r = rowByKey(d, p.r);
      const cell = r && r.cells[p.w];
      if (cell) {
        const style = `top:${Math.round(p.top)}px;left:${Math.round(p.left)}px`;
        if (p.kind === 'note') {
          out += `<div class="pop" style="${style}" role="dialog"><b>${esc(nice(r.name))} · T${p.w}</b>
            ${cell.e.done.note ? `<div><span class="who">Klient</span>„${esc(cell.e.done.note)}“</div>` : ''}
            ${cell.e.planned.note ? `<div><span class="who">Tréner</span>${esc(cell.e.planned.note)}</div>` : ''}</div>`;
        } else {
          const f = cell.e.planned;
          const field = (k, label, ph) => `<label class="pf pf-${k}"><span>${label}</span><input id="pc-${k}" value="${esc(f[k] || '')}" placeholder="${esc(ph)}" autocomplete="off"></label>`;
          out += `<div class="pop edit" style="${style}" role="dialog"><b>${esc(nice(r.name))} · plán T${p.w}, Deň ${cell.day.n}</b>
            <div class="pgrid">${field('weight', 'Váha', 'kg')}${field('sets', 'Série', '3x10')}${field('rpe', 'RPE', '8')}</div>${field('note', 'Poznámka pre klienta', '')}
            <div class="pacts"><button class="btn small ghost" data-a="pop-close">Zrušiť</button><button class="btn small" data-a="cell-save" ${state.busy.cell ? 'disabled' : ''}>${state.busy.cell ? 'Ukladám…' : 'Uložiť do tabuľky'}</button></div></div>`;
        }
      }
    }
    if (state.drawer && state.drawer.kind === 'ex') out += renderExDrawer(c, d, state.drawer.key, state.drawer.m);
    if (state.drawer && state.drawer.kind === 'body') out += renderBodyDrawer(d);
    return out;
  }

  function chartSvg(pts, opts) {
    const W = opts && opts.wide ? 700 : 380, H = opts && opts.wide ? 220 : 170, L = 46, R = 12, T = 14, B = 26;
    if (!pts.length) return '<p class="hint">Zatiaľ žiadne dáta.</p>';
    const vals = pts.map((p) => p.value);
    let mn = Math.min(...vals), mx = Math.max(...vals);
    if (mn === mx) { mn -= 1; mx += 1; }
    const padV = (mx - mn) * 0.15; mn -= padV; mx += padV;
    const x = (i) => (pts.length === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (pts.length - 1));
    const y = (v) => T + (1 - (v - mn) / (mx - mn)) * (H - T - B);
    const fmt = opts && opts.vol ? (v) => C.formatVolume(Math.round(v)) : (v) => fmtKg(Math.round(v * 10) / 10);
    const grid = [0, 0.5, 1].map((f) => { const v = mn + (mx - mn) * f; return `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${L - 6}" y="${y(v) + 3}" text-anchor="end">${esc(fmt(v))}</text>`; }).join('');
    const seps = pts.map((p, i) => (i && p.block !== pts[i - 1].block ? `<line class="sep" x1="${(x(i) + x(i - 1)) / 2}" x2="${(x(i) + x(i - 1)) / 2}" y1="${T}" y2="${H - B}"/>` : '')).join('');
    const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
    const dots = pts.map((p, i) => `<circle class="dot ${p.cur ? '' : 'old'}" cx="${x(i)}" cy="${y(p.value)}" r="3.5"><title>${esc(p.label)}: ${esc(fmt(p.value))}</title></circle>`).join('');
    const lbl = [0, pts.length - 1].filter((v, i, a) => a.indexOf(v) === i).map((i) => `<text class="axis" x="${x(i)}" y="${H - 8}" text-anchor="${pts.length === 1 ? 'middle' : i === 0 ? 'start' : 'end'}">${esc(pts[i].label)}</text>`).join('');
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">${grid}${seps}<path class="line" d="${path}"/>${dots}${lbl}</svg>`;
  }

  // Detail cviku: kľúčové čísla, graf (váha / objem / 1RM) a celá história plán vs. výkon.
  function renderExDrawer(c, d, key, metric) {
    const r = rowByKey(d, key);
    if (!r) return '';
    const k = nameKey(r.name);
    const hist = state.history[c.id];
    const pts = [];
    const add = (weeks, block, cur) => weeks.forEach((w) => w.days.forEach((day) => day.exercises.forEach((e) => {
      if (nameKey(e.name) !== k || !touched(e.done)) return; // aj samotná poznámka klienta
      const wp = C.parseWeight(String(e.done.weight).split(/\s+a\s+/)[0]);
      const kg = wp && wp.lo ? wp.lo : null;
      const ps = C.parseSets(String(e.done.sets).split(/\s+a\s+/)[0]);
      const sets = ps && ps.ok ? String(e.planned.sets).split(/\s+a\s+/)[0] : String(e.done.sets).split(/\s+a\s+/)[0];
      const reps = C.topReps(sets);
      pts.push({ date: day.date || '', block, cur, week: w.n, day: day.n, e, kg, reps, v: (volOf(e.name, e.planned, e.done) || {}).value || 0, vu: (volOf(e.name, e.planned, e.done) || {}).unit || 'kg', e1: kg ? C.e1rm(kg, reps) : 0, label: day.date ? formatDate(day.date, false) : 'T' + w.n });
    })));
    if (hist) hist.sheets.forEach((s) => add(s.weeks, s.name, false));
    add(d.weeks, d.sheet, true);
    // staršie bloky pred aktuálnym; v bloku podľa týždňa a dňa (týždne bez dátumu sa nezaradia na začiatok)
    const blockFirst = {};
    pts.forEach((p) => { if (p.date && (!blockFirst[p.block] || p.date < blockFirst[p.block])) blockFirst[p.block] = p.date; });
    const bkey = (p) => (p.cur ? '9999' : blockFirst[p.block] || '0000');
    pts.sort((a, b) => bkey(a).localeCompare(bkey(b)) || a.week - b.week || a.day - b.day);
    pts.forEach((p, i) => { p.rec = C.record(pts.slice(0, i).filter((q) => q.kg).map((q) => ({ kg: q.kg, reps: q.reps, vol: q.v })), { kg: p.kg, reps: p.reps, vol: p.v }); });
    const m = metric === 'v' || metric === 'e' ? metric : 'w';
    const cPts = pts.filter((p) => (m === 'v' ? p.v : p.kg)).map((p) => ({ value: m === 'v' ? p.v : m === 'e' ? p.e1 : p.kg, label: p.label, block: p.block, cur: p.cur }));
    const t = r.trend;
    const step = stepFor(d, r.name);
    const real = pts.filter((p) => hasAny(p.e.done));
    const last = real[real.length - 1], prev = real[real.length - 2];
    const cur = real.filter((p) => p.cur && p.e1);
    const best = pts.filter((p) => p.kg).reduce((b, p) => (!b || p.kg > b.kg || (p.kg === b.kg && p.reps > b.reps) ? p : b), null);
    const pctChip = (a, b) => (a && b ? `<span class="tchip ${a > b * 1.005 ? 'up' : a < b * 0.995 ? 'down' : ''}">${esc(C.formatPct(a / b - 1))}</span>` : '');
    const tiles = last ? `<div class="snap four">
      <div class="tile"><span class="tile-k">Posledne · ${esc(last.label)}</span><span class="tile-v">${last.kg ? esc(fmtKg(last.kg)) + '<small> kg</small>' : '–'}</span><span class="tile-s">${esc(last.e.done.sets === 'Ok' ? 'Ok' : prettySets(last.e.done.sets))}${last.e.done.rpe ? ' · RPE ' + esc(prettyNum(last.e.done.rpe)) : ''}</span></div>
      <div class="tile"><div class="row"><span class="tile-k">Rekord</span>${best ? `<span class="tchip">${esc(best.label)}</span>` : ''}</div><span class="tile-v gtext">${best ? esc(fmtKg(best.kg)) + '<small> kg</small>' : '–'}</span><span class="tile-s">${best && best.reps ? '× ' + best.reps + ' opak.' : ''}</span></div>
      <div class="tile"><div class="row"><span class="tile-k">1RM odhad</span>${cur.length > 1 ? pctChip(cur[cur.length - 1].e1, cur[0].e1) : ''}</div><span class="tile-v">${last.e1 ? Math.round(last.e1) + '<small> kg</small>' : '–'}</span><span class="tile-s">${cur.length > 1 ? 'za blok' : ''}</span></div>
      <div class="tile"><div class="row"><span class="tile-k">Objem</span>${prev ? pctChip(last.v, prev.v) : ''}</div><span class="tile-v">${last.v ? esc(C.formatVolume(last.v)) + `<small> ${last.vu === 'kg' ? 'kg' : 'opak.'}</small>` : '–'}</span><span class="tile-s">${prev && prev.v ? 'oproti minule' : ''}</span></div>
    </div>` : '';
    const plan = (e) => [e.planned.sets ? prettySets(e.planned.sets) : '', e.planned.weight ? prettyNum(e.planned.weight) + (isNumW(e.planned.weight) ? ' kg' : '') : '', e.planned.rpe ? 'RPE ' + prettyNum(e.planned.rpe) : ''].filter(Boolean).join(' · ');
    const rows = pts.slice().reverse().map((p) => {
      const dn = p.e.done;
      const notes = [p.e.planned.note ? `<span class="hn coach">T: ${esc(p.e.planned.note)}</span>` : '', dn.note ? `<span class="hn">„${esc(dn.note)}“</span>` : ''].join('');
      return `<tr class="${p.cur ? '' : 'old'}"><td><b>${esc(p.label)}</b><small>${p.cur ? 'T' + p.week : esc(p.block.trim()) + ' · T' + p.week}</small></td>
        <td class="muted">${esc(plan(p.e))}</td>
        <td><b class="kg">${esc(prettyNum(dn.weight) || '–')}${isNumW(dn.weight) ? ' kg' : ''}</b> ${esc(dn.sets === 'Ok' ? 'Ok' : prettySets(dn.sets))}${dn.rpe ? ' · RPE ' + esc(prettyNum(dn.rpe)) : ''}${p.rec ? ` <span class="rec" title="rekord">🏆 ${esc(C.recordChip(p.rec))}</span>` : ''}${notes ? `<div class="hnotes">${notes}</div>` : ''}</td>
        <td class="r">${p.v ? esc(C.formatVolume(p.v)) : '–'}</td><td class="r">${p.e1 ? Math.round(p.e1) : '–'}</td></tr>`;
    }).join('');
    const seg = (key2, l) => `<button class="${m === key2 ? 'on' : ''}" data-a="dm" data-m="${key2}">${l}</button>`;
    return `<div class="drawer-bg" data-a="close-drawer"></div><aside id="drawer" class="drawer wide" role="dialog" aria-modal="true" tabindex="-1" aria-label="Detail cviku">
      <div class="drawer-head"><h2>${esc(nice(r.name))}</h2><button class="icon-btn" data-a="close-drawer" aria-label="Zavrieť">${ICON.close}</button></div>
      <div class="flags">${t.kind !== 'none' ? `<span class="flag ${t.kind}">${t.kind === 'up' ? '↑ hore' : t.kind === 'down' ? '↓ klesá' : '→ stagnuje'} · ${esc(t.why)}</span>` : ''}${t.fatigue ? '<span class="flag warn">rastie únava – RPE stúpa pri rovnakej váhe</span>' : ''}</div>
      ${tiles}
      <section><div class="seg big" role="group" aria-label="Graf">${seg('w', 'Váha')}${seg('v', 'Objem')}${seg('e', '1RM')}</div>${chartSvg(cPts, { vol: m === 'v', wide: true })}
        <p class="hint">${hist && hist.loading ? 'Načítavam staršie bloky…' : hist && hist.sheets.length ? 'Svetlé body = staršie bloky.' : ''}</p></section>
      <section><h3>História</h3>${rows ? `<div class="htabwrap"><table class="htab"><thead><tr><th>Kedy</th><th>Plán</th><th>Výkon</th><th class="r">Objem</th><th class="r">1RM</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="hint">Zatiaľ žiadne zápisy.</p>'}</section>
      <label class="stepset">Krok váhy pre návrhy <select id="step-select" data-step="${esc(k)}">${STEP_OPTIONS.map((v) => `<option value="${v}" ${v === step ? 'selected' : ''}>${fmtKg(v)} kg</option>`).join('')}${STEP_OPTIONS.includes(step) ? '' : `<option selected value="${step}">${fmtKg(step)} kg</option>`}</select></label>
    </aside>`;
  }

  // Prvé a posledné fotky vedľa seba (skript v4 posiela ID fotiek; náhľad vidí tréner prihlásený do Google)
  function photoCompare(d) {
    const ph = d.photos.filter((p) => p.files && p.files.length);
    if (ph.length < 2) return '';
    const a = ph[0], b = ph[ph.length - 1];
    const col = (p) => `<div class="pcol"><b>${esc(formatDate(p.date))}</b><div class="pimgs">${p.files.slice(0, 2).map((id) => `<a href="${esc(p.url)}" target="_blank" rel="noopener"><img loading="lazy" alt="fotka ${esc(formatDate(p.date, false))}" src="https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w400"></a>`).join('')}</div></div>`;
    return `<section><h3>Porovnanie</h3><div class="pcmp">${col(a)}${col(b)}</div><p class="hint">Náhľady vidíš, keď si v prehliadači prihlásený do Google účtu, s ktorým sú fotky zdieľané.</p></section>`;
  }
  function renderBodyDrawer(d) {
    const wst = weightStatus(d);
    const pts = d.weights.slice(-90).map((w) => ({ value: w.kg, label: formatDate(w.date, false), block: '', cur: true }));
    const photos = d.photos.slice().reverse().map((p) => `<a class="note link-row" href="${esc(p.url)}" target="_blank" rel="noopener"><span class="who">${esc(formatDate(p.date))}</span>${p.count} ${plural(p.count, 'fotka', 'fotky', 'fotiek')} · otvoriť na Drive ›</a>`).join('');
    const avg = (v) => (v != null ? esc(fmtKg(Math.round(v * 10) / 10)) : '–');
    return `<div class="drawer-bg" data-a="close-drawer"></div><aside id="drawer" class="drawer" role="dialog" aria-modal="true" tabindex="-1" aria-label="Váha a fotky">
      <div class="drawer-head"><h2>Ranná váha a fotky</h2><button class="icon-btn" data-a="close-drawer" aria-label="Zavrieť">${ICON.close}</button></div>
      <div class="tiles"><div class="tile"><div class="tile-v">${wst ? esc(fmtKg(wst.last.kg)) : '–'}</div><div class="tile-k">posledná</div></div>
        <div class="tile"><div class="tile-v">${wst ? avg(wst.avg7) : '–'}</div><div class="tile-k">priemer 7 dní</div></div>
        <div class="tile"><div class="tile-v">${wst ? avg(wst.avg30) : '–'}</div><div class="tile-k">priemer 30 dní</div></div></div>
      <section><h3>Ranná váha (kg)</h3>${chartSvg(pts)}</section>
      ${photoCompare(d)}
      <section><h3>Fotky progresu</h3><div class="notes">${photos || '<div class="note">Zatiaľ žiadne fotky.</div>'}</div></section>
    </aside>`;
  }

  // ---------------------------------------------------------------------------
  // Udalosti
  // ---------------------------------------------------------------------------
  function openClient(id) {
    state.openSwap.clear(); state.openNotes.clear();
    state.view = 'client';
    state.clientId = id;
    state.focus = null;
    state.drawer = null;
    state.pop = null;
    save(KEY.view, id);
    render();
    window.scrollTo(0, 0);
    const c = client();
    if (c) loadClient(c, true);
  }
  function leaveClient() {
    const c = client();
    if (c) markNotesSeen(c);
    state.view = 'clients';
    state.drawer = null;
    state.pop = null;
    save(KEY.view, null);
    render();
    window.scrollTo(0, 0);
  }
  const draftSig = (dr) => (dr ? `${dr.from}|${dr.target || ''}|${dr.edit ? 1 : 0}` : '');
  function updateDraft(fn) {
    const c = client();
    const dr = getDraft(c);
    if (!dr) { toast('Návrh už nie je – bol odoslaný alebo zahodený v inej karte'); render(); return; }
    if (state.shownDraft && state.shownDraft !== draftSig(dr)) { toast('Návrh sa zmenil v inej karte – zobrazujem aktuálny'); render(); return; }
    const pending = dr.failed && dr.failed.length;
    const before = pending ? JSON.stringify({ rows: dr.rows, extra: dr.extra }) : null;
    fn(dr, c);
    if (pending && before !== JSON.stringify({ rows: dr.rows, extra: dr.extra })) {
      // riadky zmenené po čiastočnej chybe sa pri opakovaní pošlú tiež
      const old = JSON.parse(before);
      for (const k of Object.keys(dr.rows)) if (JSON.stringify(dr.rows[k]) !== JSON.stringify(old.rows[k])) dr.rows[k].afterFail = true;
      for (const x of dr.extra || []) { const o = (old.extra || []).find((q) => q.id === x.id); if (!o || JSON.stringify(o) !== JSON.stringify(x)) x.afterFail = true; }
    }
    putDraft(c, dr);
  }

  document.addEventListener('submit', (e) => {
    if (e.target.id !== 'add-form') return;
    e.preventDefault();
    if (addClientFromLink(document.getElementById('add-link').value)) { state.drawer = null; render(); }
  });
  app.addEventListener('submit', async (e) => {
    if (e.target.id !== 'login-form') return;
    e.preventDefault();
    state.cred = { user: e.target.elements.user.value.trim(), pass: e.target.elements.pass.value };
    state.busy.login = true;
    state.loginError = null;
    render();
    const results = await Promise.all(state.clients.map((c) => loadClient(c, true)));
    state.busy.login = false;
    if (results.some((r) => r && r.d)) save(KEY.cred, state.cred);
    else {
      const errs = results.map((x) => x && x.error).filter(Boolean);
      state.loginError = errs.find((x) => /heslo|meno/i.test(x)) || errs[0] || 'Prihlásenie zlyhalo';
      state.cred.pass = '';
    }
    render();
  });

  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset.dk) {
      // Úprava rozpracovaného týždňa – ulož hneď, prekresli až po dopísaní (change).
      updateDraft((dr, c) => {
        const r = draftRows(c, dataOf(c.id), dr).find((x) => x.key === el.dataset.dk);
        if (!r) return;
        dr.rows[r.key] = { ...(dr.rows[r.key] || {}), name: r.e.name, edited: true, fields: { ...r.fields, [el.dataset.f]: el.value } };
      });
      el.classList.add('chg');
      const c = client();
      const sub = document.getElementById('bar-sub');
      const drNow = getDraft(c);
      if (sub && drNow) sub.textContent = barText(c, dataOf(c.id), drNow);
    } else if (el.dataset.ddate) {
      updateDraft((dr) => { dr.dates = { ...(dr.dates || {}), [el.dataset.ddate]: el.value }; });
    } else if (el.dataset.x) {
      updateDraft((dr) => { const x = (dr.extra || []).find((q) => q.id === el.dataset.x); if (x) x.fields[el.dataset.f] = el.value; });
    }
  });
  // Bublina (poznámka / úprava bunky) ide s bunkou aj pri posúvaní stránky alebo mriežky.
  document.addEventListener('scroll', () => {
    const p = state.pop;
    const el = p && layer.querySelector('.pop');
    if (!el) return;
    const sel = p.kind === 'add' ? '[data-a=add-ask]' : p.kind === 'cell' ? `[data-a=cell][data-r="${CSS.escape(p.r)}"][data-w="${p.w}"]` : `[data-a=note][data-r="${CSS.escape(p.r)}"][data-w="${p.w}"]`;
    const anchor = app.querySelector(sel);
    if (!anchor) return;
    const gwr = app.querySelector('.gridwrap');
    const ar = anchor.getBoundingClientRect();
    const vis = !gwr || (() => { const g = gwr.getBoundingClientRect(); return ar.bottom > g.top + 40 && ar.top < g.bottom && ar.right > g.left && ar.left < g.right; })();
    el.style.visibility = vis ? '' : 'hidden';
    const pos = popAt(anchor, p.kind);
    p.top = pos.top; p.left = pos.left;
    el.style.top = pos.top + 'px'; el.style.left = pos.left + 'px';
  }, true);

  // Klik hneď po písaní: blur vyvolá change ešte medzi mousedown a click. Keby sme prekreslili hneď,
  // tlačidlo pod myšou by zmizlo a klik by sa stratil – preto počkáme na dokončenie kliknutia.
  // Pri dotyku je poradie pointerdown, pointerup, mousedown, change, mouseup, click – preto čakáme
  // až na click (alebo poistku 700 ms, keď click nepríde, napr. pri potiahnutí).
  let pointerDown = false, renderAfterClick = false, pointerTimer = null;
  const pointerEnd = () => {
    pointerDown = false;
    clearTimeout(pointerTimer);
    if (renderAfterClick) { renderAfterClick = false; render(); }
  };
  const pointerStart = () => { pointerDown = true; clearTimeout(pointerTimer); pointerTimer = setTimeout(pointerEnd, 700); };
  document.addEventListener('pointerdown', pointerStart, true);
  document.addEventListener('mousedown', pointerStart, true);
  document.addEventListener('click', () => setTimeout(pointerEnd, 0), true);
  document.addEventListener('change', (e) => {
    const el = e.target;
    const c = client();
    // pri Tab je počas change fokus ešte „nikde“ – prekresli až keď sa presunie na ďalší prvok
    if (el.dataset.dk || el.dataset.x || el.dataset.ddate) { if (pointerDown) renderAfterClick = true; else setTimeout(render, 0); }
    else if (el.dataset.pct != null && c) saveSetting(c, 'progres_percent', Number(el.value));
    else if (el.dataset.step != null && c) saveSetting(c, 'krok:' + el.dataset.step, Number(el.value));
  });
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('notebtn')) { e.preventDefault(); handle('note', e.target); return; }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.getAttribute && e.target.getAttribute('role') === 'button' && e.target.dataset.a) { e.preventDefault(); handle(e.target.dataset.a, e.target); return; }
    if (e.key === 'Escape' && (state.pop || state.drawer)) { const wasDrawer = Boolean(state.drawer); const p0 = state.pop; state.pop = null; state.drawer = null; render(); if (wasDrawer) focusOpener(); else focusPopAnchor(p0); }
    // Tab v zásuvke ostáva v nej
    if (e.key === 'Tab' && state.drawer) {
      const dw = layer.querySelector('.drawer');
      if (dw && !dw.contains(e.target)) { e.preventDefault(); dw.focus(); }
    }
    if (e.key === 'Enter' && e.target.tagName !== 'BUTTON' && e.target.closest && e.target.closest('.pop.edit')) { e.preventDefault(); if (!state.busy.cell) handle('cell-save'); }
  });
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-a]');
    if (!t) {
      if (state.pop && !e.target.closest('.pop')) { state.pop = null; render(); }
      return;
    }
    if (t.dataset.a === 'close-drawer' && t.classList.contains('drawer-bg') && t !== e.target) return;
    handle(t.dataset.a, t);
  });

  function focusPopAnchor(p) {
    if (!p) return;
    const el = p.kind === 'add' ? app.querySelector('[data-a=add-ask]') : app.querySelector(`[data-a="${p.kind === 'cell' ? 'cell' : 'note'}"][data-r="${CSS.escape(p.r)}"][data-w="${p.w}"]`);
    if (el) el.focus();
  }
  function focusDrawer() { const dw = layer.querySelector('.drawer'); if (dw) dw.focus(); }
  // po zatvorení zásuvky vráť fokus na prvok, ktorý ju otvoril (po prekreslení je to nový prvok)
  function focusOpener() {
    const o = state.opener;
    state.opener = null;
    if (!o) return;
    const el = app.querySelector(`[data-a="${o.a}"]${o.r ? `[data-r="${CSS.escape(o.r)}"]` : ''}`);
    if (el) el.focus();
  }
  function popAt(t, kind) {
    const rect = t.getBoundingClientRect();
    const w = kind === 'cell' ? 320 : 300;
    return { top: Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - (kind === 'cell' ? 250 : 160))), left: Math.max(8, Math.min(rect.left - 40, window.innerWidth - w - 8)) };
  }

  async function handle(action, t) {
    const c = client();
    switch (action) {
      case 'open': openClient(t.dataset.id); break;
      case 'clients': leaveClient(); break;
      case 'reload-all': loadAll(); break;
      case 'reload': if (c) { state.history[c.id] = null; loadClient(c); } break;
      case 'retry': { const cc = state.clients.find((x) => x.id === t.dataset.id); if (cc) loadClient(cc); break; }
      case 'remove': {
        const cc = state.clients.find((x) => x.id === t.dataset.id);
        if (!cc || !(await confirmBox(`Odstrániť ${cc.title ? 'klienta ' + cc.title : 'tohto klienta'} zo zoznamu? Jeho tabuľka ostane nezmenená.`, 'Odstrániť', 'Nechať'))) break;
        state.clients = state.clients.filter((x) => x.id !== cc.id);
        save(KEY.clients, state.clients);
        render();
        break;
      }
      case 'logout': state.cred.pass = ''; state.data = {}; save(KEY.cred, state.cred); leaveClient(); break;
      case 'focus': state.focus = state.focus === t.dataset.k ? null : t.dataset.k; render(); break;
      case 'note': state.pop = { kind: 'note', r: t.dataset.r, w: Number(t.dataset.w), ...popAt(t, 'note') }; render(); break;
      case 'cell': {
        state.pop = { kind: 'cell', r: t.dataset.r, w: Number(t.dataset.w), ...popAt(t, 'cell') };
        render();
        const el = document.getElementById('pc-weight');
        if (el) el.focus();
        break;
      }
      case 'pop-close': { const p0 = state.pop; state.pop = null; render(); focusPopAnchor(p0); break; }
      case 'cell-save': {
        const p = state.pop;
        const d = c && dataOf(c.id);
        const r = p && d && rowByKey(d, p.r);
        const cell = r && r.cells[p.w];
        if (!cell) break;
        const val = (k) => ((document.getElementById('pc-' + k) || {}).value || '').trim();
        await saveCell(c, p.w, cell.day.n, cell.e.col, { sets: val('sets'), weight: val('weight'), rpe: val('rpe'), note: val('note') });
        break;
      }
      case 'dm': if (state.drawer) { state.drawer.m = t.dataset.m; render(); } break;
      case 'ex': state.drawer = { kind: 'ex', key: t.dataset.r }; state.opener = { a: 'ex', r: t.dataset.r }; state.pop = null; render(); focusDrawer(); loadHistory(c); break;
      case 'body': state.drawer = { kind: 'body' }; state.opener = { a: 'body' }; state.pop = null; render(); focusDrawer(); break;
      case 'close-drawer': state.drawer = null; render(); focusOpener(); break;
      case 'add-client': state.drawer = { kind: 'add' }; render(); { const el = document.getElementById('add-link'); if (el) el.focus(); } break;
      case 'edit-week': {
        const d = dataOf(c.id);
        const n = Number(t.dataset.w);
        putDraft(c, { sheet: d.sheet, from: n, target: n, edit: true, mode: 'copy', rows: {}, extra: [] });
        render();
        const gw = app.querySelector('.gridwrap');
        if (gw) gw.scrollLeft = gw.scrollWidth;
        break;
      }
      case 'why': toast(t.dataset.t || ''); break;
      case 'dnote': state.openNotes.add(t.dataset.k); render(); { const el = document.getElementById(`dr-${t.dataset.k.replace('|', '-')}-note`); if (el) el.focus(); } break;
      case 'swap': state.openSwap.add(t.dataset.k); render(); { const el = document.getElementById(`dr-${t.dataset.k.replace('|', '-')}-name`); if (el) { el.focus(); el.select(); } } break;
      case 'alt': case 'row-sug': updateDraft((dr, cc) => {
        const r = draftRows(cc, dataOf(cc.id), dr).find((x) => x.key === t.dataset.k);
        if (!r) return;
        const pick = t.dataset.a === 'alt' ? (r.s.alternatives || [])[Number(t.dataset.i)] : r.s;
        if (!pick || !pick.fields) return;
        dr.rows[r.key] = { ...(dr.rows[r.key] || {}), name: r.e.name, edited: true, fields: { ...r.fields, sets: pick.fields.sets || r.fields.sets, weight: pick.fields.weight != null ? pick.fields.weight : r.fields.weight } };
      }); render(); break;
      case 'first-week': {
        const d = dataOf(c.id);
        const n = Number(t.dataset.w);
        const fw = d.weeks.find((w) => w.n === n);
        putDraft(c, { sheet: d.sheet, from: n, target: n, edit: true, first: true, mode: 'copy', rows: {}, extra: [], dates: fw ? defaultFirstDates(fw) : {} });
        render();
        break;
      }
      case 'restore-week': await restoreWeek(c); break;
      case 'add-ask': state.pop = { kind: 'add', ...popAt(t, 'add') }; render(); { const b = layer.querySelector('.addpop [data-a=add-week]'); if (b) b.focus(); } break;
      case 'clear-week': await clearWeek(c, Number(t.dataset.w)); break;
      case 'add-week': {
        const d = dataOf(c.id);
        const lp = lastPlannedIdx(d);
        if (lp < 0) break;
        const mode = t.dataset.m === 'copy' ? 'copy' : 'suggest';
        const sel = document.getElementById('add-pct');
        if (mode === 'suggest' && sel && Number(sel.value) !== Number(settingsOf(d).pct)) saveSetting(c, 'progres_percent', Number(sel.value));
        state.pop = null;
        putDraft(c, { sheet: d.sheet, from: d.weeks[lp].n, mode, rows: {}, extra: [] });
        render();
        const gw = app.querySelector('.gridwrap');
        if (gw) gw.scrollLeft = gw.scrollWidth;
        break;
      }
      case 'mode': {
        const dr = getDraft(c);
        const edited = Object.values(dr.rows).some((x) => x.edited);
        if (edited && !(await confirmBox('Tvoje ručné úpravy v tomto stĺpci sa nahradia. Pokračovať?', 'Nahradiť', 'Ponechať úpravy'))) break;
        updateDraft((x) => { x.mode = t.dataset.m; x.rows = {}; });
        render();
        break;
      }
      case 'unedit': state.openSwap.delete(t.dataset.k); updateDraft((dr) => { const s = dr.rows[t.dataset.k] || {}; dr.rows[t.dataset.k] = { name: s.name, skip: s.skip }; }); render(); break;
      case 'skip': case 'unskip': updateDraft((dr, cc) => {
        const r = draftRows(cc, dataOf(cc.id), dr).find((x) => x.key === t.dataset.k);
        dr.rows[t.dataset.k] = { ...(dr.rows[t.dataset.k] || {}), name: r ? r.e.name : undefined, skip: t.dataset.a === 'skip' };
      }); render(); break;
      case 'add-extra': {
        const dayN = Number(t.dataset.day);
        let newId = null;
        updateDraft((dr) => {
          const col = freeSlot(dataOf(c.id), dr, dayN);
          if (!col) return;
          newId = Date.now().toString(36);
          dr.extra = dr.extra || [];
          dr.extra.push({ id: newId, day: dayN, col, fields: { name: '', sets: '3x10', weight: '', rpe: '8', note: '' } });
        });
        render();
        if (newId) { const el = document.getElementById(`x-${newId}-name`); if (el) el.focus(); }
        break;
      }
      case 'drop-extra': updateDraft((dr) => { dr.extra = (dr.extra || []).filter((x) => x.id !== t.dataset.x); }); render(); break;
      case 'discard':
        {
          const drx = getDraft(c);
          const msg = drx && drx.target && !drx.edit ? `Týždeň ${drx.target} už je v tabuľke. Zahodíš len zmeny, ktoré sa ešte nezapísali.` : drx && drx.edit ? 'Zahodiť úpravy? Tabuľka ostane, ako je.' : 'Zahodiť rozpracovaný týždeň? Do tabuľky sa nič nezapísalo.';
          if (await confirmBox(msg, 'Zahodiť', 'Pokračovať v úpravách')) { putDraft(c, null); render(); }
        }
        break;
      case 'send': await sendDraft(c, false); break;
      case 'retry-send': await sendDraft(c, true); break;
    }
  }

  // ---------------------------------------------------------------------------
  // Štart: odkaz od klienta má tvar trener.html#s=<base64 URL skriptu>
  // ---------------------------------------------------------------------------
  function addFromHash() {
  const m = location.hash.match(/#s=([^&]+)/);
  if (m) {
    try {
      const url = decodeURIComponent(escape(atob(m[1])));
      if (/^https:\/\/script\.google\.com\/.+\/exec$/.test(url) && state.clients.some((x) => x.scriptUrl === url)) setTimeout(() => toast('Tento klient už v zozname je'), 300);
      else if (/^https:\/\/script\.google\.com\/.+\/exec$/.test(url)) {
        state.clients.push({ id: idFor(url), scriptUrl: url });
        save(KEY.clients, state.clients);
        setTimeout(() => toast('Klient pridaný do zoznamu'), 300);
      }
    } catch (_) { /* neplatný odkaz */ }
    history.replaceState(null, '', location.pathname);
  }
  }
  addFromHash();
  window.addEventListener('hashchange', () => {
    const before = state.clients.length;
    addFromHash();
    if (state.clients.length > before && state.cred.pass) loadClient(state.clients[state.clients.length - 1]);
    render();
  });
  // Nová verzia panela: version.json sa číta vždy zo siete; pri novšej verzii ponúkni načítanie
  // s ?v=… (obíde 10-minútovú pamäť GitHub Pages). Rozpracovaný týždeň je v localStorage, nestratí sa.
  // Iná karta zmenila návrh alebo dáta → prekresli (inak by sa písalo do cudzieho návrhu)
  window.addEventListener('storage', (e) => {
    if (!e.key || !e.key.startsWith('fitko.coach')) return;
    // iná karta zmenila zoznam klientov / prihlásenie → prevezmi ho (inak by ho táto karta prepísala starým)
    if (e.key === KEY.clients) {
      const list = load(KEY.clients, []) || [];
      const before = new Set(state.clients.map((c) => c.id));
      state.clients = list;
      list.filter((c) => !before.has(c.id)).forEach((c) => { if (state.cred.pass) loadClient(c, true); });
    }
    if (e.key === KEY.cred) { const cr = load(KEY.cred, {}) || {}; state.cred = { user: cr.user || '', pass: cr.pass || '' }; }
    render();
  });

  async function checkVersion() {
    if (!PANEL_VERSION || document.getElementById('upd') || checkVersion.busy) return;
    checkVersion.busy = true;
    setTimeout(() => { checkVersion.busy = false; }, 3000);
    try {
      const res = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
      const v = Number((await res.json()).version) || 0;
      if (v <= PANEL_VERSION) return;
      const el = document.createElement('div');
      el.id = 'upd';
      el.className = 'upd';
      el.innerHTML = `<span>Je dostupná nová verzia panela (${v}).</span><button class="btn small" type="button">Načítať</button><button class="icon-btn small" type="button" aria-label="Zavrieť">×</button>`;
      el.querySelector('.btn').addEventListener('click', () => location.replace(location.pathname + '?v=' + v));
      el.querySelector('.icon-btn').addEventListener('click', () => el.remove());
      document.body.appendChild(el);
    } catch (_) { /* offline – skúsime nabudúce */ }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkVersion(); });
  checkVersion();

  const lastView = load(KEY.view, null);
  if (lastView && state.clients.some((x) => x.id === lastView)) { state.view = 'client'; state.clientId = lastView; }
  render();
  if (state.cred.pass) loadAll();
})();
