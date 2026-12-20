/* ABO GHALY — attendance app. Shared core: time math, Firebase REST, auth. */
(function (g) {
  var HZ = (g.HZ = g.HZ || {});
  var pad2 = (n) => String(n).padStart(2, '0');
  HZ.pad2 = pad2;

  /* ---------------- time zone math ---------------- */
  var DOW = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  var MON = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  HZ.DOW = DOW;

  var fmtCache = {};
  function dtf(tz) {
    return (fmtCache[tz] = fmtCache[tz] || new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short'
    }));
  }
  HZ.tzParts = function (ms, tz) {
    var o = {}, parts = dtf(tz).formatToParts(new Date(ms));
    for (var i = 0; i < parts.length; i++) o[parts[i].type] = parts[i].value;
    var H = +o.hour; if (H === 24) H = 0;
    return { y: +o.year, mo: +o.month, d: +o.day, H: H, M: +o.minute, s: +o.second, wd: o.weekday };
  };
  HZ.dayKey = function (ms, tz) {
    var p = HZ.tzParts(ms, tz);
    return p.y + '-' + pad2(p.mo) + '-' + pad2(p.d);
  };
  HZ.minutesOfDay = function (ms, tz) {
    var p = HZ.tzParts(ms, tz); return p.H * 60 + p.M;
  };
  HZ.addDays = function (key, n) {
    var a = key.split('-').map(Number);
    var t = Date.UTC(a[0], a[1] - 1, a[2]) + n * 86400000;
    var d = new Date(t);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  };
  HZ.dowOf = function (key) {
    var a = key.split('-').map(Number);
    return new Date(Date.UTC(a[0], a[1] - 1, a[2])).getUTCDay();
  };
  HZ.weekStart = function (key, weekStartDow) {
    var diff = (HZ.dowOf(key) - weekStartDow + 7) % 7;
    return HZ.addDays(key, -diff);
  };
  HZ.parseHM = function (s) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '').trim());
    if (!m) return null;
    var h = +m[1], mi = +m[2];
    if (h > 23 || mi > 59) return null;
    return h * 60 + mi;
  };
  HZ.hmStr = function (min) {
    min = ((min % 1440) + 1440) % 1440;
    return pad2(Math.floor(min / 60)) + ':' + pad2(min % 60);
  };
  /* epoch for a local wall-clock time in a zone */
  HZ.zonedEpoch = function (dayKey, minutes, tz) {
    var a = dayKey.split('-').map(Number);
    var H = Math.floor(minutes / 60), M = minutes % 60;
    var target = Date.UTC(a[0], a[1] - 1, a[2], H, M, 0);
    var guess = target;
    for (var i = 0; i < 3; i++) {
      var p = HZ.tzParts(guess, tz);
      var asUTC = Date.UTC(p.y, p.mo - 1, p.d, p.H, p.M, p.s);
      var off = asUTC - (guess - (guess % 1000));
      guess = target - off;
    }
    return guess;
  };
  /* The workday flips at the middle of the off window between shifts, so a
     checkout just after the shift ends still belongs to the shift it closed. */
  HZ.dayBoundary = function (startMin, endMin) {
    var offLen = (startMin - endMin + 1440) % 1440;
    if (offLen === 0) offLen = 1440;
    return (endMin + offLen / 2) % 1440;
  };
  /* Which workday does an instant belong to, when the shift may cross midnight? */
  HZ.shiftDay = function (ms, tz, startMin, endMin) {
    var key = HZ.dayKey(ms, tz);
    if (HZ.minutesOfDay(ms, tz) < HZ.dayBoundary(startMin, endMin)) return HZ.addDays(key, -1);
    return key;
  };

  /* ---------------- formatting ---------------- */
  HZ.fmtHM = function (ms, tz) {
    if (ms == null) return '—';
    var p = HZ.tzParts(ms, tz);
    var h = p.H % 12; if (h === 0) h = 12;
    return h + ':' + pad2(p.M) + ' ' + (p.H < 12 ? 'ص' : 'م');
  };
  HZ.fmtHMshort = function (ms, tz) {
    if (ms == null) return '—';
    var p = HZ.tzParts(ms, tz);
    var h = p.H % 12; if (h === 0) h = 12;
    return h + ':' + pad2(p.M);
  };
  HZ.fmtMin = function (min) {
    min = ((min % 1440) + 1440) % 1440;
    var h = Math.floor(min / 60), m = min % 60, h12 = h % 12; if (h12 === 0) h12 = 12;
    return h12 + ':' + pad2(m) + ' ' + (h < 12 ? 'ص' : 'م');
  };
  HZ.fmtDur = function (min) {
    if (min == null || isNaN(min)) return '—';
    min = Math.max(0, Math.round(min));
    var h = Math.floor(min / 60), m = min % 60;
    if (h && m) return h + 'س ' + m + 'د';
    if (h) return h + ' ساعة';
    return m + ' دقيقة';
  };
  HZ.fmtDurShort = function (min) {
    min = Math.max(0, Math.round(min || 0));
    return Math.floor(min / 60) + ':' + pad2(min % 60);
  };
  HZ.fmtDay = function (key) {
    var a = key.split('-').map(Number);
    return DOW[HZ.dowOf(key)] + ' ' + a[2] + ' ' + MON[a[1] - 1];
  };
  HZ.fmtDayShort = function (key) {
    var a = key.split('-').map(Number);
    return DOW[HZ.dowOf(key)].replace('ال', '') + ' ' + a[2];
  };
  HZ.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  };
  HZ.uid = function (n) {
    var s = '', c = 'abcdefghijklmnopqrstuvwxyz0123456789';
    var rnd = g.crypto && g.crypto.getRandomValues ? g.crypto.getRandomValues(new Uint8Array(n || 12)) : null;
    for (var i = 0; i < (n || 12); i++) s += c[(rnd ? rnd[i] : Math.floor(Math.random() * 256)) % c.length];
    return s;
  };

  /* ---------------- settings shape ---------------- */
  HZ.settings = function (raw) {
    raw = raw || {};
    var s = {
      org: raw.org || 'ABO GHALY',
      orgSub: raw.orgSub || 'Jewellery & diamonds',
      tz: raw.tz || 'Africa/Cairo',
      start: raw.start || '14:00',
      end: raw.end || '02:00',
      weekStart: raw.weekStart == null ? 1 : +raw.weekStart, /* 0=Sunday … 6=Saturday */
      grace: raw.grace == null ? 0 : +raw.grace,
      lat: raw.lat == null ? null : +raw.lat,
      lng: raw.lng == null ? null : +raw.lng,
      radius: raw.radius == null ? 150 : +raw.radius
    };
    s.startMin = HZ.parseHM(s.start);
    s.endMin = HZ.parseHM(s.end);
    if (s.startMin == null) s.startMin = 840;
    if (s.endMin == null) s.endMin = 120;
    return s;
  };
  HZ.isNightShift = (s) => s.endMin <= s.startMin;

  /* ---------------- aggregation ---------------- */
  /* punches: {pid:{type,ts,dev,manual}} */
  HZ.buildDays = function (punches, s, now) {
    now = now || Date.now();
    var list = [];
    Object.keys(punches || {}).forEach(function (pid) {
      var p = punches[pid]; if (!p || !p.ts) return;
      list.push({ pid: pid, type: p.type, ts: +p.ts, dev: p.dev || '', manual: !!p.manual });
    });
    list.sort((a, b) => a.ts - b.ts);
    var days = {};
    list.forEach(function (p) {
      var k = HZ.shiftDay(p.ts, s.tz, s.startMin, s.endMin);
      (days[k] = days[k] || []).push(p);
    });
    var out = {};
    Object.keys(days).forEach(function (k) {
      var ps = days[k], sessions = [], cur = null, firstIn = null, lastOut = null, last = null;
      ps.forEach(function (p) {
        last = p;
        if (p.type === 'in') {
          if (firstIn == null || p.ts < firstIn) firstIn = p.ts;
          if (!cur) cur = { in: p.ts, out: null, inManual: p.manual };
        } else {
          if (lastOut == null || p.ts > lastOut) lastOut = p.ts;
          if (cur && !cur.out) { cur.out = p.ts; cur.outManual = p.manual; sessions.push(cur); cur = null; }
          else sessions.push({ in: null, out: p.ts, outManual: p.manual });
        }
      });
      if (cur) sessions.push(cur);
      var worked = 0, open = false;
      sessions.forEach(function (x) {
        if (x.in != null && x.out != null) worked += (x.out - x.in) / 60000;
        else if (x.in != null) { open = true; if (HZ.dayKey(now, s.tz) === k || HZ.shiftDay(now, s.tz, s.startMin, s.endMin) === k) worked += (now - x.in) / 60000; }
      });
      var lateMin = null;
      if (firstIn != null) lateMin = Math.max(0, HZ.minutesOfDay(firstIn, s.tz) - s.startMin - s.grace);
      out[k] = {
        key: k, firstIn: firstIn, lastOut: lastOut, last: last, sessions: sessions,
        lateMin: lateMin, workedMin: worked, open: open,
        missingOut: !!(firstIn != null && !open && lastOut == null && !sessions.some((x) => x.in != null && x.out != null)),
        hasIn: firstIn != null, hasOut: lastOut != null, manual: ps.some((p) => p.manual)
      };
    });
    return out;
  };

  HZ.sumWeek = function (days, weekStartKey, weekStartDow, s, now) {
    var keys = [], k = weekStartKey;
    for (var i = 0; i < 7; i++) keys.push(HZ.addDays(weekStartKey, i));
    var r = { daysWorked: 0, lateCount: 0, lateMin: 0, workedMin: 0, openNow: false, todayOpen: false, ins: [], keys: keys, dayMap: {} };
    keys.forEach(function (dk) {
      var d = days[dk];
      r.dayMap[dk] = d || null;
      if (!d) return;
      if (d.hasIn) { r.daysWorked++; r.ins.push(d.firstIn); }
      if (d.lateMin != null && d.lateMin > 0) { r.lateCount++; r.lateMin += d.lateMin; }
      r.workedMin += d.workedMin;
      if (d.open) r.openNow = true;
    });
    if (r.ins.length) {
      var sum = 0;
      r.ins.forEach(function (t) { sum += HZ.minutesOfDay(t, s.tz); });
      r.avgInMin = Math.round(sum / r.ins.length);
    }
    return r;
  };

  /* ---------------- geo / money ---------------- */
  HZ.distM = function (lat1, lon1, lat2, lon2) {
    var R = 6371000, rad = Math.PI / 180;
    var dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
  };
  HZ.mapsLink = function (lat, lng) {
    if (lat == null || lng == null) return '';
    return 'https://www.google.com/maps?q=' + (+lat).toFixed(6) + ',' + (+lng).toFixed(6);
  };
  HZ.fmtMoney = function (n) {
    n = Math.round((+n || 0) * 100) / 100;
    var s = n.toLocaleString('en-US', { maximumFractionDigits: 2 });
    return s + ' ج';
  };
  HZ.sumBonuses = function (bonuses, weekStartKey, s) {
    var out = { total: 0, week: 0, count: 0, weekCount: 0, list: [] };
    Object.keys(bonuses || {}).forEach(function (k) {
      var b = bonuses[k]; if (!b || b.amount == null) return;
      var amt = +b.amount || 0;
      out.total += amt; out.count++;
      out.list.push({ id: k, amount: amt, date: b.date || '', note: b.note || '', ts: +b.ts || 0 });
      if (weekStartKey && b.date) {
        var w = HZ.weekStart(b.date, s.weekStart);
        if (w === weekStartKey) { out.week += amt; out.weekCount++; }
      }
    });
    out.list.sort(function (a, b) { return (b.date || '').localeCompare(a.date || '') || b.ts - a.ts; });
    return out;
  };

  /* ---------------- Firebase REST ---------------- */
  HZ.cfg = Object.assign({ apiKey: '', databaseURL: '', loginDomain: 'aboghali.app' }, HZ.cfg || {});
  function dbUrl(path, token) {
    var u = HZ.cfg.databaseURL.replace(/\/$/, '') + '/' + path + '.json';
    return token ? u + '?auth=' + encodeURIComponent(token) : u;
  }
  HZ.get = async function (path, token) {
    var r = await fetch(dbUrl(path, token), { cache: 'no-store' });
    if (!r.ok) throw new Error('GET ' + path + ' → ' + r.status);
    return await r.json();
  };
  HZ.put = async function (path, data, token) {
    var r = await fetch(dbUrl(path, token), {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
    });
    if (!r.ok) throw new Error('PUT ' + path + ' → ' + r.status + ' ' + (await r.text()).slice(0, 160));
    return await r.json();
  };
  HZ.patch = async function (path, data, token) {
    var r = await fetch(dbUrl(path, token), {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
    });
    if (!r.ok) throw new Error('PATCH ' + path + ' → ' + r.status + ' ' + (await r.text()).slice(0, 160));
    return await r.json();
  };
  HZ.del = async function (path, token) {
    var r = await fetch(dbUrl(path, token), { method: 'DELETE' });
    if (!r.ok) throw new Error('DELETE ' + path + ' → ' + r.status);
    return true;
  };

  /* ---------------- auth (Firebase email/password) ---------------- */
  var AUTH_KEY = 'hz_auth_v1';
  HZ.auth = {
    save: function (o) { try { localStorage.setItem(AUTH_KEY, JSON.stringify(o)); } catch (e) {} },
    load: function () { try { return JSON.parse(localStorage.getItem(AUTH_KEY) || 'null'); } catch (e) { return null; } },
    clear: function () { try { localStorage.removeItem(AUTH_KEY); } catch (e) {} }
  };
  HZ.signIn = async function (email, password) {
    var r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + HZ.cfg.apiKey, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email, password: password, returnSecureToken: true })
    });
    var j = await r.json();
    if (!r.ok) {
      var m = (j.error && j.error.message) || 'SIGN_IN_FAILED';
      throw new Error(m);
    }
    var s = { idToken: j.idToken, refreshToken: j.refreshToken, exp: Date.now() + (+j.expiresIn || 3600) * 1000 - 60000, email: j.email };
    HZ.auth.save(s);
    return s;
  };
  HZ.token = async function () {
    var s = HZ.auth.load();
    if (!s) throw new Error('NO_SESSION');
    if (Date.now() < s.exp) return s.idToken;
    var r = await fetch('https://securetoken.googleapis.com/v1/token?key=' + HZ.cfg.apiKey, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(s.refreshToken)
    });
    var j = await r.json();
    if (!r.ok) { HZ.auth.clear(); throw new Error('SESSION_EXPIRED'); }
    s.idToken = j.id_token; s.refreshToken = j.refresh_token || s.refreshToken;
    s.exp = Date.now() + (+j.expires_in || 3600) * 1000 - 60000;
    HZ.auth.save(s);
    return s.idToken;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = HZ;
})(typeof window !== 'undefined' ? window : globalThis);
