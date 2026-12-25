/* Nudgely · © BYK. All Rights Reserved. Contact bkar.dev@gmail.com for permission to reuse. */
(function () {
  'use strict';
  var P = window.NudgeParser, G = window.NudgeGoogle;
  var VERSION = '1.1.0';
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  var MIN = 60000;

  // ---------- list actions ----------
  function submitList(fromVoice) {
    var li = $('#l-in'), t = li.value.trim(); if (!t) return;
    var l = listById(curList); if (!writable(l)) return;
    var n = addNote(t, l.id); li.value = '';
    afterAdd(n, fromVoice);
  }
  function validName(nm) { return nm.replace(/[\u00b7<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40); }
  // add or edit a category: name, icon, colour, what an item with no time becomes, and its place in the order
  function openCat(l) {
    var isNew = !l, own = isNew || (l.role === 'owner');
    var d = l || { name: '', icon: 'list', color: COLORS[lists.length % COLORS.length], mode: 'note' };
    var icon = d.icon, color = d.color;
    var s = openSheet('<h3>' + (isNew ? 'New category' : 'Edit ' + esc(d.name)) + ' <button class="icon-btn" data-x>' + ico('x') + '</button></h3>' +
      (own && !(l && l.def) ? '<label class="field"><span>Name</span><input id="c-name" maxlength="40" placeholder="Shopping list" value="' + esc(d.name) + '"></label>' : '') +
      (own ? '<div class="field"><span>Icon</span><div class="picks" id="c-icons">' + CAT_ICONS.map(function (i) {
        return '<button data-i="' + i + '" class="' + (i === icon ? 'on' : '') + '" aria-label="' + i + '">' + ico(i) + '</button>'; }).join('') + '</div></div>' +
      '<div class="field"><span>Colour</span><div class="picks colors" id="c-colors">' + COLORS.map(function (c) {
        return '<button data-c="' + c + '" class="' + (c === color ? 'on' : '') + '" style="--c:' + c + '" aria-label="Colour ' + c + '"></button>'; }).join('') + '</div></div>' +
      '<label class="field"><span>When I don\u2019t say a time</span><select id="c-mode"><option value="note"' + (d.mode !== 'remind' ? ' selected' : '') +
        '>Save it as a note or checklist item (no alert)</option><option value="remind"' + (d.mode === 'remind' ? ' selected' : '') + '>Remind me in ' + S.defaultMinutes + ' min</option></select></label>' : '') +
      (isNew ? '' : '<div class="row" style="gap:8px"><button class="btn ghost sm" data-mv="-1">Move up</button><button class="btn ghost sm" data-mv="1">Move down</button></div>') +
      '<div class="actions"><span class="grow"></span><button class="btn" data-save>' + (isNew ? 'Add category' : 'Save') + '</button></div>');
    $('[data-x]', s).onclick = function () { s.remove(); };
    $$('#c-icons button', s).forEach(function (b) { b.onclick = function () { icon = b.dataset.i; $$('#c-icons button', s).forEach(function (x) { x.classList.toggle('on', x === b); }); }; });
    $$('#c-colors button', s).forEach(function (b) { b.onclick = function () { color = b.dataset.c; $$('#c-colors button', s).forEach(function (x) { x.classList.toggle('on', x === b); }); }; });
    $$('[data-mv]', s).forEach(function (b) {
      b.onclick = function () {
        var others = lists.filter(function (x) { return !x.def; }), i = others.indexOf(l), j = i + +b.dataset.mv;
        if (l.def || j < 0 || j >= others.length) return;
        others.splice(i, 1); others.splice(j, 0, l);
        others.forEach(function (x, k) { if (x.order !== k + 1) { x.order = k + 1; if (x.role === 'owner' && x.calId) x.renameDirty = true; } });
        sortLists(); saveLists(); render(); scheduleSync(); toast('Moved');
      };
    });
    $('[data-save]', s).onclick = function () {
      var ni = $('#c-name', s), nm = ni ? validName(ni.value) : d.name;
      if (ni && !nm) return ni.focus();
      if (lists.some(function (x) { return x !== l && x.name.toLowerCase() === nm.toLowerCase(); })) return toast('You already have a category called ' + nm);
      var md = $('#c-mode', s) ? $('#c-mode', s).value : d.mode;
      if (isNew) {
        l = { id: uid(), calId: null, name: nm, role: 'owner', def: false, sort: 'time', alerts: true, icon: icon, color: color, mode: md, order: lists.length };
        lists.push(l); saveLists(); s.remove(); openList(l.id); scheduleSync();
        toast(G.token() ? 'Category added. Use Share to share it.' : 'Category added on this device.');
        return;
      }
      var changed = l.name !== nm || l.icon !== icon || l.color !== color || l.mode !== md;
      l.name = nm; l.icon = icon; l.color = color; l.mode = md; delete l.seed;
      if (changed && own && !l.def) l.renameDirty = true;
      saveLists(); s.remove(); render(); scheduleSync(); toast('Saved');
    };
  }
  function newList() { openCat(null); }
  function joinCode(code) {
    code = String(code || '').trim();
    var m = /([\w.\-]+@group\.calendar\.google\.com)/.exec(decodeURIComponent(code)); if (!m) { if (code) toast('That doesn\u2019t look like a Nudgely list code'); return false; }
    var j = store.pendingJoins(); if (j.indexOf(m[1]) < 0) j.push(m[1]); localStorage.setItem('nudgely.joins', JSON.stringify(j));
    if (G.token()) { toast('Opening the shared list…'); doSync(); } else toast('Connect Google, and the shared list will open');
    return true;
  }
  function listMenu(anchor) {
    var l = listById(curList); if (!l) return;
    closeMenu();
    var items = [];
    if (l.role === 'owner') items.push(['rename', 'edit', l.def ? 'Edit icon and colour' : 'Edit name, icon and colour']);
    else items.push(['rename', 'edit', 'Move up or down']);
    items.push(['alerts', 'bell', (l.alerts === false ? 'Turn on' : 'Turn off') + ' my alerts for this list']);
    if (l.calId || !l.def) items.push(['code', 'note', 'Copy list code']);
    if (!l.def) items.push(l.role === 'owner' ? ['del', 'trash', 'Delete this category'] : ['leave', 'x', 'Leave this shared category']);
    if (l.def || !l.calId) items = items.filter(function (x) { return x[0] !== 'code'; });
    menuEl = document.createElement('div'); menuEl.className = 'menu';
    menuEl.innerHTML = items.map(function (x) { return '<button data-m="' + x[0] + '">' + ico(x[1]) + x[2] + '</button>'; }).join('');
    placeMenu(anchor);
    menuEl.onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return; closeMenu();
      var m = b.dataset.m;
      if (m === 'rename') openCat(l);
      else if (m === 'alerts') {
        l.alerts = l.alerts === false; saveLists();
        notes.forEach(function (n) { if (n.list === l.id && !n.done && n.due != null && writable(l)) { n.dirty = true; } }); store.save(); scheduleSync();
        toast(l.alerts ? 'Alerts on for ' + l.name : 'Alerts off for ' + l.name + ' (on this account)');
      } else if (m === 'code') copyText(l.calId, 'List code copied');
      else if (m === 'del' || m === 'leave') {
        var cnt = notes.filter(function (n) { return n.list === l.id; }).length;
        if (!confirm(m === 'del' ? 'Delete the list “' + l.name + '” and its ' + cnt + ' items for everyone it is shared with? This can\u2019t be undone.'
          : 'Leave the list “' + l.name + '”? It stays with its owner; you can join again with its code.')) return;
        if (l.calId) { var q = store.pendingListDeletes(); q.push({ calId: l.calId, own: m === 'del' }); localStorage.setItem('nudgely.listdel', JSON.stringify(q)); }
        notes = notes.filter(function (n) { return n.list !== l.id; }); store.save();
        lists = lists.filter(function (x) { return x !== l; }); saveLists();
        if (captureList === l.id) captureList = 'me';
        curList = null; view = 'lists'; render(); scheduleSync();
        toast(m === 'del' ? 'List deleted' : 'You left the list');
      }
    };
  }
  function copyText(t, msg) {
    var ok = function () { toast(msg || 'Copied'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, function () { prompt('Copy this:', t); });
    else prompt('Copy this:', t);
  }
  function inviteLink(l) {
    return ORIGIN + '/?join=' + encodeURIComponent(l.calId) + (S.clientId ? '&cid=' + encodeURIComponent(S.clientId) : '');
  }

  // Share sheet. Nothing is shared until the owner types an address and confirms.
  function openShare() {
    var l = listById(curList); if (!l || l.role !== 'owner' || l.def) return;
    if (!G.token()) return toast('Connect Google first to share a list');
    if (!l.calId) { toast('Syncing the list first…'); doSync().then(function () { if (l.calId) openShare(); }); return; }
    if (!G.hasScope('acls')) return toast('Google sharing permission was not allowed. Disconnect and connect Google again, and tick all boxes.');
    var s = openSheet('<h3>Share “' + esc(l.name) + '” <button class="icon-btn" data-x>' + ico('x') + '</button></h3>' +
      '<p class="hint">The person signs in to Nudgely with their own Google account. Everyone sees the same items, order and ticks.</p>' +
      '<div class="sec">People</div><div id="sh-people"><div class="empty">Loading…</div></div>' +
      '<div class="sec">Add a person</div>' +
      '<label class="field"><span>Their Gmail address</span><input id="sh-mail" type="email" inputmode="email" autocomplete="off" placeholder="name@gmail.com"></label>' +
      '<div class="seg" id="sh-role"><button data-r="writer" class="on">' + ico('edit') + 'Can edit</button><button data-r="reader">' + ico('eye') + 'Read only</button></div>' +
      '<p class="hint" id="sh-rolehint">Can edit: add, change, delete, tick and reorder items.</p>' +
      '<div class="actions"><span class="grow"></span><button class="btn" id="sh-go">' + ico('people') + 'Share</button></div>' +
      '<div class="sec">Help them open it</div>' +
      '<p class="hint">Google emails them an invitation. You can also send them this link from your own phone; it opens Nudgely with your Client ID filled in and this list ready to join.</p>' +
      '<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn ghost sm" id="sh-link">' + ico('note') + 'Copy invite link</button>' +
      (navigator.share ? '<button class="btn ghost sm" id="sh-send">' + ico('send') + 'Share link…</button>' : '') +
      '<button class="btn ghost sm" id="sh-code">Copy list code</button></div>' +
      '<p class="hint">Before they can sign in, add their Gmail as a <b>Test user</b> in your Google Cloud project (Google Auth Platform › Audience). Steps are in Settings › How to share a list.</p>');
    $('[data-x]', s).onclick = function () { s.remove(); };
    var role = 'writer';
    $$('#sh-role button', s).forEach(function (b) {
      b.onclick = function () {
        role = b.dataset.r; $$('#sh-role button', s).forEach(function (x) { x.classList.toggle('on', x === b); });
        $('#sh-rolehint', s).textContent = role === 'writer' ? 'Can edit: add, change, delete, tick and reorder items.' : 'Read only: they see the list and get its alerts, but can\u2019t change it.';
      };
    });
    var RN = { owner: 'Owner', writer: 'Can edit', reader: 'Read only', freeBusyReader: 'Busy times only' };
    function loadPeople() {
      G.people(l.calId).then(function (ps) {
        var others = ps.filter(function (p) { return p.role !== 'owner'; });
        l.shared = others.length > 0; saveLists(); render();
        $('#sh-people', s).innerHTML = ps.map(function (p) {
          var own = p.role === 'owner';
          return '<div class="person" data-rule="' + esc(p.ruleId) + '"><span class="av">' + esc(p.email.charAt(0).toUpperCase()) + '</span><span class="em">' + esc(p.email) + '</span>' +
            (own ? '<span class="badge">Owner</span>' : '<select data-role aria-label="Access">' + ['writer', 'reader'].map(function (r) {
              return '<option value="' + r + '"' + (p.role === r ? ' selected' : '') + '>' + RN[r] + '</option>'; }).join('') +
              (p.role !== 'writer' && p.role !== 'reader' ? '<option selected>' + esc(RN[p.role] || p.role) + '</option>' : '') + '</select>' +
              '<button class="icon-btn" data-rm aria-label="Stop sharing with ' + esc(p.email) + '">' + ico('trash') + '</button>') + '</div>';
        }).join('') || '<div class="empty">Only you.</div>';
        $$('#sh-people .person', s).forEach(function (row) {
          var p = ps.filter(function (x) { return x.ruleId === row.dataset.rule; })[0]; if (!p || p.role === 'owner') return;
          var sel = $('[data-role]', row);
          sel.onchange = function () {
            if (!confirm('Change ' + p.email + ' to ' + RN[sel.value] + ' for “' + l.name + '”?')) { sel.value = p.role; return; }
            G.changeRole(l.calId, p.ruleId, sel.value).then(function () { toast('Updated'); loadPeople(); }, function (e) { toast(e.message); sel.value = p.role; });
          };
          $('[data-rm]', row).onclick = function () {
            if (!confirm('Stop sharing “' + l.name + '” with ' + p.email + '? It disappears from their Nudgely.')) return;
            G.unshare(l.calId, p.ruleId).then(function () { toast('Stopped sharing with ' + p.email); loadPeople(); }, function (e) { toast(e.message); });
          };
        });
      }, function (e) { $('#sh-people', s).innerHTML = '<div class="empty">Could not load people: ' + esc(e.message) + '</div>'; });
    }
    loadPeople();
    $('#sh-go', s).onclick = function () {
      var em = $('#sh-mail', s).value.trim().toLowerCase();
      if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}$/i.test(em)) { toast('Type a full email address'); return $('#sh-mail', s).focus(); }
      if (!confirm('Share the list “' + l.name + '” with ' + em + ' as ' + RN[role] + '?\n\nGoogle will email them an invitation to this list.')) return;
      var b = $('#sh-go', s); b.disabled = true;
      G.share(l.calId, em, role).then(function () {
        b.disabled = false; $('#sh-mail', s).value = ''; toast('Shared with ' + em); loadPeople();
      }, function (e) { b.disabled = false; toast('Could not share: ' + e.message); });
    };
    $('#sh-link', s).onclick = function () { copyText(inviteLink(l), 'Invite link copied'); };
    var sn = $('#sh-send', s); if (sn) sn.onclick = function () { navigator.share({ title: 'Nudgely list: ' + l.name, text: 'Join my Nudgely list “' + l.name + '”', url: inviteLink(l) }).catch(function () {}); };
    $('#sh-code', s).onclick = function () { copyText(l.calId, 'List code copied'); };
  }
  // owners: learn which lists are shared (for the "shared" badge), at most every 10 minutes
  var sharedCheck = 0;
  function refreshShared() {
    if (Date.now() - sharedCheck < 600000 || !G.token() || !G.hasScope('acls')) return;
    sharedCheck = Date.now();
    lists.filter(function (l) { return l.role === 'owner' && !l.def && l.calId; }).forEach(function (l) {
      G.people(l.calId).then(function (ps) { var v = ps.some(function (p) { return p.role !== 'owner'; }); if (v !== !!l.shared) { l.shared = v; saveLists(); render(); } }, function () {});
    });
  }

  // ---------- settings ----------
  var DEF = { clientId: '', defaultMinutes: 15, nagMinutes: 15, nag: true, googleNags: 2, readAloud: true, listenReply: true,
    lang: 'en-IN', theme: 'auto', name: '', morningHour: 9, showEvents: true, fullScope: false, autoSave: true, rate: 1, localVoice: true };
  var S = Object.assign({}, DEF, readJSON('nudgely.settings', {}));
  function saveSettings() { localStorage.setItem('nudgely.settings', JSON.stringify(S)); }
  function readJSON(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }

  // ---------- store ----------
  var notes = readJSON('nudgely.notes', []);
  // lists: "My notes" (private, id 'me') plus any number of lists, each its own Google calendar
  // Categories. "General" is private and lives in the "Nudgely" calendar; each other category is its own calendar,
  // so it can stay private, or be shared to edit or read only. mode: what an item with no time becomes (note / remind).
  var COLORS = ['#F26B2B', '#E8505B', '#D6457F', '#9B59D0', '#5B6CF0', '#2D8FD5', '#14A3A3', '#3AA35B', '#8DA33A', '#C9962B', '#8C6A5A', '#6B7280'];
  var CAT_ICONS = ['bell', 'list', 'cart', 'broom', 'book', 'cap', 'chart', 'wallet', 'pill', 'gym', 'food', 'home', 'car', 'phone', 'people', 'plant', 'film', 'note', 'cal', 'music'];
  var SEEDS = [['Education', 'book', '#2D8FD5'], ['Market learning', 'chart', '#3AA35B'], ['PK learning', 'cap', '#9B59D0'], ['AK classes', 'music', '#D6457F'],
    ['Shopping list', 'cart', '#F26B2B'], ['Cleaning checklist', 'broom', '#14A3A3']];
  var lists = readJSON('nudgely.lists', null);
  if (!lists) {
    lists = [{ id: 'me', name: 'General', role: 'owner', def: true, calId: null, sort: 'time', alerts: true, icon: 'bell', color: '#F26B2B', order: 0, mode: 'remind' }];
    SEEDS.forEach(function (x, i) { lists.push({ id: 'c' + i + Date.now().toString(36), name: x[0], icon: x[1], color: x[2], role: 'owner', def: false, calId: null, sort: 'time', alerts: true, order: i + 1, mode: 'note', seed: true }); });
  }
  lists.forEach(function (l, i) { if (l.order == null) l.order = i; if (!l.icon) l.icon = l.def ? 'bell' : 'list'; if (!l.color) l.color = COLORS[i % COLORS.length]; if (!l.mode) l.mode = l.def ? 'remind' : 'note'; });
  function sortLists() { lists.sort(function (a, b) { return (a.def ? -1 : 0) - (b.def ? -1 : 0) || (a.order || 0) - (b.order || 0); }); }
  sortLists();
  notes.forEach(function (n) { if (!n.list) n.list = 'me'; if (n.prio == null) n.prio = 0; if (n.order == null) n.order = n.created || 0; });
  function saveLists() { localStorage.setItem('nudgely.lists', JSON.stringify(lists)); }
  function listById(id) { for (var i = 0; i < lists.length; i++) if (lists[i].id === id) return lists[i]; return null; }
  function listOf(n) { return listById(n.list) || lists[0]; }
  function writable(l) { return !!l && (l.role === 'owner' || l.role === 'writer'); }
  function canEdit(n) { return writable(listOf(n)); }
  function myName() { return S.name || localStorage.getItem('nudgely.gname') || ''; }
  function sharedList(l) { return !!l && !l.def && (l.role !== 'owner' || l.shared); }
  var store = {
    all: function () { return notes; },
    save: function () { localStorage.setItem('nudgely.notes', JSON.stringify(notes)); },
    tombstones: function () { return readJSON('nudgely.deleted', []); },
    // a tombstone is { cal, eid } (1.0.0 kept bare event ids for the private calendar)
    addTombstone: function (n) {
      var l = listOf(n), t = store.tombstones();
      if (!n.eventId || !l.calId && !l.def) return;
      t.push({ cal: l.def ? (l.calId || localStorage.getItem('nudgely.calId')) : l.calId, eid: n.eventId });
      localStorage.setItem('nudgely.deleted', JSON.stringify(t));
    },
    clearTombstone: function (x) {
      var key = function (t) { return typeof t === 'string' ? t : t.cal + '|' + t.eid; }, k = key(x);
      localStorage.setItem('nudgely.deleted', JSON.stringify(store.tombstones().filter(function (t) { return key(t) !== k; })));
    },
    undoTombstone: function (n) {
      var l = listOf(n), cal = l.def ? (l.calId || localStorage.getItem('nudgely.calId')) : l.calId;
      localStorage.setItem('nudgely.deleted', JSON.stringify(store.tombstones().filter(function (t) {
        return typeof t === 'string' ? t !== n.eventId : !(t.eid === n.eventId && t.cal === cal);
      })));
    },
    lists: function () { return lists; },
    pendingListDeletes: function () { return readJSON('nudgely.listdel', []); },
    clearListDelete: function (x) { localStorage.setItem('nudgely.listdel', JSON.stringify(store.pendingListDeletes().filter(function (y) { return y.calId !== x.calId; }))); },
    pendingJoins: function () { return readJSON('nudgely.joins', []); },
    clearJoin: function (id) { localStorage.setItem('nudgely.joins', JSON.stringify(store.pendingJoins().filter(function (y) { return y !== id; }))); },
    listCreated: function (lid, calId) { var l = listById(lid); if (l) { l.calId = calId; saveLists(); } },
    listRenamed: function (lid) { var l = listById(lid); if (l) { delete l.renameDirty; saveLists(); } },
    applyLists: function (found, defCal) {
      var def = lists.filter(function (l) { return l.def; })[0]; def.calId = defCal; def.role = 'owner';
      var seen = {}, added = [], removed = [];
      found.forEach(function (f) {
        if (f.def) return;
        seen[f.calId] = 1;
        var l = lists.filter(function (x) { return x.calId === f.calId; })[0];
        // a category made on another device before this one synced: use the same calendar, don't make a second
        if (!l && f.role === 'owner') l = lists.filter(function (x) { return !x.calId && !x.def && x.name.toLowerCase() === f.name.toLowerCase(); })[0];
        if (!l) {
          l = { id: uid(), calId: f.calId, name: f.name, role: f.role, def: false, sort: 'time', alerts: true,
            icon: f.icon || 'list', color: f.color || COLORS[lists.length % COLORS.length], order: f.order != null ? f.order : lists.length, mode: f.mode || 'note' };
          lists.push(l);
          if (f.role !== 'owner') {
            added.push(l.name);
            // a shared category with the same name as an untouched starter category of yours replaces it
            var twin = lists.filter(function (x) { return x !== l && x.seed && x.role === 'owner' && x.name.toLowerCase() === f.name.toLowerCase() &&
              !notes.some(function (n) { return n.list === x.id; }); })[0];
            if (twin) {
              if (twin.calId) { var q = store.pendingListDeletes(); q.push({ calId: twin.calId, own: true }); localStorage.setItem('nudgely.listdel', JSON.stringify(q)); }
              lists = lists.filter(function (x) { return x !== twin; }); if (captureList === twin.id) captureList = 'auto';
            }
          }
        } else {
          l.calId = f.calId;
          if (!l.renameDirty) {
            l.name = f.name;
            if (f.icon) l.icon = f.icon; if (f.color) l.color = f.color; if (f.order != null && f.role === 'owner') l.order = f.order; if (f.mode) l.mode = f.mode;
          }
          l.role = f.role;
        }
      });
      sortLists();
      lists = lists.filter(function (l) {
        if (l.def || !l.calId || seen[l.calId]) return true;
        removed.push(l.name);
        notes = notes.filter(function (n) { return n.list !== l.id; });
        if (curList === l.id) { curList = null; if (view === 'list') view = 'lists'; }
        return false;
      });
      saveLists(); store.save();
      if (added.length) toast('New shared list: ' + added.join(', '));
      else if (removed.length) toast('No longer shared with you: ' + removed.join(', '));
    },
    markSynced: function (id, eid, updated) {
      var n = byId(id); if (!n) return;
      n.eventId = eid; if (n.updated === updated) n.dirty = false; store.save();
    },
    // merge one list's items; last edit wins
    mergeRemote: function (remote, lid) {
      var seen = {};
      remote.forEach(function (r) {
        seen[r.id] = 1;
        var l = byId(r.id);
        if (!l) { notes.push(r); return; }
        if (l.list !== lid) { if (l.dirty) return; l.list = lid; }
        if (!l.dirty && r.updated > l.updated) { var keep = { lastAlert: l.lastAlert }; Object.assign(l, r, keep); }
        if (!l.eventId) l.eventId = r.eventId;
      });
      // removed on another device, or by someone else in a shared list
      notes = notes.filter(function (n) { return n.list !== lid || seen[n.id] || n.dirty || !n.eventId; });
      store.save(); if (!dragging) render();
    }
  };
  function byId(id) { for (var i = 0; i < notes.length; i++) if (notes[i].id === id) return notes[i]; return null; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function touch(n) { n.updated = Date.now(); n.dirty = true; n.editBy = myName(); store.save(); render(); scheduleSync(); }

  // "add milk to the Home list", "put eggs on our groceries list", "high priority"
  function escRe(x) { return x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  // spoken names for a category: "shopping list", "shopping", "AK classes"; short ones (AK, PK) need "list" after them
  function spokenNames(l) {
    if (l.def) return [['general', 1], ['my notes', 0], ['personal', 1], ['private', 1]];
    var nm = l.name.toLowerCase(), out = [[nm, 0]], bare = nm.replace(/\s+(?:list|checklist|classes|class)$/, '');
    if (bare !== nm && bare.length) out.push([bare, bare.length <= 3 ? 1 : 0]);
    return out;
  }
  function pickList(text) {
    var t = ' ' + text + ' ', hit = null;
    var cands = [];
    lists.filter(writable).forEach(function (l) { spokenNames(l).forEach(function (x) { cands.push([l, x[0], x[1]]); }); });
    cands.sort(function (a, b) { return b[1].length - a[1].length; });
    cands.some(function (c) {
      var re = new RegExp('\\s(?:to|on|in|into|onto|for|under)\\s+(?:the\\s+|my\\s+|our\\s+)?' + escRe(c[1]) +
        '(?:\\s+(?:list|checklist|category))' + (c[2] ? '' : '?') + '(?=[\\s,.!?]|$)', 'i');
      var m = re.exec(t); if (!m) return false;
      hit = { list: c[0], text: (t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim() };
      return true;
    });
    return hit;
  }
  // no category said: guess one from the words
  var KW = {
    'shopping': /\b(milk|buy|grocer\w*|vegetables?|fruits?|bread|eggs?|rice|oil|sugar|atta|dal|soap|shampoo|packet|kg|litre|curd|onions?|tomato\w*|potato\w*)\b/,
    'cleaning': /\b(clean\w*|wash\w*|sweep\w*|mop\w*|dust\w*|laundry|dishes|vacuum|bathroom|toilet|fridge|declutter)\b/,
    'education': /\b(study|studies|homework|exam\w*|assignment\w*|school|revis\w*|syllabus|chapter|lesson|project work|test paper)\b/,
    'market': /\b(stocks?|trading|trade|nifty|sensex|chart\w*|candle\w*|options?|futures|tradingview|share market|swing|intraday)\b/
  };
  var GENERIC = { list: 1, checklist: 1, learning: 1, classes: 1, class: 1, notes: 1, category: 1, the: 1, and: 1, my: 1 };
  function guessList(text) {
    var t = ' ' + text.toLowerCase() + ' ', best = null, bestScore = 0, tie = false;
    lists.filter(function (l) { return writable(l) && !l.def; }).forEach(function (l) {
      var score = 0, nm = l.name.toLowerCase();
      Object.keys(KW).forEach(function (k) { if (nm.indexOf(k) > -1) { var m = t.match(new RegExp(KW[k].source, 'g')); if (m) score += m.length * 2; } });
      nm.split(/\s+/).forEach(function (w) { if (!GENERIC[w] && w.length >= 4 && new RegExp('\\b' + escRe(w) + '\\b').test(t)) score += 3; });
      if (score > bestScore) { best = l; bestScore = score; tie = false; } else if (score && score === bestScore) tie = true;
    });
    return tie ? null : best;
  }
  function pickPrio(text) {
    var p = 0, t = text.replace(/\s*[,-]?\s*\b(?:(high|top|urgent)\s+priority|(urgent(?:ly)?)|(medium|normal)\s+priority|(low)\s+priority)\b/i, function (m, a, b, c, d) {
      p = a || b ? 3 : c ? 2 : d ? 1 : 0; return ' ';
    });
    return { prio: p, text: t.replace(/\s+/g, ' ').trim() };
  }
  // listId: the category page you're on; captureList: the "Saving to" choice ('auto' = guess)
  function understand(text, listId) {
    var lh = pickList(text), guessed = false, l = lh ? lh.list : listById(listId);
    if (!l && captureList !== 'auto') l = listById(captureList);
    if (!l) { l = guessList(text); guessed = !!l; }
    if (!l || !writable(l)) { l = lists[0]; guessed = false; }
    var pr = pickPrio(lh ? lh.text : text);
    var asked = /^\s*(?:hey nudgely,?\s+)?(?:please\s+)?(remind|nudge|ping|alert)\s+me\b/i.test(pr.text);
    var asNote = /^\s*(?:note|checklist|list)\s*[:-]/i.test(pr.text);
    var r = P.parse(pr.text.replace(/^\s*(?:note|checklist|list)\s*[:-]\s*/i, ''), { defaultMinutes: S.defaultMinutes, morningHour: S.morningHour });
    // two kinds: a reminder (has a time, nudges you) or a note / checklist item (no alert)
    var timed = r.hadTime || r.hadDate || !!r.repeat || asked || (!asNote && l.mode === 'remind');
    return { title: r.title, due: timed ? +r.due : null, repeat: r.repeat || null, prio: pr.prio, list: l, hadTime: r.hadTime, hadDate: r.hadDate,
      voiceList: !!lh, guessed: guessed };
  }
  function maxOrder(lid) { var m = 0; notes.forEach(function (n) { if (n.list === lid && n.order > m) m = n.order; }); return m; }
  function addNote(text, listId) {
    var r = understand(text, listId);
    var n = { id: uid(), title: r.title, due: r.due, repeat: r.repeat, done: false, doneAt: null, nag: r.due != null && S.nag,
      notes: '', created: Date.now(), updated: Date.now(), dirty: true, eventId: null, lastAlert: null,
      list: r.list.id, prio: r.prio, order: Math.max(Date.now(), maxOrder(r.list.id) + 1000), by: myName(), doneBy: '' };
    delete r.list.seed; saveLists();
    notes.push(n); touch(n);
    return n;
  }
  function markDone(n) {
    if (!canEdit(n)) return toast('This list is read only');
    if (n.repeat && n.due != null) {
      var nx = P.nextRepeat(n.due, n.repeat);
      if (nx) {
        var prev = n.due; n.due = +nx; n.lastAlert = null; touch(n);
        toast('Done. Next one ' + fmtWhen(n.due), function () { n.due = prev; touch(n); }); return;
      }
    }
    n.done = true; n.doneAt = Date.now(); n.doneBy = myName(); touch(n);
    toast('Marked done', function () { n.done = false; n.doneAt = null; n.doneBy = ''; touch(n); });
  }
  function snooze(n, minutes, at) {
    if (!canEdit(n)) return;
    n.due = at ? +at : Date.now() + minutes * MIN; n.lastAlert = null; n.done = false; touch(n);
    toast('Snoozed till ' + fmtWhen(n.due));
  }
  function removeNote(n) {
    if (!canEdit(n)) return toast('This list is read only');
    var idx = notes.indexOf(n); if (idx < 0) return;
    notes.splice(idx, 1); store.addTombstone(n); store.save(); render(); scheduleSync();
    toast('Deleted', function () {
      if (n.eventId) store.undoTombstone(n);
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
  function fmtWhen(t) { return t == null ? 'No reminder' : dayLabel(t) + ', ' + fmtTime(t); }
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
  var view = 'home', query = '', curList = null, captureList = localStorage.getItem('nudgely.capture') || 'auto', dragging = false, homeCat = 'all';
  var ICONS = [[/milk|buy|grocer|shop|vegetable|fruit|market|order|bread|egg/, 'cart'], [/medicin|tablet|pill|doctor|dentist|hospital|clinic/, 'pill'],
    [/call|phone|ring|whatsapp/, 'phone'], [/meet|team|standup|review|interview|parents?|family|friend/, 'people'],
    [/study|read|book|assignment|homework|exam|revise|class|tuition|learn/, 'book'], [/workout|gym|exercise|walk|run|yoga|cycle|ride/, 'gym'],
    [/pay|bill|rent|bank|emi|loan|fee|insurance|tax|recharge/, 'wallet'], [/water|plant|garden/, 'plant'], [/movie|film|watch|show|match/, 'film'],
    [/lunch|dinner|breakfast|cook|food|eat|tea|coffee/, 'food'], [/car|bike|service|petrol|fuel|drive|pick ?up|drop/, 'car']];
  function iconFor(t) { t = String(t).toLowerCase(); for (var i = 0; i < ICONS.length; i++) if (ICONS[i][0].test(t)) return ICONS[i][1]; return 'bell'; }
  function views() {
    var now = Date.now(), endToday = sod(now) + 864e5, q = query.toLowerCase();
    var c = function (n) { return homeCat === 'all' || n.list === homeCat; };
    var f = function (n) { return c(n) && (!q || (n.title + ' ' + (n.notes || '')).toLowerCase().indexOf(q) > -1); };
    var open = notes.filter(function (n) { return !n.done && n.due != null && c(n); });
    return {
      today: open.filter(function (n) { return n.due < endToday; }).sort(function (a, b) { return a.due - b.due; }),
      upcoming: open.filter(function (n) { return n.due >= endToday && f(n); }).sort(function (a, b) { return a.due - b.due; }),
      done: notes.filter(function (n) { return n.done && f(n); }).sort(function (a, b) { return (b.doneAt || 0) - (a.doneAt || 0); }),
      upcomingAll: open.filter(function (n) { return n.due >= endToday; }).length
    };
  }
  function nothing(title, text) { return '<div class="nothing"><svg><use href="#mascot"/></svg><b>' + title + '</b>' + text + '</div>'; }
  function listTag(n) { var l = listOf(n); return l.def ? '' : '<span class="ltag" style="--c:' + esc(l.color) + '">' + ico(sharedList(l) ? 'people' : l.icon || 'list') + esc(l.name) + '</span>'; }
  function render() {
    if (dragging) return;
    var now = Date.now(), L = views();
    $$('[data-view]').forEach(function (b) { if (b.tagName === 'BUTTON') b.classList.toggle('on', b.dataset.view === view); });
    $$('section.view').forEach(function (v) { v.classList.toggle('hidden', v.dataset.view !== view); });
    $$('[data-count=upcoming]').forEach(function (e) { e.textContent = L.upcomingAll || ''; });
    $('#today-badge').textContent = L.today.length + (L.today.length === 1 ? ' item' : ' items');
    // today rows
    $('#today-list').innerHTML = L.today.length ? L.today.map(function (n) {
      var over = n.due < now;
      return '<div class="row-n' + (over ? ' over' : '') + '" data-id="' + n.id + '"><span class="tpill">' + fmtTime(n.due) + '</span>' +
        '<div class="tt" data-act="edit">' + prioDot(n) + esc(n.title) + '<small>' + (over ? 'Due ' + relTxt(n.due) : relTxt(n.due)) + (n.repeat ? ' · ' + repTxt(n.repeat) : '') + listTag(n) + '</small></div>' +
        (canEdit(n) ? '<button class="okb" data-act="done" aria-label="Mark done">' + ico('check') + '</button>' +
        '<button class="snzb" data-act="snooze" aria-label="Snooze">' + ico('snooze') + '<span>Snooze</span></button>' : '<span class="ro">' + ico('eye') + 'Read only</span>') + '</div>';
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
              '<div class="b" data-act="edit"><b>' + prioDot(n) + esc(n.title) + '</b><span>' + ico('clock') + (n.due == null ? 'No reminder' : fmtTime(n.due)) +
              (n.repeat ? ' <em>· ' + repTxt(n.repeat) + '</em>' : '') + (n.notes ? ' <em>· note</em>' : '') + listTag(n) +
              (isDone && n.doneBy && sharedList(listOf(n)) ? ' <em>· ticked by ' + esc(n.doneBy) + '</em>' : '') + '</span></div>' +
              (canEdit(n) ? '<button class="okc" data-act="done" aria-label="' + (isDone ? 'Mark not done' : 'Mark done') + '">' + ico('check') + '</button>' +
              (isDone ? '<button class="snc" data-act="del" aria-label="Delete">' + ico('trash') + '</button>' :
                '<button class="snc" data-act="snooze" aria-label="Snooze">' + ico('snooze') + '</button>') : '<span class="ro">' + ico('eye') + 'Read only</span>') + '</div>';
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
    renderLists(); renderList(); renderTarget();
    if ($('#hello')) greet();
  }

  // ---------- lists view ----------
  var PRIO = ['None', 'Low', 'Medium', 'High'];
  function prioDot(n) { return n.prio ? '<i class="pd p' + n.prio + '" title="' + PRIO[n.prio] + ' priority"></i>' : ''; }
  function roleTxt(l) {
    if (l.def) return 'Private · reminders by default';
    if (l.role === 'owner') return l.shared ? 'Shared by you' : 'Private · not shared';
    if (l.role === 'writer') return 'Shared with you · can edit';
    return 'Shared with you · read only';
  }
  function renderLists() {
    var box = $('#lists-grid'); if (!box) return;
    box.innerHTML = lists.map(function (l) {
      var open = notes.filter(function (n) { return n.list === l.id && !n.done; }).length;
      var done = notes.filter(function (n) { return n.list === l.id && n.done; }).length;
      return '<button class="lcard" data-list="' + l.id + '" style="--c:' + esc(l.color) + '"><span class="tile">' + ico(l.icon || 'list') + '</span>' +
        '<span class="b"><b>' + esc(l.name) + '</b><small>' + (sharedList(l) ? ico('people') : l.role === 'owner' ? ico('lock') : '') + roleTxt(l) + '</small></span>' +
        '<span class="cnt"><b>' + open + '</b><small>' + (done ? done + ' ticked' : 'open') + '</small></span>' + ico('chev') + '</button>';
    }).join('');
  }
  function sorted(l, arr) {
    var by = l.sort || 'time';
    return arr.slice().sort(function (a, b) {
      if (by === 'manual') return (a.order || 0) - (b.order || 0);
      if (by === 'prio' && (b.prio || 0) !== (a.prio || 0)) return (b.prio || 0) - (a.prio || 0);
      var ad = a.due == null ? Infinity : a.due, bd = b.due == null ? Infinity : b.due;
      return ad - bd || (a.order || 0) - (b.order || 0);
    });
  }
  function itemRow(n, l, manual) {
    var ed = writable(l), meta = [];
    meta.push(n.due == null ? '' : (n.due < Date.now() && !n.done ? 'Due ' + relTxt(n.due) : fmtWhen(n.due)));
    if (n.repeat) meta.push(repTxt(n.repeat));
    if (sharedList(l) && n.by) meta.push('added by ' + esc(n.by));
    if (n.done && sharedList(l) && n.doneBy) meta.push('ticked by ' + esc(n.doneBy));
    meta = meta.filter(Boolean);
    return '<div class="lrow' + (n.done ? ' done' : '') + '" data-id="' + n.id + '">' +
      (manual && ed && !n.done ? '<span class="grip" aria-label="Drag to reorder">' + ico('grip') + '</span>' : '') +
      (ed ? '<button class="cb" data-act="done" aria-label="' + (n.done ? 'Mark not done' : 'Mark done') + '">' + ico('check') + '</button>' : '') +
      '<div class="tt" data-act="edit">' + prioDot(n) + esc(n.title) + (meta.length ? '<small>' + meta.join(' · ') + '</small>' : '') + '</div>' +
      (ed && !n.done ? '<button class="flag p' + (n.prio || 0) + '" data-act="prio" aria-label="Priority: ' + PRIO[n.prio || 0] + '">' + ico('flag') + '</button>' : '') + '</div>';
  }
  function renderList() {
    var sec = $('section[data-view=list]'); if (!sec) return;
    var l = listById(curList); if (!l) { if (view === 'list') { view = 'lists'; render(); } return; }
    var ed = writable(l), items = notes.filter(function (n) { return n.list === l.id; });
    var open = sorted(l, items.filter(function (n) { return !n.done; })), done = items.filter(function (n) { return n.done; }).sort(function (a, b) { return (b.doneAt || 0) - (a.doneAt || 0); });
    $('#l-name').textContent = l.name;
    $('#l-role').textContent = roleTxt(l);
    $('#l-share').classList.toggle('hidden', !(l.role === 'owner' && !l.def));
    $('#l-add').classList.toggle('hidden', !ed);
    $('#l-ro').classList.toggle('hidden', ed);
    $('#l-in').placeholder = 'Add to ' + l.name + (l.def ? '' : ' (say a time to get a reminder)');
    $$('#l-sort button').forEach(function (b) { b.classList.toggle('on', b.dataset.sort === (l.sort || 'time')); });
    var manual = (l.sort || 'time') === 'manual';
    $('#l-items').innerHTML = (open.length ? '<div class="lbox">' + open.map(function (n) { return itemRow(n, l, manual); }).join('') + '</div>' :
      nothing(ed ? 'Nothing here yet' : 'Nothing here yet', ed ? 'Type or say what to add.' : 'Items added by the owner show up here.')) +
      (done.length ? '<details class="ticked"' + (l._showDone ? ' open' : '') + '><summary>Ticked (' + done.length + ')</summary><div class="lbox">' +
        done.map(function (n) { return itemRow(n, l, false); }).join('') + '</div></details>' : '');
    var dt = $('#l-items details'); if (dt) dt.ontoggle = function () { l._showDone = dt.open; };
    bindDrag(l);
  }
  function openList(id) { curList = id; view = 'list'; render(); window.scrollTo && window.scrollTo(0, 0); }
  document.addEventListener('click', function (e) {
    var c = e.target.closest('[data-list]'); if (c && !c.closest('.scrim') && !c.closest('.menu')) openList(c.dataset.list);
  });

  // drag to reorder (My order); the new order is saved on every device that shares the list
  function bindDrag(l) {
    $$('#l-items .grip').forEach(function (g) {
      g.onpointerdown = function (e) {
        e.preventDefault();
        var row = g.closest('.lrow'), box = row.parentNode; dragging = true; row.classList.add('dragging');
        try { g.setPointerCapture(e.pointerId); } catch (x) {}
        g.onpointermove = function (ev) {
          var under = document.elementFromPoint(ev.clientX, ev.clientY), tr = under && under.closest('.lrow');
          if (!tr || tr === row || tr.parentNode !== box) return;
          var r = tr.getBoundingClientRect();
          box.insertBefore(row, ev.clientY < r.top + r.height / 2 ? tr : tr.nextSibling);
        };
        g.onpointerup = g.onpointercancel = function () {
          g.onpointermove = g.onpointerup = g.onpointercancel = null; row.classList.remove('dragging'); dragging = false;
          var changed = false;
          $$('.lrow', box).forEach(function (r, i) {
            var n = byId(r.dataset.id); if (!n) return;
            var o = (i + 1) * 1000; if (n.order !== o) { n.order = o; n.updated = Date.now(); n.dirty = true; n.editBy = myName(); changed = true; }
          });
          if (changed) { store.save(); scheduleSync(); }
          render();
        };
      };
    });
  }
  function cyclePrio(n) { if (!canEdit(n)) return; n.prio = ((n.prio || 0) + 1) % 4; touch(n); toast('Priority: ' + PRIO[n.prio]); }

  // where a new note goes (voice can change it: "add milk to the Home list")
  function catIcon(l) { return '<span class="cdot" style="--c:' + esc(l.color || '#F26B2B') + '">' + ico(l.icon || 'list') + '</span>'; }
  function renderTarget() {
    var b = $('#target'); if (!b) return;
    var l = captureList === 'auto' ? null : listById(captureList);
    if (captureList !== 'auto' && (!l || !writable(l))) { captureList = 'auto'; l = null; }
    b.innerHTML = (l ? catIcon(l) : ico('tag')) + '<span>Saving to <b>' + (l ? esc(l.name) : 'Auto (guess the category)') + '</b></span>' + ico('chev');
    // category filter chips on Today and Upcoming
    var chips = '<button class="cchip' + (homeCat === 'all' ? ' on' : '') + '" data-cat="all">All</button>' + lists.map(function (x) {
      var cnt = notes.filter(function (n) { return n.list === x.id && !n.done; }).length;
      return '<button class="cchip' + (homeCat === x.id ? ' on' : '') + '" data-cat="' + x.id + '" style="--c:' + esc(x.color) + '">' + ico(x.icon) + esc(x.name) + (cnt ? '<i>' + cnt + '</i>' : '') + '</button>';
    }).join('');
    $$('.catbar').forEach(function (cb) { cb.innerHTML = chips; });
    if (homeCat !== 'all' && !listById(homeCat)) homeCat = 'all';
  }
  document.addEventListener('click', function (e) {
    var c = e.target.closest('[data-cat]'); if (!c) return;
    homeCat = c.dataset.cat; render();
  });
  // pick a category: for "Saving to", or to move one item ("Change" on the toast)
  function catMenu(anchor, cur, withAuto, cb) {
    closeMenu();
    var ls = lists.filter(writable);
    menuEl = document.createElement('div'); menuEl.className = 'menu';
    menuEl.innerHTML = (withAuto ? '<button data-t="auto">' + ico('tag') + 'Auto (guess)' + (cur === 'auto' ? ' ✓' : '') + '</button><hr>' : '') +
      ls.map(function (l) { return '<button data-t="' + l.id + '">' + catIcon(l) + esc(l.name) + (sharedList(l) ? ' · shared' : '') + (l.id === cur ? ' ✓' : '') + '</button>'; }).join('');
    placeMenu(anchor);
    menuEl.onclick = function (e) { var b = e.target.closest('button'); if (!b) return; closeMenu(); cb(b.dataset.t); };
  }
  function targetMenu(anchor) {
    catMenu(anchor, captureList, true, function (id) { captureList = id; localStorage.setItem('nudgely.capture', id); render(); updatePreview(); });
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'), it = e.target.closest('[data-id]'); if (!b || !it || b.closest('.scrim')) return;
    var n = byId(it.dataset.id); if (!n) return;
    var a = b.dataset.act;
    if (a === 'done') { if (!canEdit(n)) return; if (n.done) { n.done = false; n.doneAt = null; n.doneBy = ''; touch(n); toast('Moved back to your list'); } else markDone(n); }
    else if (a === 'edit') openEdit(n);
    else if (a === 'del') removeNote(n);
    else if (a === 'snooze') snoozeMenu(n, b);
    else if (a === 'prio') cyclePrio(n);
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
  function placeMenu(anchor) {
    document.body.appendChild(menuEl);
    var r = anchor.getBoundingClientRect(), w = Math.max(220, menuEl.offsetWidth);
    menuEl.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px';
    var top = r.bottom + 6; if (top + menuEl.offsetHeight > innerHeight - 8) top = Math.max(8, r.top - menuEl.offsetHeight - 6);
    menuEl.style.top = top + 'px';
  }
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
    placeMenu(anchor);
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

  function openEdit(n, listId) {
    var isNew = !n;
    if (isNew) {
      var tl = listById(listId) || listById(captureList) || lists[0]; if (!writable(tl)) tl = lists[0];
      n = { id: uid(), title: '', due: tl.def ? Date.now() + S.defaultMinutes * MIN : null, repeat: null, done: false, doneAt: null, nag: tl.def && S.nag,
        notes: '', created: Date.now(), updated: Date.now(), dirty: true, eventId: null, lastAlert: null, list: tl.id, prio: 0, order: maxOrder(tl.id) + 1000, by: myName(), doneBy: '' };
    }
    var L0 = listOf(n);
    if (!isNew && !writable(L0)) return viewOnly(n);
    var hasDue = n.due != null, dueVal = hasDue ? n.due : Date.now() + S.defaultMinutes * MIN;
    var wl = lists.filter(writable);
    var s = openSheet('<h3>' + (isNew ? 'New note' : 'Edit note') + ' <button class="icon-btn" data-x>' + ico('x') + '</button></h3>' +
      '<label class="field"><span>What to remember</span><input id="e-title" placeholder="Buy a milk packet" value="' + esc(n.title) + '"></label>' +
      '<div class="row"><label class="field"><span>List</span><select id="e-list">' + wl.map(function (l) {
        return '<option value="' + l.id + '"' + (l.id === n.list ? ' selected' : '') + '>' + esc(l.name) + (sharedList(l) ? ' (shared)' : '') + '</option>'; }).join('') + '</select></label>' +
      '<label class="field"><span>Priority</span><select id="e-prio">' + PRIO.map(function (p, i) {
        return '<option value="' + i + '"' + ((n.prio || 0) === i ? ' selected' : '') + '>' + p + '</option>'; }).join('') + '</select></label></div>' +
      '<div class="switch"><div><b>Remind me</b><small>Off: just keep it on the list, no alert</small></div><label class="tog"><input type="checkbox" id="e-has"' + (hasDue ? ' checked' : '') + '><i></i></label></div>' +
      '<div id="e-timebox"' + (hasDue ? '' : ' class="hidden"') + '>' +
      '<label class="field"><span>When</span><input id="e-when" type="datetime-local" value="' + toLocalInput(dueVal) + '"></label>' +
      '<div class="quick">' + [['+15 min', 15], ['+1 hour', 60], ['Tonight 8 PM', 'tonight'], ['Tomorrow 9 AM', 'tm'], ['Next Monday', 'mon']].map(function (q) {
        return '<button data-q="' + q[1] + '">' + q[0] + '</button>'; }).join('') + '</div>' +
      '<div class="row"><label class="field"><span>Repeat</span><select id="e-rep">' +
      [['', 'Never'], ['daily', 'Every day'], ['weekdays', 'Weekdays'], ['weekly', 'Every week'], ['monthly', 'Every month'], ['30m', 'Every 30 min'], ['60m', 'Every hour'], ['120m', 'Every 2 hours']].map(function (o) {
        return '<option value="' + o[0] + '"' + ((n.repeat || '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') +
      (n.repeat && !REP[n.repeat] && ['30m', '60m', '120m'].indexOf(n.repeat) < 0 ? '<option value="' + n.repeat + '" selected>' + repTxt(n.repeat) + '</option>' : '') +
      '</select></label></div>' +
      '<div class="switch"><div><b>Nag me</b><small>Ask again every ' + S.nagMinutes + ' min until I tick it off</small></div><label class="tog"><input type="checkbox" id="e-nag"' + (n.nag ? ' checked' : '') + '><i></i></label></div>' +
      '</div>' +
      '<label class="field"><span>Notes</span><textarea id="e-notes" placeholder="Optional details">' + esc(n.notes || '') + '</textarea></label>' +
      (sharedList(L0) && !isNew ? '<p class="who">' + whoLine(n) + '</p>' : '') +
      '<div class="actions">' + (isNew ? '' : '<button class="btn danger" data-del>' + ico('trash') + 'Delete</button>') + '<span class="grow"></span>' +
      (isNew ? '' : n.done ? '<button class="btn ghost" data-undone>Not done</button>' : '<button class="btn ghost" data-done>' + ico('check') + 'Done</button>') +
      '<button class="btn" data-save>Save</button></div>');
    $('[data-x]', s).onclick = function () { s.remove(); };
    $('#e-has', s).onchange = function () { $('#e-timebox', s).classList.toggle('hidden', !this.checked); if (this.checked && !hasDue) $('#e-nag', s).checked = S.nag; };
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
      var t = $('#e-title', s).value.trim(), w = Date.parse($('#e-when', s).value), on = $('#e-has', s).checked;
      if (!t) return $('#e-title', s).focus();
      n.title = t;
      if (!on) { n.due = null; n.repeat = null; n.nag = false; n.lastAlert = null; }
      else {
        if (isNaN(w)) w = dueVal;
        if (w !== n.due) { n.due = w; n.lastAlert = null; }
        n.repeat = $('#e-rep', s).value || null; n.nag = $('#e-nag', s).checked;
      }
      n.notes = $('#e-notes', s).value.trim(); n.prio = +$('#e-prio', s).value || 0;
      var lid = $('#e-list', s).value;
      if (isNew) { n.list = lid; n.order = maxOrder(lid) + 1000; notes.push(n); touch(n); }
      else if (lid !== n.list) moveNote(n, lid); else touch(n);
      s.remove(); toast('Saved · ' + fmtWhen(n.due) + (listOf(n).def ? '' : ' · ' + listOf(n).name));
    };
    if (isNew) setTimeout(function () { $('#e-title', s).focus(); }, 150);
    var dl = $('[data-del]', s); if (dl) dl.onclick = function () { s.remove(); removeNote(n); };
    var d1 = $('[data-done]', s); if (d1) d1.onclick = function () { s.remove(); markDone(n); };
    var d2 = $('[data-undone]', s); if (d2) d2.onclick = function () { n.done = false; n.doneAt = null; n.doneBy = ''; s.remove(); touch(n); };
  }
  function whoLine(n) {
    var w = [];
    if (n.by) w.push('Added by ' + esc(n.by));
    if (n.editBy && n.editBy !== n.by) w.push('last changed by ' + esc(n.editBy));
    if (n.done && n.doneBy) w.push('ticked by ' + esc(n.doneBy));
    return w.join(' · ');
  }
  // items in a read-only list: show, don't edit
  function viewOnly(n) {
    var l = listOf(n);
    var s = openSheet('<h3>' + esc(l.name) + ' <button class="icon-btn" data-x>' + ico('x') + '</button></h3>' +
      '<div class="ro-note">' + ico('eye') + 'This list is shared with you as read only.</div>' +
      '<p class="ro-title">' + prioDot(n) + esc(n.title) + '</p>' +
      '<p class="ro-meta">' + ico('clock') + esc(fmtWhen(n.due)) + (n.repeat ? ' · ' + repTxt(n.repeat) : '') + (n.prio ? ' · ' + PRIO[n.prio] + ' priority' : '') + (n.done ? ' · done' : '') + '</p>' +
      (n.notes ? '<p class="ro-notes">' + esc(n.notes) + '</p>' : '') +
      (whoLine(n) ? '<p class="who">' + whoLine(n) + '</p>' : '') +
      '<div class="actions"><span class="grow"></span><button class="btn" data-x2>Close</button></div>');
    $('[data-x]', s).onclick = $('[data-x2]', s).onclick = function () { s.remove(); };
  }

  // ---------- toast ----------
  var toastT = null;
  function toast(msg, undo, more) {
    var old = $('.toast'); if (old) old.remove(); clearTimeout(toastT);
    var t = document.createElement('div'); t.className = 'toast';
    t.innerHTML = '<span>' + esc(msg) + '</span>' + (more ? '<button data-more>' + esc(more.label) + '</button>' : '') + (undo ? '<button data-undo>Undo</button>' : '');
    if (undo) $('[data-undo]', t).onclick = function () { t.remove(); undo(); };
    if (more) $('[data-more]', t).onclick = function (e) { more.fn(e.target); t.remove(); };
    document.body.appendChild(t); toastT = setTimeout(function () { t.remove(); }, undo || more ? 7000 : 3500);
  }

  // ---------- speech ----------
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var rec = null, listening = false;
  // On-device voice: newer Chrome can turn speech to text on the device itself (works offline).
  // localVoice: 'available' | 'downloadable' | 'downloading' | 'unavailable' | 'unknown'
  var localVoice = 'unknown';
  function checkLocalVoice() {
    if (!SR || typeof SR.available !== 'function') { localVoice = 'unavailable'; return Promise.resolve(localVoice); }
    try {
      return Promise.resolve(SR.available({ langs: [S.lang], processLocally: true })).then(function (st) { localVoice = st || 'unavailable'; return localVoice; },
        function () { localVoice = 'unavailable'; return localVoice; });
    } catch (e) { localVoice = 'unavailable'; return Promise.resolve(localVoice); }
  }
  function installLocalVoice() {
    if (!SR || typeof SR.install !== 'function') return Promise.reject(new Error('This browser can\u2019t download offline voice'));
    localVoice = 'downloading';
    return Promise.resolve(SR.install({ langs: [S.lang], processLocally: true })).then(function (ok) { return checkLocalVoice().then(function () { return ok; }); });
  }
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
    var local = false;
    if (localVoice === 'available' && S.localVoice !== false) { try { r.processLocally = true; local = true; } catch (e) {} }
    var final = '';
    r.onresult = function (e) {
      var interim = '';
      for (var i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) final += e.results[i][0].transcript; else interim += e.results[i][0].transcript;
      }
      opts.onText && opts.onText((final + ' ' + interim).trim());
    };
    r.onerror = function (e) {
      // on-device voice not usable after all: fall back to the normal way next time
      if (local && (e.error === 'language-not-supported' || e.error === 'service-not-allowed')) { localVoice = 'unavailable'; opts.onError && opts.onError('local-failed'); return; }
      opts.onError && opts.onError(e.error);
    };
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
    if (!SR) { if (view === 'list') $('#l-in').focus(); else showTyping(); toast('Voice input needs Chrome or Edge'); return; }
    if (!navigator.onLine && localVoice !== 'available') {
      if (view === 'list') $('#l-in').focus(); else showTyping();
      toast('You\u2019re offline. Type it, or use your keyboard\u2019s mic' + (localVoice === 'downloadable' ? '. You can download offline voice in Settings.' : '.'));
      return;
    }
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
    $('[data-kbd]', lsheet).onclick = function () {
      cancelled = true; var t = $('#l-text', lsheet).textContent; if (rec) try { rec.abort(); } catch (e) {} closeListen();
      if (view === 'list') { $('#l-in').value = t; $('#l-in').focus(); return; }
      input.value = t; updatePreview(); showTyping();
    };
    setListening(true);
    listen({
      onText: function (t) {
        if (!lsheet) return;
        $('#l-text', lsheet).textContent = t;
        $('#l-pv', lsheet).innerHTML = previewHtml(t);
      },
      onError: function (err) {
        if (err === 'not-allowed' || err === 'service-not-allowed') { closeListen(); toast('Allow the microphone for this site to use voice'); }
        else if (err === 'network') { closeListen(); toast('Voice needs internet here. You can type instead.'); if (view !== 'list') showTyping(); }
        else if (err === 'local-failed') { closeListen(); toast('Offline voice isn\u2019t ready for this language. Tap the mic again to use online voice.'); }
        else if (err !== 'no-speech' && err !== 'aborted') toast('Could not hear that (' + err + ')');
      },
      onEnd: function (t) {
        closeListen();
        if (cancelled) return;
        if (!t) { toast('I didn\u2019t catch that. Tap the mic and try again.'); return; }
        if (view === 'list') { var li = $('#l-in'); li.value = t; if (S.autoSave) submitList(true); else li.focus(); return; }
        input.value = t; updatePreview();
        if (S.autoSave) submit(true); else showTyping();
      }
    });
  };
  function submit(fromVoice) {
    var t = input.value.trim(); if (!t) return;
    var qy = P.isQuery(t);
    if (qy) { input.value = ''; updatePreview(); tellAgenda(qy.when); return; }
    var n = addNote(t, view === 'list' ? curList : null);
    input.value = ''; updatePreview();
    afterAdd(n, fromVoice);
    if (view === 'done') { view = n.due == null ? 'lists' : n.due < sod(Date.now()) + 864e5 ? 'home' : 'upcoming'; render(); }
  }
  function afterAdd(n, fromVoice) {
    var l = listOf(n);
    toast('Got it · ' + n.title + ' · ' + l.name + ' · ' + (n.due == null ? 'note' : fmtWhen(n.due)), function () { removeNoteSilent(n); },
      { label: 'Change', fn: function (btn) { catMenu(btn, n.list, false, function (id) { moveNote(n, id); }); } });
    if (fromVoice) speak(n.due == null ? 'Okay. Added to ' + l.name + '.' : 'Okay. I\u2019ll remind you ' + spokenWhen(n.due) + (l.def ? '' : ', in ' + l.name) + '.');
  }
  function removeNoteSilent(n) { var i = notes.indexOf(n); if (i < 0) return; notes.splice(i, 1); store.addTombstone(n); store.save(); render(); scheduleSync(); }
  // move an item to another list: remove it from the old list's calendar, add it to the new one
  function moveNote(n, lid) {
    var to = listById(lid); if (!to || to.id === n.list || !writable(to) || !canEdit(n)) return;
    store.addTombstone(n); n.eventId = null; n.list = to.id; n.order = maxOrder(to.id) + 1000; delete to.seed; saveLists();
    if (to.def && n.due == null) { n.due = Date.now() + S.defaultMinutes * MIN; n.nag = S.nag; }
    touch(n); toast('Moved to ' + to.name);
  }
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
    var r = understand(t, view === 'list' ? curList : null);
    return '<span class="pill">' + ico(iconFor(r.title)) + esc(r.title) + '</span><span class="pill">' + ico('clock') + esc(fmtWhen(r.due)) + '</span>' +
      (r.list.def && !r.voiceList ? '' : '<span class="pill">' + ico(sharedList(r.list) ? 'people' : r.list.def ? 'lock' : 'list') + esc(r.list.name) + '</span>') +
      (r.prio ? '<span class="pill warn">' + ico('flag') + PRIO[r.prio] + ' priority</span>' : '') +
      (r.repeat ? '<span class="pill grey">' + ico('repeat') + repTxt(r.repeat) + '</span>' : '') +
      (r.due != null && !r.hadTime && !r.hadDate && !r.repeat ? '<span class="pill grey">in ' + S.defaultMinutes + ' min (default)</span>' : '');
  }
  function updatePreview() {
    var t = input.value.trim();
    $('#send').disabled = !t;
    $('#preview').innerHTML = $('#sayform').classList.contains('hidden') ? '' : previewHtml(t);
  }


  function tellAgenda(when) {
    var start = sod(Date.now()) + (when === 'tomorrow' ? 864e5 : 0), end = start + 864e5;
    var mine = notes.filter(function (n) { return !n.done && n.due != null && n.due < end && (when === 'today' || n.due >= start); }).sort(function (a, b) { return a.due - b.due; });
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
      if (n.done || n.due == null || n.due > now) return;
      var l = listOf(n); if (l.alerts === false) return;
      var gap = (S.nagMinutes || 15) * MIN;
      if (n.lastAlert && (!n.nag || !writable(l) || now - n.lastAlert < gap)) return;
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
    var late = n.due < Date.now() - MIN, ro = !canEdit(n), L1 = listOf(n);
    if (ro) {
      var s0 = openSheet('<svg class="mascot-al"><use href="#mascot"/></svg><p class="ask">From the list ' + esc(L1.name) + ':</p>' +
        '<div class="what">' + ico(iconFor(n.title)) + '<span>' + esc(n.title) + '</span></div>' +
        '<p class="due">' + (late ? 'Due ' + relTxt(n.due) + ' · ' : 'Now · ') + fmtTime(n.due) + (n.by ? ' · added by ' + esc(n.by) : '') + '</p>' +
        '<div class="stack"><button class="btn" data-a="close">' + ico('checkc') + 'Got it</button></div>', 'alert');
      s0.dataset.lock = '1';
      $('[data-a]', s0).onclick = function () { s0.remove(); alertOpen = null; closeNotification(n.id); setTimeout(nextAlert, 400); };
      speak('Reminder from ' + L1.name + '. ' + n.title);
      return;
    }
    var s = openSheet('<svg class="mascot-al"><use href="#mascot"/></svg><p class="ask">' + (L1.def ? 'You asked me to remember:' : 'From the list ' + esc(L1.name) + ':') + '</p>' +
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
        actions: canEdit(n) ? [{ action: 'done', title: '✓ Done' }, { action: 'snooze', title: 'Snooze ' + S.nagMinutes + ' min' }] : []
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
    if (!canEdit(n)) return viewOnly(n);
    if (action === 'done') markDone(n); else if (action === 'snooze') snooze(n, S.nagMinutes); else openEdit(n);
  }
  if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', function (e) {
    if (e.data && e.data.type === 'nudgely-action') handleAction(e.data.action, e.data.id);
  });
  setInterval(checkDue, 10000);

  // ---------- Google ----------
  var syncT = null, chip = $('#sync');
  // Offline first: everything is saved on this device; changes wait here until Google can be reached.
  function pendingCount() {
    return notes.filter(function (n) { return n.dirty; }).length + store.tombstones().length + store.pendingListDeletes().length + store.pendingJoins().length +
      lists.filter(function (l) { return !l.def && (!l.calId && l.role === 'owner' || l.renameDirty); }).length;
  }
  function agoTxt(t) { var m = Math.round((Date.now() - t) / MIN); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.round(m / 60) + ' h ago'; }
  function setChip(state, text) {
    var p = pendingCount();
    chip.className = 'chip-btn ' + state;
    $('span:last-child', chip).textContent = text;
    var b = $('.pend', chip); b.textContent = p > 99 ? '99+' : p; b.classList.toggle('hidden', !p || !S.clientId || !G.wasConnected());
    var last = +localStorage.getItem('nudgely.lastSync') || 0;
    chip.title = (p ? p + ' change' + (p > 1 ? 's' : '') + ' waiting to sync. ' : '') + (last ? 'Last synced ' + agoTxt(last) + '. ' : '') + 'Tap to sync now.';
  }
  function chipIdle() {
    var last = +localStorage.getItem('nudgely.lastSync') || 0;
    if (!S.clientId || !G.wasConnected() && !G.token()) setChip('', 'Connect Google');
    else if (!navigator.onLine) setChip('off', 'Offline');
    else if (G.token()) setChip('on', last ? 'Synced ' + agoTxt(last) : 'Synced');
    else setChip('err', 'Reconnect');
  }
  function scheduleSync() { clearTimeout(syncT); syncT = setTimeout(doSync, 800); render(); chipIdle(); }
  function doSync(manual) {
    if (!S.clientId || !G.token()) { chipIdle(); if (manual === true && S.clientId && G.wasConnected()) toast('Google sign-in has ended. Tap Reconnect.'); return Promise.resolve(); }
    if (!navigator.onLine) { chipIdle(); if (manual === true) toast('You\u2019re offline. ' + (pendingCount() ? pendingCount() + ' changes are saved here and will sync when you\u2019re back online.' : 'Everything is saved on this device.')); return Promise.resolve(); }
    setChip('busy', 'Syncing…');
    return G.sync(store, S).then(function () {
      localStorage.setItem('nudgely.lastSync', Date.now()); chipIdle(); render(); refreshShared();
      if (manual === true) toast('Synced');
    }, function (e) {
      if (e.code === 401 || e.message === 'reconnect') setChip('err', 'Reconnect');
      else if (!navigator.onLine || e instanceof TypeError) { chipIdle(); }
      else { setChip('err', 'Sync failed'); console.warn(e); if (manual === true) toast('Sync failed: ' + e.message); }
    });
  }
  window.addEventListener('online', function () { chipIdle(); if (G.token()) doSync(); });
  window.addEventListener('offline', chipIdle);
  setInterval(chipIdle, 30000);
  function connect(prompt) {
    if (!S.clientId) { openSettings(true); return; }
    setChip('busy', 'Connecting…');
    return G.signIn(S.clientId, { full: S.fullScope, prompt: prompt }).then(function () {
      toast('Google connected');
      G.profile().then(function (p) { if (p && p.given_name) { localStorage.setItem('nudgely.gname', p.given_name); greet(); } });
      return doSync().then(loadDay);
    }, function (e) { chipIdle(); toast(e.message); });
  }
  chip.onclick = function () {
    if (G.token() || !navigator.onLine && G.wasConnected()) doSync(true).then(loadDay);
    else if (!S.clientId) openSettings(true);
    else connect(G.needsNewAccess() ? 'consent' : undefined);
  };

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
      '<details class="guide"><summary>How to share a category (for example with your wife)</summary><ol>' +
      '<li>In your Google Cloud project, open <b>Google Auth Platform › Audience › Test users</b> and add her Gmail address. (While the app is in Testing, only test users can sign in.)</li>' +
      '<li>In Nudgely, open <b>Categories</b>, pick the category, press <b>Share</b>, type her Gmail, pick <b>Can edit</b> or <b>Read only</b> and confirm. Google emails her an invitation.</li>' +
      '<li>Press <b>Copy invite link</b> and send it to her yourself. It opens Nudgely with your Client ID filled in and the category ready.</li>' +
      '<li>She opens the link on her phone or PC and presses <b>Connect Google</b> with <b>her own</b> Google account, allowing all the boxes.</li>' +
      '<li>The category shows up for her within about 30 seconds. If it doesn\u2019t, she can use <b>Categories › Join it</b> with the list code.</li>' +
      '<li>Changes reach the other person within about 30 seconds. If you both change the same item at once, the later change wins.</li>' +
      '<li>To stop sharing, open Share and press the bin next to her address.</li></ol></details>' +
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
      '<div class="switch"><div><b>Offline voice (on this device)</b><small id="s-lvtxt">Checking…</small></div><button class="btn ghost sm hidden" id="s-lvdl">Download</button></div>' +
      tog('s-lv', 'Use offline voice when ready', 'Off: always use Chrome\u2019s online voice', S.localVoice !== false) +
      '<div class="sec">Look</div>' +
      '<label class="field"><span>Theme</span>' + sel('s-theme', [['auto', 'Match my device'], ['light', 'Light'], ['dark', 'Dark']], S.theme) + '</label>' +
      '<div class="sec">Your data</div>' +
      '<div class="row" style="gap:8px"><button class="btn ghost sm" id="s-exp">Export backup</button><button class="btn ghost sm" id="s-imp">Import backup</button><button class="btn danger sm" id="s-clr">Clear done</button></div>' +
      '<div class="about"><svg><use href="#mascot"/></svg><br><b>Nudgely</b> ' + VERSION + '<br>Made by BYK · All Rights Reserved<br>Ask for permission to reuse: bkar.dev@gmail.com</div>');
    $('[data-x]', s).onclick = function () { s.remove(); };
    var bind = function (id, key, conv) { var el = $('#' + id, s); el.onchange = function () { S[key] = el.type === 'checkbox' ? el.checked : conv ? conv(el.value) : el.value; saveSettings(); applyTheme(); render(); updatePreview(); if (key === 'showEvents') loadDay(); }; };
    bind('s-ev', 'showEvents'); bind('s-gn', 'googleNags', Number); bind('s-full', 'fullScope'); bind('s-def', 'defaultMinutes', Number); bind('s-nag', 'nagMinutes', Number);
    bind('s-mh', 'morningHour', Number); bind('s-nagdef', 'nag'); bind('s-auto', 'autoSave'); bind('s-read', 'readAloud'); bind('s-listen', 'listenReply');
    bind('s-lang', 'lang'); bind('s-rate', 'rate', Number); bind('s-theme', 'theme'); bind('s-lv', 'localVoice');
    var paintLv = function () {
      var t = { available: 'Ready. Voice works without internet.', downloadable: 'Not downloaded yet for ' + S.lang + '.', downloading: 'Downloading…',
        unavailable: 'Not offered by this browser. Voice needs internet; your keyboard\u2019s mic may work offline.', unknown: 'Checking…' }[localVoice] || '';
      var el = $('#s-lvtxt', s); if (el) el.textContent = t;
      var b = $('#s-lvdl', s); if (b) b.classList.toggle('hidden', localVoice !== 'downloadable');
    };
    checkLocalVoice().then(paintLv); paintLv();
    $('#s-lang', s).addEventListener('change', function () { checkLocalVoice().then(paintLv); });
    $('#s-lvdl', s).onclick = function () {
      paintLv(); installLocalVoice().then(function (ok) { paintLv(); toast(ok === false ? 'Download didn\u2019t finish' : 'Offline voice ready'); }, function (e) { localVoice = 'unavailable'; paintLv(); toast(e.message || 'Download failed'); });
      paintLv();
    };
    var nm = $('#s-name', s); nm.onchange = function () { S.name = nm.value.trim(); saveSettings(); greet(); };
    var cid = $('#s-cid', s); cid.onchange = function () { S.clientId = cid.value.trim(); saveSettings(); chipIdle(); loadDay(); };
    if (focusId === true) setTimeout(function () { cid.focus(); $('details', s).open = true; }, 100);
    var bi = $('#s-in', s); if (bi) bi.onclick = function () { S.clientId = cid.value.trim(); saveSettings(); s.remove(); connect('consent'); };
    var bs = $('#s-sync', s); if (bs) bs.onclick = function () { doSync(true).then(loadDay); };
    var bo = $('#s-out', s); if (bo) bo.onclick = function () {
      // categories shared with you belong to someone else's Google account: drop them; keep your own, ready to reconnect
      var gone = lists.filter(function (l) { return l.role !== 'owner'; }).map(function (l) { return l.id; });
      notes = notes.filter(function (n) { return gone.indexOf(n.list) < 0; });
      lists = lists.filter(function (l) { return l.role === 'owner'; }); lists.forEach(function (l) { if (!l.def) l.calId = null; });
      saveLists(); store.save();
      G.signOut(); chipIdle(); loadDay(); s.remove(); render(); toast('Disconnected. Your notes stay on this device.');
    };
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
    var d = notes.filter(function (n) { return n.done && canEdit(n); });
    if (!d.length) return toast('No done notes');
    if (!confirm('Delete ' + d.length + ' done notes on all your devices?')) return;
    d.forEach(function (n) { notes.splice(notes.indexOf(n), 1); store.addTombstone(n); });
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
    var open = notes.filter(function (n) { return !n.done && n.due != null && n.due < sod(Date.now()) + 864e5; }).length;
    $('#sub').textContent = open ? 'You have ' + open + ' thing' + (open > 1 ? 's' : '') + ' to remember today.' : 'How can I help you today?';
    $('#today-date').textContent = new Date().toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  }

  // ---------- category page wiring ----------
  $('#new-list').onclick = function () { openCat(null); };
  $('#join-code').onclick = function () { var c = prompt('Paste the code (or invite link) for the shared category:'); if (c) joinCode(c); };
  $('#l-share').onclick = openShare;
  $('#l-more').onclick = function () { listMenu($('#l-more')); };
  $('#l-add').addEventListener('submit', function (e) { e.preventDefault(); submitList(false); });
  $('#l-mic').onclick = function () { mic.onclick(); };
  $$('#l-sort button').forEach(function (b) { b.onclick = function () { var l = listById(curList); if (!l) return; l.sort = b.dataset.sort; saveLists(); render(); }; });
  $('#target').onclick = function () { targetMenu($('#target')); };

  // ---------- start ----------
  applyTheme(); setListening(false); render(); greet(); chipIdle(); updatePreview(); loadDay(); checkLocalVoice();
  if (G.needsNewAccess()) setTimeout(function () { toast('Nudgely ' + VERSION + ' needs one more Google permission for categories and sharing. Tap Reconnect.'); }, 1200);
  setInterval(greet, 60000);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(function () {});
  // actions from a notification tap that opened the app
  var qs = new URLSearchParams(location.search);
  // invite link: ?join=<list code>&cid=<Client ID> (only fills things in; nothing is shared or sent)
  var qcid = qs.get('cid'), qjoin = qs.get('join');
  if (qcid && !S.clientId && /^[\w.-]+\.apps\.googleusercontent\.com$/.test(qcid)) { S.clientId = qcid; saveSettings(); chipIdle(); loadDay(); }
  if (qjoin) { joinCode(qjoin); history.replaceState(null, '', location.pathname); if (!G.token()) setTimeout(function () { toast('Connect Google with your own account to open the shared category.'); }, 1500); }
  if (qs.get('new')) { setTimeout(function () { input.focus(); }, 300); history.replaceState(null, '', location.pathname); }
  if (qs.get('action') && qs.get('id')) { setTimeout(function () { handleAction(qs.get('action'), qs.get('id')); }, 300); history.replaceState(null, '', location.pathname); }
  if (G.token()) {
    doSync().then(loadDay);
    // your first name is shown to others as "added by" in shared categories
    if (!localStorage.getItem('nudgely.gname')) G.profile().then(function (p) { if (p && p.given_name) { localStorage.setItem('nudgely.gname', p.given_name); greet(); } });
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { checkDue(); if (G.token()) doSync(); render(); greet(); } });
  setInterval(function () { if (G.token() && navigator.onLine && !document.hidden && !dragging) doSync(); }, 30000); // pull every 30 s while open
  setTimeout(checkDue, 1500);
  if ('speechSynthesis' in window) speechSynthesis.getVoices();
  window.Nudgely = { notes: function () { return notes; }, add: addNote, version: VERSION };
})();
