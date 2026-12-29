(() => {
  'use strict';

  const STORAGE_KEY = 'loremaster_ii_plus_state_v1';
  const BANNER_KEY = 'loremaster_ii_plus_banner_png_v1';
  const MONASH_BLUE = '#006DAE';

  const TOPIC_PALETTE = [
    '#006DAE', '#2a9d8f', '#e76f51', '#8338ec', '#f4a261',
    '#0088cc', '#d62828', '#457b9d', '#198754', '#b56576',
    '#3a86ff', '#6d597a'
  ];

  const state = {
    lore: [],
    plan: [],
    projects: [],
    activeTab: 'bar',
    swRunning: false,
    swStartMs: null,
    swElapsedSec: 0,
    swTimer: null,
    draftTopics: [],
    draftNextId: 1
  };

  // --- Utilities ---
  function todayISO() {
    return toISODate(new Date());
  }

  function toISODate(d) {
    const yr = d.getFullYear();
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    const da = String(d.getDate()).padStart(2, '0');
    return `${yr}-${mo}-${da}`;
  }

  function parseISODate(s) {
    if (!s || typeof s !== 'string') return null;
    const m = s.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function addDays(iso, days) {
    const d = parseISODate(iso) || new Date();
    d.setDate(d.getDate() + days);
    return toISODate(d);
  }

  function floorWeekMonday(iso) {
    const d = parseISODate(iso) || new Date();
    const day = d.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diff);
    return toISODate(d);
  }

  function floorMonth(iso) {
    const d = parseISODate(iso) || new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  }

  function floorYear(iso) {
    const d = parseISODate(iso) || new Date();
    return `${d.getFullYear()}-01-01`;
  }

  function diffDays(a, b) {
    const da = parseISODate(a);
    const db = parseISODate(b);
    if (!da || !db) return 0;
    const ua = Date.UTC(da.getFullYear(), da.getMonth(), da.getDate());
    const ub = Date.UTC(db.getFullYear(), db.getMonth(), db.getDate());
    return Math.round((ua - ub) / 86400000);
  }

  function formatShortDate(iso, withYear = false) {
    const d = parseISODate(iso);
    if (!d) return '';
    const opts = { weekday: 'short', day: '2-digit', month: 'short' };
    if (withYear) opts.year = 'numeric';
    return d.toLocaleDateString('en-GB', opts).replace(/,/g, '');
  }

  function formatDayMonth(iso) {
    const d = parseISODate(iso);
    if (!d) return iso;
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
  }

  function formatMonthYear(iso) {
    const d = parseISODate(iso);
    if (!d) return iso;
    return d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
  }

  function formatWeekdayDay(iso, withMonth = false) {
    const d = parseISODate(iso);
    if (!d) return iso;
    const wd = d.toLocaleDateString('en-GB', { weekday: 'short' });
    const day = String(d.getDate()).padStart(2, '0');
    if (withMonth) {
      const mo = d.toLocaleDateString('en-GB', { month: 'short' });
      return `${wd}\n${day} ${mo}`;
    }
    return `${wd}\n${day}`;
  }

  function normalizeStartTime(val) {
    if (!val) return '';
    const s = String(val).trim();
    if (!s || s.toUpperCase() === 'NA') return '';
    const m = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (!m) return s;
    const hh = String(Math.min(23, Number(m[1]))).padStart(2, '0');
    const mm = String(Math.min(59, Number(m[2]))).padStart(2, '0');
    const ss = m[3] ? String(Math.min(59, Number(m[3]))).padStart(2, '0') : '00';
    return `${hh}:${mm}:${ss}`;
  }

  function normKey(t) {
    return String(t || '').trim().toLowerCase();
  }

  function colorFor(label, allLabels) {
    const idx = allLabels.indexOf(label);
    return TOPIC_PALETTE[(idx >= 0 ? idx : 0) % TOPIC_PALETTE.length];
  }

  function round1(n) {
    return Math.round((Number(n) || 0) * 10) / 10;
  }

  function toast(msg, type = 'info') {
    const container = document.getElementById('toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  // --- Persistence (JSON in localStorage) ---
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.lore)) state.lore = parsed.lore;
        if (parsed && Array.isArray(parsed.plan)) state.plan = parsed.plan;
        if (parsed && Array.isArray(parsed.projects)) state.projects = parsed.projects;
      }
    } catch (e) {
      console.warn('Could not load saved state:', e);
    }

    const savedBanner = localStorage.getItem(BANNER_KEY);
    if (savedBanner) {
      applyBannerSrc(savedBanner);
    } else {
      tryDefaultBanner();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        lore: state.lore,
        plan: state.plan,
        projects: state.projects
      }));
    } catch (e) {
      toast('Storage limit reached. Consider exporting JSON backup.', 'warning');
    }
  }

  // --- Banner Handling ---
  function applyBannerSrc(dataUrl) {
    const img = document.getElementById('bannerImg');
    const fb = document.getElementById('bannerFallback');
    img.src = dataUrl;
    img.style.display = 'block';
    fb.style.display = 'none';
  }

  function tryDefaultBanner() {
    const img = document.getElementById('bannerImg');
    const fb = document.getElementById('bannerFallback');
    img.onload = () => {
      img.style.display = 'block';
      fb.style.display = 'none';
    };
    img.onerror = () => {
      img.style.display = 'none';
      fb.style.display = 'block';
    };
    img.src = './LM2.png';
  }

  // --- CSV Parser & Serializer (readr::read_csv / write_csv compatible) ---
  function parseCSV(text) {
    const clean = text.replace(/^\uFEFF/, '');
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      const next = clean[i + 1];

      if (inQuotes) {
        if (ch === '"' && next === '"') {
          field += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === ',') {
          row.push(field);
          field = '';
        } else if (ch === '\r' && next === '\n') {
          row.push(field);
          rows.push(row);
          row = [];
          field = '';
          i++;
        } else if (ch === '\n' || ch === '\r') {
          row.push(field);
          rows.push(row);
          row = [];
          field = '';
        } else {
          field += ch;
        }
      }
    }
    if (field.length > 0 || row.length > 0) {
      row.push(field);
      rows.push(row);
    }

    if (rows.length === 0) return { headers: [], records: [] };
    const headers = rows[0].map((h) => h.trim());
    const records = [];
    for (let r = 1; r < rows.length; r++) {
      const vals = rows[r];
      if (vals.length === 1 && vals[0].trim() === '') continue;
      const obj = {};
      headers.forEach((h, idx) => {
        const v = vals[idx] !== undefined ? vals[idx] : '';
        obj[h] = v === 'NA' ? '' : v;
      });
      records.push(obj);
    }
    return { headers, records };
  }

  function escapeCSV(val) {
    if (val === null || val === undefined || val === '') return '';
    const s = String(val);
    if (/[",\r\n]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  function toCSV(headers, records, naAsEmpty = false) {
    const lines = [headers.map(escapeCSV).join(',')];
    for (const rec of records) {
      const line = headers.map((h) => {
        const v = rec[h];
        if (v === null || v === undefined || v === '') return naAsEmpty ? '' : 'NA';
        return escapeCSV(v);
      }).join(',');
      lines.push(line);
    }
    return lines.join('\n') + '\n';
  }

  function downloadFile(filename, content, mime = 'text/csv;charset=utf-8;') {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  // --- Data Logic Matching Shiny App ---
  function getDateRange(windowName, allDates) {
    const today = todayISO();
    const valid = allDates.filter((d) => !!parseISODate(d));
    const maxD = [today, ...valid].sort().slice(-1)[0];
    const minD = [today, ...valid].sort()[0];

    if (windowName === 'This Week') {
      const startD = floorWeekMonday(today);
      const plus6 = addDays(startD, 6);
      const endD = [plus6, ...valid].sort().slice(-1)[0];
      return [startD, endD];
    }
    if (windowName === 'This Month') return [floorMonth(today), maxD];
    if (windowName === 'This Year') return [floorYear(today), maxD];
    return [minD, maxD];
  }

  function buildGridDates(startD, endD, granularity) {
    const out = [];
    if (granularity === 'Day') {
      let cur = startD;
      while (cur <= endD && out.length < 400) {
        out.push(cur);
        cur = addDays(cur, 1);
      }
    } else if (granularity === 'Week') {
      let cur = floorWeekMonday(startD);
      const endW = floorWeekMonday(endD);
      while (cur <= endW && out.length < 200) {
        out.push(cur);
        cur = addDays(cur, 7);
      }
    } else {
      const d = parseISODate(floorMonth(startD));
      const endM = floorMonth(endD);
      while (toISODate(d) <= endM && out.length < 120) {
        out.push(toISODate(d));
        d.setMonth(d.getMonth() + 1);
      }
    }
    return out;
  }

  function getPreppedData() {
    const win = document.getElementById('filterWindow').value;
    const gran = document.getElementById('filterGranularity').value;
    const academicOnly = document.getElementById('filterAcademicOnly').checked;

    const allDates = state.lore.map((r) => r.date).filter(Boolean);
    const [startD, endD] = getDateRange(win, allDates);

    return state.lore
      .filter((r) => r.date && r.date >= startD && r.date <= endD)
      .filter((r) => !academicOnly || (r.category || 'Academic') === 'Academic')
      .map((r) => {
        const dur = Number(r.duration) || 0;
        const wt = r.weightage !== undefined && r.weightage !== '' ? Number(r.weightage) : 1;
        const foc = Number(r.focus) || 0;
        const rawHours = dur / 60;
        const weightHours = rawHours * wt * (foc / 5);
        const period = gran === 'Day' ? r.date : gran === 'Week' ? floorWeekMonday(r.date) : floorMonth(r.date);
        return {
          ...r,
          topic: String(r.topic || '').trim(),
          location: String(r.location || '').trim(),
          rawHours,
          weightHours,
          period
        };
      });
  }

  function getActiveWeekStart() {
    const val = document.getElementById('planWeekInput').value || todayISO();
    return floorWeekMonday(val);
  }

  function getActiveWeekTag(ws) {
    const diffW = diffDays(ws, floorWeekMonday(todayISO())) / 7;
    if (diffW === 0) return 'Current week';
    if (diffW === 1) return 'Next week';
    if (diffW > 1) return 'Upcoming';
    return 'Past week';
  }

  function getActiveWeekLabel(ws) {
    return `${formatShortDate(ws)} - ${formatShortDate(addDays(ws, 6), true)} (${getActiveWeekTag(ws)})`;
  }

  function getWeekData(targetWeek, academicOnly) {
    const weekEnd = addDays(targetWeek, 6);
    const wkPlan = state.plan.filter((p) => p.week_start === targetWeek);
    let wkActual = state.lore.filter((l) => l.date >= targetWeek && l.date <= weekEnd);

    const plannedKeys = new Set(wkPlan.map((p) => normKey(p.topic)).filter(Boolean));
    if (academicOnly) {
      wkActual = wkActual.filter((l) => (l.category || '') === 'Academic' || plannedKeys.has(normKey(l.topic)));
    }

    const available = wkPlan.length > 0 && wkPlan[0].available_hours !== '' ? (Number(wkPlan[0].available_hours) || 0) : 0;

    const planMap = new Map();
    wkPlan.forEach((p) => {
      const k = normKey(p.topic);
      if (!k) return;
      if (!planMap.has(k)) planMap.set(k, { topic: String(p.topic).trim(), target_hours: 0 });
      planMap.get(k).target_hours += Number(p.target_hours) || 0;
    });

    const actualMap = new Map();
    wkActual.forEach((l) => {
      const k = normKey(l.topic);
      if (!k) return;
      if (!actualMap.has(k)) actualMap.set(k, { topic: String(l.topic).trim(), actual_hours: 0 });
      actualMap.get(k).actual_hours += (Number(l.duration) || 0) / 60;
    });

    const allKeys = new Set([...planMap.keys(), ...actualMap.keys()]);
    const data = [];
    for (const k of allKeys) {
      const pm = planMap.get(k);
      const am = actualMap.get(k);
      const target = pm ? pm.target_hours : 0;
      const actual = am ? am.actual_hours : 0;
      const remaining = target - actual;
      const pct_done = target > 0 ? actual / target : 999;
      let status = 'Not started';
      if (target === 0) status = 'Unplanned';
      else if (actual >= target) status = 'Done';
      else if (actual > 0) status = 'In progress';

      let bar_label = '';
      if (target === 0) bar_label = `${round1(actual)}h (unplanned)`;
      else if (actual >= target) bar_label = `${round1(actual)} / ${round1(target)}h (+${round1(actual - target)}h)`;
      else bar_label = `${round1(actual)} / ${round1(target)}h (${round1(remaining)}h left)`;

      data.push({
        topic_key: k,
        topic: pm ? pm.topic : am.topic,
        target_hours: target,
        actual_hours: actual,
        remaining,
        pct_done,
        status,
        bar_label,
        label_pos: Math.max(target, actual)
      });
    }

    return {
      available,
      allocated: data.reduce((s, r) => s + r.target_hours, 0),
      logged: data.reduce((s, r) => s + r.actual_hours, 0),
      data
    };
  }

  // --- Topic & Location Pickers (Select previous OR type new) ---
  function getPickerValue(selectId, inputId) {
    const sel = document.getElementById(selectId);
    const inp = document.getElementById(inputId);
    if (sel.value === '__new__') return String(inp.value || '').trim();
    return String(sel.value || '').trim();
  }

  function populatePicker(selectId, inputId, items, emptyLabel, newLabel) {
    const sel = document.getElementById(selectId);
    const inp = document.getElementById(inputId);
    const prevSel = sel.value;

    // Deduplicate case-insensitively while preserving order
    const seen = new Set();
    const clean = [];
    items.forEach((raw) => {
      const s = String(raw || '').trim();
      if (!s) return;
      const k = normKey(s);
      if (seen.has(k)) return;
      seen.add(k);
      clean.push(s);
    });

    sel.innerHTML = '';
    const optEmpty = document.createElement('option');
    optEmpty.value = '';
    optEmpty.textContent = emptyLabel;
    sel.appendChild(optEmpty);

    clean.forEach((val) => {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = val;
      sel.appendChild(opt);
    });

    const optNew = document.createElement('option');
    optNew.value = '__new__';
    optNew.textContent = newLabel;
    sel.appendChild(optNew);

    if (prevSel === '__new__') {
      sel.value = '__new__';
      inp.style.display = 'block';
    } else if (prevSel && clean.includes(prevSel)) {
      sel.value = prevSel;
      inp.style.display = 'none';
    } else {
      sel.value = '';
      inp.style.display = 'none';
    }
  }

  function refreshPickers() {
    const ws = getActiveWeekStart();
    const topics = [
      ...state.projects.filter((p) => p.status === 'active').map((p) => p.name),
      ...state.plan.filter((p) => p.week_start === ws).map((p) => p.topic),
      ...state.lore.map((l) => l.topic)
    ];
    populatePicker('topicPicker', 'inputTopic', topics, 'Pick a previous topic…', '+ New topic…');

    // Sort locations by frequency descending, matching Shiny app
    const locCounts = new Map();
    state.lore.forEach((l) => {
      const loc = String(l.location || '').trim();
      if (!loc) return;
      locCounts.set(loc, (locCounts.get(loc) || 0) + 1);
    });
    const sortedLocs = [...locCounts.entries()].sort((a, b) => b[1] - a[1]).map(([loc]) => loc);
    populatePicker('locationPicker', 'inputLocation', sortedLocs, 'Pick a previous location…', '+ New location…');
  }

  function bindPicker(selectId, inputId) {
    const sel = document.getElementById(selectId);
    const inp = document.getElementById(inputId);
    sel.addEventListener('change', () => {
      if (sel.value === '__new__') {
        inp.style.display = 'block';
        inp.focus();
      } else {
        inp.style.display = 'none';
        inp.value = '';
      }
    });
  }

  // --- Canvas Helpers ---
  function setupCanvas(canvas) {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(280, Math.floor(rect.width || 600));
    const h = Math.max(200, Math.floor(rect.height || 320));
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
  }

  function drawEmptyMessage(canvas, msg) {
    const { ctx, w, h } = setupCanvas(canvas);
    ctx.fillStyle = '#6c757d';
    ctx.font = '14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lines = String(msg).split('\n');
    lines.forEach((ln, idx) => {
      ctx.fillText(ln, w / 2, h / 2 + (idx - (lines.length - 1) / 2) * 20);
    });
  }

  function niceMax(val) {
    if (val <= 0) return 1;
    const raw = val * 1.15;
    if (raw <= 1) return Math.ceil(raw * 4) / 4;
    if (raw <= 5) return Math.ceil(raw);
    if (raw <= 20) return Math.ceil(raw / 2) * 2;
    return Math.ceil(raw / 5) * 5;
  }

  function renderLegend(containerId, items) {
    const el = document.getElementById(containerId);
    el.innerHTML = '';
    items.forEach(({ label, color }) => {
      const span = document.createElement('span');
      span.className = 'legend-item';
      const sw = document.createElement('span');
      sw.className = 'legend-swatch';
      sw.style.background = color;
      span.appendChild(sw);
      span.appendChild(document.createTextNode(label));
      el.appendChild(span);
    });
  }

  function median(arr) {
    if (!arr.length) return 0;
    const s = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  }

  // --- Tab 1: Interactive Stacked Bar Chart (Total vs Weighted toggle) ---
  let barHitBoxes = [];

  function drawBarPlot(df) {
    const canvas = document.getElementById('barCanvas');
    const win = document.getElementById('filterWindow').value;
    const gran = document.getElementById('filterGranularity').value;
    const useWeighted = document.getElementById('useWeightedBarsToggle').checked;

    if (df.length === 0) {
      drawEmptyMessage(canvas, `No sessions logged for ${win}`);
      renderLegend('barLegend', []);
      barHitBoxes = [];
      return;
    }

    const allDates = state.lore.map((r) => r.date).filter(Boolean);
    const [startD, endD] = getDateRange(win, allDates);
    const grid = buildGridDates(startD, endD, gran);
    const topics = [...new Set(df.map((r) => r.topic).filter(Boolean))].sort();

    const byPeriod = grid.map((pd) => {
      const rows = df.filter((r) => r.period === pd);
      const topicMap = {};
      let total = 0;
      rows.forEach((r) => {
        if (!r.topic) return;
        const val = useWeighted ? r.weightHours : r.rawHours;
        topicMap[r.topic] = (topicMap[r.topic] || 0) + val;
        total += val;
      });
      return { period: pd, topicMap, total };
    });

    const maxVal = Math.max(...byPeriod.map((p) => p.total), 0.5);
    const yMax = niceMax(maxVal);

    const { ctx, w, h } = setupCanvas(canvas);
    const pad = { top: 44, right: 20, bottom: 52, left: 50 };
    const cw = w - pad.left - pad.right;
    const ch = h - pad.top - pad.bottom;

    const prefix = useWeighted ? 'Weighted hours studied:' : 'Hours studied:';
    ctx.fillStyle = '#212529';
    ctx.font = 'bold 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${prefix} ${win} (by ${gran})`, pad.left, 18);

    if (gran === 'Day' && grid.length <= 62) {
      ctx.fillStyle = '#6c757d';
      ctx.font = '11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText('Shaded bands = Sat–Sun', pad.left, 34);
    }

    ctx.strokeStyle = '#e9ecef';
    ctx.lineWidth = 1;
    ctx.font = '11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = '#6c757d';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let i = 0; i <= 5; i++) {
      const val = (yMax / 5) * i;
      const y = pad.top + ch - (val / yMax) * ch;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(w - pad.right, y);
      ctx.stroke();
      ctx.fillText(val.toFixed(val >= 10 ? 0 : 1), pad.left - 8, y);
    }

    const slotW = cw / Math.max(grid.length, 1);
    const barW = Math.min(48, Math.max(4, slotW * 0.72));

    if (gran === 'Day' && grid.length <= 62) {
      byPeriod.forEach((b, i) => {
        const d = parseISODate(b.period);
        if (d && (d.getDay() === 0 || d.getDay() === 6)) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.05)';
          ctx.fillRect(pad.left + i * slotW, pad.top, slotW, ch);
        }
      });
    }

    barHitBoxes = [];
    byPeriod.forEach((b, i) => {
      const x = pad.left + i * slotW + (slotW - barW) / 2;
      let curY = pad.top + ch;
      topics.forEach((tp) => {
        const v = b.topicMap[tp] || 0;
        if (v > 0) {
          const bh = (v / yMax) * ch;
          ctx.fillStyle = colorFor(tp, topics);
          ctx.fillRect(x, curY - bh, barW, bh);
          curY -= bh;
        }
      });

      barHitBoxes.push({ x0: pad.left + i * slotW, x1: pad.left + (i + 1) * slotW, data: b, useWeighted });
    });

    ctx.fillStyle = '#495057';
    ctx.font = '10.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const step = grid.length <= 10 ? 1 : Math.ceil(grid.length / 10);
    byPeriod.forEach((b, i) => {
      if (i % step !== 0 && i !== byPeriod.length - 1) return;
      const cx = pad.left + i * slotW + slotW / 2;
      let lbl = '';
      if (gran === 'Day') lbl = formatWeekdayDay(b.period, win === 'This Week');
      else if (gran === 'Week') lbl = formatDayMonth(b.period);
      else lbl = formatMonthYear(b.period);

      lbl.split('\n').forEach((ln, li) => {
        ctx.fillText(ln, cx, pad.top + ch + 8 + li * 12);
      });
    });

    ctx.strokeStyle = '#adb5bd';
    ctx.beginPath();
    ctx.moveTo(pad.left, pad.top + ch);
    ctx.lineTo(w - pad.right, pad.top + ch);
    ctx.stroke();

    renderLegend('barLegend', topics.map((t) => ({ label: t, color: colorFor(t, topics) })));
  }

  function setupBarHover() {
    const canvas = document.getElementById('barCanvas');
    const tip = document.getElementById('barTooltip');
    canvas.addEventListener('mousemove', (e) => {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const hit = barHitBoxes.find((b) => mx >= b.x0 && mx <= b.x1);
      if (!hit) {
        tip.style.display = 'none';
        return;
      }
      const d = hit.data;
      const parts = [`<strong>${formatShortDate(d.period, true)}</strong>`];
      parts.push(hit.useWeighted ? `${d.total.toFixed(2)}h weighted` : `${d.total.toFixed(2)}h total`);
      Object.entries(d.topicMap).forEach(([tp, val]) => {
        parts.push(`${tp}: ${val.toFixed(2)}h`);
      });
      tip.innerHTML = parts.join('<br>');
      tip.style.display = 'block';
      tip.style.left = `${Math.min(mx + 12, rect.width - 190)}px`;
      tip.style.top = `${Math.max(my - 10, 8)}px`;
    });
    canvas.addEventListener('mouseleave', () => {
      tip.style.display = 'none';
    });
  }

  // --- Tab 2: Line Graph ---
  function drawLinePlot(df) {
    const canvas = document.getElementById('lineCanvas');
    const win = document.getElementById('filterWindow').value;
    const gran = document.getElementById('filterGranularity').value;
    const allDates = state.lore.map((r) => r.date).filter(Boolean);
    const [startD, endD] = getDateRange(win, allDates);
    const grid = buildGridDates(startD, endD, gran);

    const series = grid.map((pd) => {
      const rows = df.filter((r) => r.period === pd);
      return {
        period: pd,
        raw: rows.reduce((s, r) => s + r.rawHours, 0),
        weighted: rows.reduce((s, r) => s + r.weightHours, 0)
      };
    });

    const maxVal = Math.max(...series.map((s) => Math.max(s.raw, s.weighted)), 0.5);
    const yMax = niceMax(maxVal);

    const { ctx, w, h } = setupCanvas(canvas);
    const pad = { top: 38, right: 20, bottom: 48, left: 50 };
    const cw = w - pad.left - pad.right;
    const ch = h - pad.top - pad.bottom;

    ctx.fillStyle = '#212529';
    ctx.font = 'bold 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`Raw vs effective hours: ${win} (by ${gran})`, pad.left, 18);

    ctx.strokeStyle = '#e9ecef';
    ctx.fillStyle = '#6c757d';
    ctx.font = '11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let i = 0; i <= 5; i++) {
      const val = (yMax / 5) * i;
      const y = pad.top + ch - (val / yMax) * ch;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(w - pad.right, y);
      ctx.stroke();
      ctx.fillText(val.toFixed(1), pad.left - 8, y);
    }

    const xAt = (i) => grid.length <= 1 ? pad.left + cw / 2 : pad.left + (i / (grid.length - 1)) * cw;
    const yAt = (v) => pad.top + ch - (v / yMax) * ch;

    const drawSeries = (key, color) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      series.forEach((s, i) => {
        if (i === 0) ctx.moveTo(xAt(i), yAt(s[key]));
        else ctx.lineTo(xAt(i), yAt(s[key]));
      });
      ctx.stroke();
      ctx.fillStyle = color;
      series.forEach((s, i) => {
        ctx.beginPath();
        ctx.arc(xAt(i), yAt(s[key]), 4, 0, Math.PI * 2);
        ctx.fill();
      });
    };

    drawSeries('raw', '#6c757d');
    drawSeries('weighted', MONASH_BLUE);

    ctx.fillStyle = '#495057';
    ctx.font = '10.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const step = grid.length <= 10 ? 1 : Math.ceil(grid.length / 10);
    series.forEach((s, i) => {
      if (i % step !== 0 && i !== series.length - 1) return;
      ctx.fillText(formatDayMonth(s.period), xAt(i), pad.top + ch + 8);
    });

    renderLegend('lineLegend', [
      { label: 'Raw', color: '#6c757d' },
      { label: 'Weighted', color: MONASH_BLUE }
    ]);
  }

  // --- Shared Bar Totals Helper (Topic or Location) ---
  function drawGroupTimePlot(df, canvasId, field, title, emptyMsg, useWeighted) {
    const canvas = document.getElementById(canvasId);
    const map = new Map();
    df.forEach((r) => {
      const key = String(r[field] || '').trim();
      if (!key) return;
      map.set(key, (map.get(key) || 0) + (useWeighted ? r.weightHours : r.rawHours));
    });
    if (map.size === 0) {
      drawEmptyMessage(canvas, emptyMsg);
      return;
    }

    const rows = [...map.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
    const labels = rows.map((r) => r.label);
    const yMax = niceMax(Math.max(...rows.map((r) => r.value), 0.5));

    const { ctx, w, h } = setupCanvas(canvas);
    const pad = { top: 38, right: 20, bottom: 50, left: 50 };
    const cw = w - pad.left - pad.right;
    const ch = h - pad.top - pad.bottom;

    ctx.fillStyle = '#212529';
    ctx.font = 'bold 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(title, pad.left, 18);

    const slotW = cw / Math.max(rows.length, 1);
    const barW = Math.min(54, Math.max(12, slotW * 0.65));

    rows.forEach((r, i) => {
      const x = pad.left + i * slotW + (slotW - barW) / 2;
      const bh = (r.value / yMax) * ch;
      const y = pad.top + ch - bh;
      ctx.fillStyle = colorFor(r.label, labels);
      ctx.fillRect(x, y, barW, bh);

      ctx.fillStyle = '#212529';
      ctx.font = 'bold 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${round1(r.value)}h`, x + barW / 2, y - 6);

      ctx.fillStyle = '#495057';
      ctx.font = '11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      const lbl = r.label.length > 14 ? r.label.slice(0, 12) + '…' : r.label;
      ctx.fillText(lbl, x + barW / 2, pad.top + ch + 14);
    });

    ctx.strokeStyle = '#adb5bd';
    ctx.beginPath();
    ctx.moveTo(pad.left, pad.top + ch);
    ctx.lineTo(w - pad.right, pad.top + ch);
    ctx.stroke();
  }

  // --- Shared Focus Beeswarm Helper (Topic or Location) ---
  function drawGroupFocusPlot(df, canvasId, field, title, emptyMsg) {
    const canvas = document.getElementById(canvasId);
    const valid = df.filter((r) => String(r[field] || '').trim() && r.focus !== '' && !Number.isNaN(Number(r.focus)));
    if (valid.length === 0) {
      drawEmptyMessage(canvas, emptyMsg);
      return;
    }

    const byGroup = new Map();
    valid.forEach((r) => {
      const key = String(r[field] || '').trim();
      if (!byGroup.has(key)) byGroup.set(key, []);
      byGroup.get(key).push({ focus: Number(r.focus), rawHours: r.rawHours });
    });
    const ordered = [...byGroup.entries()]
      .map(([label, pts]) => ({ label, pts, med: median(pts.map((p) => p.focus)) }))
      .sort((a, b) => a.med - b.med);
    const labels = ordered.map((o) => o.label);

    const { ctx, w, h } = setupCanvas(canvas);
    const pad = { top: 46, right: 20, bottom: 50, left: 48 };
    const cw = w - pad.left - pad.right;
    const ch = h - pad.top - pad.bottom;

    ctx.fillStyle = '#212529';
    ctx.font = 'bold 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(title, pad.left, 18);
    ctx.fillStyle = '#6c757d';
    ctx.font = '11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText('Ordered by median focus; bar = median', pad.left, 34);

    ctx.strokeStyle = '#e9ecef';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let f = 0; f <= 5; f++) {
      const y = pad.top + ch - (f / 5.25) * ch;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(w - pad.right, y);
      ctx.stroke();
      ctx.fillStyle = '#6c757d';
      ctx.fillText(String(f), pad.left - 8, y);
    }

    const slotW = cw / Math.max(ordered.length, 1);
    ordered.forEach((o, i) => {
      const cx = pad.left + i * slotW + slotW / 2;
      const col = colorFor(o.label, labels);

      o.pts.forEach((p, j) => {
        const jitter = (((j * 37) % 11) - 5) * Math.min(4.5, slotW * 0.045);
        const y = pad.top + ch - (p.focus / 5.25) * ch;
        const rad = Math.min(10, Math.max(4, 3.5 + p.rawHours * 2.2));
        ctx.fillStyle = col;
        ctx.globalAlpha = 0.78;
        ctx.beginPath();
        ctx.arc(cx + jitter, y, rad, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;

      const my = pad.top + ch - (o.med / 5.25) * ch;
      ctx.strokeStyle = '#212529';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(cx - Math.min(20, slotW * 0.25), my);
      ctx.lineTo(cx + Math.min(20, slotW * 0.25), my);
      ctx.stroke();

      ctx.fillStyle = '#495057';
      ctx.font = '11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const lbl = o.label.length > 14 ? o.label.slice(0, 12) + '…' : o.label;
      ctx.fillText(lbl, cx, pad.top + ch + 10);
    });
  }

  // --- Tab 3C: Efficiency Quadrant ---
  function drawQuadrantPlot(df) {
    const canvas = document.getElementById('quadrantCanvas');
    const win = document.getElementById('filterWindow').value;

    const map = new Map();
    df.forEach((r) => {
      if (!r.topic) return;
      if (!map.has(r.topic)) map.set(r.topic, { raw: 0, weighted: 0 });
      map.get(r.topic).raw += r.rawHours;
      map.get(r.topic).weighted += r.weightHours;
    });
    const rows = [...map.entries()]
      .map(([topic, v]) => ({ topic, raw: v.raw, eff: v.raw > 0 ? v.weighted / v.raw : 0 }))
      .filter((r) => r.raw > 0);

    if (rows.length === 0) {
      drawEmptyMessage(canvas, `No sessions logged for ${win}`);
      return;
    }

    const medX = median(rows.map((r) => r.raw));
    const medY = median(rows.map((r) => r.eff));
    const maxX = Math.max(...rows.map((r) => r.raw)) * 1.18;
    const maxY = Math.max(...rows.map((r) => r.eff), 0.5) * 1.22;
    const topics = rows.map((r) => r.topic);

    const { ctx, w, h } = setupCanvas(canvas);
    const pad = { top: 46, right: 24, bottom: 46, left: 54 };
    const cw = w - pad.left - pad.right;
    const ch = h - pad.top - pad.bottom;

    ctx.fillStyle = '#212529';
    ctx.font = 'bold 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`Efficiency Quadrant: ${win}`, pad.left, 18);
    ctx.fillStyle = '#6c757d';
    ctx.font = '11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText('Dashed lines = topic medians', pad.left, 34);

    const xAt = (v) => pad.left + (v / maxX) * cw;
    const yAt = (v) => pad.top + ch - (v / maxY) * ch;

    ctx.strokeStyle = '#adb5bd';
    ctx.strokeRect(pad.left, pad.top, cw, ch);

    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = '#6c757d';
    ctx.beginPath();
    ctx.moveTo(xAt(medX), pad.top);
    ctx.lineTo(xAt(medX), pad.top + ch);
    ctx.moveTo(pad.left, yAt(medY));
    ctx.lineTo(w - pad.right, yAt(medY));
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#6c757d';
    ctx.font = '10.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('High hours · High eff.', w - pad.right - 6, pad.top + 14);
    ctx.fillText('High hours · Low eff.', w - pad.right - 6, pad.top + ch - 8);
    ctx.textAlign = 'left';
    ctx.fillText('Low hours · High eff.', pad.left + 6, pad.top + 14);
    ctx.fillText('Low hours · Low eff.', pad.left + 6, pad.top + ch - 8);

    rows.forEach((r) => {
      const px = xAt(r.raw);
      const py = yAt(r.eff);
      ctx.fillStyle = colorFor(r.topic, topics);
      ctx.beginPath();
      ctx.arc(px, py, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#212529';
      ctx.font = '11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(r.topic, px, py - 11);
    });
  }

  // --- Tab 4: Weekly Plan ---
  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderWeeklyPlan() {
    const ws = getActiveWeekStart();
    const label = getActiveWeekLabel(ws);
    document.getElementById('planWeekLabel').textContent = label;

    const academicOnly = document.getElementById('filterAcademicOnly').checked;
    const wk = getWeekData(ws, academicOnly);

    const unalloc = wk.available - wk.allocated;
    const unallocColor = unalloc < 0 ? '#dc3545' : '#198754';
    document.getElementById('weeklyPlanKpis').innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">Available</div>
        <div class="kpi-value">${round1(wk.available)}h</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Allocated</div>
        <div class="kpi-value">${round1(wk.allocated)}h</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${unalloc < 0 ? 'Overbooked' : 'Unallocated'}</div>
        <div class="kpi-value" style="color:${unallocColor};">${round1(Math.abs(unalloc))}h</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Logged</div>
        <div class="kpi-value">${round1(wk.logged)}h</div>
      </div>
    `;

    const canvas = document.getElementById('weeklyPlanCanvas');
    if (wk.data.length === 0) {
      drawEmptyMessage(canvas, `No weekly plan or logged sessions for ${label}.\nClick 'Edit Weekly Plan' to allocate your hours.`);
      renderLegend('weeklyPlanLegend', []);
    } else {
      const sorted = [...wk.data].sort((a, b) => a.pct_done - b.pct_done || b.target_hours - a.target_hours);
      const maxX = Math.max(...sorted.map((r) => r.label_pos), 1) * 1.38;
      const { ctx, w, h } = setupCanvas(canvas);
      const pad = { top: 38, right: 24, bottom: 32, left: 130 };
      const cw = w - pad.left - pad.right;
      const ch = h - pad.top - pad.bottom;

      ctx.fillStyle = '#212529';
      ctx.font = 'bold 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`Planned vs. Actual: ${label}`, 12, 18);

      const statusColors = {
        'Not started': '#dc3545',
        'In progress': MONASH_BLUE,
        'Done': '#198754',
        'Unplanned': '#6c757d'
      };

      const rowH = ch / Math.max(sorted.length, 1);
      const targetBarH = Math.min(28, rowH * 0.62);
      const actualBarH = Math.min(18, rowH * 0.42);

      sorted.forEach((r, i) => {
        const cy = pad.top + i * rowH + rowH / 2;
        ctx.fillStyle = '#212529';
        ctx.font = '12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        const tLabel = r.topic.length > 18 ? r.topic.slice(0, 16) + '…' : r.topic;
        ctx.fillText(tLabel, pad.left - 10, cy);

        if (r.target_hours > 0) {
          const tw = (r.target_hours / maxX) * cw;
          ctx.fillStyle = '#e9ecef';
          ctx.strokeStyle = '#adb5bd';
          ctx.fillRect(pad.left, cy - targetBarH / 2, tw, targetBarH);
          ctx.strokeRect(pad.left, cy - targetBarH / 2, tw, targetBarH);
        }

        const aw = (r.actual_hours / maxX) * cw;
        ctx.fillStyle = statusColors[r.status] || MONASH_BLUE;
        ctx.fillRect(pad.left, cy - actualBarH / 2, aw, actualBarH);

        const lx = pad.left + (r.label_pos / maxX) * cw + 6;
        ctx.fillStyle = '#212529';
        ctx.font = '11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(r.bar_label, lx, cy);
      });

      renderLegend('weeklyPlanLegend', [
        { label: 'Not started', color: '#dc3545' },
        { label: 'In progress', color: MONASH_BLUE },
        { label: 'Done', color: '#198754' },
        { label: 'Unplanned', color: '#6c757d' }
      ]);
    }

    const wrap = document.getElementById('weeklyPlanTableWrap');
    if (wk.data.length === 0) {
      wrap.innerHTML = `<table class="data-table"><thead><tr><th>Note</th></tr></thead><tbody><tr><td>No planned or logged topics for this week yet.</td></tr></tbody></table>`;
    } else {
      const sorted = [...wk.data].sort((a, b) => a.pct_done - b.pct_done || b.target_hours - a.target_hours);
      const rowsHtml = sorted.map((r) => `
        <tr>
          <td>${escapeHtml(r.topic)}</td>
          <td>${round1(r.target_hours)}</td>
          <td>${round1(r.actual_hours)}</td>
          <td>${round1(Math.max(r.remaining, 0))}</td>
          <td>${escapeHtml(r.status)}</td>
        </tr>
      `).join('');
      wrap.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Topic</th>
              <th>Planned (h)</th>
              <th>Actual (h)</th>
              <th>Remaining (h)</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      `;
    }

    renderProjectsProgressBars();
  }

  function getLoggedHoursByTopicKey() {
    const map = new Map();
    state.lore.forEach((l) => {
      const k = normKey(l.topic);
      if (!k) return;
      map.set(k, (map.get(k) || 0) + (Number(l.duration) || 0) / 60);
    });
    return map;
  }

  function renderProjectsProgressBars() {
    const el = document.getElementById('projectsProgressBars');
    const active = state.projects.filter((p) => p.status === 'active');
    if (active.length === 0) {
      el.innerHTML = `<p style="color:var(--muted); margin:0; font-size:0.9rem;">No active projects yet. Click 'Projects' to add one.</p>`;
      return;
    }
    const loggedMap = getLoggedHoursByTopicKey();
    el.innerHTML = active.map((p) => {
      const logged = loggedMap.get(normKey(p.name)) || 0;
      const target = Math.max(Number(p.target_total_hours) || 0, 0);
      const pct = target > 0 ? (logged / target) * 100 : 0;
      const barPct = Math.min(Math.max(pct, 0), 100);
      const isDone = target > 0 && logged >= target;
      const labelTxt = target > 0
        ? `${logged.toFixed(1)} / ${target.toFixed(1)}h (${Math.round(pct)}%)`
        : `${logged.toFixed(1)}h logged (no target)`;
      return `
        <div class="proj-bar-row">
          <div class="proj-bar-head">
            <strong>${escapeHtml(p.name)}</strong>
            <span style="color:#495057; font-variant-numeric:tabular-nums;">${labelTxt}</span>
          </div>
          <div class="proj-bar-track">
            <div class="proj-bar-fill ${isDone ? 'done' : ''}" style="width:${barPct.toFixed(1)}%;"></div>
          </div>
        </div>
      `;
    }).join('');
  }

  // --- Full Re-render ---
  function renderAll() {
    refreshPickers();
    const df = getPreppedData();
    const win = document.getElementById('filterWindow').value;

    if (state.activeTab === 'bar') drawBarPlot(df);
    if (state.activeTab === 'line') drawLinePlot(df);
    if (state.activeTab === 'diagnostics') {
      const showWt = document.getElementById('showWeightedTotalsToggle').checked;
      document.getElementById('weightedTimeWrap').style.display = showWt ? 'block' : 'none';
      document.getElementById('locationWeightedWrap').style.display = showWt ? 'block' : 'none';

      drawGroupTimePlot(df, 'totalTimeCanvas', 'topic', `Total Study Time: ${win}`, `No sessions logged for ${win}`, false);
      if (showWt) {
        drawGroupTimePlot(df, 'weightedTimeCanvas', 'topic', `Total Weighted Study Time: ${win}`, `No sessions logged for ${win}`, true);
      }
      drawGroupFocusPlot(df, 'beeswarmCanvas', 'topic', `Focus Distribution by Topic: ${win}`, `No focus sessions logged for ${win}`);
      drawQuadrantPlot(df);

      drawGroupTimePlot(df, 'locationTimeCanvas', 'location', `Total Study Time by Location: ${win}`, `No locations logged for ${win}`, false);
      if (showWt) {
        drawGroupTimePlot(df, 'locationWeightedCanvas', 'location', `Total Weighted Time by Location: ${win}`, `No locations logged for ${win}`, true);
      }
      drawGroupFocusPlot(df, 'locationFocusCanvas', 'location', `Focus Distribution by Location: ${win}`, `No focus by location logged for ${win}`);
    }
    if (state.activeTab === 'plan') renderWeeklyPlan();
  }

  // --- Stopwatch ---
  function updateStopwatchDisplay() {
    const secsTotal = state.swRunning
      ? state.swElapsedSec + (Date.now() - state.swStartMs) / 1000
      : state.swElapsedSec;
    const total = Math.floor(secsTotal);
    const hrs = Math.floor(total / 3600);
    const mins = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    document.getElementById('stopwatchDisplay').textContent =
      `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  // --- Projects Modal ---
  function renderProjectsModalLists() {
    const active = state.projects.filter((p) => p.status === 'active');
    const archived = state.projects.filter((p) => p.status === 'archived');
    const loggedMap = getLoggedHoursByTopicKey();

    document.getElementById('archivedProjectsSummary').textContent = `Archived Projects (${archived.length})`;

    const activeEl = document.getElementById('activeProjectsList');
    if (active.length === 0) {
      activeEl.innerHTML = `<p style="color:var(--muted); font-size:0.9rem;">No active projects yet. Add one above (like Accent Practice).</p>`;
    } else {
      activeEl.innerHTML = active.map((p) => {
        const logged = loggedMap.get(normKey(p.name)) || 0;
        return `
          <div class="proj-item-row">
            <div style="flex:2; min-width:160px;">
              <strong>${escapeHtml(p.name)}</strong>
              <span style="color:var(--muted); font-size:0.84rem;"> (${escapeHtml(p.category)})</span>
            </div>
            <input class="form-control proj-target-input" data-pid="${escapeHtml(p.project_id)}" type="number" min="0" step="1" value="${p.target_total_hours}" style="width:110px;" />
            <div style="flex:1; min-width:100px; font-size:0.86rem; color:#495057;">${round1(logged)}h logged</div>
            <button class="btn btn-outline-secondary btn-sm proj-archive-btn" data-pid="${escapeHtml(p.project_id)}" type="button">Archive</button>
          </div>
        `;
      }).join('');
    }

    const archEl = document.getElementById('archivedProjectsList');
    if (archived.length === 0) {
      archEl.innerHTML = `<p style="color:var(--muted); font-size:0.9rem;">No archived projects.</p>`;
    } else {
      archEl.innerHTML = archived.map((p) => {
        const note = p.archived_week ? ` · archived ${formatDayMonth(p.archived_week)} ${p.archived_week.slice(0, 4)}` : '';
        return `
          <div class="proj-item-row" style="justify-content:space-between;">
            <div>
              <strong>${escapeHtml(p.name)}</strong>
              <span style="color:var(--muted); font-size:0.84rem;"> · ${p.target_total_hours}h total${note}</span>
            </div>
            <button class="btn btn-outline-success btn-sm proj-restore-btn" data-pid="${escapeHtml(p.project_id)}" type="button">Restore</button>
          </div>
        `;
      }).join('');
    }

    activeEl.querySelectorAll('.proj-archive-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncProjectTargetsFromModal();
        const pid = btn.dataset.pid;
        const ws = getActiveWeekStart();
        state.projects.forEach((p) => {
          if (p.project_id === pid) {
            p.status = 'archived';
            p.archived_week = ws;
          }
        });
        saveState();
        renderProjectsModalLists();
        renderAll();
        toast('Project moved to Archive.', 'success');
      });
    });

    archEl.querySelectorAll('.proj-restore-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncProjectTargetsFromModal();
        const pid = btn.dataset.pid;
        state.projects.forEach((p) => {
          if (p.project_id === pid) {
            p.status = 'active';
            p.archived_week = '';
          }
        });
        saveState();
        renderProjectsModalLists();
        renderAll();
        toast('Project restored to Active.', 'success');
      });
    });
  }

  function syncProjectTargetsFromModal() {
    document.querySelectorAll('.proj-target-input').forEach((inp) => {
      const pid = inp.dataset.pid;
      const val = Math.max(Number(inp.value) || 0, 0);
      const p = state.projects.find((x) => x.project_id === pid);
      if (p) p.target_total_hours = val;
    });
  }

  // --- Weekly Plan Modal ---
  function updateModalBudgetSummary() {
    const alloc = state.draftTopics.reduce((s, r) => s + Math.max(Number(r.target_hours) || 0, 0), 0);
    const avail = Math.max(Number(document.getElementById('planAvailableInput').value) || 0, 0);
    const unalloc = avail - alloc;
    const color = unalloc < 0 ? '#dc3545' : '#198754';
    const txt = unalloc < 0 ? `Overbooked by ${round1(Math.abs(unalloc))}h` : `Unallocated: ${round1(unalloc)}h`;
    document.getElementById('modalBudgetSummary').innerHTML = `
      <span><strong>Allocated: </strong>${round1(alloc)}h</span>
      <span style="color:${color}; font-weight:600;">${txt}</span>
    `;
  }

  function renderPlanModalRows() {
    const container = document.getElementById('planRowsContainer');
    if (state.draftTopics.length === 0) {
      container.innerHTML = `<p style="color:var(--muted); margin-bottom:8px;">No topics yet — click '+ Add Topic' below.</p>`;
      updateModalBudgetSummary();
      return;
    }

    container.innerHTML = state.draftTopics.map((r, i) => `
      <div class="modal-row">
        <div class="form-group" style="flex:2; min-width:170px;">
          ${i === 0 ? '<label class="form-label">Topic</label>' : ''}
          <input class="form-control plan-topic-input" data-rid="${r.row_id}" type="text" value="${escapeHtml(r.topic)}" placeholder="e.g., Anatomy" />
        </div>
        <div class="form-group" style="flex:1; min-width:100px;">
          ${i === 0 ? '<label class="form-label">Target (h)</label>' : ''}
          <input class="form-control plan-hours-input" data-rid="${r.row_id}" type="number" min="0" step="0.5" value="${r.target_hours}" />
        </div>
        <button class="btn btn-outline-danger btn-sm plan-remove-btn" data-rid="${r.row_id}" type="button" style="height:34px;">Remove</button>
      </div>
    `).join('');

    container.querySelectorAll('.plan-topic-input').forEach((inp) => {
      inp.addEventListener('input', () => {
        const item = state.draftTopics.find((x) => x.row_id === Number(inp.dataset.rid));
        if (item) item.topic = inp.value;
      });
    });

    container.querySelectorAll('.plan-hours-input').forEach((inp) => {
      inp.addEventListener('input', () => {
        const item = state.draftTopics.find((x) => x.row_id === Number(inp.dataset.rid));
        if (item) item.target_hours = Math.max(Number(inp.value) || 0, 0);
        updateModalBudgetSummary();
      });
    });

    container.querySelectorAll('.plan-remove-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rid = Number(btn.dataset.rid);
        state.draftTopics = state.draftTopics.filter((x) => x.row_id !== rid);
        renderPlanModalRows();
      });
    });

    updateModalBudgetSummary();
  }

  // --- Wire Events ---
  function bindEvents() {
    document.getElementById('sidebarToggleBtn').addEventListener('click', () => {
      document.getElementById('sidebarPanel').classList.toggle('collapsed-mobile');
      setTimeout(renderAll, 50);
    });

    bindPicker('topicPicker', 'inputTopic');
    bindPicker('locationPicker', 'inputLocation');

    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        state.activeTab = btn.dataset.tab;
        document.getElementById(`tab-${state.activeTab}`).classList.add('active');
        renderAll();
      });
    });

    document.getElementById('inputFocus').addEventListener('input', (e) => {
      document.getElementById('focusValLabel').textContent = e.target.value;
    });

    document.getElementById('swStart').addEventListener('click', () => {
      if (!state.swRunning) {
        if (state.swElapsedSec === 0) {
          const now = new Date();
          document.getElementById('inputStartTime').value =
            `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
        }
        state.swStartMs = Date.now();
        state.swRunning = true;
        state.swTimer = setInterval(updateStopwatchDisplay, 500);
      }
    });

    document.getElementById('swPause').addEventListener('click', () => {
      if (state.swRunning) {
        state.swElapsedSec += (Date.now() - state.swStartMs) / 1000;
        state.swRunning = false;
        clearInterval(state.swTimer);
        updateStopwatchDisplay();
        document.getElementById('inputDuration').value = round1(state.swElapsedSec / 60);
      }
    });

    document.getElementById('swReset').addEventListener('click', () => {
      state.swRunning = false;
      state.swElapsedSec = 0;
      state.swStartMs = null;
      clearInterval(state.swTimer);
      updateStopwatchDisplay();
    });

    // Save Lore
    document.getElementById('saveLoreBtn').addEventListener('click', () => {
      let dur = Number(document.getElementById('inputDuration').value) || 0;
      if (state.swRunning || state.swElapsedSec > 0) {
        const totalSecs = state.swRunning
          ? state.swElapsedSec + (Date.now() - state.swStartMs) / 1000
          : state.swElapsedSec;
        dur = round1(totalSecs / 60);
        document.getElementById('inputDuration').value = dur;
        state.swRunning = false;
        state.swElapsedSec = 0;
        state.swStartMs = null;
        clearInterval(state.swTimer);
        updateStopwatchDisplay();
      }

      const topicVal = getPickerValue('topicPicker', 'inputTopic');
      const locationVal = getPickerValue('locationPicker', 'inputLocation');

      const newRow = {
        date: document.getElementById('inputDate').value || todayISO(),
        category: document.getElementById('inputIsAcademic').checked ? 'Academic' : 'Non-academic',
        topic: topicVal,
        location: locationVal,
        task: String(document.getElementById('inputTask').value || '').trim(),
        startTime: normalizeStartTime(document.getElementById('inputStartTime').value),
        duration: dur,
        focus: Number(document.getElementById('inputFocus').value),
        weightage: Number(document.getElementById('inputWeightage').value) || 1
      };

      state.lore.push(newRow);
      saveState();

      // If user typed a new topic/location, switch picker to it after refresh
      renderAll();
      if (topicVal) {
        document.getElementById('topicPicker').value = topicVal;
        document.getElementById('inputTopic').style.display = 'none';
        document.getElementById('inputTopic').value = '';
      }
      if (locationVal) {
        document.getElementById('locationPicker').value = locationVal;
        document.getElementById('inputLocation').style.display = 'none';
        document.getElementById('inputLocation').value = '';
      }

      toast('Session saved.', 'success');
    });

    ['filterWindow', 'filterGranularity', 'filterAcademicOnly', 'useWeightedBarsToggle', 'showWeightedTotalsToggle']
      .forEach((id) => {
        document.getElementById(id).addEventListener('change', renderAll);
      });

    document.getElementById('planWeekInput').addEventListener('change', renderAll);
    document.getElementById('planPrevWeekBtn').addEventListener('click', () => {
      document.getElementById('planWeekInput').value = addDays(getActiveWeekStart(), -7);
      renderAll();
    });
    document.getElementById('planThisWeekBtn').addEventListener('click', () => {
      document.getElementById('planWeekInput').value = floorWeekMonday(todayISO());
      renderAll();
    });
    document.getElementById('planNextWeekBtn').addEventListener('click', () => {
      document.getElementById('planWeekInput').value = addDays(getActiveWeekStart(), 7);
      renderAll();
    });

    // Projects modal
    const projModal = document.getElementById('projectsModal');
    const closeProj = () => projModal.classList.remove('open');
    document.getElementById('openProjectsModalBtn').addEventListener('click', () => {
      renderProjectsModalLists();
      projModal.classList.add('open');
    });
    document.getElementById('closeProjectsModalX').addEventListener('click', closeProj);
    document.getElementById('closeProjectsModalBtn').addEventListener('click', closeProj);

    document.getElementById('addProjectBtn').addEventListener('click', () => {
      const nm = String(document.getElementById('newProjName').value || '').trim();
      if (!nm) {
        toast('Enter a project name first.', 'warning');
        return;
      }
      syncProjectTargetsFromModal();
      const cat = document.getElementById('newProjCategory').value;
      const targetH = Math.max(Number(document.getElementById('newProjTarget').value) || 0, 0);
      const existing = state.projects.find((p) => normKey(p.name) === normKey(nm));
      if (existing) {
        existing.name = nm;
        existing.category = cat;
        existing.target_total_hours = targetH;
        existing.status = 'active';
        existing.archived_week = '';
        toast('Updated & reactivated matching project.', 'success');
      } else {
        state.projects.push({
          project_id: `proj_${Date.now()}_${Math.floor(Math.random() * 999)}`,
          name: nm,
          category: cat,
          target_total_hours: targetH,
          status: 'active',
          created_week: getActiveWeekStart(),
          archived_week: ''
        });
        toast('Project added to projectsLore.csv.', 'success');
      }
      document.getElementById('newProjName').value = '';
      saveState();
      renderProjectsModalLists();
      renderAll();
    });

    document.getElementById('saveProjectsBtn').addEventListener('click', () => {
      syncProjectTargetsFromModal();
      saveState();
      renderProjectsModalLists();
      renderAll();
      toast('Project total hours saved.', 'success');
    });

    // Weekly Plan modal
    const planModal = document.getElementById('planModal');
    const closePlan = () => planModal.classList.remove('open');
    document.getElementById('openPlanModalBtn').addEventListener('click', () => {
      const ws = getActiveWeekStart();
      document.getElementById('planModalTitle').textContent = `Edit Weekly Plan: ${getActiveWeekLabel(ws)}`;
      const wkRows = state.plan.filter((p) => p.week_start === ws);
      const avail = wkRows.length > 0 && wkRows[0].available_hours !== '' ? (Number(wkRows[0].available_hours) || 0) : 0;
      document.getElementById('planAvailableInput').value = avail;

      if (wkRows.length > 0) {
        state.draftTopics = wkRows.map((r) => ({
          row_id: state.draftNextId++,
          topic: r.topic || '',
          target_hours: Number(r.target_hours) || 0
        }));
      } else {
        state.draftTopics = [{ row_id: state.draftNextId++, topic: '', target_hours: 0 }];
      }
      renderPlanModalRows();
      planModal.classList.add('open');
    });
    document.getElementById('closePlanModalX').addEventListener('click', closePlan);
    document.getElementById('cancelPlanModalBtn').addEventListener('click', closePlan);
    document.getElementById('planAvailableInput').addEventListener('input', updateModalBudgetSummary);

    document.getElementById('planAddRowBtn').addEventListener('click', () => {
      state.draftTopics.push({ row_id: state.draftNextId++, topic: '', target_hours: 0 });
      renderPlanModalRows();
    });

    document.getElementById('planApplyProjectsBtn').addEventListener('click', () => {
      const activeProjs = state.projects.filter((p) => p.status === 'active');
      if (activeProjs.length === 0) {
        toast("No active projects to apply. Click 'Projects' to add one.", 'warning');
        return;
      }
      state.draftTopics = state.draftTopics.filter((r) => String(r.topic || '').trim().length > 0);
      const existing = new Set(state.draftTopics.map((r) => normKey(r.topic)));
      activeProjs.forEach((p) => {
        if (!existing.has(normKey(p.name))) {
          state.draftTopics.push({ row_id: state.draftNextId++, topic: p.name, target_hours: 0 });
        }
      });
      renderPlanModalRows();
      toast(`Applied ${activeProjs.length} active project(s) to this week's draft.`, 'success');
    });

    document.getElementById('planCopyPrevBtn').addEventListener('click', () => {
      const ws = getActiveWeekStart();
      const prevWeeks = [...new Set(state.plan.filter((p) => p.week_start < ws).map((p) => p.week_start))].sort();
      if (prevWeeks.length === 0) {
        toast('No previous week plan found to copy.', 'warning');
        return;
      }
      const latest = prevWeeks[prevWeeks.length - 1];
      const rows = state.plan.filter((p) => p.week_start === latest);
      document.getElementById('planAvailableInput').value = rows.length > 0 ? (Number(rows[0].available_hours) || 0) : 0;
      state.draftTopics = rows.map((r) => ({
        row_id: state.draftNextId++,
        topic: r.topic || '',
        target_hours: Number(r.target_hours) || 0
      }));
      renderPlanModalRows();
      toast(`Copied plan from week of ${formatDayMonth(latest)} ${latest.slice(0, 4)}`, 'success');
    });

    document.getElementById('savePlanBtn').addEventListener('click', () => {
      const ws = getActiveWeekStart();
      const avail = Math.max(Number(document.getElementById('planAvailableInput').value) || 0, 0);
      const merged = new Map();
      state.draftTopics.forEach((r) => {
        const tp = String(r.topic || '').trim();
        if (!tp) return;
        const k = normKey(tp);
        if (!merged.has(k)) merged.set(k, { topic: tp, target_hours: 0 });
        merged.get(k).target_hours += Math.max(Number(r.target_hours) || 0, 0);
      });

      const others = state.plan.filter((p) => p.week_start !== ws);
      const newRows = [...merged.values()].map((m) => ({
        week_start: ws,
        topic: m.topic,
        target_hours: m.target_hours,
        available_hours: avail
      }));
      state.plan = [...others, ...newRows];
      saveState();
      closePlan();
      renderAll();
      toast('Weekly plan saved.', 'success');
    });

    // --- Sync: CSV Export / Import (Replace Mode) ---
    document.getElementById('exportLoreCsv').addEventListener('click', () => {
      const headers = ['date', 'category', 'topic', 'location', 'task', 'startTime', 'duration', 'focus', 'weightage'];
      downloadFile('testLore.csv', toCSV(headers, state.lore, true));
      toast('Exported testLore.csv', 'success');
    });

    document.getElementById('exportPlanCsv').addEventListener('click', () => {
      const headers = ['week_start', 'topic', 'target_hours', 'available_hours'];
      downloadFile('plannedLore.csv', toCSV(headers, state.plan, true));
      toast('Exported plannedLore.csv', 'success');
    });

    document.getElementById('exportProjectsCsv').addEventListener('click', () => {
      const headers = ['project_id', 'name', 'category', 'target_total_hours', 'status', 'created_week', 'archived_week'];
      downloadFile('projectsLore.csv', toCSV(headers, state.projects, true));
      toast('Exported projectsLore.csv', 'success');
    });

    document.getElementById('importLoreCsv').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const { records } = parseCSV(String(reader.result || ''));
        state.lore = records.map((r) => ({
          date: r.date || '',
          category: r.category && r.category.trim() ? r.category.trim() : 'Academic',
          topic: r.topic ? r.topic.trim() : '',
          location: r.location ? r.location.trim() : '',
          task: r.task || '',
          startTime: normalizeStartTime(r.startTime || ''),
          duration: r.duration !== '' ? Number(r.duration) || 0 : 0,
          focus: r.focus !== '' ? Number(r.focus) : 0,
          weightage: r.weightage !== '' ? Number(r.weightage) : 1
        }));
        saveState();
        renderAll();
        toast(`Replaced testLore data (${state.lore.length} rows).`, 'success');
        e.target.value = '';
      };
      reader.readAsText(file);
    });

    document.getElementById('importPlanCsv').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const { records } = parseCSV(String(reader.result || ''));
        state.plan = records.map((r) => ({
          week_start: r.week_start || '',
          topic: r.topic ? r.topic.trim() : '',
          target_hours: r.target_hours !== '' ? Number(r.target_hours) || 0 : 0,
          available_hours: r.available_hours !== '' ? Number(r.available_hours) || 0 : 0
        }));
        saveState();
        renderAll();
        toast(`Replaced plannedLore data (${state.plan.length} rows).`, 'success');
        e.target.value = '';
      };
      reader.readAsText(file);
    });

    document.getElementById('importProjectsCsv').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const { records } = parseCSV(String(reader.result || ''));
        state.projects = records.map((r, i) => ({
          project_id: r.project_id && r.project_id.trim() ? r.project_id.trim() : `proj_${i + 1}`,
          name: r.name ? r.name.trim() : '',
          category: r.category && r.category.trim() ? r.category.trim() : 'Non-academic',
          target_total_hours: r.target_total_hours !== '' ? Number(r.target_total_hours) || 0 : 0,
          status: r.status === 'archived' ? 'archived' : 'active',
          created_week: r.created_week || '',
          archived_week: r.archived_week || ''
        }));
        saveState();
        renderAll();
        toast(`Replaced projectsLore data (${state.projects.length} rows).`, 'success');
        e.target.value = '';
      };
      reader.readAsText(file);
    });

    // JSON Backup
    document.getElementById('exportJsonBackup').addEventListener('click', () => {
      const payload = JSON.stringify({
        exported_at: new Date().toISOString(),
        lore: state.lore,
        plan: state.plan,
        projects: state.projects
      }, null, 2);
      downloadFile('loremaster-backup.json', payload, 'application/json');
      toast('Exported JSON backup.', 'success');
    });

    document.getElementById('importJsonBackup').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || '{}'));
          state.lore = Array.isArray(parsed.lore) ? parsed.lore : [];
          state.plan = Array.isArray(parsed.plan) ? parsed.plan : [];
          state.projects = Array.isArray(parsed.projects) ? parsed.projects : [];
          saveState();
          renderAll();
          toast('Restored from JSON backup.', 'success');
        } catch (err) {
          toast('Invalid JSON backup file.', 'warning');
        }
        e.target.value = '';
      };
      reader.readAsText(file);
    });

    // Banner Uploader & Reset
    document.getElementById('uploadBannerPng').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        try {
          localStorage.setItem(BANNER_KEY, dataUrl);
          applyBannerSrc(dataUrl);
          toast('Banner PNG updated.', 'success');
        } catch (err) {
          toast('Image too large for local storage.', 'warning');
        }
        e.target.value = '';
      };
      reader.readAsDataURL(file);
    });

    document.getElementById('resetBannerBtn').addEventListener('click', () => {
      localStorage.removeItem(BANNER_KEY);
      tryDefaultBanner();
      toast('Banner reset to default.', 'success');
    });

    // Sample & Clear Data
    document.getElementById('loadSampleBtn').addEventListener('click', () => {
      const ws = floorWeekMonday(todayISO());
      state.lore = [
        { date: ws, category: 'Academic', topic: 'Anatomy', location: 'Library', task: 'Upper limb lecture', startTime: '09:00:00', duration: 90, focus: 4, weightage: 1 },
        { date: addDays(ws, 1), category: 'Academic', topic: 'Physiology', location: 'Home Desk', task: 'Cardiac cycle notes', startTime: '14:00:00', duration: 60, focus: 3.5, weightage: 1.1 },
        { date: addDays(ws, 2), category: 'Non-academic', topic: 'Accent Practice', location: 'Home Desk', task: 'Shadowing drill', startTime: '19:30:00', duration: 45, focus: 4.5, weightage: 1 }
      ];
      state.plan = [
        { week_start: ws, topic: 'Anatomy', target_hours: 6, available_hours: 15 },
        { week_start: ws, topic: 'Physiology', target_hours: 4, available_hours: 15 },
        { week_start: ws, topic: 'Accent Practice', target_hours: 2, available_hours: 15 }
      ];
      state.projects = [
        { project_id: 'proj_sample_1', name: 'Accent Practice', category: 'Non-academic', target_total_hours: 20, status: 'active', created_week: ws, archived_week: '' }
      ];
      saveState();
      renderAll();
      toast('Loaded sample data.', 'success');
    });

    document.getElementById('clearAllBtn').addEventListener('click', () => {
      if (!confirm('Clear all local study logs, weekly plans, and projects?')) return;
      state.lore = [];
      state.plan = [];
      state.projects = [];
      saveState();
      renderAll();
      toast('All local data cleared.', 'warning');
    });

    window.addEventListener('resize', () => renderAll());
    setupBarHover();
  }

  function init() {
    document.getElementById('inputDate').value = todayISO();
    document.getElementById('planWeekInput').value = floorWeekMonday(todayISO());
    loadState();
    bindEvents();
    renderAll();

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch((err) => {
        console.warn('Service worker registration skipped:', err);
      });
    }
  }

  init();
})();
