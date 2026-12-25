/* Nudgely · © BYK. All Rights Reserved. Contact bkar.dev@gmail.com for permission to reuse. */
(function () {
  'use strict';
  var P = window.NudgeParser, G = window.NudgeGoogle;
  var VERSION = '1.0.0';
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  var MIN = 60000;

  // ---------- settings ----------
  var DEF = { clientId: '', defaultMinutes: 15, nagMinutes: 15, nag: true, googleNags: 2, readAloud: true, listenReply: true,
    lang: 'en-IN', theme: 'auto', name: '', morningHour: 9, showEvents: true, fullScope: false, autoSave: true, rate: 1 };
  var S = Object.assign({}, DEF, readJSON('nudgely.settings', {}));
  function saveSettings() { localStorage.setItem('nudgely.settings', JSON.stringify(S)); }
  function readJSON(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }

  // ---------- store ----------
  var notes = readJSON('nudgely.notes', []);
  var store = {
    all: function () { return notes; },
    save: function () { localStorage.setItem('nudgely.notes', JSON.stringify(notes)); },
    tombstones: function () { return readJSON('nudgely.deleted', []); },
    addTombstone: function (eid) { var t = store.tombstones(); if (t.indexOf(eid) < 0) t.push(eid); localStorage.setItem('nudgely.deleted', JSON.stringify(t)); },
    clearTombstone: function (eid) { localStorage.setItem('nudgely.deleted', JSON.stringify(store.tombstones().filter(function (x) { return x !== eid; }))); },
    markSynced: function (id, eid, updated) {
      var n = byId(id); if (!n) return;
      n.eventId = eid; if (n.updated === updated) n.dirty = false; store.save();
    },
    mergeRemote: function (remote) {
      var seen = {};
      remote.forEach(function (r) {
        seen[r.id] = 1;
        var l = byId(r.id);
        if (!l) { notes.push(r); return; }
        if (!l.dirty && r.updated > l.updated) { var keep = { lastAlert: l.lastAlert }; Object.assign(l, r, keep); }
        if (!l.eventId) l.eventId = r.eventId;
      });
      // removed on another device
      notes = notes.filter(function (n) { return seen[n.id] || n.dirty || !n.eventId; });
      store.save(); render();
    }
  };
  function byId(id) { for (var i = 0; i < notes.length; i++) if (notes[i].id === id) return notes[i]; return null; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function touch(n) { n.updated = Date.now(); n.dirty = true; store.save(); render(); scheduleSync(); }

  function addNote(text, override) {
    var r = P.parse(text, { defaultMinutes: S.defaultMinutes, morningHour: S.morningHour });
    if (override) Object.assign(r, override);
    var n = { id: uid(), title: r.title, due: +r.due, repeat: r.repeat || null, done: false, doneAt: null, nag: S.nag,
      notes: '', created: Date.now(), updated: Date.now(), dirty: true, eventId: null, lastAlert: null };
    notes.push(n); touch(n);
    return n;
  }
  function markDone(n) {
    if (n.repeat) {
      var nx = P.nextRepeat(n.due, n.repeat);
      if (nx) {
        var prev = n.due; n.due = +nx; n.lastAlert = null; touch(n);
        toast('Done. Next one ' + fmtWhen(n.due), function () { n.due = prev; touch(n); }); return;
      }
    }
    n.done = true; n.doneAt = Date.now(); touch(n);
    toast('Marked done', function () { n.done = false; n.doneAt = null; touch(n); });
  }
  function snooze(n, minutes, at) {
    n.due = at ? +at : Date.now() + minutes * MIN; n.lastAlert = null; n.done = false; touch(n);
    toast('Snoozed till ' + fmtWhen(n.due));
  }
  function removeNote(n) {
    var idx = notes.indexOf(n); if (idx < 0) return;
    notes.splice(idx, 1); if (n.eventId) store.addTombstone(n.eventId); store.save(); render(); scheduleSync();
    toast('Deleted', function () {
      if (n.eventId) store.clearTombstone(n.eventId);
      notes.push(n); touch(n);
    });
  }

  // ---------- formatting ----------
  function sod(d) { var x = new Date(d); x.setHours(0, 0, 0, 0); return +x; }
  function fmtTime(t) { return new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  function dayLabel(t) {
    var d = sod(t), today = sod(Date.now());
    if (d === today) return 'Today'; if (d === today + 864e5) return 'Tomorrow'; if (d === today - 864e5) return 'Yesterday';
    var x = new Date(t), diff = (d - today) / 864e5;
    if (diff > 0 && diff < 7) return x.toLocaleDateString([], { weekday: 'long' });
    return x.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: x.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined });
  }
  function fmtWhen(t) { return dayLabel(t) + ', ' + fmtTime(t); }
  function relTxt(t) {
    var m = Math.round((t - Date.now()) / MIN);
    if (Math.abs(m) < 1) return 'now';
    var a = Math.abs(m), s = a < 60 ? a + ' min' : a < 1440 ? Math.round(a / 6) / 10 + ' h' : Math.round(a / 1440) + ' d';
    return m > 0 ? 'in ' + s : s + ' ago';
  }
  var REP = { daily: 'Every day', weekly: 'Every week', weekdays: 'Weekdays', monthly: 'Every month' };
  function repTxt(r) { if (!r) return ''; if (REP[r]) return REP[r]; var m = parseInt(r, 10); return 'Every ' + (m % 60 ? m + ' min' : m / 60 + ' h'); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ico(name) { return '<svg class="i"><use href="#i-' + name + '"/></svg>'; }

  // ---------- theme ----------
  function applyTheme() {
    var dark = S.theme === 'dark' || (S.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    var m = $('meta[name=theme-color]'); if (m) m.content = dark ? '#11141D' : '#FFF5EE';
  }
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

  // ---------- render ----------
  var view = 'home', query = '';
  var ICONS = [[/milk|buy|grocer|shop|vegetable|fruit|market|order|bread|egg/, 'cart'], [/medicin|tablet|pill|doctor|dentist|hospital|clinic/, 'pill'],
    [/call|phone|ring|whatsapp/, 'phone'], [/meet|team|standup|review|interview|parents?|family|friend/, 'people'],
    [/study|read|book|assignment|homework|exam|revise|class|tuition|learn/, 'book'], [/workout|gym|exercise|walk|run|yoga|cycle|ride/, 'gym'],
    [/pay|bill|rent|bank|emi|loan|fee|insurance|tax|recharge/, 'wallet'], [/water|plant|garden/, 'plant'], [/movie|film|watch|show|match/, 'film'],
    [/lunch|dinner|breakfast|cook|food|eat|tea|coffee/, 'food'], [/car|bike|service|petrol|fuel|drive|pick ?up|drop/, 'car']];
  function iconFor(t) { t = String(t).toLowerCase(); for (var i = 0; i < ICONS.length; i++) if (ICONS[i][0].test(t)) return ICONS[i][1]; return 'bell'; }
  function lists() {
    var now = Date.now(), endToday = sod(now) + 864e5, q = query.toLowerCase();
    var f = function (n) { return !q || (n.title + ' ' + (n.notes || '')).toLowerCase().indexOf(q) > -1; };
    var open = notes.filter(function (n) { return !n.done; });
    return {
      today: open.filter(function (n) { return n.due < endToday; }).sort(function (a, b) { return a.due - b.due; }),
      upcoming: open.filter(function (n) { return n.due >= endToday && f(n); }).sort(function (a, b) { return a.due - b.due; }),
      done: notes.filter(function (n) { return n.done && f(n); }).sort(function (a, b) { return (b.doneAt || 0) - (a.doneAt || 0); }),
      upcomingAll: open.filter(function (n) { return n.due >= endToday; }).length
    };
  }
  function nothing(title, text) { return '<div class="nothing"><svg><use href="#mascot"/></svg><b>' + title + '</b>' + text + '</div>'; }
  function render() {
    var now = Date.now(), L = lists();
    $$('[data-view]').forEach(function (b) { if (b.tagName === 'BUTTON') b.classList.toggle('on', b.dataset.view === view); });
    $$('section.view').forEach(function (v) { v.classList.toggle('hidden', v.dataset.view !== view); });
    $$('[data-count=upcoming]').forEach(function (e) { e.textContent = L.upcomingAll || ''; });
    $('#today-badge').textContent = L.today.length + (L.today.length === 1 ? ' item' : ' items');
    // today rows
    $('#today-list').innerHTML = L.today.length ? L.today.map(function (n) {
      var over = n.due < now;
      return '<div class="row-n' + (over ? ' over' : '') + '" data-id="' + n.id + '"><span class="tpill">' + fmtTime(n.due) + '</span>' +
        '<div class="tt" data-act="edit">' + esc(n.title) + '<small>' + (over ? 'Due ' + relTxt(n.due) : relTxt(n.due)) + (n.repeat ? ' · ' + repTxt(n.repeat) : '') + '</small></div>' +
        '<button class="okb" data-act="done" aria-label="Mark done">' + ico('check') + '</button>' +
        '<button class="snzb" data-act="snooze" aria-label="Snooze">' + ico('snooze') + '<span>Snooze</span></button></div>';
    }).join('') : nothing('All clear for today', 'Tap the mic and say what you need to remember.');
    // grouped lists
    function groups(arr, keyFn, isDone) {
      if (!arr.length) return '';
      var out = '', cur = null, buf = [], flush = function () {
        if (!buf.length) return;
        var t = buf[0]._k, lbl = dayLabel(t), full = new Date(t).toLocaleDateString([], /^(Today|Tomorrow|Yesterday)$/.test(lbl) ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short' });
        out += '<div class="day"><div class="day-h">' + ico('cal') + esc(lbl) + '<span class="d">' + (lbl === full ? '' : ' · ' + esc(full)) + '</span><span class="badge">' +
          buf.length + (buf.length === 1 ? ' item' : ' items') + '</span></div>' + buf.map(function (n) {
            return '<div class="it' + (isDone ? ' done' : '') + '" data-id="' + n.id + '"><span class="tile">' + ico(iconFor(n.title)) + '</span>' +
              '<div class="b" data-act="edit"><b>' + esc(n.title) + '</b><span>' + ico('clock') + fmtTime(n.due) +
              (n.repeat ? ' <em>· ' + repTxt(n.repeat) + '</em>' : '') + (n.notes ? ' <em>· note</em>' : '') + '</span></div>' +
              '<button class="okc" data-act="done" aria-label="' + (isDone ? 'Mark not done' : 'Mark done') + '">' + ico('check') + '</button>' +
              (isDone ? '<button class="snc" data-act="del" aria-label="Delete">' + ico('trash') + '</button>' :
                '<button class="snc" data-act="snooze" aria-label="Snooze">' + ico('snooze') + '</button>') + '</div>';
          }).join('') + '</div>';
        buf = [];
      };
      arr.forEach(function (n) { var k = sod(keyFn(n)); if (k !== cur) { flush(); cur = k; } n._k = k; buf.push(n); });
      flush(); return out;
    }
    $('#upcoming-list').innerHTML = groups(L.upcoming, function (n) { return n.due; }) ||
      nothing(query ? 'Nothing matches' : 'Nothing coming up', query ? 'Try another word.' : 'Try “call the bank tomorrow at 11”.');
    $('#done-list').innerHTML = groups(L.done, function (n) { return n.doneAt || n.updated; }, true) ||
      nothing(query ? 'Nothing matches' : 'Nothing done yet', query ? 'Try another word.' : 'Notes you tick off land here.');
    notes.forEach(function (n) { delete n._k; });
    if ($('#hello')) greet();
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'), it = e.target.closest('[data-id]'); if (!b || !it || b.closest('.scrim')) return;
    var n = byId(it.dataset.id); if (!n) return;
    var a = b.dataset.act;
    if (a === 'done') { if (n.done) { n.done = false; n.doneAt = null; touch(n); toast('Moved back to your list'); } else markDone(n); }
    else if (a === 'edit') openEdit(n);
    else if (a === 'del') removeNote(n);
    else if (a === 'snooze') snoozeMenu(n, b);
  });
  $$('button[data-view]').forEach(function (b) { b.onclick = function () { view = b.dataset.view; query = ''; $$('.q').forEach(function (q) { q.value = ''; }); render(); window.scrollTo && window.scrollTo(0, 0); }; });
  $$('.q').forEach(function (q) { q.addEventListener('input', function () { query = q.value; render(); }); });
  $$('[data-new]').forEach(function (b) { b.onclick = function () { openEdit(null); }; });
  $('#clear-done').onclick = function () { clearDone(); };
  setInterval(render, 30000);

  // ---------- menus ----------
  var menuEl = null;
  function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } }
  document.addEventListener('click', function (e) { if (menuEl && !menuEl.contains(e.target)) closeMenu(); }, true);
  function snoozeMenu(n, anchor) {
    closeMenu();
    var t = new Date(), tonight = new Date(); tonight.setHours(20, 0, 0, 0);
    var tm = new Date(sod(Date.now()) + 864e5); tm.setHours(S.morningHour, 0, 0, 0);
    var opts = [['10 minutes', 10], ['30 minutes', 30], ['1 hour', 60], ['3 hours', 180]];
    if (tonight > t) opts.push(['Tonight, 8 PM', 0, tonight]);
    opts.push(['Tomorrow morning', 0, tm]);
    menuEl = document.createElement('div'); menuEl.className = 'menu';
    menuEl.innerHTML = opts.map(function (o, i) { return '<button data-i="' + i + '">' + ico('snooze') + o[0] + '</button>'; }).join('') +
      '<hr><button data-i="pick">' + ico('edit') + 'Pick a time…</button>';
    document.body.appendChild(menuEl);
    var r = anchor.getBoundingClientRect(), w = 220;
    menuEl.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px';
    var top = r.bottom + 6; if (top + menuEl.offsetHeight > innerHeight - 8) top = Math.max(8, r.top - menuEl.offsetHeight - 6);
    menuEl.style.top = top + 'px';
    menuEl.onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      closeMenu();
      if (b.dataset.i === 'pick') return openEdit(n);
      var o = opts[+b.dataset.i]; snooze(n, o[1], o[2]);
    };
  }

  // ---------- sheets ----------
  function openSheet(html, cls) {
    var s = document.createElement('div'); s.className = 'scrim';
    s.innerHTML = '<div class="sheet ' + (cls || '') + '" role="dialog">' + html + '</div>';
    s.addEventListener('click', function (e) { if (e.target === s && !s.dataset.lock) s.remove(); });
    document.body.appendChild(s); return s;
  }
  function toLocalInput(t) { var d = new Date(t); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); }

  function openEdit(n) {
    var isNew = !n;
    if (isNew) n = { id: uid(), title: '', due: Date.now() + S.defaultMinutes * MIN, repeat: null, done: false, doneAt: null, nag: S.nag,
      notes: '', created: Date.now(), updated: Date.now(), dirty: true, eventId: null, lastAlert: null };
    var s = openSheet('<h3>' + (isNew ? 'New note' : 'Edit note') + ' <button class="icon-btn" data-x>' + ico('x') + '</button></h3>' +
      '<label class="field"><span>What to remember</span><input id="e-title" placeholder="Buy a milk packet" value="' + esc(n.title) + '"></label>' +
      '<label class="field"><span>When</span><input id="e-when" type="datetime-local" value="' + toLocalInput(n.due) + '"></label>' +
      '<div class="quick">' + [['+15 min', 15], ['+1 hour', 60], ['Tonight 8 PM', 'tonight'], ['Tomorrow 9 AM', 'tm'], ['Next Monday', 'mon']].map(function (q) {
        return '<button data-q="' + q[1] + '">' + q[0] + '</button>'; }).join('') + '</div>' +
      '<div class="row"><label class="field"><span>Repeat</span><select id="e-rep">' +
      [['', 'Never'], ['daily', 'Every day'], ['weekdays', 'Weekdays'], ['weekly', 'Every week'], ['monthly', 'Every month'], ['30m', 'Every 30 min'], ['60m', 'Every hour'], ['120m', 'Every 2 hours']].map(function (o) {
        return '<option value="' + o[0] + '"' + ((n.repeat || '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') +
      (n.repeat && !REP[n.repeat] && ['30m', '60m', '120m'].indexOf(n.repeat) < 0 ? '<option value="' + n.repeat + '" selected>' + repTxt(n.repeat) + '</option>' : '') +
      '</select></label></div>' +
      '<label class="field"><span>Notes</span><textarea id="e-notes" placeholder="Optional details">' + esc(n.notes || '') + '</textarea></label>' +
      '<div class="switch"><div><b>Nag me</b><small>Ask again every ' + S.nagMinutes + ' min until I tick it off</small></div><label class="tog"><input type="checkbox" id="e-nag"' + (n.nag ? ' checked' : '') + '><i></i></label></div>' +
      '<div class="actions">' + (isNew ? '' : '<button class="btn danger" data-del>' + ico('trash') + 'Delete</button>') + '<span class="grow"></span>' +
      (isNew ? '' : n.done ? '<button class="btn ghost" data-undone>Not done</button>' : '<button class="btn ghost" data-done>' + ico('check') + 'Done</button>') +
      '<button class="btn" data-save>Save</button></div>');
    $('[data-x]', s).onclick = function () { s.remove(); };
    $$('[data-q]', s).forEach(function (b) {
      b.onclick = function () {
        var q = b.dataset.q, d;
        if (q === 'tonight') { d = new Date(); d.setHours(20, 0, 0, 0); if (d < new Date()) d = new Date(+d + 864e5); }
        else if (q === 'tm') { d = new Date(sod(Date.now()) + 864e5); d.setHours(S.morningHour, 0, 0, 0); }
        else if (q === 'mon') { d = P.parse('next monday', { morningHour: S.morningHour }).due; }
        else d = new Date(Date.now() + +q * MIN);
        $('#e-when', s).value = toLocalInput(d);
      };
    });
    $('[data-save]', s).onclick = function () {
      var t = $('#e-title', s).value.trim(), w = Date.parse($('#e-when', s).value);
      if (!t) return $('#e-title', s).focus();
      n.title = t; if (!isNaN(w) && w !== n.due) { n.due = w; n.lastAlert = null; }
      n.repeat = $('#e-rep', s).value || null; n.notes = $('#e-notes', s).value.trim(); n.nag = $('#e-nag', s).checked;
      if (isNew) notes.push(n);
      touch(n); s.remove(); toast('Saved · ' + fmtWhen(n.due));
    };
    if (isNew) setTimeout(function () { $('#e-title', s).focus(); }, 150);
    var dl = $('[data-del]', s); if (dl) dl.onclick = function () { s.remove(); removeNote(n); };
    var d1 = $('[data-done]', s); if (d1) d1.onclick = function () { s.remove(); markDone(n); };
    var d2 = $('[data-undone]', s); if (d2) d2.onclick = function () { n.done = false; n.doneAt = null; s.remove(); touch(n); };
  }

  // ---------- toast ----------
  var toastT = null;
  function toast(msg, undo) {
    var old = $('.toast'); if (old) old.remove(); clearTimeout(toastT);
    var t = document.createElement('div'); t.className = 'toast';
    t.innerHTML = '<span>' + esc(msg) + '</span>' + (undo ? '<button>Undo</button>' : '');
    if (undo) $('button', t).onclick = function () { t.remove(); undo(); };
    document.body.appendChild(t); toastT = setTimeout(function () { t.remove(); }, undo ? 6000 : 3500);
  }

  // ---------- speech ----------
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var rec = null, listening = false;
  function speak(text, cb) {
    if (!S.readAloud || !('speechSynthesis' in window)) { if (cb) cb(); return; }
    try {
      speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text); u.lang = S.lang; u.rate = S.rate || 1;
      var v = speechSynthesis.getVoices().filter(function (x) { return x.lang && x.lang.replace('_', '-').indexOf(S.lang) === 0; })[0];
      if (v) u.voice = v;
      var done = false, fin = function () { if (!done) { done = true; if (cb) cb(); } };
      u.onend = fin; u.onerror = fin; setTimeout(fin, 12000);
      speechSynthesis.speak(u);
    } catch (e) { if (cb) cb(); }
  }
  function listen(opts) {
    if (!SR) { opts.onError && opts.onError('nosupport'); return null; }
    if (rec) try { rec.abort(); } catch (e) {}
    var r = new SR(); rec = r;
    r.lang = S.lang; r.interimResults = true; r.maxAlternatives = 1; r.continuous = false;
    var final = '';
    r.onresult = function (e) {
      var interim = '';
      for (var i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) final += e.results[i][0].transcript; else interim += e.results[i][0].transcript;
      }
      opts.onText && opts.onText((final + ' ' + interim).trim());
    };
    r.onerror = function (e) { opts.onError && opts.onError(e.error); };
    r.onend = function () { if (rec === r) rec = null; opts.onEnd && opts.onEnd(final.trim()); };
    try { r.start(); } catch (e) { opts.onError && opts.onError('start'); return null; }
    if (opts.timeout) setTimeout(function () { try { r.stop(); } catch (e) {} }, opts.timeout);
    return r;
  }

  var mic = $('#mic'), input = $('#say'), hint = $('#mic-hint'), lsheet = null;
  function setListening(on) {
    listening = on;
    hint.textContent = SR ? 'Tap and speak to Nudgely' : 'Voice needs Chrome or Edge. Tap the keyboard to type.';
  }
  function showTyping() { $('#sayform').classList.remove('hidden'); setTimeout(function () { input.focus(); }, 50); }
  $('#act-type').onclick = showTyping;
  function closeListen() { if (lsheet) { lsheet.remove(); lsheet = null; } setListening(false); }
  mic.onclick = function () {
    if (!SR) { showTyping(); toast('Voice input needs Chrome or Edge'); return; }
    if (window.speechSynthesis) speechSynthesis.cancel();
    var cancelled = false;
    lsheet = openSheet('<button class="mic" data-stop aria-label="Stop listening">' + ico('mic') + '</button>' +
      '<h2>Listening…</h2><p>Speak your reminder, task or plan</p>' +
      '<svg class="wave" viewBox="0 0 400 60" preserveAspectRatio="none"><path d="M0 30 Q50 5 100 30 T200 30 T300 30 T400 30"/><path d="M0 30 Q50 50 100 30 T200 30 T300 30 T400 30"/><path d="M0 30 Q60 12 120 30 T240 30 T360 30 T480 30"/></svg>' +
      '<div class="saying"><small>' + ico('mic') + 'You\u2019re saying…</small><div id="l-text"></div><div class="pv" id="l-pv"></div></div>' +
      '<div class="lctl"><button class="round-btn" data-cancel aria-label="Cancel">' + ico('x') + '</button>' +
      '<button class="btn" data-stop>' + ico('stop') + 'Stop listening</button>' +
      '<button class="round-btn" data-kbd aria-label="Type instead">' + ico('kbd') + '</button></div>', 'listen-sheet');
    lsheet.dataset.lock = '1';
    var stop = function () { if (rec) try { rec.stop(); } catch (e) {} };
    $$('[data-stop]', lsheet).forEach(function (b) { b.onclick = stop; });
    $('[data-cancel]', lsheet).onclick = function () { cancelled = true; if (rec) try { rec.abort(); } catch (e) {} closeListen(); };
    $('[data-kbd]', lsheet).onclick = function () { cancelled = true; var t = $('#l-text', lsheet).textContent; if (rec) try { rec.abort(); } catch (e) {} closeListen(); input.value = t; updatePreview(); showTyping(); };
    setListening(true);
    listen({
      onText: function (t) {
        if (!lsheet) return;
        $('#l-text', lsheet).textContent = t;
        $('#l-pv', lsheet).innerHTML = previewHtml(t);
      },
      onError: function (err) {
        if (err === 'not-allowed' || err === 'service-not-allowed') { closeListen(); toast('Allow the microphone for this site to use voice'); }
        else if (err === 'network') { closeListen(); toast('Voice needs internet. You can type instead.'); showTyping(); }
        else if (err !== 'no-speech' && err !== 'aborted') toast('Could not hear that (' + err + ')');
      },
      onEnd: function (t) {
        closeListen();
        if (cancelled) return;
        if (!t) { toast('I didn\u2019t catch that. Tap the mic and try again.'); return; }
        input.value = t; updatePreview();
        if (S.autoSave) submit(true); else showTyping();
      }
    });
  };
  function submit(fromVoice) {
    var t = input.value.trim(); if (!t) return;
    var qy = P.isQuery(t);
    if (qy) { input.value = ''; updatePreview(); tellAgenda(qy.when); return; }
    var n = addNote(t);
    input.value = ''; updatePreview();
    toast('Got it · ' + n.title + ' · ' + fmtWhen(n.due), function () { removeNoteSilent(n); });
    if (fromVoice) speak('Okay. I\u2019ll remind you ' + spokenWhen(n.due) + '.');
    if (view === 'done') { view = n.due < sod(Date.now()) + 864e5 ? 'home' : 'upcoming'; render(); }
  }
  function removeNoteSilent(n) { var i = notes.indexOf(n); if (i < 0) return; notes.splice(i, 1); if (n.eventId) store.addTombstone(n.eventId); store.save(); render(); scheduleSync(); }
  function spokenWhen(t) {
    var m = Math.round((t - Date.now()) / MIN);
    if (m > 0 && m < 60) return 'in ' + m + ' minute' + (m === 1 ? '' : 's');
    var d = dayLabel(t); return (d === 'Today' ? 'today' : d === 'Tomorrow' ? 'tomorrow' : 'on ' + d) + ' at ' + fmtTime(t);
  }
  $('#sayform').addEventListener('submit', function (e) { e.preventDefault(); submit(false); });
  input.addEventListener('input', updatePreview);
  function previewHtml(t) {
    t = String(t || '').trim(); if (!t) return '';
    if (P.isQuery(t)) return '<span class="pill">' + ico('cal') + 'Read out my ' + P.isQuery(t).when + '</span>';
    var r = P.parse(t, { defaultMinutes: S.defaultMinutes, morningHour: S.morningHour });
    return '<span class="pill">' + ico(iconFor(r.title)) + esc(r.title) + '</span><span class="pill">' + ico('clock') + esc(fmtWhen(r.due)) + '</span>' +
      (r.repeat ? '<span class="pill grey">' + ico('repeat') + repTxt(r.repeat) + '</span>' : '') +
      (!r.hadTime && !r.hadDate ? '<span class="pill grey">in ' + S.defaultMinutes + ' min (default)</span>' : '');
  }
  function updatePreview() {
    var t = input.value.trim();
    $('#send').disabled = !t;
    $('#preview').innerHTML = $('#sayform').classList.contains('hidden') ? '' : previewHtml(t);
  }


  function tellAgenda(when) {
    var start = sod(Date.now()) + (when === 'tomorrow' ? 864e5 : 0), end = start + 864e5;
    var mine = notes.filter(function (n) { return !n.done && n.due < end && (when === 'today' || n.due >= start); }).sort(function (a, b) { return a.due - b.due; });
    var go = function (evs) {
      var parts = [];
      if (evs && evs.length) parts.push('You have ' + evs.length + ' event' + (evs.length > 1 ? 's' : '') + ' ' + when + ': ' +
        evs.slice(0, 6).map(function (e) { return e.title + (e.allDay ? ', all day' : ' at ' + fmtTime(e.start)); }).join('; ') + '.');
      if (mine.length) parts.push((parts.length ? 'And ' : 'You have ') + mine.length + ' reminder' + (mine.length > 1 ? 's' : '') + ': ' +
        mine.slice(0, 6).map(function (n) { return n.title + (n.due < Date.now() ? ', overdue' : ' at ' + fmtTime(n.due)); }).join('; ') + '.');
      var msg = parts.join(' ') || 'Nothing planned ' + when + '. Enjoy!';
      toast(msg.length > 140 ? msg.slice(0, 137) + '…' : msg);
      var was = S.readAloud; S.readAloud = true; speak(msg); S.readAloud = was;
    };
    if (G.token()) G.readDay(start).then(go, function () { go(null); }); else go(null);
  }

  // ---------- alerts ----------
  var alertOpen = null, alertQueue = [];
  function checkDue() {
    var now = Date.now();
    notes.forEach(function (n) {
      if (n.done || n.due > now) return;
      var gap = (S.nagMinutes || 15) * MIN;
      if (n.lastAlert && (!n.nag || now - n.lastAlert < gap)) return;
      n.lastAlert = now; n.alerted = true; store.save();
      if (alertQueue.indexOf(n.id) < 0 && (!alertOpen || alertOpen.id !== n.id)) alertQueue.push(n.id);
    });
    if (!alertOpen) nextAlert();
  }
  function nextAlert() {
    var id = alertQueue.shift(); if (!id) return;
    var n = byId(id); if (!n || n.done) return nextAlert();
    showAlert(n);
  }
  function showAlert(n) {
    alertOpen = n;
    notify(n);
    var late = n.due < Date.now() - MIN;
    var s = openSheet('<svg class="mascot-al"><use href="#mascot"/></svg><p class="ask">You asked me to remember:</p>' +
      '<div class="what">' + ico(iconFor(n.title)) + '<span>' + esc(n.title) + '</span></div>' +
      '<p class="due">' + (late ? 'Due ' + relTxt(n.due) + ' · ' + fmtTime(n.due) : 'Now · ' + fmtTime(n.due)) + (n.notes ? '<br>' + esc(n.notes) : '') + '</p>' +
      '<div class="stack"><button class="btn" data-a="done">' + ico('checkc') + 'Done</button>' +
      '<button class="btn line" data-a="s10">' + ico('snooze') + 'Snooze 10 min</button>' +
      '<button class="btn line" data-a="tm">' + ico('calm') + 'Move to tomorrow</button></div>' +
      '<div class="links"><button data-a="s30">+30 min</button><button data-a="edit">Edit</button><button data-a="close">Later</button></div>' +
      '<div class="listen"></div>', 'alert');
    s.dataset.lock = '1';
    var stopListen = function () { if (rec) try { rec.abort(); } catch (e) {} };
    var act = function (a, mins) {
      stopListen(); speechSynthesis && speechSynthesis.cancel && speechSynthesis.cancel(); s.remove(); alertOpen = null;
      closeNotification(n.id);
      if (a === 'done') markDone(n);
      else if (a === 'snooze') snooze(n, mins || S.nagMinutes);
      else if (a === 's10') snooze(n, 10);
      else if (a === 's30') snooze(n, 30);
      else if (a === 'tm') { var d = new Date(sod(Date.now()) + 864e5); d.setHours(S.morningHour, 0, 0, 0); snooze(n, 0, d); }
      else if (a === 'edit') openEdit(n);
      else if (a === 'delete') removeNote(n);
      setTimeout(nextAlert, 400);
    };
    $$('[data-a]', s).forEach(function (b) { b.onclick = function () { act(b.dataset.a); }; });
    var lb = $('.listen', s);
    speak('Reminder. ' + n.title, function () {
      if (!S.listenReply || !SR || !document.body.contains(s) || document.hidden) return;
      lb.textContent = 'Say “done”, “snooze 10 minutes” or “tomorrow”…';
      listen({
        timeout: 7000,
        onText: function (t) { lb.textContent = '“' + t + '”'; },
        onError: function () { lb.textContent = ''; },
        onEnd: function (t) {
          var r = P.parseReply(t);
          if (!r) { if (t) lb.textContent = 'Sorry, tap a button instead.'; else lb.textContent = ''; return; }
          if (r.action === 'tomorrow') act('tm'); else act(r.action, r.minutes);
        }
      });
    });
  }

  // system notification (shows even when the tab is in the background)
  function notify(n) {
    if (!('Notification' in window) || Notification.permission !== 'granted' || !navigator.serviceWorker) return;
    navigator.serviceWorker.ready.then(function (reg) {
      reg.showNotification('⏰ ' + n.title, {
        body: n.notes || ('Due ' + fmtTime(n.due) + ' · tap to open Nudgely'), tag: 'n-' + n.id, renotify: true, requireInteraction: true,
        icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', data: { id: n.id },
        actions: [{ action: 'done', title: '✓ Done' }, { action: 'snooze', title: 'Snooze ' + S.nagMinutes + ' min' }]
      });
    }).catch(function () {});
  }
  function closeNotification(id) {
    if (!navigator.serviceWorker) return;
    navigator.serviceWorker.ready.then(function (reg) { return reg.getNotifications({ tag: 'n-' + id }); })
      .then(function (l) { (l || []).forEach(function (x) { x.close(); }); }).catch(function () {});
  }
  function handleAction(action, id) {
    var n = byId(id); if (!n) return;
    if (alertOpen && alertOpen.id === id) { var sc = $('.scrim .alert'); if (sc) sc.parentNode.remove(); alertOpen = null; }
    if (action === 'done') markDone(n); else if (action === 'snooze') snooze(n, S.nagMinutes); else openEdit(n);
  }
  if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', function (e) {
    if (e.data && e.data.type === 'nudgely-action') handleAction(e.data.action, e.data.id);
  });
  setInterval(checkDue, 10000);

  // ---------- Google ----------
  var syncT = null, chip = $('#sync');
  function setChip(state, text) { chip.className = 'chip-btn ' + state; $('span:last-child', chip).textContent = text; }
  function chipIdle() {
    if (!S.clientId) setChip('', 'Connect Google');
    else if (G.token()) setChip('on', 'Synced');
    else if (G.wasConnected()) setChip('err', 'Reconnect');
    else setChip('', 'Connect Google');
  }
  function scheduleSync() { clearTimeout(syncT); syncT = setTimeout(doSync, 1500); render(); }
  function doSync() {
    if (!S.clientId || !G.token()) { chipIdle(); return Promise.resolve(); }
    setChip('busy', 'Syncing…');
    return G.sync(store, S).then(function () { setChip('on', 'Synced ' + fmtTime(Date.now())); render(); }, function (e) {
      if (e.code === 401 || e.message === 'reconnect') setChip('err', 'Reconnect'); else { setChip('err', 'Sync failed'); console.warn(e); }
    });
  }
  function connect(prompt) {
    if (!S.clientId) { openSettings(true); return; }
    setChip('busy', 'Connecting…');
    return G.signIn(S.clientId, { full: S.fullScope, prompt: prompt }).then(function () {
      toast('Google connected');
      G.profile().then(function (p) { if (p && p.given_name) { localStorage.setItem('nudgely.gname', p.given_name); greet(); } });
      return doSync().then(loadDay);
    }, function (e) { chipIdle(); toast(e.message); });
  }
  chip.onclick = function () { if (G.token()) doSync().then(loadDay); else connect(); };

  function loadDay() {
    var box = $('#events');
    if (!S.showEvents) { $('#agenda').classList.add('hidden'); return; }
    $('#agenda').classList.remove('hidden');
    $('#ev-badge').textContent = '';
    if (!G.token()) {
      box.innerHTML = '<div class="connect-card">' + ico('cal') + '<div style="flex:1"><b>See your day here</b><span>' +
        (S.clientId ? 'Connect Google to show today\u2019s events and sync notes.' : 'Add your Google Client ID once to sync phone and PC.') +
        '</span></div><button class="btn sm" id="cc">' + (S.clientId ? 'Connect' : 'Set up') + '</button></div>';
      $('#cc').onclick = function () { connect(); };
      return;
    }
    G.readDay(sod(Date.now())).then(function (evs) {
      localStorage.setItem('nudgely.daycache', JSON.stringify({ d: sod(Date.now()), evs: evs }));
      paintEvents(evs);
    }, function () {
      var c = readJSON('nudgely.daycache', null); paintEvents(c && c.d === sod(Date.now()) ? c.evs : [], true);
    });
  }
  function paintEvents(evs, stale) {
    var box = $('#events'), now = Date.now();
    $('#ev-badge').textContent = evs.length ? evs.length + (evs.length === 1 ? ' event' : ' events') : '';
    if (!evs.length) { box.innerHTML = '<div class="empty">No events on your calendar today' + (stale ? ' (offline copy)' : '') + '.</div>'; return; }
    var span = function (e) { return e.allDay ? 'All day' : fmtTime(e.start) + (e.end ? ' – ' + fmtTime(e.end) : ''); };
    var next = evs.filter(function (e) { return !e.allDay && e.start > now; })[0];
    box.innerHTML = '<div class="tl">' + evs.map(function (e) {
      var nowE = !e.allDay && e.start <= now && e.end > now, past = !e.allDay && e.end && e.end <= now;
      return '<div class="ev' + (nowE ? ' now' : '') + (past ? ' past' : '') + '"><b>' + span(e) + '</b><span>' + esc(e.title) +
        (e.where ? ' · ' + esc(e.where) : '') + '</span></div>';
    }).join('') + '</div>' + (next ? '<div class="next"><span class="lbl">' + ico('cal') + 'Next event</span><div class="w"><b>' + esc(next.title) +
      '</b><span>Today at ' + fmtTime(next.start) + ' · ' + relTxt(next.start) + '</span></div>' + ico('chev') + '</div>' : '');
  }
  $('#act-read').onclick = function () { tellAgenda('today'); };

  // ---------- settings ----------
  var ORIGIN = location.origin + location.pathname.replace(/index\.html$/, '').replace(/\/$/, '');
  function openSettings(focusId) {
    var sel = function (id, opts, val) {
      return '<select id="' + id + '">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (String(val) === String(o[0]) ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>';
    };
    var tog = function (id, title, sub, on) {
      return '<div class="switch"><div><b>' + title + '</b><small>' + sub + '</small></div><label class="tog"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '><i></i></label></div>';
    };
    var notifState = !('Notification' in window) ? 'Not supported here' : Notification.permission === 'granted' ? 'On' : Notification.permission === 'denied' ? 'Blocked in browser settings' : 'Off';
    var s = openSheet('<h3>Settings <button class="icon-btn" data-x>' + ico('x') + '</button></h3>' +
      '<div class="sec">Google Calendar</div>' +
      '<label class="field"><span>Your Google OAuth Client ID</span><input id="s-cid" placeholder="xxxxxxxx.apps.googleusercontent.com" value="' + esc(S.clientId) + '" autocomplete="off" spellcheck="false"></label>' +
      '<div class="row" style="gap:8px">' + (G.token() ? '<button class="btn" id="s-sync">' + ico('cloud') + 'Sync now</button><button class="btn ghost" id="s-out">Disconnect</button>' :
        '<button class="btn" id="s-in">' + ico('google') + 'Connect Google</button>') + '</div>' +
      tog('s-ev', 'Show my calendar events', 'Read-only. Nudgely never writes to your main calendar.', S.showEvents) +
      '<label class="field"><span>Extra Google alerts if I ignore a note (works when the app is closed)</span>' +
      sel('s-gn', [[0, 'None, one alert only'], [1, '1 extra alert'], [2, '2 extra alerts'], [3, '3 extra alerts']], S.googleNags) + '</label>' +
      '<details class="guide"><summary>How to set up Google (one time, about 10 min)</summary><ol>' +
      '<li>Open <code>console.cloud.google.com</code>, sign in, and create a project named <b>Nudgely</b>.</li>' +
      '<li>Go to <b>APIs &amp; Services › Library</b>, search <b>Google Calendar API</b> and press <b>Enable</b>.</li>' +
      '<li>Go to <b>Google Auth Platform</b> (or <b>OAuth consent screen</b>). Pick <b>External</b>, app name Nudgely, your email for support and contact. Save.</li>' +
      '<li>Under <b>Audience › Test users</b>, add your own Gmail address.</li>' +
      '<li>Go to <b>Clients</b> (or <b>Credentials › Create credentials › OAuth client ID</b>). Type: <b>Web application</b>.</li>' +
      '<li>Under <b>Authorised JavaScript origins</b> add <code>' + esc(location.origin) + '</code>' + (location.origin.indexOf('github.io') < 0 ? ' and <code>https://bkar81.github.io</code>' : '') + '. Leave redirect URIs empty. Create.</li>' +
      '<li>Copy the <b>Client ID</b> (ends with <code>.apps.googleusercontent.com</code>), paste it above, then press Connect Google.</li>' +
      '<li>Google shows “Google hasn\u2019t verified this app”. That\u2019s normal for your own app: press <b>Continue</b> and allow calendar access.</li>' +
      '<li>Do the same Connect on your phone and PC. Both use the same Client ID and stay in step through the <b>Nudgely</b> calendar.</li>' +
      '<li>Optional: in Google Calendar, untick <b>Nudgely</b> under My calendars to hide it. Check once that its alerts still reach your phone.</li></ol></details>' +
      tog('s-full', 'Use full calendar permission', 'Only if connecting fails with the normal permission.', S.fullScope) +
      '<div class="sec">You</div>' +
      '<label class="field"><span>What should I call you?</span><input id="s-name" placeholder="From your Google account" value="' + esc(S.name || '') + '"></label>' +
      '<div class="sec">Reminders</div>' +
      '<div class="row"><label class="field"><span>No time said? Remind me in</span>' + sel('s-def', [[5, '5 min'], [10, '10 min'], [15, '15 min'], [20, '20 min'], [30, '30 min'], [60, '1 hour']], S.defaultMinutes) + '</label>' +
      '<label class="field"><span>Nag again every</span>' + sel('s-nag', [[5, '5 min'], [10, '10 min'], [15, '15 min'], [20, '20 min'], [30, '30 min'], [60, '1 hour']], S.nagMinutes) + '</label></div>' +
      '<label class="field"><span>“Morning” means</span>' + sel('s-mh', [[6, '6 AM'], [7, '7 AM'], [8, '8 AM'], [9, '9 AM'], [10, '10 AM']], S.morningHour) + '</label>' +
      tog('s-nagdef', 'Nag new notes', 'Keep asking until I tick it off', S.nag) +
      tog('s-auto', 'Save as soon as I stop talking', 'Off: check the text first, then press send', S.autoSave) +
      '<div class="switch"><div><b>Phone / PC notifications</b><small>While Nudgely is open or in the background: ' + notifState + '</small></div><button class="btn ghost sm" id="s-notif">Turn on</button></div>' +
      '<div class="sec">Voice</div>' +
      tog('s-read', 'Read reminders aloud', 'Uses your device\u2019s built-in voice', S.readAloud) +
      tog('s-listen', 'Listen for my answer', 'Say “done”, “snooze 10 minutes” or “tomorrow”', S.listenReply) +
      '<div class="row"><label class="field"><span>Accent</span>' + sel('s-lang', [['en-IN', 'English (India)'], ['en-US', 'English (US)'], ['en-GB', 'English (UK)']], S.lang) + '</label>' +
      '<label class="field"><span>Speaking speed</span>' + sel('s-rate', [[0.85, 'Slow'], [1, 'Normal'], [1.15, 'Fast']], S.rate) + '</label></div>' +
      '<button class="btn ghost sm" id="s-test">' + ico('speaker') + 'Test voice</button>' +
      '<div class="sec">Look</div>' +
      '<label class="field"><span>Theme</span>' + sel('s-theme', [['auto', 'Match my device'], ['light', 'Light'], ['dark', 'Dark']], S.theme) + '</label>' +
      '<div class="sec">Your data</div>' +
      '<div class="row" style="gap:8px"><button class="btn ghost sm" id="s-exp">Export backup</button><button class="btn ghost sm" id="s-imp">Import backup</button><button class="btn danger sm" id="s-clr">Clear done</button></div>' +
      '<div class="about"><svg><use href="#mascot"/></svg><br><b>Nudgely</b> ' + VERSION + '<br>Made by BYK · All Rights Reserved<br>Ask for permission to reuse: bkar.dev@gmail.com</div>');
    $('[data-x]', s).onclick = function () { s.remove(); };
    var bind = function (id, key, conv) { var el = $('#' + id, s); el.onchange = function () { S[key] = el.type === 'checkbox' ? el.checked : conv ? conv(el.value) : el.value; saveSettings(); applyTheme(); render(); updatePreview(); if (key === 'showEvents') loadDay(); }; };
    bind('s-ev', 'showEvents'); bind('s-gn', 'googleNags', Number); bind('s-full', 'fullScope'); bind('s-def', 'defaultMinutes', Number); bind('s-nag', 'nagMinutes', Number);
    bind('s-mh', 'morningHour', Number); bind('s-nagdef', 'nag'); bind('s-auto', 'autoSave'); bind('s-read', 'readAloud'); bind('s-listen', 'listenReply');
    bind('s-lang', 'lang'); bind('s-rate', 'rate', Number); bind('s-theme', 'theme');
    var nm = $('#s-name', s); nm.onchange = function () { S.name = nm.value.trim(); saveSettings(); greet(); };
    var cid = $('#s-cid', s); cid.onchange = function () { S.clientId = cid.value.trim(); saveSettings(); chipIdle(); loadDay(); };
    if (focusId === true) setTimeout(function () { cid.focus(); $('details', s).open = true; }, 100);
    var bi = $('#s-in', s); if (bi) bi.onclick = function () { S.clientId = cid.value.trim(); saveSettings(); s.remove(); connect('consent'); };
    var bs = $('#s-sync', s); if (bs) bs.onclick = function () { doSync().then(loadDay); toast('Syncing…'); };
    var bo = $('#s-out', s); if (bo) bo.onclick = function () { G.signOut(); chipIdle(); loadDay(); s.remove(); toast('Disconnected. Your notes stay on this device.'); };
    $('#s-notif', s).onclick = function () {
      if (!('Notification' in window)) return toast('Notifications are not supported here');
      Notification.requestPermission().then(function (p) { toast(p === 'granted' ? 'Notifications on' : 'Notifications not allowed'); });
    };
    $('#s-test', s).onclick = function () { var w = S.readAloud; S.readAloud = true; speak('Hi! This is Nudgely. Don\u2019t forget the milk packet.'); S.readAloud = w; };
    $('#s-exp', s).onclick = function () {
      var b = new Blob([JSON.stringify({ app: 'nudgely', version: VERSION, at: new Date().toISOString(), notes: notes }, null, 2)], { type: 'application/json' });
      var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'nudgely-backup-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
    };
    $('#s-imp', s).onclick = function () {
      var f = document.createElement('input'); f.type = 'file'; f.accept = '.json,application/json';
      f.onchange = function () {
        var rd = new FileReader();
        rd.onload = function () {
          try {
            var j = JSON.parse(rd.result), c = 0;
            (j.notes || []).forEach(function (n) { if (n && n.id && n.title && !byId(n.id)) { n.dirty = true; n.eventId = null; notes.push(n); c++; } });
            store.save(); render(); scheduleSync(); toast('Imported ' + c + ' notes');
          } catch (e) { toast('That file is not a Nudgely backup'); }
        };
        rd.readAsText(f.files[0]);
      };
      f.click();
    };
    $('#s-clr', s).onclick = clearDone;
  }
  function clearDone() {
    var d = notes.filter(function (n) { return n.done; });
    if (!d.length) return toast('No done notes');
    if (!confirm('Delete ' + d.length + ' done notes on all your devices?')) return;
    d.forEach(function (n) { notes.splice(notes.indexOf(n), 1); if (n.eventId) store.addTombstone(n.eventId); });
    store.save(); render(); scheduleSync(); toast('Cleared');
  }
  $$('[data-open=settings]').forEach(function (b) { b.onclick = function () { openSettings(); }; });

  // ---------- install ----------
  var deferred = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferred = e; $('#install').classList.remove('hidden'); });
  $('#install').onclick = function () { if (!deferred) return; deferred.prompt(); deferred.userChoice.finally(function () { deferred = null; $('#install').classList.add('hidden'); }); };

  // ---------- greeting ----------
  function greet() {
    var h = new Date().getHours(), name = S.name || localStorage.getItem('nudgely.gname') || '';
    var g = h < 5 ? 'Hello' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
    $('#hello').textContent = g + (name ? ', ' + name : '') + '!';
    var open = notes.filter(function (n) { return !n.done && n.due < sod(Date.now()) + 864e5; }).length;
    $('#sub').textContent = open ? 'You have ' + open + ' thing' + (open > 1 ? 's' : '') + ' to remember today.' : 'How can I help you today?';
    $('#today-date').textContent = new Date().toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  }

  // ---------- start ----------
  applyTheme(); setListening(false); render(); greet(); chipIdle(); updatePreview(); loadDay();
  setInterval(greet, 60000);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(function () {});
  // actions from a notification tap that opened the app
  var qs = new URLSearchParams(location.search);
  if (qs.get('new')) { setTimeout(function () { input.focus(); }, 300); history.replaceState(null, '', location.pathname); }
  if (qs.get('action') && qs.get('id')) { setTimeout(function () { handleAction(qs.get('action'), qs.get('id')); }, 300); history.replaceState(null, '', location.pathname); }
  if (G.token()) doSync().then(loadDay);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { checkDue(); if (G.token()) doSync(); render(); greet(); } });
  setInterval(function () { if (G.token() && !document.hidden) doSync(); }, 120000);
  setTimeout(checkDue, 1500);
  if ('speechSynthesis' in window) speechSynthesis.getVoices();
  window.Nudgely = { notes: function () { return notes; }, add: addNote, version: VERSION };
})();
