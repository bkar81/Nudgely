/* Nudgely · Google Calendar link · © BYK. All Rights Reserved.
   Notes live in a separate "Nudgely" calendar; other calendars are only read. */
(function (root) {
  'use strict';
  var API = 'https://www.googleapis.com/calendar/v3';
  var SCOPES_NARROW = 'profile https://www.googleapis.com/auth/calendar.app.created https://www.googleapis.com/auth/calendar.readonly';
  var SCOPES_FULL = 'profile https://www.googleapis.com/auth/calendar';
  var LS = 'nudgely.gtoken';
  var tokenClient = null, gisLoading = null, pending = null;

  function saved() { try { return JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) { return null; } }
  function token() { var t = saved(); return t && t.exp > Date.now() + 60000 ? t.access : null; }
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
            localStorage.setItem(LS, JSON.stringify({ access: r.access_token, exp: Date.now() + (r.expires_in || 3600) * 1000 }));
            localStorage.setItem('nudgely.gconnected', '1');
            res(r.access_token);
          },
          error_callback: function (e) { rej(new Error(e && e.type === 'popup_closed' ? 'Sign-in window was closed' : (e && e.message) || 'Sign-in failed')); }
        });
        tokenClient.requestAccessToken({ prompt: opts.prompt != null ? opts.prompt : (wasConnected() ? '' : 'consent') });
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

  // One event per note. Extra popup alerts give the "nag" when the app is closed:
  // the event starts after the last nag, with alerts counted back from it.
  function eventBody(n, s) {
    var nags = n.done || !n.nag ? 0 : Math.max(0, Math.min(3, s.googleNags | 0));
    var gap = s.nagMinutes || 15;
    var start = new Date(n.due + nags * gap * 60000);
    var end = new Date(start.getTime() + 15 * 60000);
    var rem = [];
    if (!n.done) for (var k = 0; k <= nags; k++) rem.push({ method: 'popup', minutes: (nags - k) * gap });
    var due = new Date(n.due);
    return {
      summary: (n.done ? '✓ ' : '⏰ ') + n.title,
      description: 'Due ' + due.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) +
        (n.notes ? '\n\n' + n.notes : '') + '\n\nSaved by Nudgely. Edit it in the app so phone and PC stay in step.',
      start: { dateTime: start.toISOString() }, end: { dateTime: end.toISOString() },
      transparency: 'transparent',
      reminders: { useDefault: false, overrides: rem },
      extendedProperties: { private: {
        app: 'nudgely', nid: n.id, due: String(n.due), repeat: n.repeat || '', done: n.done ? '1' : '',
        doneAt: n.doneAt ? String(n.doneAt) : '', updated: String(n.updated), created: String(n.created),
        nag: n.nag ? '1' : '', notes: (n.notes || '').slice(0, 900)
      } }
    };
  }

  function fromEvent(ev) {
    var p = (ev.extendedProperties && ev.extendedProperties.private) || {};
    if (p.app !== 'nudgely' || !p.nid) return null;
    return {
      id: p.nid, eventId: ev.id, title: String(ev.summary || '').replace(/^(⏰|✓)\s*/, ''),
      due: +p.due, repeat: p.repeat || null, done: p.done === '1', doneAt: p.doneAt ? +p.doneAt : null,
      updated: +p.updated || Date.parse(ev.updated), created: +p.created || Date.parse(ev.created),
      nag: p.nag === '1', notes: p.notes || '', dirty: false
    };
  }

  // two-way sync: push local changes, then pull
  function sync(store, settings) {
    if (pending) return pending;
    pending = ensureCalendar().then(function (cid) {
      var base = '/calendars/' + encodeURIComponent(cid) + '/events';
      var tomb = store.tombstones();
      var chain = Promise.resolve();
      tomb.forEach(function (eid) {
        chain = chain.then(function () {
          return api('DELETE', base + '/' + encodeURIComponent(eid)).catch(function (e) { if (e.code !== 404 && e.code !== 410) throw e; })
            .then(function () { store.clearTombstone(eid); });
        });
      });
      store.all().filter(function (n) { return n.dirty; }).forEach(function (n) {
        chain = chain.then(function () {
          var body = eventBody(n, settings);
          var req = n.eventId ? api('PUT', base + '/' + encodeURIComponent(n.eventId), body).catch(function (e) {
            if (e.code === 404 || e.code === 410) return api('POST', base, body); throw e;
          }) : api('POST', base, body);
          return req.then(function (ev) { store.markSynced(n.id, ev.id, n.updated); });
        });
      });
      return chain.then(function () {
        return listAll(base + '?privateExtendedProperty=' + encodeURIComponent('app=nudgely') + '&maxResults=2500&showDeleted=false');
      }).then(function (items) {
        var remote = items.map(fromEvent).filter(Boolean);
        store.mergeRemote(remote);
        return remote.length;
      });
    }).then(function (r) { pending = null; return r; }, function (e) { pending = null; throw e; });
    return pending;
  }

  // today's events from the person's other calendars (read only)
  function readDay(dayStart) {
    var a = new Date(dayStart), b = new Date(a.getTime() + 864e5);
    var cid = localStorage.getItem('nudgely.calId');
    return listAll('/users/me/calendarList?maxResults=250').then(function (cals) {
      cals = cals.filter(function (c) { return c.id !== cid && c.summary !== 'Nudgely' && c.selected !== false; });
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

  root.NudgeGoogle = { profile: profile, signIn: signIn, signOut: signOut, token: token, wasConnected: wasConnected, sync: sync, readDay: readDay, ensureCalendar: ensureCalendar };
})(this);
