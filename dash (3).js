/* ABO GHALY — owner dashboard. */
(function () {
  var HZ = window.HZ;
  var $ = (id) => document.getElementById(id);
  var S = HZ.settings(null), EMP = {}, PUNCH = {}, TOKEN = null, TAB = 'today';
  var WEEK_OFFSET = 0, OPEN_EMP = null;

  function toast(msg, kind) {
    var t = $('toast');
    t.className = 'toast ' + (kind || '');
    t.innerHTML = msg;
    t.classList.remove('hide');
    clearTimeout(t._t);
    t._t = setTimeout(function () { t.classList.add('hide'); }, 4200);
  }
  function show(id) { ['boot', 'login', 'app'].forEach((x) => $(x).classList.toggle('hide', x !== id)); }

  /* ---------------- auth ---------------- */
  async function trySession() {
    try {
      TOKEN = await HZ.token();
      await loadAll();
      show('app');
      render();
    } catch (e) {
      show('login');
    }
  }
  async function doLogin(ev) {
    ev.preventDefault();
    var em = $('email').value.trim(), pw = $('pass').value;
    $('loginErr').textContent = '';
    $('loginBtn').disabled = true;
    $('loginBtn').textContent = 'بيدخل…';
    try {
      await HZ.signIn(em, pw);
      TOKEN = await HZ.token();
      await loadAll();
      show('app');
      render();
    } catch (e) {
      var m = String(e.message || '');
      $('loginErr').textContent = /INVALID_LOGIN|INVALID_PASSWORD|EMAIL_NOT_FOUND/.test(m)
        ? 'الإيميل أو الباسورد غلط.' : /TOO_MANY/.test(m) ? 'محاولات كتير. استنى شوية وجرب تاني.' : 'مش عارف يدخل. جرب تاني.';
    }
    $('loginBtn').disabled = false;
    $('loginBtn').textContent = 'دخول';
  }
  function logout() { HZ.auth.clear(); TOKEN = null; show('login'); }

  /* ---------------- data ---------------- */
  async function loadAll() {
    var res = await Promise.all([
      HZ.get('settings/public'),
      HZ.get('employees', TOKEN),
      HZ.get('punches', TOKEN)
    ]);
    S = HZ.settings(res[0]);
    EMP = res[1] || {};
    PUNCH = res[2] || {};
    applyBrand();
  }
  async function reload() {
    await loadAll();
    render();
  }
  function applyBrand() {
    $('orgName').textContent = S.org;
    $('orgSub').textContent = S.orgSub;
    document.title = S.org + ' — الحضور والانصراف';
  }
  function empById(id) {
    var e = EMP[id];
    if (!e || !e.public || !e.public.name) return null;
    return { id: id, name: e.public.name, active: e.public.active !== false, role: e.public.role || '', secret: e.secret || '' };
  }
  function empList() {
    return Object.keys(EMP).filter((k) => empById(k)).map(empById).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  }
  function punchesOf(id) {
    var raw = PUNCH[id] || {}, out = {};
    Object.keys(raw).forEach(function (k) {
      var v = raw[k];
      if (!v || typeof v !== 'object') return;
      if (v.type || v.ts) out[k] = v;
      else Object.keys(v).forEach(function (pid) { out[pid] = v[pid]; });
    });
    return out;
  }

  /* ---------------- render ---------------- */
  function render() {
    $('nav').querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.tab === TAB);
    });
    ['today', 'week', 'people', 'settings'].forEach(function (t) {
      $('tab-' + t).classList.toggle('hide', t !== TAB);
    });
    if (TAB === 'today') renderToday();
    if (TAB === 'week') renderWeek();
    if (TAB === 'people') renderPeople();
    if (TAB === 'settings') renderSettings();
  }

  function renderToday() {
    var now = Date.now();
    var dk = HZ.shiftDay(now, S.tz, S.startMin, S.endMin);
    var emps = empList().filter((e) => e.active);
    var rows = [], inNow = 0, lateToday = 0, done = 0, absent = 0;
    emps.forEach(function (e) {
      var days = HZ.buildDays(punchesOf(e.id), S, now);
      var d = days[dk] || null;
      var st, cls;
      if (d && d.open) { inNow++; st = 'في الشغل'; cls = 'ok'; }
      else if (d && d.hasOut) { done++; st = 'خلص'; cls = 'mut'; }
      else if (d && d.hasIn) { done++; st = 'خلص'; cls = 'mut'; }
      else { absent++; st = 'لسه مجاش'; cls = 'mut'; }
      if (d && d.lateMin > 0) lateToday++;
      rows.push({ e: e, d: d, st: st, cls: cls });
    });
    $('sIn').textContent = inNow;
    $('sLate').textContent = lateToday;
    $('sDone').textContent = done;
    $('sAbsent').textContent = absent;
    $('todayDate').textContent = HZ.fmtDay(dk) + ' · شيفت ' + HZ.fmtMin(S.startMin) + ' → ' + HZ.fmtMin(S.endMin);

    rows.sort(function (a, b) {
      var rank = (r) => (r.d && r.d.open ? 0 : r.d && r.d.hasIn ? 1 : 2);
      return rank(a) - rank(b) || a.e.name.localeCompare(b.e.name, 'ar');
    });

    $('todayList').innerHTML = rows.length ? rows.map(function (r) {
      var d = r.d;
      var sub = d ? ('حضور ' + HZ.fmtHM(d.firstIn, S.tz) + (d.lastOut ? ' · انصراف ' + HZ.fmtHM(d.lastOut, S.tz) : '')) : 'مفيش بصمة النهاردة';
      var badges = '';
      if (d && d.lateMin > 0) badges += '<span class="pill warn">متأخر ' + HZ.fmtDur(d.lateMin) + '</span> ';
      if (d && d.open) badges += '<span class="pill ok"><span class="dot"></span> ' + HZ.fmtDur((now - d.sessions[d.sessions.length - 1].in) / 60000) + '</span> ';
      if (d && d.hasOut) badges += '<span class="pill mut">' + HZ.fmtDur(d.workedMin) + '</span> ';
      if (d && d.missingOut && !d.open) badges += '<span class="pill bad">ناقص انصراف</span> ';
      return '<div class="row" data-emp="' + r.e.id + '">' +
        '<div class="av">' + HZ.esc(r.e.name.trim().charAt(0)) + '</div>' +
        '<div class="gr"><div class="nm">' + HZ.esc(r.e.name) + '</div><div class="mt">' + sub + '</div></div>' +
        '<div class="end">' + (badges || '<span class="pill mut">' + r.st + '</span>') + '</div></div>';
    }).join('') : '<div class="empty">مفيش موظفين لسه. ضيف الموظفين من تبويب «الموظفين».</div>';

    $('todayList').querySelectorAll('[data-emp]').forEach(function (el) {
      el.addEventListener('click', function () { openEmp(el.dataset.emp); });
    });
  }

  function renderWeek() {
    var now = Date.now();
    var todayKey = HZ.shiftDay(now, S.tz, S.startMin, S.endMin);
    var base = HZ.addDays(todayKey, WEEK_OFFSET * 7);
    var wk = HZ.weekStart(base, S.weekStart);
    var wkEnd = HZ.addDays(wk, 6);
    $('weekRange').textContent = HZ.fmtDay(wk) + ' — ' + HZ.fmtDay(wkEnd);
    $('wkStart').textContent = HZ.fmtMin(S.startMin);
    $('wkDay').textContent = HZ.DOW[S.weekStart];
    $('weekNext').disabled = WEEK_OFFSET >= 0;

    var emps = empList().filter((e) => e.active);
    var rows = emps.map(function (e) {
      var days = HZ.buildDays(punchesOf(e.id), S, now);
      var w = HZ.sumWeek(days, wk, S.weekStart, S, now);
      return { e: e, w: w, days: days };
    });
    rows.sort(function (a, b) { return b.w.lateCount - a.w.lateCount || b.w.workedMin - a.w.workedMin; });

    $('weekBody').innerHTML = rows.length ? rows.map(function (r) {
      return '<div class="tr tap" data-emp="' + r.e.id + '">' +
        '<div class="nmc">' + HZ.esc(r.e.name) + '<span>' + daysTxt(r.w.daysWorked) + ' · ' + HZ.fmtDurShort(r.w.workedMin) + ' س</span></div>' +
        '<div class="c' + (r.w.lateCount ? ' bad' : '') + '"><b>' + r.w.lateCount + '</b></div>' +
        '<div class="c' + (r.w.lateMin ? ' bad' : '') + '">' + (r.w.lateMin ? HZ.fmtDur(r.w.lateMin) : '—') + '</div>' +
        '<div class="c gold">' + HZ.fmtDurShort(r.w.workedMin) + '</div></div>';
    }).join('') : '<div class="empty" style="margin:12px">مفيش موظفين</div>';

    $('weekBody').querySelectorAll('[data-emp]').forEach(function (el) {
      el.addEventListener('click', function () { openEmp(el.dataset.emp, wk); });
    });

    // totals
    var totLate = rows.reduce((a, r) => a + r.w.lateCount, 0);
    var totHours = rows.reduce((a, r) => a + r.w.workedMin, 0);
    $('wLate').textContent = totLate;
    $('wHours').textContent = HZ.fmtDurShort(totHours);
    $('wPeople').textContent = rows.length;
  }

  function daysTxt(n) {
    if (n === 1) return 'يوم واحد';
    if (n === 2) return 'يومين';
    return n + ' أيام';
  }

  function renderPeople() {
    var emps = empList();
    $('peopleCount').textContent = emps.length;
    $('peopleList').innerHTML = emps.length ? emps.map(function (e) {
      var devs = {};
      Object.keys(punchesOf(e.id)).forEach(function (k) { var p = punchesOf(e.id)[k]; if (p && p.dev) devs[p.dev] = 1; });
      var devCount = Object.keys(devs).length;
      return '<div class="row">' +
        '<div class="av">' + HZ.esc(e.name.trim().charAt(0)) + '</div>' +
        '<div class="gr"><div class="nm">' + HZ.esc(e.name) + (e.active ? '' : ' <span class="pill mut">موقوف</span>') + '</div>' +
        '<div class="mt">' + (devCount > 1 ? '<span style="color:var(--warn)">⚠ اتفتح من ' + devCount + ' أجهزة</span>' : devCount === 1 ? 'جهاز واحد' : 'مفيش بصمات') + '</div></div>' +
        '<div class="end" style="display:flex;gap:6px">' +
        '<button class="btn ghost sm" data-link="' + e.id + '">اللينك</button>' +
        '<button class="btn ghost sm" data-more="' + e.id + '">⋯</button></div></div>';
    }).join('') : '<div class="empty">ضيف أول موظف بالزرار اللي تحت.</div>';
    $('peopleList').querySelectorAll('[data-link]').forEach(function (b) {
      b.addEventListener('click', function () { showLink(b.dataset.link); });
    });
    $('peopleList').querySelectorAll('[data-more]').forEach(function (b) {
      b.addEventListener('click', function () { openEmp(b.dataset.more); });
    });
  }

  function renderSettings() {
    $('setOrg').value = S.org;
    $('setOrgSub').value = S.orgSub;
    $('setStart').value = S.start;
    $('setEnd').value = S.end;
    $('setWeek').value = String(S.weekStart);
    $('setGrace').value = String(S.grace);
    $('setTz').value = S.tz;
  }

  /* ---------------- employee sheet ---------------- */
  function openEmp(id, wkKey) {
    OPEN_EMP = id;
    var e = empById(id); if (!e) return;
    var now = Date.now();
    var days = HZ.buildDays(punchesOf(id), S, now);
    var keys = Object.keys(days).sort().reverse().slice(0, 14);
    var html = '<h3>' + HZ.esc(e.name) + '</h3><div class="hint">' + (e.role ? HZ.esc(e.role) + ' · ' : '') + 'آخر ١٤ شيفت</div>';
    html += '<div class="list">' + (keys.length ? keys.map(function (k) {
      var d = days[k];
      var badges = '';
      if (d.lateMin > 0) badges += '<span class="pill warn">+' + HZ.fmtDur(d.lateMin) + '</span>';
      if (d.open) badges += '<span class="pill ok">مفتوح</span>';
      if (d.manual) badges += '<span class="pill mut">يدوي</span>';
      return '<div class="row"><div class="gr"><div class="nm">' + HZ.fmtDay(k) + '</div>' +
        '<div class="mt">حضور ' + HZ.fmtHM(d.firstIn, S.tz) + ' · انصراف ' + HZ.fmtHM(d.lastOut, S.tz) + '</div></div>' +
        '<div class="end">' + (badges || '') + '<div class="mt num">' + HZ.fmtDurShort(d.workedMin) + ' س</div></div></div>';
    }).join('') : '<div class="empty">مفيش بصمات</div>') + '</div>';
    html += '<div class="grid2" style="margin-top:16px">' +
      '<button class="btn ghost sm" id="shAdd" style="width:100%">+ بصمة يدوية</button>' +
      '<button class="btn ghost sm" id="shLink" style="width:100%">لينك الموظف</button></div>';
    html += '<div class="grid2" style="margin-top:8px">' +
      '<button class="btn ghost sm" id="shToggle" style="width:100%">' + (e.active === false ? 'تشغيل الحساب' : 'إيقاف الحساب') + '</button>' +
      '<button class="btn danger sm" id="shDel" style="width:100%">حذف الموظف</button></div>';
    $('sheetBox').innerHTML = html;
    $('sheet').classList.remove('hide');
    $('shLink').onclick = function () { showLink(id); };
    $('shAdd').onclick = function () { openManual(id); };
    $('shToggle').onclick = async function () {
      await HZ.patch('employees/' + id + '/public', { active: !(e.active !== false) }, TOKEN);
      toast(e.active === false ? 'تم تشغيل الحساب' : 'تم إيقاف الحساب', 'ok');
      closeSheet(); await reload();
    };
    $('shDel').onclick = async function () {
      if (!confirm('حذف ' + e.name + ' وكل بصماته؟ مش هينفع ترجع.')) return;
      await HZ.del('employees/' + id, TOKEN);
      await HZ.del('punches/' + id, TOKEN);
      toast('اتحذف', 'ok'); closeSheet(); await reload();
    };
  }
  function closeSheet() { $('sheet').classList.add('hide'); OPEN_EMP = null; }

  function showLink(id) {
    var e = empById(id); if (!e) return;
    var url = location.origin + location.pathname.replace(/index\.html$/, '') + 'e.html?e=' + encodeURIComponent(id) + '&t=' + encodeURIComponent(e.secret || '');
    var html = '<h3>لينك ' + HZ.esc(e.name) + '</h3>' +
      '<div class="hint">ابعت اللينك ده للموظف على واتساب. بيفتح من الموبايل وبيسجل عليه حضوره.</div>' +
      '<div class="card mono" style="word-break:break-all">' + HZ.esc(url) + '</div>' +
      '<div class="grid2" style="margin-top:12px">' +
      '<button class="btn sm" id="cpLink" style="width:100%">نسخ اللينك</button>' +
      '<button class="btn ghost sm" id="waLink" style="width:100%">واتساب</button></div>' +
      '<div class="note" style="text-align:start;margin-top:14px">اللينك ده خاص بالموظف. أي حد يفتحه يقدر يسجل بدله، فمتبعتوش لحد تاني.</div>';
    $('sheetBox').innerHTML = html;
    $('sheet').classList.remove('hide');
    $('cpLink').onclick = async function () {
      try { await navigator.clipboard.writeText(url); toast('اتنسخ ✓', 'ok'); }
      catch (e) { toast('انسخه من فوق', 'bad'); }
    };
    $('waLink').onclick = function () { window.open('https://wa.me/?text=' + encodeURIComponent(url), '_blank'); };
  }

  function openManual(id) {
    var e = empById(id); if (!e) return;
    var dk = HZ.shiftDay(Date.now(), S.tz, S.startMin, S.endMin);
    var html = '<h3>بصمة يدوية</h3><div class="hint">لما الموظف ينسى يبصم. بتتسجل باسمه ومكتوب عليها إنها يدوية.</div>' +
      '<div class="field"><label>الموظف</label><input class="inp" value="' + HZ.esc(e.name) + '" disabled></div>' +
      '<div class="grid2"><div class="field"><label>النوع</label><select class="inp" id="mType"><option value="in">حضور</option><option value="out">انصراف</option></select></div>' +
      '<div class="field"><label>التاريخ</label><input class="inp" type="date" id="mDate" value="' + dk + '"></div></div>' +
      '<div class="field"><label>الوقت</label><input class="inp" type="time" id="mTime" value="' + S.start + '"></div>' +
      '<div class="grid2"><button class="btn sm" id="mSave" style="width:100%">تسجيل</button><button class="btn ghost sm" id="mCancel" style="width:100%">إلغاء</button></div>';
    $('sheetBox').innerHTML = html;
    $('sheet').classList.remove('hide');
    $('mCancel').onclick = function () { closeSheet(); };
    $('mSave').onclick = async function () {
      var min = HZ.parseHM($('mTime').value), dk2 = $('mDate').value;
      if (min == null || !dk2) { toast('حدد التاريخ والوقت', 'bad'); return; }
      var ts = HZ.zonedEpoch(dk2, min, S.tz);
      var pid = 'm' + Date.now().toString(36) + HZ.uid(4);
      try {
        await HZ.put('punches/' + id + '/' + (e.secret || 'owner') + '/' + pid, {
          type: $('mType').value, ts: ts, dev: 'owner', manual: true
        }, TOKEN);
        toast('اتسجلت', 'ok'); closeSheet(); await reload();
      } catch (err) { console.error(err); toast('مش عارف أسجل', 'bad'); }
    };
  }

  /* ---------------- add employee ---------------- */
  function addEmployee() {
    var html = '<h3>موظف جديد</h3><div class="hint">اكتب اسمه، وبعدها هتاخد لينك تبعتهوله.</div>' +
      '<div class="field"><label>الاسم</label><input class="inp" id="nName" placeholder="مثال: أحمد محمد" autocomplete="off"></div>' +
      '<div class="field"><label>الوظيفة (اختياري)</label><input class="inp" id="nRole" placeholder="مثال: بائع" autocomplete="off"></div>' +
      '<div class="grid2"><button class="btn sm" id="nSave" style="width:100%">إضافة</button><button class="btn ghost sm" id="nCancel" style="width:100%">إلغاء</button></div>';
    $('sheetBox').innerHTML = html;
    $('sheet').classList.remove('hide');
    $('nCancel').onclick = closeSheet;
    $('nSave').onclick = async function () {
      var name = $('nName').value.trim();
      if (name.length < 2) { toast('اكتب الاسم', 'bad'); return; }
      var id = 'e' + Date.now().toString(36) + HZ.uid(4);
      var secret = HZ.uid(20);
      $('nSave').disabled = true; $('nSave').textContent = 'بيضيف…';
      try {
        await HZ.put('employees/' + id, {
          public: { name: name, role: $('nRole').value.trim(), active: true, createdAt: Date.now() },
          secret: secret
        }, TOKEN);
        await reload();
        closeSheet();
        showLink(id);
      } catch (e) { console.error(e); toast('مش عارف يضيف', 'bad'); $('nSave').disabled = false; $('nSave').textContent = 'إضافة'; }
    };
  }

  /* ---------------- settings save ---------------- */
  async function saveSettings(ev) {
    ev.preventDefault();
    var st = $('setStart').value, en = $('setEnd').value;
    if (HZ.parseHM(st) == null || HZ.parseHM(en) == null) { toast('الوقت غلط', 'bad'); return; }
    var data = {
      org: $('setOrg').value.trim() || 'ABO GHALY',
      orgSub: $('setOrgSub').value.trim(),
      start: st, end: en,
      weekStart: +$('setWeek').value,
      grace: Math.max(0, +$('setGrace').value || 0),
      tz: $('setTz').value.trim() || 'Africa/Cairo'
    };
    try {
      await HZ.patch('settings/public', data, TOKEN);
      toast('اتحفظ ✓', 'ok');
      await reload();
    } catch (e) { console.error(e); toast('مش عارف يحفظ', 'bad'); }
  }

  /* ---------------- wiring ---------------- */
  $('loginForm').addEventListener('submit', doLogin);
  $('logout').addEventListener('click', logout);
  $('nav').addEventListener('click', function (ev) {
    var b = ev.target.closest('button[data-tab]'); if (!b) return;
    TAB = b.dataset.tab; render();
  });
  $('weekPrev').addEventListener('click', function () { WEEK_OFFSET--; renderWeek(); });
  $('weekNext').addEventListener('click', function () { if (WEEK_OFFSET < 0) { WEEK_OFFSET++; renderWeek(); } });
  $('addEmp').addEventListener('click', addEmployee);
  $('settingsForm').addEventListener('submit', saveSettings);
  $('sheet').addEventListener('click', function (ev) { if (ev.target.id === 'sheet') closeSheet(); });

  /* keep the dashboard fresh while it stays open */
  setInterval(async function () {
    if (document.hidden || !TOKEN || TAB === 'settings') return;
    try { await loadAll(); render(); } catch (e) {}
  }, 60000);
  document.addEventListener('visibilitychange', async function () {
    if (!document.hidden && TOKEN) { try { await loadAll(); render(); } catch (e) {} }
  });

  trySession();
})();
