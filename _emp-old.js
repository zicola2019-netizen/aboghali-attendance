/* ABO GHALY — employee check-in page. */
(function () {
  var HZ = window.HZ;
  var q = new URLSearchParams(location.search);
  var EMP = q.get('e') || '';
  var TOK = q.get('t') || '';
  var S = null, PUB = null, PUNCHES = {}, DEV = devId(), busy = false, timer = null;

  function devId() {
    var k = 'hz_dev_v1', v = null;
    try { v = localStorage.getItem(k); } catch (e) {}
    if (!v) { v = 'd' + HZ.uid(14); try { localStorage.setItem(k, v); } catch (e) {} }
    return v;
  }
  var $ = (id) => document.getElementById(id);
  function show(id) { ['loading', 'dead', 'app'].forEach((x) => $(x).classList.toggle('hide', x !== id)); }

  function toast(msg, kind) {
    var t = $('toast');
    t.className = 'toast ' + (kind || '') + ' show';
    t.innerHTML = msg;
    t.classList.remove('hide');
    clearTimeout(t._t);
    t._t = setTimeout(function () { t.classList.add('hide'); }, 4200);
  }

  async function boot() {
    if (!EMP || !TOK) { show('dead'); $('deadMsg').textContent = 'اللينك ناقص. اطلب من صاحب المحل يبعتلك اللينك كامل تاني.'; return; }
    try {
      var res = await Promise.all([
        HZ.get('settings/public'),
        HZ.get('employees/' + encodeURIComponent(EMP) + '/public')
      ]);
      S = HZ.settings(res[0]);
      PUB = res[1];
      if (!PUB || PUB.active === false) {
        show('dead');
        $('deadMsg').textContent = 'اللينك ده مش شغال. اتأكد من صاحب المحل إن حسابك مفتوح.';
        return;
      }
      document.title = PUB.name + ' — ' + S.org;
      $('who').textContent = PUB.name;
      $('org').textContent = S.org + ' · ' + S.orgSub;
      $('logo').src = 'img/logo.jpg';
      await loadPunches();
      render();
      show('app');
      timer = setInterval(tick, 1000);
    } catch (e) {
      show('dead');
      $('deadMsg').textContent = 'مش عارف أوصل للسيرفر. جرّب تحديث الصفحة.';
      console.error(e);
    }
  }

  async function loadPunches() {
    var d = await HZ.get('punches/' + encodeURIComponent(EMP) + '/' + encodeURIComponent(TOK));
    PUNCHES = d || {};
  }

  function todayKey() { return HZ.shiftDay(Date.now(), S.tz, S.startMin, S.endMin); }

  function render() {
    var days = HZ.buildDays(PUNCHES, S, Date.now());
    var dk = todayKey();
    var d = days[dk] || null;
    var open = !!(d && d.open);
    var btn = $('btn');
    btn.classList.toggle('out', open);
    btn.disabled = busy;
    $('btnLabel').textContent = open ? 'تسجيل انصراف' : 'تسجيل حضور';
    $('btnIc').textContent = open ? '⏻' : '✓';

    $('shiftLine').textContent = 'الشيفت: ' + HZ.fmtMin(S.startMin) + ' — ' + HZ.fmtMin(S.endMin) +
      (HZ.isNightShift(S) ? ' (بيخلص بعد نص الليل)' : '');

    var st = $('status');
    if (open) {
      var mins = (Date.now() - d.sessions[d.sessions.length - 1].in) / 60000;
      st.innerHTML = '<span class="pill ok"><span class="dot"></span> انت في الشغل من ' + HZ.fmtHM(d.sessions[d.sessions.length - 1].in, S.tz) + ' (' + HZ.fmtDur(mins) + ')</span>';
    } else if (d && d.lastOut && !d.open) {
      st.innerHTML = '<span class="pill mut">خلصت شيفت ' + HZ.fmtDayShort(d.key) + ' · ' + HZ.fmtDur(d.workedMin) + '</span>';
    } else {
      st.innerHTML = '<span class="pill mut">لسه مسجلتش حضور النهاردة</span>';
    }

    // week mini stats
    var wk = HZ.weekStart(dk, S.weekStart);
    var w = HZ.sumWeek(days, wk, S.weekStart, S, Date.now());
    $('mDays').textContent = w.daysWorked + ' من 7';
    $('mLate').textContent = w.lateCount;
    $('mHours').textContent = HZ.fmtDurShort(w.workedMin) + ' س';

    // device note
    var devs = {};
    Object.keys(PUNCHES).forEach(function (k) { var p = PUNCHES[k]; if (p && p.dev) devs[p.dev] = 1; });
    var otherDev = Object.keys(devs).some((d2) => d2 !== DEV);
    $('devNote').classList.toggle('hide', !otherDev);

    // last punches list
    var list = Object.keys(PUNCHES).map((k) => PUNCHES[k]).filter((p) => p && p.ts).sort((a, b) => b.ts - a.ts).slice(0, 6);
    $('recent').innerHTML = list.length ? list.map(function (p) {
      return '<div class="kv"><span class="k">' + (p.type === 'in' ? 'حضور' : 'انصراف') + ' · ' + HZ.fmtDayShort(HZ.shiftDay(p.ts, S.tz, S.startMin, S.endMin)) + '</span><span class="num">' + HZ.fmtHM(p.ts, S.tz) + '</span></div>';
    }).join('') : '<div class="empty">مفيش بصمات لسه</div>';
  }

  function tick() {
    var d = new Date();
    var p = HZ.tzParts(Date.now(), S ? S.tz : 'Africa/Cairo');
    var h = p.H % 12; if (h === 0) h = 12;
    $('clock').textContent = h + ':' + HZ.pad2(p.M) + ':' + HZ.pad2(p.s);
    $('clockDate').textContent = HZ.fmtDay(HZ.dayKey(Date.now(), S ? S.tz : 'Africa/Cairo'));
    if (S && !busy) {
      var open = false;
      var days = HZ.buildDays(PUNCHES, S, Date.now());
      var d2 = days[todayKey()];
      open = !!(d2 && d2.open);
      if (open) {
        var mins = (Date.now() - d2.sessions[d2.sessions.length - 1].in) / 60000;
        $('status').innerHTML = '<span class="pill ok"><span class="dot"></span> انت في الشغل من ' + HZ.fmtHM(d2.sessions[d2.sessions.length - 1].in, S.tz) + ' (' + HZ.fmtDur(mins) + ')</span>';
      }
    }
  }

  async function punch() {
    if (busy) return;
    busy = true;
    var btn = $('btn');
    btn.disabled = true;
    $('btnLabel').textContent = 'بيتسجل…';
    $('btnIc').innerHTML = '<span class="spin"></span>';
    try {
      var days = HZ.buildDays(PUNCHES, S, Date.now());
      var d = days[todayKey()];
      var type = d && d.open ? 'out' : 'in';
      var pid = 'p' + Date.now().toString(36) + HZ.uid(4);
      await HZ.put('punches/' + encodeURIComponent(EMP) + '/' + encodeURIComponent(TOK) + '/' + pid, {
        type: type, ts: { '.sv': 'timestamp' }, dev: DEV
      });
      await loadPunches();
      var saved = PUNCHES[pid];
      var when = saved && saved.ts ? HZ.fmtHM(saved.ts, S.tz) : '';
      var lateTxt = '';
      if (type === 'in' && saved) {
        var lm = Math.max(0, HZ.minutesOfDay(saved.ts, S.tz) - S.startMin - S.grace);
        lateTxt = lm > 0 ? ' · متأخر ' + HZ.fmtDur(lm) : ' · في الميعاد';
      }
      toast((type === 'in' ? '✓ سجلت حضور' : '✓ سجلت انصراف') + ' الساعة ' + when + lateTxt, 'ok');
      render();
    } catch (e) {
      console.error(e);
      toast('مش عارف أسجل. اتأكد من النت وجرّب تاني.', 'bad');
      $('btnLabel').textContent = 'حاول تاني';
      $('btnIc').textContent = '!';
    }
    busy = false;
    btn.disabled = false;
    if (document.title) setTimeout(render, 10);
  }

  $('btn').addEventListener('click', punch);
  boot();
})();
