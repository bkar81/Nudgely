/* Nudgely · Google Calendar link · © BYK. All Rights Reserved.
   Notes live in a separate "Nudgely" calendar; other calendars are only read. */
(function (root) {
  'use strict';
  var API = 'https://www.googleapis.com/calendar/v3';
  var CAL = 'https://www.googleapis.com/auth/calendar';
  // app.created: make the list calendars · events: edit items in lists shared with you ·
  // acls: share your lists · calendarlist: add a shared list by code, set your own alerts on it · readonly: read your day
  var SCOPES_NARROW = ['profile', CAL + '.app.created', CAL + '.readonly', CAL + '.events', CAL + '.acls', CAL + '.calendarlist'].join(' ');
  var SCOPE_V = '2'; // bump when the scope list changes, so old sign-ins ask again
  var PREFIX = 'Nudgely \u00b7 ';
  var SCOPES_FULL = 'profile https://www.googleapis.com/auth/calendar';
  var LS = 'nudgely.gtoken';
  var tokenClient = null, gisLoading = null, pending = null;

  function saved() { try { return JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) { return null; } }
  function token() { var t = saved(); return t && t.v === SCOPE_V && t.exp > Date.now() + 60000 ? t.access : null; }
  // Google lets people untick boxes on the consent screen; check what was really granted
  function hasScope(short) {
    var t = saved(); if (!t || !t.scope) return true;
    var full = t.scope.split(' ');
    return full.indexOf(CAL) > -1 || full.indexOf(CAL + '.' + short) > -1;
  }
  function needsNewAccess() { var t = saved(); return !!(t && t.v !== SCOPE_V); }
  function wasConnected() { return !!localStorage.getItem('nudgely.gconnected'); }

  function loadGis() {
    if (root.google && root.google.accounts && root.google.accounts.oauth2) return Promise.resolve();
    if (gisLoading) return gisLoading;
    gisLoading = new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = function () { res(); }; s.onerror = function () { gisLoading = null; rej(new Error('Could not load Google sign-in (are you online?)')); };
      document.head.appendChild(s);
    });
    return gisLoading;
  }

  // must be called from a tap when consent may be needed
  function signIn(clientId, opts) {
    opts = opts || {};
    if (!clientId) return Promise.reject(new Error('Add your Google Client ID in Settings first'));
    return loadGis().then(function () {
      return new Promise(function (res, rej) {
        tokenClient = root.google.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: opts.full ? SCOPES_FULL : SCOPES_NARROW,
          callback: function (r) {
            if (r.error) { rej(new Error(r.error_description || r.error)); return; }
            localStorage.setItem(LS, JSON.stringify({ access: r.access_token, v: SCOPE_V, scope: r.scope || '', exp: Date.now() + (r.expires_in || 3600) * 1000 }));
            localStorage.setItem('nudgely.gconnected', '1');
            res(r.access_token);
          },
          error_callback: function (e) { rej(new Error(e && e.type === 'popup_closed' ? 'Sign-in window was closed' : (e && e.message) || 'Sign-in failed')); }
        });
        tokenClient.requestAccessToken({ prompt: opts.prompt != null ? opts.prompt : (wasConnected() && !needsNewAccess() ? '' : 'consent') });
      });
    });
  }

  function signOut() {
    var t = saved();
    if (t && root.google && root.google.accounts) try { root.google.accounts.oauth2.revoke(t.access, function () {}); } catch (e) {}
    localStorage.removeItem(LS); localStorage.removeItem('nudgely.gconnected'); localStorage.removeItem('nudgely.calId');
  }

  function api(method, path, body) {
    var tk = token();
    if (!tk) { var e = new Error('reconnect'); e.code = 401; return Promise.reject(e); }
    return fetch(API + path, {
      method: method,
      headers: Object.assign({ Authorization: 'Bearer ' + tk }, body ? { 'Content-Type': 'application/json' } : {}),
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      if (r.status === 204) return null;
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) {
          if (r.status === 401) localStorage.removeItem(LS);
          var err = new Error((j.error && j.error.message) || ('Google error ' + r.status)); err.code = r.status; throw err;
        }
        return j;
      });
    });
  }

  function ensureCalendar() {
    var id = localStorage.getItem('nudgely.calId');
    var tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    var check = id ? api('GET', '/calendars/' + encodeURIComponent(id)).then(function () { return id; }, function () { return null; }) : Promise.resolve(null);
    return check.then(function (ok) {
      if (ok) return ok;
      return listAll('/users/me/calendarList?minAccessRole=owner&maxResults=250').then(function (items) {
        var c = items.filter(function (x) { return x.summary === 'Nudgely'; })[0];
        if (c) return c.id;
        return api('POST', '/calendars', { summary: 'Nudgely', description: 'Notes and reminders from the Nudgely app.', timeZone: tz })
          .then(function (cal) {
            return api('PATCH', '/users/me/calendarList/' + encodeURIComponent(cal.id) + '?colorRgbFormat=true',
              { backgroundColor: '#5b5bf7', foregroundColor: '#ffffff' }).catch(function () {}).then(function () { return cal.id; });
          });
      }).then(function (cid) { localStorage.setItem('nudgely.calId', cid); return cid; });
    });
  }

  function listAll(path) {
    var out = [];
    function page(tokenStr) {
      return api('GET', path + (tokenStr ? (path.indexOf('?') > -1 ? '&' : '?') + 'pageToken=' + encodeURIComponent(tokenStr) : '')).then(function (j) {
        out = out.concat(j.items || []);
        return j.nextPageToken ? page(j.nextPageToken) : out;
      });
    }
    return page(null);
  }

  // ---------- lists = calendars ----------
  // "My notes" is the private "Nudgely" calendar. Every other list is its own calendar named "Nudgely · <name>",
  // so it can be shared with someone through Google's own calendar sharing (no server).
  function calName(c) { return String(c.summary || ''); }
  // category looks (icon, colour, order, what "no time" means) travel in the calendar's description,
  // so every device and everyone the category is shared with sees the same
  function readMeta(desc) {
    var m = /nudgely:([^\n]*)/.exec(String(desc || '')), o = {};
    if (m) m[1].trim().split(/\s+/).forEach(function (kv) { var i = kv.indexOf('='); if (i > 0) o[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1)); });
    return o;
  }
  function metaDesc(meta) {
    return 'A Nudgely category. Edit it in the Nudgely app.\nnudgely: icon=' + encodeURIComponent(meta.icon || 'list') + ' color=' + encodeURIComponent(meta.color || '') +
      ' order=' + (meta.order | 0) + ' mode=' + (meta.mode || 'note');
  }
  function discover(defCal) {
    return listAll('/users/me/calendarList?maxResults=250&showHidden=true').then(function (items) {
      return items.filter(function (c) {
        return c.id === defCal || calName(c).indexOf(PREFIX) === 0;
      }).map(function (c) {
        var m = readMeta(c.description);
        return {
          calId: c.id, def: c.id === defCal, name: c.id === defCal ? '' : calName(c).slice(PREFIX.length).trim() || 'List',
          role: c.accessRole, icon: m.icon || '', color: m.color || '', order: m.order != null ? +m.order : null, mode: m.mode || '',
          hasDefaults: !!(c.defaultReminders && c.defaultReminders.length)
        };
      });
    });
  }
  // new category calendars are hidden in the Google Calendar view (selected: false), so they don't fill it up
  function hideInGoogle(calId, color) {
    var body = { selected: false };
    if (/^#[0-9a-f]{6}$/i.test(color || '')) { body.backgroundColor = color; body.foregroundColor = '#ffffff'; }
    return api('PATCH', '/users/me/calendarList/' + encodeURIComponent(calId) + '?colorRgbFormat=true', body).catch(function () {});
  }
  function createList(name, meta) {
    var tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return api('POST', '/calendars', { summary: PREFIX + name, description: metaDesc(meta || {}), timeZone: tz }).then(function (c) {
      return hideInGoogle(c.id, meta && meta.color).then(function () { return c.id; });
    });
  }
  function renameList(calId, name, meta) {
    return api('PATCH', '/calendars/' + encodeURIComponent(calId), { summary: PREFIX + name, description: metaDesc(meta || {}) });
  }
  function deleteList(calId) { return api('DELETE', '/calendars/' + encodeURIComponent(calId)).catch(gone); }
  function leaveList(calId) { return api('DELETE', '/users/me/calendarList/' + encodeURIComponent(calId)).catch(gone); }
  function joinList(calId) {
    return api('POST', '/users/me/calendarList', { id: calId, selected: false }).catch(function (e) { if (e.code !== 409) throw e; });
  }
  // a reader can't change an event's alerts, so give their copy of the list a default alert at the due time
  function setMyDefaultAlert(calId) {
    return api('PATCH', '/users/me/calendarList/' + encodeURIComponent(calId), { defaultReminders: [{ method: 'popup', minutes: 0 }] }).catch(function () {});
  }
  function gone(e) { if (e.code !== 404 && e.code !== 410) throw e; }

  // sharing (only the owner of a list can do this, and only when they press Share in the app)
  function people(calId) {
    return listAll('/calendars/' + encodeURIComponent(calId) + '/acl').then(function (items) {
      return items.filter(function (r) { return r.scope && r.scope.type === 'user'; })
        .map(function (r) { return { ruleId: r.id, email: r.scope.value, role: r.role }; });
    });
  }
  function share(calId, email, role) {
    return api('POST', '/calendars/' + encodeURIComponent(calId) + '/acl?sendNotifications=true',
      { role: role, scope: { type: 'user', value: email } });
  }
  function changeRole(calId, ruleId, role) { return api('PATCH', '/calendars/' + encodeURIComponent(calId) + '/acl/' + encodeURIComponent(ruleId), { role: role }); }
  function unshare(calId, ruleId) { return api('DELETE', '/calendars/' + encodeURIComponent(calId) + '/acl/' + encodeURIComponent(ruleId)).catch(gone); }

  // ---------- events ----------
  // One event per item. Extra popup alerts give the "nag" when the app is closed:
  // the event starts after the last nag, with alerts counted back from it.
  // An item with no time (a plain list item) is an all-day event on the day it was added, with no alerts.
  // Google keeps alerts per person, so each person's app sets their own.
  function alertsFor(n, s, alertsOn) {
    if (n.done || n.due == null || alertsOn === false) return [];
    var nags = !n.nag ? 0 : Math.max(0, Math.min(3, s.googleNags | 0)), gap = s.nagMinutes || 15, rem = [];
    for (var k = 0; k <= nags; k++) rem.push({ method: 'popup', minutes: (nags - k) * gap });
    return rem;
  }
  function ymd(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function eventBody(n, s, alertsOn) {
    var rem = alertsFor(n, s, alertsOn), when, extra = '';
    if (n.due == null) {
      var d0 = new Date(n.created || Date.now()); d0.setHours(0, 0, 0, 0);
      when = { start: { date: ymd(d0) }, end: { date: ymd(new Date(+d0 + 864e5 + 3600000)) } };
    } else {
      var nags = rem.length ? rem.length - 1 : 0, gap = s.nagMinutes || 15;
      var start = new Date(n.due + nags * gap * 60000);
      when = { start: { dateTime: start.toISOString() }, end: { dateTime: new Date(start.getTime() + 15 * 60000).toISOString() } };
      extra = 'Due ' + new Date(n.due).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    }
    var flag = n.prio === 3 ? '\u2757 ' : '';
    return {
      summary: (n.done ? '\u2713 ' : n.due == null ? '\u2022 ' : '\u23f0 ') + flag + n.title,
      description: (extra ? extra + '\n\n' : '') + (n.notes ? n.notes + '\n\n' : '') +
        (n.by ? 'Added by ' + n.by + '. ' : '') + 'Saved by Nudgely. Edit it in the app so everyone stays in step.',
      start: when.start, end: when.end,
      transparency: 'transparent',
      reminders: { useDefault: false, overrides: rem },
      extendedProperties: { private: {
        app: 'nudgely', nid: n.id, due: n.due == null ? '' : String(n.due), repeat: n.repeat || '', done: n.done ? '1' : '',
        doneAt: n.doneAt ? String(n.doneAt) : '', updated: String(n.updated), created: String(n.created),
        nag: n.nag ? '1' : '', notes: (n.notes || '').slice(0, 700),
        prio: n.prio ? String(n.prio) : '', order: n.order != null ? String(n.order) : '',
        by: (n.by || '').slice(0, 40), doneBy: (n.doneBy || '').slice(0, 40), editBy: (n.editBy || '').slice(0, 40)
      } }
    };
  }

  function fromEvent(ev, lid) {
    var p = (ev.extendedProperties && ev.extendedProperties.private) || {};
    if (p.app !== 'nudgely' || !p.nid) return null;
    return {
      id: p.nid, eventId: ev.id, list: lid, title: String(ev.summary || '').replace(/^(\u23f0|\u2713|\u2022)\s*/, '').replace(/^\u2757\s*/, ''),
      due: p.due ? +p.due : null, repeat: p.repeat || null, done: p.done === '1', doneAt: p.doneAt ? +p.doneAt : null,
      updated: +p.updated || Date.parse(ev.updated), created: +p.created || Date.parse(ev.created),
      nag: p.nag === '1', notes: p.notes || '', prio: +p.prio || 0, order: p.order ? +p.order : (+p.created || 0),
      by: p.by || '', doneBy: p.doneBy || '', editBy: p.editBy || '', dirty: false,
      _rem: ev.reminders || null
    };
  }
  function sameAlerts(r, want) {
    if (!r) return !want.length;
    var have = r.useDefault ? null : (r.overrides || []);
    if (!have) return false;
    var key = function (a) { return a.map(function (x) { return x.minutes; }).sort().join(','); };
    return key(have) === key(want);
  }

  // two-way sync of every list: list changes, deletes, local edits, then pull
  // store gives: lists(), applyLists(found, defCal), listCreated(lid, calId), listRenamed(lid),
  // pendingListDeletes(), clearListDelete(x), pendingJoins(), clearJoin(id), tombstones(), clearTombstone(t),
  // all(), markSynced(id, eid, updated), mergeRemote(remote, lid)
  function sync(store, settings) {
    if (pending) return pending;
    var defCal, report = { lists: 0, items: 0 };
    pending = ensureCalendar().then(function (cid) {
      defCal = cid;
      var chain = Promise.resolve();
      store.pendingListDeletes().forEach(function (x) {
        chain = chain.then(function () { return (x.own ? deleteList(x.calId) : leaveList(x.calId)).then(function () { store.clearListDelete(x); }); });
      });
      store.pendingJoins().forEach(function (id) {
        chain = chain.then(function () { return joinList(id).then(function () { store.clearJoin(id); }); });
      });
      return chain;
    }).then(function () { return discover(defCal); }).then(function (found) {
      store.applyLists(found, defCal);
      // readers: make sure Google alerts them on their own copy
      found.forEach(function (f) { if (f.role === 'reader' && !f.hasDefaults) setMyDefaultAlert(f.calId); });
      var chain = Promise.resolve();
      store.lists().forEach(function (l) {
        if (!l.calId && !l.def) chain = chain.then(function () { return createList(l.name, l).then(function (id) { store.listCreated(l.id, id); }); });
        else if (l.renameDirty && l.role === 'owner' && !l.def) chain = chain.then(function () { return renameList(l.calId, l.name, l).then(function () { store.listRenamed(l.id); }); });
      });
      return chain;
    }).then(function () {
      var chain = Promise.resolve();
      store.tombstones().forEach(function (t) {
        var cal = typeof t === 'string' ? defCal : t.cal, eid = typeof t === 'string' ? t : t.eid;
        chain = chain.then(function () {
          if (!cal) { store.clearTombstone(t); return; }
          return api('DELETE', '/calendars/' + encodeURIComponent(cal) + '/events/' + encodeURIComponent(eid)).catch(function (e) {
            if (e.code !== 404 && e.code !== 410 && e.code !== 403) throw e;
          }).then(function () { store.clearTombstone(t); });
        });
      });
      store.lists().forEach(function (l) {
        if (!l.calId) return;
        var base = '/calendars/' + encodeURIComponent(l.calId) + '/events';
        var canWrite = l.role === 'owner' || l.role === 'writer';
        if (canWrite) store.all().filter(function (n) { return n.dirty && n.list === l.id; }).forEach(function (n) {
          chain = chain.then(function () {
            var body = eventBody(n, settings, l.alerts);
            var req = n.eventId ? api('PUT', base + '/' + encodeURIComponent(n.eventId), body).catch(function (e) {
              if (e.code === 404 || e.code === 410) return api('POST', base, body); throw e;
            }) : api('POST', base, body);
            return req.then(function (ev) { store.markSynced(n.id, ev.id, n.updated); });
          });
        });
        chain = chain.then(function () {
          return listAll(base + '?privateExtendedProperty=' + encodeURIComponent('app=nudgely') + '&maxResults=2500&showDeleted=false');
        }).then(function (items) {
          var remote = items.map(function (ev) { return fromEvent(ev, l.id); }).filter(Boolean);
          report.lists++; report.items += remote.length;
          // lists someone else owns: set my own Google alerts on their items (Google keeps alerts per person)
          var fix = [];
          if (l.role !== 'reader') remote.forEach(function (r) {
            var want = alertsFor(r, settings, l.alerts);
            if (!sameAlerts(r._rem, want) && fix.length < 25) fix.push([r.eventId, want]);
          });
          remote.forEach(function (r) { delete r._rem; });
          store.mergeRemote(remote, l.id);
          return fix.reduce(function (c, f) {
            return c.then(function () { return api('PATCH', base + '/' + encodeURIComponent(f[0]), { reminders: { useDefault: false, overrides: f[1] } }).catch(function () {}); });
          }, Promise.resolve());
        });
      });
      return chain;
    }).then(function () { pending = null; return report; }, function (e) { pending = null; throw e; });
    return pending;
  }

  // today's events from the person's other calendars (read only)
  function readDay(dayStart) {
    var a = new Date(dayStart), b = new Date(a.getTime() + 864e5);
    var cid = localStorage.getItem('nudgely.calId');
    return listAll('/users/me/calendarList?maxResults=250').then(function (cals) {
      cals = cals.filter(function (c) { return c.id !== cid && c.summary !== 'Nudgely' && String(c.summary || '').indexOf(PREFIX) !== 0 && c.selected !== false; });
      return Promise.all(cals.map(function (c) {
        return api('GET', '/calendars/' + encodeURIComponent(c.id) + '/events?singleEvents=true&orderBy=startTime&maxResults=50&timeMin=' +
          encodeURIComponent(a.toISOString()) + '&timeMax=' + encodeURIComponent(b.toISOString()))
          .then(function (j) {
            return (j.items || []).filter(function (e) { return e.status !== 'cancelled'; }).map(function (e) {
              return {
                id: e.id, title: e.summary || '(No title)', allDay: !e.start.dateTime,
                start: Date.parse(e.start.dateTime || e.start.date + 'T00:00:00'),
                end: Date.parse((e.end && (e.end.dateTime || e.end.date + 'T00:00:00')) || ''),
                color: c.backgroundColor || '#5b5bf7', cal: c.summaryOverride || c.summary, link: e.htmlLink, where: e.location || ''
              };
            });
          }).catch(function () { return []; });
      }));
    }).then(function (lists) {
      return [].concat.apply([], lists).sort(function (x, y) { return (x.allDay ? 0 : 1) - (y.allDay ? 0 : 1) || x.start - y.start; });
    });
  }

  function profile() {
    var tk = token(); if (!tk) return Promise.resolve(null);
    return fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + tk } })
      .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }

  root.NudgeGoogle = { profile: profile, signIn: signIn, signOut: signOut, token: token, wasConnected: wasConnected, needsNewAccess: needsNewAccess,
    hasScope: hasScope, sync: sync, readDay: readDay, ensureCalendar: ensureCalendar, people: people, share: share, changeRole: changeRole, unshare: unshare,
    PREFIX: PREFIX };
})(this);
