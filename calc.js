/* Fitko – výpočty objemu a návrh progresie (spoločné pre apku aj trénerov portál).
 * Čisté funkcie bez DOM: v prehliadači ako window.FitkoCalc, v Node cez require (testy).
 * Pravidlá: specs/002-next-week-suggestions/spec.md */
(function (root) {
  'use strict';

  const NUM = '\\d+(?:[.,]\\d+)?';
  const toNum = (s) => parseFloat(String(s).replace(',', '.'));
  const round2 = (n) => Math.round(n * 100) / 100;

  // ---------------------------------------------------------------------------
  // Parsovanie
  // ---------------------------------------------------------------------------
  const splitParts = (name) => String(name || '').split(/\s+\+\s+/).map((p) => p.trim()).filter(Boolean);

  // Hodnoty supersetu „2x8 a 2x9“ -> ['2x8', '2x9']. Jedna hodnota pri sériách/RPE platí
  // pre všetky časti (fill), pri váhe len pre prvú (ako graf v apke).
  function splitValues(str, n, fill) {
    const s = String(str || '').trim();
    if (n <= 1) return [s];
    let parts = s ? s.split(/\s+a\s+/i).map((p) => p.trim()) : [];
    // Tréner oddeľuje cviky supersetu aj „ + “ („2X~9 + 2X~14“, „12 + 6“); „12+“ bez medzery je „12 a viac“.
    if (parts.length <= 1 && s) { const pp = s.split(/\s+\+\s+/).map((p) => p.trim()); if (pp.length === n) parts = pp; }
    if (parts.length <= 1) return Array.from({ length: n }, (_, i) => (i === 0 || fill ? parts[0] || '' : ''));
    return Array.from({ length: n }, (_, i) => parts[i] || '');
  }

  // Váhy supersetu po cvikoch. Tréner píše „30 a 25“ aj „30-25“ (pri dvoch cvikoch = váha pre každý).
  const PAIR = /^\d+(?:[.,]\d+)?\s*[-–]\s*\d+(?:[.,]\d+)?$/;
  function splitWeights(str, n) {
    const vals = splitValues(str, n, false);
    if (n === 2 && !vals[1] && PAIR.test(String(vals[0]).trim())) return String(vals[0]).trim().split(/\s*[-–]\s*/);
    return vals;
  }
  const isPairWeight = (str, n) => n === 2 && PAIR.test(String(str || '').trim());

  /*
   * Série -> { sets: [{ min, max }], extra } | { ok: true } | null
   * „2x10“, „2 × 10“, „3x8-10“, „10, 9, 8“, „10/9/8“, „2x10 + 1x8“, „1x20 BOTH“
   */
  function parseSets(str) {
    const s = String(str || '').trim();
    if (!s) return null;
    if (/^ok\.?$/i.test(s)) return { ok: true };
    const sets = [];
    // „~“ / „cca“ pred opakovaniami = približne (tréner píše napr. „2x~8“)
    let rest = s.replace(/(\d+)\s*[x×]\s*(?:~|cca\.?)?\s*(\d+)(?:\s*[-–]\s*~?\s*(\d+))?/gi, (_, n, a, b) => {
      const min = +a, max = b ? +b : +a;
      for (let i = 0; i < +n; i++) sets.push({ min: Math.min(min, max), max: Math.max(min, max) });
      return ' ';
    });
    rest = rest.replace(/(\d+)(?:\s*[-–]\s*(\d+))?/g, (_, a, b) => {
      const min = +a, max = b ? +b : +a;
      sets.push({ min: Math.min(min, max), max: Math.max(min, max) });
      return ' ';
    });
    if (!sets.length || sets.length > 20) return null;
    const extra = rest.replace(/[+,;~]/g, ' ').replace(/\s+/g, ' ').replace(/^[\s/]+$/, '').trim();
    return { sets, extra };
  }

  // „8“ -> [8, 8]; „7-8“ -> [7, 8]; „7,5“ -> [7.5, 7.5]
  function parseRpe(str) {
    const m = String(str || '').match(new RegExp(`(${NUM})(?:\\s*[-–]\\s*(${NUM}))?`));
    if (!m) return null;
    const a = toNum(m[1]), b = m[2] ? toNum(m[2]) : a;
    if (!(a > 0 && a <= 10 && b > 0 && b <= 10)) return null;
    return [Math.min(a, b), Math.max(a, b)];
  }

  // „47,5“ -> { lo: 47.5, hi: 47.5, comma: true }; „40-45 kg“ -> rozsah; „CHOOSE“ -> { choose }
  function parseWeight(str) {
    const s = String(str || '').trim();
    if (!s) return null;
    if (/choose|podľa seba/i.test(s)) return { choose: true };
    const m = s.match(new RegExp(`^(${NUM})(?:\\s*[-–]\\s*(${NUM}))?\\s*(?:kg)?$`, 'i'));
    if (m) {
      const lo = toNum(m[1]), hi = m[2] ? toNum(m[2]) : lo;
      return { lo: Math.min(lo, hi), hi: Math.max(lo, hi), comma: s.includes(','), exact: true };
    }
    const clean = s.replace(/\d+\s*[x×]\s*(?=\d)/gi, '');
    const n = clean.match(new RegExp(NUM));
    return n ? { lo: toNum(n[0]), hi: toNum(n[0]), comma: s.includes(','), exact: false } : null;
  }

  const hasAny = (f) => Boolean(f && (String(f.sets || '').trim() || String(f.weight || '').trim() || String(f.rpe || '').trim()));
  const sum = (a) => a.reduce((x, y) => x + y, 0);

  // ---------------------------------------------------------------------------
  // Formátovanie
  // ---------------------------------------------------------------------------
  function fmtNum(n, comma) {
    const s = String(round2(n));
    return comma ? s.replace('.', ',') : s;
  }
  // Objem pre ľudí: 1350 -> „1 350“, 562.5 -> „562,5“
  function formatVolume(v) {
    const r = Math.round(v * 10) / 10;
    const [i, d] = String(r).split('.');
    return i.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (d ? ',' + d : '');
  }
  function formatPct(p) {
    const r = Math.round(p * 1000) / 10;
    if (r === 0) return '±0 %';
    return `${r > 0 ? '+' : '−'}${String(Math.abs(r)).replace('.', ',')} %`;
  }
  const fmtKg = (n) => String(round2(n)).replace('.', ',');
  function formatSets(count, min, max, extra) {
    const reps = max > min ? `${min}-${max}` : `${min}`;
    const ex = extra ? (extra.startsWith('/') ? extra : ' ' + extra) : '';
    return `${count}x${reps}${ex}`;
  }

  // ---------------------------------------------------------------------------
  // Objem
  // ---------------------------------------------------------------------------
  // Opakovania odcvičených sérií; „Ok“ = podľa plánu (spodná hranica rozsahu).
  function doneReps(doneSets, planSets) {
    const d = parseSets(doneSets);
    if (!d) return null;
    if (d.ok) {
      const p = parseSets(planSets);
      return p && !p.ok ? p.sets.map((x) => x.min) : null;
    }
    return d.sets.map((x) => x.min);
  }

  // Objem jednej časti: { value, unit: 'kg' | 'opak.' } | null
  function partVolume(doneSets, doneWeight, planSets, planWeight) {
    const reps = doneReps(doneSets, planSets);
    if (!reps) return null;
    let w = parseWeight(doneWeight);
    if (!w || w.choose) {
      const pw = parseWeight(planWeight);
      w = !String(doneWeight || '').trim() && pw && !pw.choose ? pw : null;
    }
    if (w && w.lo > 0) return { value: round2(sum(reps) * w.lo), unit: 'kg' };
    return { value: sum(reps), unit: 'opak.' };
  }

  // Objem cviku po častiach (superset). planned/done = { sets, weight }.
  function volume(name, planned, done) {
    const n = Math.max(1, splitParts(name).length);
    const ds = splitValues(done && done.sets, n, true), dw = splitValues(done && done.weight, n, false);
    const ps = splitValues(planned && planned.sets, n, true), pw = splitWeights(planned && planned.weight, n);
    return Array.from({ length: n }, (_, i) => partVolume(ds[i], dw[i], ps[i], pw[i]));
  }

  // Súčet objemov v kg (časti v opakovaniach sa nesčítavajú).
  function totalKg(vols) {
    return sum((vols || []).filter((v) => v && v.unit === 'kg').map((v) => v.value));
  }

  // ---------------------------------------------------------------------------
  // Návrh progresie
  // ---------------------------------------------------------------------------
  // Nezvládol klient plánované opakovania (alebo RPE 10)?
  function missedPart(planSets, doneSets, doneRpe) {
    const r = parseRpe(doneRpe);
    if (r && r[1] >= 10) return true;
    const p = parseSets(planSets), d = parseSets(doneSets);
    if (!p || p.ok || !d || d.ok) return false;
    if (d.sets.length < p.sets.length) return true;
    return p.sets.some((s, i) => d.sets[i] && d.sets[i].min < s.min);
  }
  function missed(name, planned, done) {
    if (!hasAny(done)) return false;
    const n = Math.max(1, splitParts(name).length);
    const ps = splitValues(planned.sets, n, true), ds = splitValues(done.sets, n, true), dr = splitValues(done.rpe, n, true);
    return ps.some((_, i) => missedPart(ps[i], ds[i], dr[i]));
  }

  /*
   * Návrh pre jednu časť cviku.
   * in: { plan: { sets, weight, rpe }, done: { sets, weight, rpe }, prevMissed, step, pct }
   * out: { sets, weight, rule, reason, review, base, proposed, alternatives }
   */
  function suggestPart(input) {
    const plan = input.plan, done = input.done;
    const step = input.step > 0 ? input.step : 2.5;
    const pct = input.pct >= 0 ? input.pct : 0.05;
    const planP = parseSets(plan.sets);
    const planW = parseWeight(plan.weight);
    const base = partVolume(done.sets, done.weight, plan.sets, plan.weight);
    const planVol = partVolume(plan.sets, plan.weight, plan.sets, plan.weight);
    const out = (o) => ({ sets: plan.sets, weight: plan.weight, review: false, base, proposed: planVol, alternatives: [], ...o });
    const keep = (rule, reason, review, alternatives) => out({ rule, reason, review: Boolean(review), alternatives: alternatives || [] });

    if (!hasAny(done)) return keep('R1', 'Bez zápisu – ponechané');
    if (planW && planW.choose) {
      const dw = parseWeight(done.weight);
      const bits = [dw && dw.lo ? `minule ${fmtKg(dw.lo)} kg` : '', base ? `objem ${formatVolume(base.value)} ${base.unit}` : ''].filter(Boolean);
      return keep('R2', `Váha podľa seba${bits.length ? ' – ' + bits.join(', ') : ''}`);
    }

    const doneP = parseSets(done.sets);
    if (!planP || planP.ok || !doneP || (doneP.ok && !planP)) return keep('R0', 'Nedá sa vyhodnotiť – skontroluj', true);
    const reps = doneP.ok ? planP.sets.map((s) => s.min) : doneP.sets.map((s) => s.min);

    // Odcvičená váha; chýba -> podľa plánu; ani tam nie je -> vlastná váha.
    let dwP = parseWeight(done.weight);
    if (dwP && dwP.choose) dwP = null;
    if (!dwP && String(done.weight || '').trim()) return keep('R0', 'Nedá sa vyhodnotiť – skontroluj', true);
    if (!dwP && planW && planW.lo > 0) dwP = planW;
    const bodyweight = !dwP || !(dwP.lo > 0);
    const dw = bodyweight ? 0 : dwP.lo;
    const comma = Boolean((planW && planW.comma) || (dwP && dwP.comma));

    const rpeDone = parseRpe(done.rpe);
    const rpePlan = parseRpe(plan.rpe);
    const rpeTxt = (r) => fmtKg(r[0]) + (r[1] > r[0] ? '–' + fmtKg(r[1]) : '');

    // R3: nezvládnuté opakovania alebo RPE 10
    if (missedPart(plan.sets, done.sets, done.rpe)) {
      const why = rpeDone && rpeDone[1] >= 10 ? 'RPE 10' : `nezvládnuté opakovania (${reps.join(', ')} z plánu ${planP.sets.map((s) => s.min).join(', ')})`;
      if (!input.prevMissed) return keep('R3', `${cap(why)} – ponechané; ak sa to zopakuje, navrhne sa ľahšia váha`);
      if (bodyweight || dw - step <= 0 || !planW || !(planW.lo > 0)) return keep('R3', `2× po sebe ${why} – zníž záťaž ručne`, true);
      const weight = planW.hi > planW.lo
        ? `${fmtNum(planW.lo - step, comma)}-${fmtNum(planW.hi - step, comma)}`
        : fmtNum(dw - step, comma);
      const proposed = { value: round2(sum(planP.sets.map((s) => s.min)) * (dw - step)), unit: 'kg' };
      return out({ weight, rule: 'R3', reason: `2× po sebe ${why} → −${fmtKg(step)} kg`, proposed });
    }

    // R4: ťažšie ako plán
    if (rpePlan && rpeDone && rpeDone[1] > rpePlan[1]) {
      return keep('R4', `RPE ${rpeTxt(rpeDone)} nad plánom ${rpeTxt(rpePlan)} → ponechané`);
    }

    // R5 / R6: cieľ objemu
    const easy = rpePlan && rpeDone && rpeDone[1] <= rpePlan[0] - 1;
    const tPct = easy ? pct * 2 : pct;
    const rule = easy ? 'R5' : 'R6';
    const head = easy
      ? `Ľahké (RPE ${rpeTxt(rpeDone)} pri pláne ${rpeTxt(rpePlan)})`
      : `Splnené${rpeDone ? ` pri RPE ${rpeTxt(rpeDone)}` : ''}`;

    const S = planP.sets.length;
    const uniform = planP.sets.every((s) => s.min === planP.sets[0].min && s.max === planP.sets[0].max);
    const isRange = uniform && planP.sets[0].max > planP.sets[0].min;
    const pMin = planP.sets[0].min, pMax = planP.sets[0].max;
    const doneMin = Math.min(...reps);
    // Základ: odcvičené opakovania, nad plán sa nepočítajú (aby sa váha zvyšovala aj vtedy).
    const capReps = reps.map((r, i) => Math.min(r, (planP.sets[i] || planP.sets[planP.sets.length - 1]).max));
    const baseVal = bodyweight ? sum(capReps) : sum(capReps) * dw;
    if (!(baseVal > 0)) return keep('R0', 'Nedá sa vyhodnotiť – skontroluj', true);
    const target = baseVal * (1 + tPct);
    const unit = bodyweight ? 'opak.' : 'kg';

    // Kandidáti: rovnaký počet sérií; váha +0/+1/+2 kroky; opakovania v rozsahu plánu.
    const cands = [];
    const add = (k, r, list) => {
      const w = bodyweight ? 0 : dw + k * step;
      const repsSum = list ? sum(list) : S * r;
      cands.push({ k, r, value: round2(bodyweight ? repsSum : repsSum * w), w });
    };
    if (bodyweight) {
      if (uniform) for (let r = Math.max(doneMin, pMin); r <= Math.max(doneMin, pMin) + 5; r++) add(0, r);
    } else {
      for (let k = 0; k <= 2; k++) {
        if (uniform) {
          for (let r = pMin; r <= pMax; r++) if (k > 0 || r >= Math.min(doneMin, pMax)) add(k, r);
        } else add(k, null, planP.sets.map((s) => s.min));
      }
    }
    const capPct = Math.max(2 * tPct, tPct + 0.05);
    const ok = cands.filter((c) => c.value >= target - 1e-9).sort((a, b) => a.value - b.value || a.k - b.k);
    const best = ok[0] && ok[0].value / baseVal - 1 <= capPct + 1e-9 ? ok[0] : null;

    const weightFor = (k) => {
      if (bodyweight) return plan.weight;
      if (k === 0) {
        const inPlan = planW && planW.lo > 0 && dw >= planW.lo && dw <= planW.hi;
        return inPlan ? plan.weight : fmtNum(dw, comma);
      }
      if (planW && planW.hi > planW.lo) return `${fmtNum(planW.lo + k * step, comma)}-${fmtNum(planW.hi + k * step, comma)}`;
      return fmtNum(dw + k * step, comma);
    };
    const setsFor = (c) => {
      if (bodyweight && uniform && !isRange) return formatSets(S, c.r, null, planP.extra);
      return plan.sets; // rozsah alebo nerovnomerné série ostávajú, ako ich napísal tréner
    };
    const describe = (c) => {
      const bits = [];
      if (c.k > 0) bits.push(`+${fmtKg(c.k * step)} kg`);
      if (bodyweight && c.r != null) bits.push(`${S}×${c.r}`);
      else if (isRange) bits.push(`cieľ ${S}×${c.r} opak.`);
      return bits.join(', ') || 'rovnako';
    };

    // Alternatívy: +1 krok váhy, ďalší kandidát, +1 opakovanie, +1 séria
    const alts = [];
    const pushAlt = (label, sets, weight, value) => {
      if (alts.some((a) => a.sets === sets && a.weight === weight)) return;
      alts.push({ label, sets, weight, value: round2(value), pct: value / baseVal - 1, unit });
    };
    if (!bodyweight) pushAlt(`+${fmtKg(step)} kg`, plan.sets, weightFor(1), sum(capReps) * (dw + step));
    for (const c of ok) {
      if (best && c === best) continue;
      if (c.value / baseVal - 1 > 0.25) break;
      pushAlt(describe(c), setsFor(c), weightFor(c.k), c.value);
      break;
    }
    if (uniform && !isRange) {
      const r1 = Math.max(doneMin, pMin) + 1;
      pushAlt('+1 opak.', formatSets(S, r1, null, planP.extra), weightFor(0), bodyweight ? S * r1 : S * r1 * dw);
    }
    if (uniform) {
      const rr = isRange ? Math.min(Math.max(doneMin, pMin), pMax) : Math.max(doneMin, pMin);
      pushAlt('+1 séria', formatSets(S + 1, pMin, isRange ? pMax : pMin, planP.extra), weightFor(0), bodyweight ? (S + 1) * rr : (S + 1) * rr * dw);
    }

    const baseObj = { value: round2(baseVal), unit };
    if (!best) {
      const first = ok[0];
      const why = first
        ? `najmenšie zvýšenie je ${formatPct(first.value / baseVal - 1)} (cieľ ${formatPct(tPct)})`
        : `cieľ ${formatPct(tPct)} sa v rozsahu plánu nedá dosiahnuť`;
      return keep(rule, `${head}, ale ${why} – vyber alternatívu`, true, alts.filter((a) => !(a.sets === plan.sets && a.weight === plan.weight)));
    }
    const sets = setsFor(best);
    const weight = weightFor(best.k);
    const proposed = { value: best.value, unit };
    const reason = `${head} → cieľ ${formatPct(tPct)} objemu: ${describe(best)}`;
    return out({ sets, weight, rule, reason, base: baseObj, proposed, alternatives: alts.filter((a) => !(a.sets === sets && a.weight === weight)) });
  }

  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  /*
   * Návrh pre celý cvik (aj superset).
   * ex: { name, planned: { sets, weight, rpe, note }, done: {...}, prevMissed, step, pct }
   * out: { fields: { sets, weight, rpe, note }, rule, reason, review, parts: [{ name, base, proposed }], alternatives }
   */
  function suggest(ex) {
    const parts = splitParts(ex.name);
    const n = Math.max(1, parts.length);
    const planned = ex.planned || {}, done = ex.done || {};
    if (n === 1) {
      const r = suggestPart({ plan: planned, done, prevMissed: ex.prevMissed, step: ex.step, pct: ex.pct });
      return {
        fields: { sets: r.sets, weight: r.weight, rpe: planned.rpe || '', note: planned.note || '' },
        rule: r.rule, reason: r.reason, review: r.review,
        parts: [{ name: ex.name, base: r.base, proposed: r.proposed }],
        alternatives: r.alternatives.map((a) => ({ ...a, fields: { sets: a.sets, weight: a.weight } })),
      };
    }
    const ps = splitValues(planned.sets, n, true), pw = splitWeights(planned.weight, n), pr = splitValues(planned.rpe, n, true);
    const ds = splitValues(done.sets, n, true), dw = splitValues(done.weight, n, false), dr = splitValues(done.rpe, n, true);
    const res = parts.map((p, i) => suggestPart({
      plan: { sets: ps[i], weight: pw[i], rpe: pr[i] },
      done: { sets: ds[i], weight: dw[i], rpe: dr[i] },
      prevMissed: ex.prevMissed, step: ex.step, pct: ex.pct,
    }));
    const joinVals = (vals, orig, origVals, sep) => {
      if (vals.every((v, i) => v === origVals[i])) return orig || '';
      const trimmed = vals.slice();
      while (trimmed.length > 1 && !trimmed[trimmed.length - 1]) trimmed.pop();
      return trimmed.join(sep || ' a ');
    };
    const order = ['R0', 'R3', 'R4', 'R1', 'R2', 'R6', 'R5'];
    const rule = res.map((r) => r.rule).sort((a, b) => order.indexOf(a) - order.indexOf(b))[0];
    return {
      fields: {
        sets: joinVals(res.map((r) => r.sets), planned.sets, ps),
        weight: joinVals(res.map((r) => r.weight), planned.weight, pw, isPairWeight(planned.weight, n) ? '-' : ' a '),
        rpe: planned.rpe || '',
        note: planned.note || '',
      },
      rule,
      reason: res.map((r, i) => `${cap(parts[i].toLowerCase())}: ${r.reason}`).join(' · '),
      review: res.some((r) => r.review),
      parts: res.map((r, i) => ({ name: parts[i], base: r.base, proposed: r.proposed })),
      alternatives: [],
    };
  }

  /*
   * Trend cviku za blok (trénerov panel, spec 003 US3).
   * list: odcvičené záznamy chronologicky [{ planned, done }]
   * out: { kind: 'up' | 'same' | 'down' | 'none', why, fatigue }
   */
  function trend(name, list) {
    const pts = (list || []).filter((x) => hasAny(x.done));
    // kg a opakovania (superset s vlastnou váhou) sa nesčítavajú: ak je objem v kg, rátaj len kg
    const vols = pts.map((x) => volume(name, x.planned, x.done).filter(Boolean));
    const kgV = vols.map((v) => sum(v.filter((q) => q.unit === 'kg').map((q) => q.value)));
    const vals = kgV.some((x) => x > 0) ? kgV : vols.map((v) => sum(v.map((q) => q.value)));
    const out = { kind: 'none', why: '', fatigue: false };
    if (pts.length >= 3) {
      const l3 = pts.slice(-3);
      const w = l3.map((x) => { const p = parseWeight(splitValues(x.done.weight, Math.max(1, splitParts(name).length), false)[0]); return p && p.lo ? p.lo : null; });
      const r = l3.map((x) => { const p = parseRpe(splitValues(x.done.rpe, Math.max(1, splitParts(name).length), true)[0]); return p ? p[1] : null; });
      out.fatigue = w[0] != null && w[0] === w[1] && w[1] === w[2] && r.every((x) => x != null) && r[0] < r[1] && r[1] < r[2];
    }
    if (pts.length < 2 || !(vals[0] > 0)) return out;
    const last = vals[vals.length - 1], prev = vals[vals.length - 2], first = vals[0];
    const lp = pts[pts.length - 1];
    if (missed(name, lp.planned, lp.done)) return { ...out, kind: 'down', why: 'nezvládnuté opakovania' };
    if (last < prev * 0.95) return { ...out, kind: 'down', why: `objem ${formatPct(last / prev - 1)} oproti minulému týždňu` };
    const l3 = vals.slice(-3);
    if (l3.length === 3 && Math.max(...l3) / Math.min(...l3) - 1 <= 0.02) return { ...out, kind: 'same', why: '3 týždne bez rastu objemu' };
    if (last > first * 1.02) return { ...out, kind: 'up', why: `objem ${formatPct(last / first - 1)} za blok` };
    return { ...out, kind: 'same', why: 'bez výrazného rastu' };
  }

  // ---------------------------------------------------------------------------
  // Návrh so zohľadnením okolností (spec 002, R7): po pauze, vynechaných tréningoch, pri bolesti
  // alebo „na hrane“ sa záťaž nezvyšuje. Cviky na čas sa nemenia.
  // ctx: { gapDays, missedRecent, note }
  // ---------------------------------------------------------------------------
  const PAIN_RE = /bol(í|ia|el|ela|elo|esť|est)|boles|zranen|natiahn|pich/i; // len slová o bolesti („rovný chrbát“ nie)
  const EDGE_RE = /na hrane|na doraz|ledva|ťažk|tazk|nezvlád|nestíh/i;
  function withContext(sg, planned, ctx) {
    const c = ctx || {};
    const p = planned || {};
    const keepPlan = (reason) => ({ ...sg, fields: { ...sg.fields, sets: p.sets || '', weight: p.weight || '' }, rule: 'R7', reason, review: false, alternatives: [] });
    if (/\d\s*(s|sek|sekúnd|min)\b/i.test(String(p.sets || ''))) return sg.fields.sets === p.sets && sg.fields.weight === p.weight ? sg : keepPlan('Cvik na čas – ponechané');
    const raises = sg.rule === 'R5' || sg.rule === 'R6';
    const changed = String(sg.fields.sets) !== String(p.sets || '') || String(sg.fields.weight) !== String(p.weight || '');
    const offersMore = sg.review && (sg.alternatives || []).length; // „skontroluj“ s ponukou zvýšení
    if (!(raises && changed) && !offersMore) return sg;
    const note = String(c.note || '');
    if (PAIN_RE.test(note)) return keepPlan(`Bolesť v poznámke („${note.slice(0, 40)}“) – ponechané`);
    if (EDGE_RE.test(note)) return keepPlan(`Poznámka „${note.slice(0, 40)}“ – ponechané`);
    if (c.gapDays > 10) return keepPlan(`Cvik ${c.gapDays} dní necvičený – ponechané`);
    if (c.missedRecent >= 2) return keepPlan(`${c.missedRecent} vynechané tréningy za 2 týždne – ponechané`);
    return sg;
  }

  // ---------------------------------------------------------------------------
  // Progres klienta (specs/005-progress-redesign)
  // ---------------------------------------------------------------------------
  // Odhad maxima na 1 opakovanie (Epley): 50 kg × 10 ≈ 66,7 kg
  const e1rm = (kg, reps) => (kg > 0 ? kg * (1 + (reps > 0 ? reps : 0) / 30) : 0);
  // Najvyšší počet opakovaní v sérii: „2x8“ -> 8, „10, 9, 8“ -> 10
  function topReps(sets) {
    const p = parseSets(sets);
    return p && p.sets ? Math.max(...p.sets.map((x) => x.min)) : 0;
  }
  // Objem jedného cviku: súčet opakovaní × kg
  function setsVolume(sets, kg) {
    const p = parseSets(sets);
    return p && p.sets && kg > 0 ? round2(p.sets.reduce((a, x) => a + x.min, 0) * kg) : 0;
  }
  /*
   * Rekord posledného záznamu oproti všetkým predošlým ({ kg, reps, vol }):
   * váha > doteraz najviac -> kg; pri rovnakej/vyššej váhe viac opakovaní -> reps;
   * inak väčší objem -> vol. Bez predošlých záznamov rekord nie je.
   */
  function record(prev, last) {
    if (!last || !(last.kg > 0) || !prev || !prev.length) return null;
    const maxKg = Math.max(...prev.map((x) => x.kg || 0));
    if (last.kg > maxKg) return { type: 'kg', diff: round2(last.kg - maxKg) };
    const repsAt = Math.max(0, ...prev.filter((x) => x.kg >= last.kg).map((x) => x.reps || 0));
    if (repsAt && last.reps > repsAt) return { type: 'reps', diff: last.reps - repsAt };
    const maxVol = Math.max(0, ...prev.map((x) => x.vol || 0));
    if (maxVol && last.vol > maxVol) return { type: 'vol', diff: last.vol / maxVol - 1 };
    return null;
  }
  function recordChip(r) {
    if (!r) return '';
    if (r.type === 'kg') return `+${fmtKg(r.diff)} kg`;
    if (r.type === 'reps') return `+${r.diff} opak.`;
    return `${formatPct(r.diff)} objem`;
  }

  const api = {
    splitParts, splitValues, splitWeights, parseSets, parseRpe, parseWeight, hasAny,
    volume, totalKg, missed, suggest, suggestPart, trend,
    formatVolume, formatPct, formatSets, fmtKg,
    e1rm, topReps, setsVolume, record, recordChip, withContext,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FitkoCalc = api;
})(this);
