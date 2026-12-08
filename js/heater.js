/* THE WORKBASE: ヒーターの切り忘れ防止
 *  - 冬の間、設定した時刻（はじめは18:00）になると、画面いっぱいに「ヒーターを切りましたか？」が出ます。
 *    「スイッチがOFFなのを目で見た」にチェックを入れて「切った」を押すまで、ほかの操作はできません。
 *  - 「あとで」は、20分後 → 20分後 → そのあとは5分ごとに、また出ます。
 *  - 押した時刻は、勤怠のカレンダー（🔥✓）に残ります。データは勤怠のデータ（data/kintai.json の heat）に入ります。
 *  - 11月20日ごろ「始めますか？」、3月10日ごろ「終わりにしますか？」と聞きます。
 *  - このページを開いている間だけ動きます。閉じているとき用に、スマホへのメールは tools/heater.gs */
(function (root) {
  "use strict";
  const A = root.A, J = root.JD, LS = root.JDStore.LS;
  const pad = n => String(n).padStart(2, "0");
  const today = () => J.ds(new Date());
  const H = () => (A.kintai && A.kintai.heat ? A.kintai.heat.get() : null);
  const upd = fn => A.kintai.heat.update(fn);
  const hhmm = () => { const d = new Date(); return pad(d.getHours()) + ":" + pad(d.getMinutes()); };
  const toMin = s => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
  const FIRST = [20, 20], THEN = 5;   /* あとで：20分・20分・そのあとは5分ごと */
  const next = n => (n < FIRST.length ? FIRST[n] : THEN);
  const SK = "jd.heat.snz";
  function snz() { try { const o = JSON.parse(LS.get(SK) || "{}"); return o.d === today() ? o : { d: today(), n: 0, until: 0 }; } catch (e) { return { d: today(), n: 0, until: 0 }; } }
  const setSnz = o => LS.set(SK, JSON.stringify(o));
  let dlg = null, mode = "", beep = null, baseTitle = "", testing = false;

  /* ---------- 条件 ---------- */
  /* 今日、確認する日で、まだ「切った」の記録がなく、時刻も過ぎているか（土日と、カレンダーで「出さない」にした日は、出さない） */
  function shouldShow(h) {
    if (!h || !h.on) return false;
    const t = today(), d = new Date();
    if (!A.kintai.heat.isOnDay(t)) return false;
    if (h.done[t]) return false;
    return d.getHours() * 60 + d.getMinutes() >= toMin(h.at);
  }
  const dueNow = h => shouldShow(h) && snz().until <= Date.now();
  const winter = d => { const [y, m] = d.split("-").map(Number); return m >= 7 ? y : y - 1; };   /* 冬の年（2026年11月〜2027年3月 → 2026） */
  function askStart(h) {
    if (h.on || h.askS === today() || h.skip === winter(today())) return false;
    const [, m, d] = today().split("-").map(Number);
    return (m === 11 && d >= 20) || m === 12 || m === 1 || m === 2 || (m === 3 && d < 10);
  }
  function askEnd(h) {
    if (!h.on || h.askE === today()) return false;
    const [, m, d] = today().split("-").map(Number);
    return (m === 3 && d >= 10) || (m >= 4 && m <= 6);
  }

  /* ---------- 画面 ---------- */
  function ensure() {
    if (dlg) return dlg;
    dlg = document.createElement("dialog"); dlg.id = "heatdlg"; dlg.className = "hvdlg";
    dlg.addEventListener("cancel", e => e.preventDefault());   /* Escでは閉じない */
    dlg.addEventListener("click", onClick); dlg.addEventListener("change", e => { if (e.target.id === "hv_chk") { const b = dlg.querySelector("#hv_ok"); if (b) b.disabled = !e.target.checked; } });
    document.body.appendChild(dlg); return dlg;
  }
  function open(html, m) {
    ensure(); mode = m; dlg.innerHTML = '<div class="hvbox">' + html + "</div>";
    if (!dlg.open) dlg.showModal();
    if (!baseTitle) baseTitle = document.title;
  }
  function close() {
    if (dlg && dlg.open) dlg.close();
    mode = ""; stopBeep(); if (baseTitle) { document.title = baseTitle; baseTitle = ""; }
  }
  function showHeat() {
    const s = snz(), n = s.n, lab = next(n);
    open('<div class="hvic">🔥</div><h2>ヒーターを切りましたか？</h2><p>帰る前に、ヒーターのスイッチを、必ず切ってください。</p>' +
      (testing ? '<p class="hvt">（これは、試しの表示です。記録はされません）</p>' : n ? '<p class="hvn">' + (n + 1) + "回目の確認です</p>" : "") +
      '<label class="hvck"><input type="checkbox" id="hv_chk"> スイッチがOFFになっているのを、目で見て確認した</label>' +
      '<button class="hvok" id="hv_ok" data-hv="ok" disabled>切った</button>' +
      '<button class="hvsn" data-hv="snooze">あとで（' + lab + "分後に、また出します）</button>" +
      '<button class="hvno" data-hv="unused">今日は、使っていない</button>', "heat");
    document.title = "🔥 ヒーターを切ってください";
    startBeep(); notifyNow();
  }
  function showStart() {
    open('<div class="hvic">🔥</div><h2>ヒーターの確認を、始めますか？</h2><p>寒くなってきました。今日から、帰る前に「ヒーターを切りましたか？」と確認する画面を出しましょうか。</p>' +
      '<button class="hvok on" data-hv="start">今日から始める</button><button class="hvsn" data-hv="later-s">あとで（明日、また聞きます）</button><button class="hvno" data-hv="skip">今年は使わない</button>', "start");
  }
  function showEnd() {
    open('<div class="hvic">🌸</div><h2>ヒーターの確認を、終わりにしますか？</h2><p>暖かくなってきました。今日で、ヒーターの確認を終わりにしますか？（来シーズンに、また始められます）</p>' +
      '<button class="hvok on" data-hv="end">今日で終わりにする</button><button class="hvsn" data-hv="later-e">まだ続ける（明日、また聞きます）</button>', "end");
  }
  function onClick(e) {
    const b = e.target.closest("[data-hv]"); if (!b) return;
    const a = b.dataset.hv, t = today();
    if (a === "ok") {
      if (testing) { testing = false; close(); toast("試しの表示を閉じました（記録はしていません）"); return; }
      if (!dlg.querySelector("#hv_chk").checked) return;
      const t0 = hhmm(); close(); setSnz({ d: t, n: 0, until: 0 }); upd(h => { h.done[t] = t0; }); toast("🔥 " + t0 + " に切ったことを記録しました", undoToday); return;
    }
    if (a === "snooze") {
      if (testing) { close(); testing = false; return; }
      const s = snz(), m = next(s.n); setSnz({ d: t, n: s.n + 1, until: Date.now() + m * 60000 }); close(); toast(m + "分後に、また確認します"); return;
    }
    if (a === "unused") {
      if (testing) { close(); testing = false; return; }
      if (!root.confirm("今日は、ヒーターを使っていませんか？\n（今日の確認を終わりにします）")) return;
      close(); upd(h => { h.done[t] = "使わず"; }); toast("今日は、使っていないことにしました", undoToday); return;
    }
    if (a === "start") { close(); upd(h => { h.on = true; h.from = t; h.to = ""; h.skip = 0; }); toast("今日から、ヒーターの確認を始めます"); return; }
    if (a === "later-s") { close(); upd(h => { h.askS = t; }); return; }
    if (a === "skip") { close(); upd(h => { h.askS = t; h.skip = winter(t); }); toast("今シーズンは、聞きません（勤怠の設定から、いつでも始められます）"); return; }
    if (a === "end") { close(); upd(h => { h.on = false; h.to = t; }); toast("ヒーターの確認を、終わりにしました"); return; }
    if (a === "later-e") { close(); upd(h => { h.askE = t; }); return; }
  }
  function toast(m, undo) {
    let e = document.getElementById("hvtoast");
    if (!e) { e = document.createElement("div"); e.id = "hvtoast"; e.setAttribute("role", "status"); document.body.appendChild(e); }
    e.textContent = m;
    if (undo) {   /* まちがえて押したときのために、しばらくの間、「元に戻す」を出す */
      const b = document.createElement("button"); b.type = "button"; b.textContent = "元に戻す（もう一度、確認を出す）";
      b.onclick = () => { e.classList.remove("on", "undo"); undo(); }; e.appendChild(b); e.classList.add("undo");
    } else e.classList.remove("undo");
    e.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove("on", "undo"), undo ? 15000 : 4500);
  }
  /* 今日の記録（切った／使っていない）を取り消して、もう一度、確認を出す */
  function undoToday() {
    const t = today(); setSnz({ d: t, n: 0, until: 0 });
    upd(h => { delete h.done[t]; });
    toast("今日の記録を取り消しました。もう一度、確認します");
    setTimeout(tick, 600);
  }

  /* ---------- 音・通知 ---------- */
  function playBeep() {
    try {
      const C = root.AudioContext || root.webkitAudioContext; if (!C) return; const c = new C(), t0 = c.currentTime;
      [0, 0.35, 0.7].forEach(o => { const os = c.createOscillator(), g = c.createGain(); os.type = "square"; os.frequency.value = 880; g.gain.setValueAtTime(0.0001, t0 + o); g.gain.exponentialRampToValueAtTime(0.18, t0 + o + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + o + 0.25); os.connect(g); g.connect(c.destination); os.start(t0 + o); os.stop(t0 + o + 0.3); });
      setTimeout(() => c.close && c.close(), 1500);
    } catch (e) { /* 音が出なくても、画面は出る */ }
  }
  function startBeep() { stopBeep(); playBeep(); beep = setInterval(playBeep, 60000); }
  function stopBeep() { if (beep) { clearInterval(beep); beep = null; } }
  function notifyNow() {
    try { if (root.Notification && Notification.permission === "granted" && document.hidden) { const n = new Notification("🔥 ヒーターを切りましたか？", { body: "帰る前に、スイッチを切って、ワークベースで「切った」を押してください。", tag: "heater", requireInteraction: true }); n.onclick = () => { root.focus(); n.close(); }; } } catch (e) { /* 通知が出なくても、画面は出る */ }
  }

  /* ---------- 見張り ---------- */
  /* ほかの端末で「切った」を押していないか、確かめてから出す／閉じる（15秒に1回まで） */
  let lastSync = 0, syncing = false;
  async function maybeSync() {
    if (syncing || Date.now() - lastSync < 15000) return;
    syncing = true; try { await A.kintai.heat.sync(); } finally { lastSync = Date.now(); syncing = false; }
  }
  async function tick() {
    let h = H(); if (!h) return;
    const t = today();
    if (mode === "heat") {
      if (testing) return;
      await maybeSync(); h = H();
      if (!h || !shouldShow(h)) close();   /* ほかの端末で切った・出さない日にした、など */
      return;
    }
    if (testing || mode) return;
    if (dueNow(h)) { await maybeSync(); h = H(); if (h && dueNow(h) && !mode) showHeat(); return; }
    if (document.querySelector("dialog[open]")) return;   /* ほかの画面を開いているときは、そちらを先に */
    if (askStart(h)) showStart(); else if (askEnd(h)) showEnd();
  }
  setInterval(tick, 15000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
  setTimeout(tick, 3000);
  A.heater = {
    undoToday,
    test() { testing = true; setSnz({ d: today(), n: 0, until: 0 }); showHeat(); },
    notify() {
      if (!root.Notification) { toast("このブラウザは、通知に対応していません"); return; }
      Notification.requestPermission().then(p => toast(p === "granted" ? "通知を許可しました" : "通知は許可されませんでした"));
    },
    tick,
  };
})(window);
