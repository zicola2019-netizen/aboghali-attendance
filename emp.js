/* ABO GHALY — employee check-in page (photo on check-in, location, bonuses). */
(function () {
  var HZ = window.HZ;
  var q = new URLSearchParams(location.search);
  var EMP = q.get('e') || '';
  var TOK = q.get('t') || '';
  var S = null, PUB = null, PUNCHES = {}, BON = {}, DEV = devId(), busy = false, timer = null;
  var $ = (id) => document.getElementById(id);

  function devId() {
    var k = 'hz_dev_v1', v = null;
    try { v = localStorage.getItem(k); } catch (e) {}
    if (!v) { v = 'd' + HZ.uid(14); try { localStorage.setItem(k, v); } catch (e) {} }
    return v;
  }
  function show(id) { ['loading', 'dead', 'app'].forEach((x) => $(x).classList.toggle('hide', x !== id)); }
  function toast(msg, kind) {
    var t = $('toast');
    t.className = 'toast ' + (kind || '');
    t.innerHTML = msg;
    t.classList.remove('hide');
    clearTimeout(t._t);
    t._t = setTimeout(function () { t.classList.add('hide'); }, 5200);
  }
  function setBtn(label, icon, isOut, disabled) {
    var b = $('btn');
    b.classList.toggle('out', !!isOut);
    b.disabled = !!disabled;
    $('btnLabel').textContent = label;
    $('btnIc').innerHTML = icon;
  }

  async function boot() {
    if (!EMP || !TOK) { show('dead'); $('deadMsg').textContent = 'اللينك ناقص. اطلب من صاحب المحل يبعتلك اللينك كامل تاني.'; return; }
    try {
      var res = await Promise.all([
        HZ.get('settings/public'),
        HZ.get('employees/' + encodeURIComponent(EMP) + '/public'),
        HZ.get('bonuses/' + encodeURIComponent(EMP) + '/' + encodeURIComponent(TOK)).catch(function () { return null; })
      ]);
      S = HZ.settings(res[0]);
      PUB = res[1];
      BON = res[2] || {};
      if (!PUB || PUB.active === false) {
        show('dead');
        $('deadMsg').textContent = 'اللينك ده مش شغال. اتأكد من صاحب المحل إن حسابك مفتوح.';
        return;
      }
      document.title = PUB.name + ' — ' + S.org;
      $('who').textContent = PUB.name;
      $('org').textContent = S.org + ' · ' + S.orgSub;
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
    PUNCHES = (await HZ.get('punches/' + encodeURIComponent(EMP) + '/' + encodeURIComponent(TOK))) || {};
  }
  function todayKey() { return HZ.shiftDay(Date.now(), S.tz, S.startMin, S.endMin); }

  function render() {
    var days = HZ.buildDays(PUNCHES, S, Date.now());
    var dk = todayKey();
    var d = days[dk] || null;
    var open = !!(d && d.open);
    setBtn(open ? 'تسجيل انصراف' : 'تسجيل حضور (بصورة)', open ? '⏻' : '📷', open, busy);
    $('shiftLine').textContent = 'الشيفت: ' + HZ.fmtMin(S.startMin) + ' — ' + HZ.fmtMin(S.endMin) +
      (HZ.isNightShift(S) ? ' (بيخلص بعد نص الليل)' : '');
    var st = $('status');
    if (open) {
      var mins = (Date.now() - d.sessions[d.sessions.length - 1].in) / 60000;
      st.innerHTML = '<span class="pill ok"><span class="dot"></span> انت في الشغل من ' + HZ.fmtHM(d.sessions[d.sessions.length - 1].in, S.tz) + ' (' + HZ.fmtDur(mins) + ')</span>';
    } else if (d && d.hasOut) {
      st.innerHTML = '<span class="pill mut">خلصت شيفت ' + HZ.fmtDayShort(d.key) + ' · ' + HZ.fmtDur(d.workedMin) + '</span>';
    } else {
      st.innerHTML = '<span class="pill mut">لسه مسجلتش حضور النهاردة</span>';
    }
    var wk = HZ.weekStart(dk, S.weekStart);
    var w = HZ.sumWeek(days, wk, S.weekStart, S, Date.now());
    $('mDays').textContent = w.daysWorked + ' من 7';
    $('mLate').textContent = w.lateCount;
    $('mHours').textContent = HZ.fmtDurShort(w.workedMin) + ' س';
    var b = HZ.sumBonuses(BON, wk, S);
    $('bWeek').textContent = HZ.fmtMoney(b.week);
    $('bAll').textContent = HZ.fmtMoney(b.total);

    var devs = {};
    Object.keys(PUNCHES).forEach(function (k) { var p = PUNCHES[k]; if (p && p.dev) devs[p.dev] = 1; });
    $('devNote').classList.toggle('hide', !Object.keys(devs).some((x) => x !== DEV));

    var list = Object.keys(PUNCHES).map((k) => PUNCHES[k]).filter((p) => p && p.ts).sort((a, b2) => b2.ts - a.ts).slice(0, 6);
    $('recent').innerHTML = list.length ? list.map(function (p) {
      return '<div class="kv"><span class="k">' + (p.type === 'in' ? 'حضور' : 'انصراف') + ' · ' + HZ.fmtDayShort(HZ.shiftDay(p.ts, S.tz, S.startMin, S.endMin)) + (p.photo ? ' · 📷' : '') + '</span><span class="num">' + HZ.fmtHM(p.ts, S.tz) + '</span></div>';
    }).join('') : '<div class="empty">مفيش بصمات لسه</div>';
  }

  function tick() {
    if (!S) return;
    var p = HZ.tzParts(Date.now(), S.tz);
    var h = p.H % 12; if (h === 0) h = 12;
    $('clock').textContent = h + ':' + HZ.pad2(p.M) + ':' + HZ.pad2(p.s);
    $('clockDate').textContent = HZ.fmtDay(HZ.dayKey(Date.now(), S.tz));
    if (!busy) {
      var days = HZ.buildDays(PUNCHES, S, Date.now());
      var d2 = days[todayKey()];
      if (d2 && d2.open) {
        var mins = (Date.now() - d2.sessions[d2.sessions.length - 1].in) / 60000;
        $('status').innerHTML = '<span class="pill ok"><span class="dot"></span> انت في الشغل من ' + HZ.fmtHM(d2.sessions[d2.sessions.length - 1].in, S.tz) + ' (' + HZ.fmtDur(mins) + ')</span>';
      }
    }
  }

  /* ---------- photo ---------- */
  function compress(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
          var max = 640, w = img.naturalWidth, h = img.naturalHeight;
          var sc = Math.min(1, max / Math.max(w, h));
          var cw = Math.max(1, Math.round(w * sc)), ch = Math.max(1, Math.round(h * sc));
          var c = document.createElement('canvas');
          c.width = cw; c.height = ch;
          c.getContext('2d').drawImage(img, 0, 0, cw, ch);
          var out = c.toDataURL('image/jpeg', 0.6);
          var qs = [0.45, 0.35];
          for (var i = 0; i < qs.length && out.length > 340000; i++) out = c.toDataURL('image/jpeg', qs[i]);
          URL.revokeObjectURL(url);
          resolve(out);
        } catch (e) { reject(e); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('IMAGE_READ')); };
      img.src = url;
    });
  }

  /* ---------- location ---------- */
  function geoFix() {
    return new Promise(function (resolve) {
      if (!navigator.geolocation) return resolve(null);
      var done = false;
      var t = setTimeout(function () { if (!done) { done = true; resolve(null); } }, 7000);
      navigator.geolocation.getCurrentPosition(function (pos) {
        if (done) return; done = true; clearTimeout(t);
        resolve({ lat: +pos.coords.latitude.toFixed(6), lng: +pos.coords.longitude.toFixed(6), acc: Math.round(pos.coords.accuracy || 0) });
      }, function () {
        if (done) return; done = true; clearTimeout(t); resolve(null);
      }, { enableHighAccuracy: true, timeout: 6000, maximumAge: 60000 });
    });
  }

  /* ---------- submit ---------- */
  async function submit(type, photo, camKind) {
    busy = true;
    setBtn(type === 'in' ? 'بيسجل حضورك…' : 'بيسجل انصرافك…', '<span class="spin"></span>', type === 'out', true);
    try {
      var pid = 'p' + Date.now().toString(36) + HZ.uid(4);
      var geoPromise = geoFix();
      if (photo) {
        await HZ.put('photos/' + encodeURIComponent(EMP) + '/' + encodeURIComponent(TOK) + '/' + pid, { data: photo });
      }
      var g = await geoPromise;
      var rec = { type: type, ts: { '.sv': 'timestamp' }, dev: DEV };
      if (photo) { rec.photo = true; rec.cam = camKind || 'live'; }
      if (g) { rec.lat = g.lat; rec.lng = g.lng; }
      await HZ.put('punches/' + encodeURIComponent(EMP) + '/' + encodeURIComponent(TOK) + '/' + pid, rec);
      await loadPunches();
      var saved = PUNCHES[pid];
      var when = saved && saved.ts ? HZ.fmtHM(saved.ts, S.tz) : HZ.fmtHM(Date.now(), S.tz);
      var extra = '';
      if (type === 'in' && saved) {
        var lm = Math.max(0, HZ.minutesOfDay(saved.ts, S.tz) - S.startMin - S.grace);
        extra = lm > 0 ? ' · متأخر ' + HZ.fmtDur(lm) : ' · في الميعاد';
      }
      toast((type === 'in' ? '✓ سجلت حضور' : '✓ سجلت انصراف') + ' الساعة ' + when + extra, 'ok');
      render();
    } catch (e) {
      console.error(e);
      toast('مش عارف أسجل. اتأكد من النت وجرّب تاني.', 'bad');
      render();
    }
    busy = false;
    if (S) setBtn(($('btn').classList.contains('out') ? 'تسجيل انصراف' : 'تسجيل حضور (بصورة)'), $('btn').classList.contains('out') ? '⏻' : '📷', $('btn').classList.contains('out'), false);
  }

  /* ---------- live camera ---------- */
  var camStream = null;

  function camSheet() {
    var el = document.getElementById('camSheet');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'camSheet';
    el.className = 'sheet hide';
    el.innerHTML = '<div class="box">' +
      '<h3>صوّر وانت بتسجل</h3>' +
      '<div class="hint">الصورة بتتاخد من كاميرا الموبايل دلوقتي — مش من الاستوديو.</div>' +
      '<video id="camVid" playsinline autoplay muted style="width:100%;border-radius:14px;background:#000;aspect-ratio:3/4;object-fit:cover"></video>' +
      '<div class="grid2" style="margin-top:12px">' +
        '<button class="btn" id="camShot" type="button">صوّر وسجّل</button>' +
        '<button class="btn ghost" id="camCancel" type="button">إلغاء</button>' +
      '</div></div>';
    document.body.appendChild(el);
    return el;
  }

  function stopCam() {
    if (camStream) { camStream.getTracks().forEach(function (t) { t.stop(); }); camStream = null; }
  }

  function closeCam() {
    stopCam();
    var el = document.getElementById('camSheet');
    if (el) el.classList.add('hide');
    busy = false;
    if (S) render();
  }

  function openCam() {
    var el = camSheet();
    el.classList.remove('hide');
    busy = true;
    setBtn('بنفتح الكاميرا…', '<span class="spin"></span>', false, true);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      el.classList.add('hide');
      return fallbackPhoto('NO_API');
    }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      .then(function (stream) {
        camStream = stream;
        var v = document.getElementById('camVid');
        v.srcObject = stream;
        v.play().catch(function () {});
        setBtn('صوّر وسجّل', '📷', false, true);
      })
      .catch(function (err) {
        console.warn('camera refused', err && err.name);
        el.classList.add('hide');
        fallbackPhoto(err && err.name);
      });
  }

  function shootCam() {
    var v = document.getElementById('camVid');
    if (!v || !v.videoWidth) { toast('الكاميرا لسه بتفتح. استنى ثانية وجرّب تاني.', 'bad'); return; }
    var max = 640, w = v.videoWidth, h = v.videoHeight;
    var sc = Math.min(1, max / Math.max(w, h));
    var c = document.createElement('canvas');
    c.width = Math.round(w * sc); c.height = Math.round(h * sc);
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    var dataUrl = c.toDataURL('image/jpeg', 0.6);
    var qs = [0.45, 0.35];
    for (var i = 0; i < qs.length && dataUrl.length > 340000; i++) dataUrl = c.toDataURL('image/jpeg', qs[i]);
    stopCam();
    var el = document.getElementById('camSheet');
    if (el) el.classList.add('hide');
    submit('in', dataUrl, 'live');
  }

  /* fallback: the phone cannot give us the camera, so the employee picks a photo
     from the device — and the punch is marked so the owner can see it. */
  function fallbackPhoto(reason) {
    toast('مش عارفين نفتح الكاميرا (' + (reason || '') + '). لو المتصفح طلب إذن الكاميرا، لازم توافق. لو الكاميرا مش متاحة، هنفتح اختيار صورة من الجهاز وبتتسجل إنها من الجهاز.', 'bad');
    busy = false;
    $('cam').click();
  }

  function onPunchClick() {
    if (busy) return;
    var days = HZ.buildDays(PUNCHES, S, Date.now());
    var d = days[todayKey()];
    if (d && d.open) { submit('out', null); return; }
    openCam();
  }

  document.addEventListener('click', function (e) {
    if (e.target && e.target.id === 'camShot') shootCam();
    if (e.target && e.target.id === 'camCancel') closeCam();
  });

  $('cam').addEventListener('change', function () {
    var f = this.files && this.files[0];
    this.value = '';
    if (!f) {
      toast('مفيش صورة، فمفيش بصمة. لازم صورة عشان تسجل حضورك.', 'bad');
      busy = false;
      return;
    }
    busy = true;
    setBtn('بنجهز الصورة…', '<span class="spin"></span>', false, true);
    compress(f).then(function (dataUrl) { return submit('in', dataUrl, 'file'); })
      .catch(function (e) {
        console.error(e);
        busy = false;
        toast('مش عارف نقرا الصورة. جرّب تاني.', 'bad');
        render();
      });
  });

  $('btn').addEventListener('click', onPunchClick);
  boot();
})();
