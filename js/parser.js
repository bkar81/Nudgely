/* Nudgely · plain-English time parser · © BYK. All Rights Reserved. */
(function (root) {
  'use strict';

  var NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
    nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
    seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, 'twenty five': 25, thirty: 30, forty: 40,
    'forty five': 45, fifty: 50, sixty: 60, ninety: 90, couple: 2, few: 3 };
  var DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  var DAY_RE = '(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:rs|rsday)?|fri(?:day)?|sat(?:urday)?)';
  var MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  var MON_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
  var NUMW = '(\\d+(?:\\.\\d+)?|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty(?: five)?|thirty|forty(?: five)?|fifty|sixty|ninety|couple(?: of)?|few)';
  var PARTS = { morning: 9, afternoon: 14, evening: 18, night: 21, tonight: 21 };

  function dayIndex(w) { w = w.slice(0, 3); for (var i = 0; i < 7; i++) if (DAYS[i].slice(0, 3) === w) return i; return -1; }
  function num(w) { w = String(w).replace(/ of$/, ''); return isNaN(+w) ? (NUM[w] || 0) : +w; }
  function startOfDay(d) { var x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }

  function parse(input, opts) {
    opts = opts || {};
    var now = opts.now ? new Date(opts.now) : new Date();
    var defMin = opts.defaultMinutes == null ? 15 : opts.defaultMinutes;
    var morningHour = opts.morningHour || 9;
    var raw = String(input || '').trim();
    var t = ' ' + raw.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ') + ' ';
    var keep = ' ' + raw.replace(/\s+/g, ' ') + ' ';
    var date = null, hour = null, minute = 0, rel = null, repeat = null, explicitAmPm = false, part = null;

    function cut(re, fn) {
      var m = re.exec(t);
      if (!m) return false;
      if (fn(m) === false) return false;
      var a = m.index, b = m.index + m[0].length;
      t = t.slice(0, a) + ' ' + t.slice(b);
      keep = keep.slice(0, a) + ' ' + keep.slice(b);
      return true;
    }

    // lead-in phrases
    cut(/^ (?:hey nudgely,? |ok nudgely,? )?(?:please )?(?:remind me (?:to |about |that i (?:have|need) to |that |of )?|nudge me (?:to |about )?|ping me (?:to |about )?|don't let me forget (?:to )?|don't forget (?:to )?|i (?:need|have|want|got) to |i should |tell me to |note:? |add )/, function () {});

    // repeats
    cut(/ (?:every ?day|daily)(?: at)? /, function () { repeat = 'daily'; });
    cut(/ every (?:week ?days?|weekday) /, function () { repeat = 'weekdays'; });
    cut(new RegExp(' every ' + DAY_RE + ' '), function (m) { repeat = 'weekly'; date = nextDow(dayIndex(m[1]), true); });
    cut(/ (?:every week|weekly) /, function () { repeat = 'weekly'; });
    cut(/ (?:every month|monthly) /, function () { repeat = 'monthly'; });
    cut(/ every (morning|afternoon|evening|night) /, function (m) { repeat = 'daily'; part = m[1]; });
    cut(/ every (\d+) (minutes?|mins?|hours?|hrs?) /, function (m) {
      repeat = (/^h/.test(m[2]) ? m[1] * 60 : +m[1]) + 'm'; rel = parseInt(repeat, 10);
    });

    function nextDow(i, allowToday) {
      var d = startOfDay(now), diff = (i - d.getDay() + 7) % 7;
      if (diff === 0 && !allowToday) diff = 7;
      return addDays(d, diff);
    }

    // relative: in 20 minutes, after half an hour, in 2 hours, in 3 days
    cut(/ (?:in|after|within) (?:a |an )?half (?:an? )?hour /, function () { rel = 30; });
    cut(/ (?:in|after) (?:an |one )?hour and (?:a )?half /, function () { rel = 90; });
    cut(new RegExp(' (?:in|after) ' + NUMW + ' ?(minutes?|mins?|min|m|hours?|hrs?|hr|h|days?|weeks?)(?: time| from now)? '), function (m) {
      var n = num(m[1]); if (!n) return false;
      var u = m[2];
      if (/^m/.test(u)) rel = n;
      else if (/^h/.test(u)) rel = n * 60;
      else if (/^d/.test(u)) { date = addDays(startOfDay(now), n); rel = null; return; }
      else { date = addDays(startOfDay(now), n * 7); return; }
    });
    cut(new RegExp(' ' + NUMW + ' (minutes?|mins|hours?|hrs) (?:from now|later) '), function (m) {
      var n = num(m[1]); if (!n) return false;
      rel = /^h/.test(m[2]) ? n * 60 : n;
    });

    // dates
    cut(/ (?:the )?day after tomorrow /, function () { date = addDays(startOfDay(now), 2); });
    cut(/ (?:tomorrow|tmrw|tmr|tomorow)(?: (morning|afternoon|evening|night))? /, function (m) { date = addDays(startOfDay(now), 1); if (m[1]) part = m[1]; });
    cut(/ today /, function () { date = startOfDay(now); });
    cut(/ tonight /, function () { date = startOfDay(now); part = 'tonight'; });
    cut(/ this (morning|afternoon|evening) /, function (m) { date = startOfDay(now); part = m[1]; });
    cut(/ next week /, function () { date = nextDow(1, false); if (date - startOfDay(now) < 864e5 * 2) date = addDays(date, 7); });
    cut(/ next month /, function () { var d = startOfDay(now); d.setMonth(d.getMonth() + 1, 1); date = d; });
    cut(new RegExp(' (?:on )?(?:(next|this|coming) )?' + DAY_RE + '(?: (morning|afternoon|evening|night))? '), function (m) {
      var i = dayIndex(m[2]); if (i < 0) return false;
      date = nextDow(i, false);
      if (m[1] === 'next' && date - startOfDay(now) < 864e5 * 7 && i === now.getDay()) date = addDays(startOfDay(now), 7);
      if (m[3]) part = m[3];
    });
    cut(new RegExp(' (?:on )?(?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ' + MON_RE + '(?: (\\d{4}))? '), function (m) { date = mkDate(+m[1], m[2], m[3]); });
    cut(new RegExp(' (?:on )?' + MON_RE + ' (\\d{1,2})(?:st|nd|rd|th)?(?:,? (\\d{4}))? '), function (m) { date = mkDate(+m[2], m[1], m[3]); });
    cut(/ (?:on )?(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))? /, function (m) {
      var d = +m[1], mo = +m[2] - 1; if (d > 31 || mo > 11) return false;
      var y = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : now.getFullYear();
      var x = new Date(y, mo, d); if (!m[3] && x < startOfDay(now)) x.setFullYear(y + 1); date = x;
    });
    cut(/ (?:on )?(?:the )?(\d{1,2})(?:st|nd|rd|th) /, function (m) {
      var d = +m[1]; if (d < 1 || d > 31) return false;
      var x = new Date(now.getFullYear(), now.getMonth(), d); if (x < startOfDay(now)) x.setMonth(x.getMonth() + 1); date = x;
    });

    function mkDate(d, mon, y) {
      var mo = MONTHS.indexOf(mon.slice(0, 3));
      var x = new Date(y ? +y : now.getFullYear(), mo, d);
      if (!y && x < startOfDay(now)) x.setFullYear(x.getFullYear() + 1);
      return x;
    }

    // times
    cut(/ (?:at |by |around )?(noon|midday|mid day) /, function () { hour = 12; explicitAmPm = true; });
    cut(/ (?:at |by )?midnight /, function () { hour = 23; minute = 59; explicitAmPm = true; });
    cut(/ (?:at |by |around |@ ?)?(\d{1,2})(?:[:.](\d{2}))? ?(a\.?m\.?|p\.?m\.?)(?= |$)/, function (m) {
      hour = +m[1] % 12 + (/^p/.test(m[3]) ? 12 : 0); minute = +(m[2] || 0); explicitAmPm = true;
      if (+m[1] > 12) return false;
    });
    cut(/ (?:at |by |around |@ ?)?(\d{1,2})[:.](\d{2})(?: (?:hrs|hours))? /, function (m) {
      if (+m[1] > 23 || +m[2] > 59) return false;
      hour = +m[1]; minute = +m[2]; explicitAmPm = hour > 12 || hour === 0;
    });
    cut(/ (?:at |by |around )(\d{1,2})(?: o'? ?clock)? /, function (m) { if (+m[1] > 23) return false; hour = +m[1]; minute = 0; explicitAmPm = hour > 12 || hour === 0; });
    cut(/ (\d{1,2}) o'? ?clock /, function (m) { hour = +m[1]; minute = 0; });
    cut(/ (?:in the )?(morning|afternoon|evening|night) /, function (m) { part = m[1]; });
    if (hour === null) cut(/ (?:at|by|before|after) (breakfast|lunch|dinner)(?: time)? /, function (m) {
      hour = { breakfast: 8, lunch: 13, dinner: 20 }[m[1]]; explicitAmPm = true;
    });

    if (part && hour !== null && !explicitAmPm) {
      if (part !== 'morning' && hour < 12) hour += 12;
      explicitAmPm = true;
    }
    if (part && hour === null) { hour = part === 'morning' ? morningHour : PARTS[part]; minute = 0; explicitAmPm = true; }

    var due, hadTime = hour !== null || rel !== null, hadDate = !!date;
    if (rel !== null) {
      due = new Date(now.getTime() + rel * 60000);
    } else if (hour !== null) {
      var base = date || startOfDay(now);
      due = new Date(base); due.setHours(hour, minute, 0, 0);
      if (!explicitAmPm && hour >= 1 && hour <= 12) {
        if (!date) {
          // pick the next time this clock time comes round
          var alt = new Date(due); alt.setHours(hour % 12 + 12);
          if (hour === 12) { alt = new Date(due); alt.setHours(0); alt = addDays(alt, 1); }
          if (due <= now && alt > now) due = alt;
        } else if (hour <= 6) due.setHours(hour + 12);
      }
      if (!date && due <= now) due = addDays(due, 1);
    } else if (date) {
      due = new Date(date); due.setHours(morningHour, 0, 0, 0);
      if (due <= now) due = new Date(now.getTime() + defMin * 60000);
    } else {
      due = new Date(now.getTime() + defMin * 60000);
    }
    if (repeat === 'weekdays') { while (due.getDay() === 0 || due.getDay() === 6) due = addDays(due, 1); }

    var title = keep.replace(/\s+/g, ' ')
      .replace(/^[\s,.;:-]*(?:to |about |that |for )?/i, '')
      .replace(/\s+(?:at|on|by|in|for|to|and|the)\s*$/i, '')
      .replace(/^\s*(?:at|on|by)\s+/i, '')
      .replace(/[\s,.;:!-]+$/, '').trim();
    if (title) title = title.charAt(0).toUpperCase() + title.slice(1);
    return { title: title || raw, due: due, repeat: repeat, hadTime: hadTime, hadDate: hadDate };
  }

  function nextRepeat(due, repeat, now) {
    var d = new Date(due); now = now ? new Date(now) : new Date();
    var guard = 0;
    do {
      if (repeat === 'daily') d.setDate(d.getDate() + 1);
      else if (repeat === 'weekly') d.setDate(d.getDate() + 7);
      else if (repeat === 'monthly') d.setMonth(d.getMonth() + 1);
      else if (repeat === 'weekdays') { do { d.setDate(d.getDate() + 1); } while (d.getDay() === 0 || d.getDay() === 6); }
      else if (/^\d+m$/.test(repeat || '')) d = new Date(d.getTime() + parseInt(repeat, 10) * 60000);
      else return null;
    } while (d <= now && ++guard < 2000);
    return d;
  }

  // voice replies to an alert: done / snooze 10 minutes / move to tomorrow
  function parseReply(text) {
    var t = ' ' + String(text || '').toLowerCase() + ' ';
    if (/ (done|did it|finished|completed|yes|ok done|got it|mark (it )?done|tick) /.test(t)) return { action: 'done' };
    if (/ (tomorrow|move to tomorrow) /.test(t)) return { action: 'tomorrow' };
    var m = new RegExp(' (?:snooze|later|remind me again|again)?(?: (?:for|in|after))? ' + NUMW + ' ?(minutes?|mins?|hours?|hrs?) ').exec(t);
    if (m && num(m[1])) return { action: 'snooze', minutes: /^h/.test(m[2]) ? num(m[1]) * 60 : num(m[1]) };
    if (/ (half an hour|half hour) /.test(t)) return { action: 'snooze', minutes: 30 };
    if (/ (snooze|later|not now|remind me later|again) /.test(t)) return { action: 'snooze' };
    if (/ (delete|remove|cancel) /.test(t)) return { action: 'delete' };
    return null;
  }

  function isQuery(text) {
    var t = String(text || '').toLowerCase();
    if (/^(what'?s|what is|what are|show|read|tell me|list|any|do i have)\b/.test(t) && /(today|tomorrow|schedule|agenda|plan|day|reminders?|events?|calendar|pending)/.test(t)) {
      return { when: /tomorrow/.test(t) ? 'tomorrow' : 'today' };
    }
    return null;
  }

  var api = { parse: parse, nextRepeat: nextRepeat, parseReply: parseReply, isQuery: isQuery };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.NudgeParser = api;
})(this);
