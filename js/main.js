/* 授業ダイアリー: 起動・保存・操作 */
(function () {
  "use strict";
  const J = window.JD, S = window.JDStore, A = window.A, LS = S.LS;
  const $ = id => document.getElementById(id);
  let terms = [], term = null, sha = null, mode = "local";
  let dirty = false, saving = false, ver = 0, timer = null, banner = null, forgetArmed = false;

  const stamp = () => { const d = new Date(); return J.ds(d) + " " + J.pad(d.getHours()) + ":" + J.pad(d.getMinutes()); };
  function normalize(st) {
    ["rec", "off", "flags", "events", "units", "plans", "unitNotes"].forEach(k => { st[k] = st[k] || {}; });
    st.classes.forEach(c => { st.plans[c.id] = st.plans[c.id] || []; });
    Object.keys(st.units).forEach(u => { if (!Array.isArray(st.units[u].items)) st.units[u].items = []; });
    J.migrateUnits(st); J.migrateSlots(st);
    /* 特別日課。2026年度2学期だけ、最初に来週（面談週間）の分を入れておく（あとから画面で直せる・消せる） */
    if (!Array.isArray(st.days)) {
      st.days = [];
      if (st.term && st.term.id === "2026-2") st.days = [
        { id: "z1", from: "2026-11-09", to: "2026-11-10", name: "面談週間（40分授業）", off: [5, 6, 7], why: "面談", bell: { s: 532, len: 40, brk: 8 } },
        { id: "z2", from: "2026-11-11", to: "2026-11-12", name: "模擬試験", off: "all", why: "模擬試験", bell: null },
        { id: "z3", from: "2026-11-13", to: "2026-11-13", name: "面談週間（40分授業）", off: [5, 6, 7], why: "面談", bell: { s: 532, len: 40, brk: 8 } }];
    }
    /* 2026年度2学期：期末試験は12/4まで。そのあとの特別時間割（木村の分）を、はじめに1回だけ入れる（画面で直せる・消せる） */
    if (st.term && st.term.id === "2026-2") {
      if (st.regEnd === undefined) st.regEnd = "2026-12-04";
      if (!Array.isArray(st.sp)) st.sp = [
        { id: "q1", d: "2026-12-08", p: 1, t: "S1 LHR" }, { id: "q2", d: "2026-12-08", p: 3, t: "S1-3 現国" }, { id: "q3", d: "2026-12-09", p: 2, t: "S1-1 現国" },
        { id: "q4", d: "2026-12-10", p: 2, t: "S1 探究" }, { id: "q5", d: "2026-12-11", p: 3, t: "S1-5 現国" }, { id: "q6", d: "2026-12-14", p: 3, t: "S1-6 現国" }];
    }
    /* 2026年度3学期：行事予定表と確認ずみの授業なしの日を、はじめに入れる */
    if (st.term && st.term.id === "2026-3" && window.WB_SEED_3) {
      if (!Object.keys(st.events).length) st.events = JSON.parse(JSON.stringify(window.WB_SEED_3.events));
      if (!st.days.length) st.days = JSON.parse(JSON.stringify(window.WB_SEED_3.days));
    }
    /* 授業の変更（振替）：1/27(水)1限のS1-6言語文化を、2/8(月)5限へ（他の先生が使うため）。はじめの1回だけ入れる */
    if (st.term && st.term.id === "2026-3" && st.ch === undefined) {
      const c = (st.classes || []).find(x => /S1-6/.test(x.name) && /言語/.test(x.name));
      st.ch = c && c.tt.some(t => t[0] === 3 && +t[1] === 1) ? [{ id: "cseed1", c: c.id, k: "move", f: { d: "2027-01-27", p: 1 }, t: { d: "2027-02-08", p: 5 }, why: "他の先生が使うため" }] : [];
    }
    return st;
  }
  function clampAsof() {
    const t = A.st.term, today = J.ds(new Date());
    /* 基準日は「今日」。ただし、その学期がはじまる60日以上前（まだずっと先の学期を開いたとき）なら学期のはじめ、学期が終わってしばらく（60日）たった過去の学期なら学期の終わり。
     * 冬休みなど、学期がはじまる直前の期間は「今日」のまま（1/2に開けば基準日は1/2）。
     * 学期の終わりの日付が、期末試験のはじまりなどで早めに入っていても（例：12/4）、そのあと終業式までは「今日」のまま */
    A.ui.asof = J.addDays(today, 60) < t.start ? t.start : today > J.addDays(t.end, 60) ? t.end : today;
  }
  function toast(t) {
    const d = document.createElement("div"); d.className = "toast"; d.textContent = t; document.body.appendChild(d);
    setTimeout(() => d.remove(), 2400);
  }

  /* ---------- 表示 ---------- */
  function renderStatus() {
    let dot = "", txt = "";
    if (mode === "github") {
      if (saving) { dot = "warn"; txt = "GitHubに保存中…"; }
      else if (dirty) { dot = "warn"; txt = "変更あり（まもなくGitHubに保存します）"; }
      else { dot = "ok"; txt = "GitHubに保存済み"; }
    } else if (dirty) { dot = "warn"; txt = "この端末に下書き保存中（GitHubには保存されていません）"; }
    else { dot = ""; txt = "閲覧モード：右上の「設定」でGitHubを接続すると、記録を保存できます"; }
    if (A.ui.mode === "rik") {
      $("status").innerHTML = '<span><span class="dot ' + (/⚠/.test(A.rikujo.statusText()) ? "warn" : /保存済み|同期/.test(A.rikujo.statusText()) ? "ok" : "") + '"></span>' + J.esc(A.rikujo.statusText()) + "</span>";
      return;
    }
    if (A.ui.mode === "kin") {
      $("status").innerHTML = '<span><span class="dot ' + (/⚠/.test(A.kintai.statusText()) ? "warn" : /保存済み|同期/.test(A.kintai.statusText()) ? "ok" : "") + '"></span>' + J.esc(A.kintai.statusText()) + "</span>";
      return;
    }
    if (A.ui.mode === "test") {
      $("status").innerHTML = '<span><span class="dot ' + (/⚠/.test(A.seiseki.statusText()) ? "warn" : /保存済み|同期/.test(A.seiseki.statusText()) ? "ok" : "") + '"></span>' + J.esc(A.seiseki.statusText()) + "</span>";
      return;
    }
    if (A.ui.mode === "work") {
      $("status").innerHTML = '<span><span class="dot ' + (/⚠/.test(A.work.statusText()) ? "warn" : /保存済み|同期/.test(A.work.statusText()) ? "ok" : "") + '"></span>' + J.esc(A.work.statusText()) + "</span>";
      return;
    }
    const pn = A.st ? A.views.pendingList().length : 0;
    $("status").innerHTML = '<span><span class="dot ' + dot + '"></span>' + J.esc(txt) + "</span>" +
      (pn ? ' <button class="remchip" data-act="rem-open" title="記録がまだ入っていない過去の授業">記録待ち ' + pn + "コマ</button>" : "");
  }
  function renderBanner() {
    const b = banner;
    $("banner").innerHTML = b ? '<div class="banner' + (b.err ? " err" : "") + '"><div>' + J.esc(b.msg) + '</div><div class="btns">' +
      (b.btns || []).map(x => '<button class="btn" data-act="' + x[0] + '">' + J.esc(x[1]) + "</button>").join("") + "</div></div>" : "";
  }
  /* 一覧の表を、画面にぴったり収める（ページ全体が動いて、上のバーが隠れるのを防ぐ） */
  function fitGrid() {
    const g = document.querySelector(".gridwrap"); if (!g) return;
    if (window.innerWidth < 900) { g.style.maxHeight = ""; g.style.minHeight = ""; return; }
    const st = g.scrollTop, sl = g.scrollLeft;
    g.style.maxHeight = "none"; g.style.minHeight = "0";
    const top = g.getBoundingClientRect().top + window.scrollY;
    g.style.maxHeight = Math.max(260, window.innerHeight - top - 14) + "px";
    g.scrollTop = st; g.scrollLeft = sl;
  }
  window.addEventListener("resize", fitGrid);
  function scrollGridToToday(g) {
    const go = () => {
      const row = g.querySelector("tr.gr-today"), th = g.querySelector("thead");
      if (row) g.scrollTop += row.getBoundingClientRect().top - g.getBoundingClientRect().top - (th ? th.getBoundingClientRect().height : 80);
      g.scrollLeft = 0;
    };
    go(); requestAnimationFrame(go);   /* 見出しのすぐ下に「今日」の行の頭をそろえる（描き終わったあとにもう一度） */
  }
  function fillCarry() { $("carrybody").innerHTML = A.views.carry(); }
  async function fetchTermData(t) {
    const s = S.getSettings(); let text = null;
    if (s.token && s.owner && s.repo) { try { text = (await S.remoteGet(s, "data/" + t.file)).text; } catch (e) { text = null; } }
    if (text == null) { const res = await fetch("data/" + t.file + "?t=" + Date.now(), { cache: "no-store" }); if (!res.ok) throw new Error(res.status); text = await res.text(); }
    return normalize(JSON.parse(text));
  }
  function applyCarry() {
    const C = A.ui.carry, S0 = C.data, st = A.st; let nCls = 0, nBlk = 0;
    const targets = st.classes.filter(c => C.on[c.id] && S0.classes.some(x => x.id === C.map[c.id]));
    const replacing = targets.filter(c => (st.plans[c.id] || []).length);
    if (replacing.length && !window.confirm("次のクラスの今の計画は、置き換わります。よろしいですか？\n" + replacing.map(c => "・" + c.name).join("\n"))) return;
    const uMap = {};
    function targetUnit(su) {
      if (uMap[su]) return uMap[su];
      const src = S0.units[su];
      let tu = Object.keys(st.units).find(k => st.units[k].name === src.name && (st.units[k].subj || "") === (src.subj || ""));
      if (!tu) { tu = newUnit(src.name, src.subj || ""); }
      const u = st.units[tu];
      if (!(u.items || []).length && (src.items || []).length) u.items = src.items.slice();
      if (!(u.mats || []).length && (src.mats || []).length) u.mats = J.clone(src.mats);
      uMap[su] = tu; return tu;
    }
    targets.forEach(c => {
      const sc = S0.classes.find(x => x.id === C.map[c.id]), rows = J.project(S0, sc).rows, out = [];
      (S0.plans[sc.id] || []).forEach(b => {
        const sel = C.sel[c.id + "|" + b.u] || { on: true, mode: "act" };
        if (!sel.on || !S0.units[b.u]) return;
        const tu = targetUnit(b.u);
        out.push({ id: newBlockId(c.id) + out.length, u: tu, t: b.t, h: b.h || 1 });
        if (sel.mode !== "plan") {
          const n = rows.filter(r => (r.kind === "done" || r.kind === "part") && r.blocks.some(x => x.id === b.id)).length;
          for (let i = 1; i < n; i++) out.push({ id: newBlockId(c.id) + out.length, u: tu, t: "（続き）" + b.t, h: b.h || 1 });
        }
      });
      st.plans[c.id] = out; nCls++; nBlk += out.length;
      Object.keys(uMap).forEach(su => {
        const tu = st.units[uMap[su]], x = J.unitStats(S0, sc, su);
        if (!(S0.plans[sc.id] || []).some(b => b.u === su)) return;
        const al = (S0.units[su].allot || {})[sc.id]; if (al != null && tu.allot[c.id] == null) tu.allot[c.id] = al;
        tu.prev = tu.prev || { term: S0.term.name, note: "", stats: {} };
        tu.prev.term = S0.term.name; tu.prev.stats = tu.prev.stats || {};
        tu.prev.stats[c.id] = [x.planned, x.actual];
        tu.prev.note = (S0.unitNotes || {})[su] || tu.prev.note || "";
      });
    });
    $("carrydlg").close();
    if (nCls) { commit(); toast(nCls + "クラスに " + nBlk + " コマ分の計画を引き継ぎました"); }
  }
  function openRem(auto) {
    const today = J.ds(new Date());
    const lessons = today >= A.st.term.start && today <= J.addDays(A.st.term.end, 7) && A.views.pendingList().length;
    if (auto && (LS.get("jd.remind") === today || !(lessons || (A.work && A.work.dueCount())))) return;
    $("rembody").innerHTML = A.views.rem();
    if (!$("remdlg").open) $("remdlg").showModal();
    if (auto) LS.set("jd.remind", today);
  }
  /* 開きっぱなしのタブでも、日付が変わったらお知らせを出す（画面に戻ったとき・定期チェック） */
  function remCheck() {
    if (!A.st || document.hidden) return;
    const open = document.querySelector("dialog[open]");
    if (open) return;
    openRem(true);
    renderStatus();
  }
  document.addEventListener("visibilitychange", remCheck);
  window.addEventListener("focus", remCheck);
  setInterval(remCheck, 10 * 60 * 1000);
  function goCell(key) {
    $("remdlg").close(); A.ui.tab = "grid"; A.ui.gridReset = false; render();
    const g = document.querySelector(".gridwrap"), td = g && g.querySelector('td[data-k="' + key.replace(/"/g, '\\"') + '"]');
    if (td) {
      g.scrollTop += td.getBoundingClientRect().top - g.getBoundingClientRect().top - 120;
      g.scrollLeft += td.getBoundingClientRect().left - g.getBoundingClientRect().left - 200;
      td.classList.add("flash"); setTimeout(() => td.classList.remove("flash"), 2500);
    }
  }
  function goHome() { A.ui.mode = "class"; LS.set("jd.mode", "class"); A.ui.tab = "today"; A.ui.open = null; render(); window.scrollTo(0, 0); }
  function fillFlow() { $("flowbody").innerHTML = A.views.flow(); }
  function fillCell() {
    const html = A.ui.cell ? A.views.cell(A.ui.cell) : null;
    if (html == null) { if ($("celldlg").open) $("celldlg").close(); return; }
    $("cellbody").innerHTML = html;
  }
  /* ---------- 左のメニュー（パソコンの画面だけに出る） ---------- */
  const IC = {
    repeat: '<path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5"/><path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5"/>',
    today: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><circle cx="12" cy="15" r="1.6" fill="currentColor" stroke="none"/>',
    plan: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="4.5" cy="18" r="1" fill="currentColor"/>',
    grid: '<rect x="3.5" y="5.5" width="17" height="13" rx="1.5"/><path d="M3.5 10h17M9.2 5.5v13M14.8 5.5v13"/>',
    unit: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>',
    sum: '<path d="M5 20V11M12 20V4M19 20v-6"/>',
    memo: '<path d="M5 4.5h10.5a2.5 2.5 0 0 1 2.5 2.5v13H7.5A2.5 2.5 0 0 1 5 17.5z"/><path d="M5 17.5A2.5 2.5 0 0 1 7.5 15H18M9 8.5h5"/>',
    lib: '<path d="M5 4.5h10.5a2.5 2.5 0 0 1 2.5 2.5v13H7.5A2.5 2.5 0 0 1 5 17.5z"/><path d="M5 17.5A2.5 2.5 0 0 1 7.5 15H18M9 8.5h5"/>',
    home: '<path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-6h4v6"/>',
    gk: '<rect x="3.5" y="4.5" width="17" height="16" rx="2"/><path d="M3.5 9h17M8 4.5v-2M16 4.5v-2"/><path d="M8 14.5l2.2 2.2 5-5"/>',
    year: '<rect x="3.5" y="4.5" width="17" height="16" rx="2"/><path d="M3.5 9h17M8 4.5v-2M16 4.5v-2"/><path d="M7.5 13h3M13.5 13h3M7.5 16.5h3"/>',
    links: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    docs: '<path d="M6 3.5h9l4 4V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1z"/><path d="M14.5 3.5V8H19M8.5 12h7M8.5 15.5h7"/>',
    cal: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M9 15l2 2 4-4"/>',
    t_home: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M3.5 6l1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17"/>',
    t_tasks: '<rect x="4.5" y="3.5" width="15" height="17" rx="2"/><path d="M8.5 9h7M8.5 13h7M8.5 17h4"/>',
    t_print: '<path d="M7 9V4h10v5"/><rect x="4" y="9" width="16" height="8" rx="2"/><path d="M7 14h10v6H7z"/>',
    t_links: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    t_man: '<path d="M5 4.5h10.5a2.5 2.5 0 0 1 2.5 2.5v13H7.5A2.5 2.5 0 0 1 5 17.5z"/><path d="M5 17.5A2.5 2.5 0 0 1 7.5 15H18M9 8.5h5"/>',
    k_home: '<rect x="3.5" y="4.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="4.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
    k_cal: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2"/>',
    k_yk: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
    k_ot: '<path d="M4 18V6M4 18h16"/><path d="M8 14l3-4 3 3 5-6"/>',
    k_fh: '<path d="M5 8h12l-3-3M19 16H7l3 3"/>',
    k_ev: '<path d="M5 20V4M5 5h11l-2 3.5L16 12H5"/>',
    r_home: '<path d="M4 20V10l8-6 8 6v10"/><path d="M9 20v-6h6v6"/>',
    r_meets: '<path d="M5 20V4M5 5h11l-2 3.5L16 12H5"/>',
    r_jaaf: '<rect x="4.5" y="3.5" width="15" height="17" rx="2"/><path d="M8 9l1.5 1.5L12 8M8 15l1.5 1.5L12 14M14 9.5h3M14 15.5h3"/>',
    r_how: '<path d="M5 4.5h10a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3z"/><path d="M8.5 9h6M8.5 12.5h6"/>',
    r_set: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    k_set: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    t_set: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    set: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    ai: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8"/>'
  };
  const SIDE = [
    ["授業", "class", [["grid", "一覧"], ["plan", "計画表"], ["unit", "単元別"], ["sum", "サマリー"], ["lib", "資料"], ["memo", "手順・メモ"]]],
    ["校務", "work", [["home", "ホーム"], ["year", "年間"], ["gk", "月間予定"], ["links", "リンク集"], ["shiryo", "学校資料"], ["docs", "手順・メモ"], ["repeat", "繰り返し"], ["cal", "カレンダー"], ["set", "校務の設定"]]],
    ["テスト成績", "test", [["home", "ホーム"], ["tasks", "作業一覧"], ["print", "印刷枚数"], ["links", "リンク集"], ["man", "手順・メモ"], ["set", "学期の設定"]]],
    ["陸上部", "rik", [["home", "ホーム"], ["meets", "大会"], ["jaaf", "JAAF登録"], ["how", "登録方法"], ["set", "陸上部の設定"]]],
    ["勤怠", "kin", [["home", "ダッシュボード"], ["cal", "カレンダー"], ["yk", "有給"], ["ot", "超過勤務"], ["fh", "振替休日"], ["ev", "行事予定"], ["set", "勤怠の設定"]]]
  ];
  function renderSide() {
    const md0 = A.ui.mode, cur = md0 === "work" ? A.ui.work.tab : md0 === "test" ? A.ui.test.tab : md0 === "kin" ? A.ui.kin.tab : md0 === "rik" ? A.ui.rik.tab : A.ui.tab;
    const svg = k => '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + IC[k] + "</svg>";
    let h = '<button class="si ai' + (md0 === "work" && cur === "ai" ? " on" : "") + '" data-side="work:ai"' + (md0 === "work" && cur === "ai" ? ' aria-current="page"' : "") + ">" + svg("ai") + "<span>AI</span></button>" +
      '<button class="si all" data-side="work:docs" data-all="1" title="授業・校務・テスト成績の手順・メモを、まとめて探します">' + svg("docs") + "<span>手順・メモ（すべて）</span></button>";
    SIDE.forEach(([gn, m, items]) => {
      h += '<div class="sg">' + gn + "</div>";
      items.forEach(([k, n]) => {
        const on = m === md0 && cur === k;
        const bd = m === "work" && k === "home" && A.work && A.work.dueCount() ? '<span class="sbd">' + A.work.dueCount() + "</span>" :
          m === "test" && k === "home" && A.seiseki && A.seiseki.dueCount() ? '<span class="sbd">' + A.seiseki.dueCount() + "</span>" :
          m === "rik" && k === "home" && A.rikujo && A.rikujo.dueCount() ? '<span class="sbd">' + A.rikujo.dueCount() + "</span>" :
          m === "kin" && k === "home" && A.kintai && A.kintai.dueCount() ? '<span class="sbd">' + A.kintai.dueCount() + "</span>" : "";
        h += '<button class="si ' + m + (on ? " on" : "") + '" data-side="' + m + ":" + k + '"' + (on ? ' aria-current="page"' : "") + ">" + svg(m === "test" ? "t_" + k : m === "kin" ? "k_" + k : m === "rik" ? "r_" + k : k) + "<span>" + n + "</span>" + bd + "</button>";
      });
    });
    h += '<div class="sgap"></div><button class="si" data-act="settings">' + svg("gear") + "<span>設定・保存</span></button>";
    $("sidenav").innerHTML = h;
  }
  function render() {
    if (!A.st) return;
    if (A.kintai && A.kintai.fold) A.kintai.fold();
    const wm = A.ui.mode === "work", tm = A.ui.mode === "test", km = A.ui.mode === "kin", rm = A.ui.mode === "rik";
    document.body.classList.toggle("rikmode", rm);
    document.body.classList.toggle("workmode", wm); document.body.classList.toggle("testmode", tm); document.body.classList.toggle("kinmode", km);
    $("classtabs").hidden = wm || tm || km || rm; $("worktabs").hidden = !wm; $("testtabs").hidden = !tm; $("kintabs").hidden = !km; $("rikutabs").hidden = !rm;
    $("mode-rik").setAttribute("aria-pressed", rm); $("mode-class").setAttribute("aria-pressed", !wm && !tm && !km && !rm); $("mode-work").setAttribute("aria-pressed", wm); $("mode-test").setAttribute("aria-pressed", tm); $("mode-kin").setAttribute("aria-pressed", km);
    if (rm) {
      $("sub").textContent = A.rikujo.sub();
      document.querySelectorAll("[data-rtab]").forEach(b => { if (b.classList.contains("tab")) b.setAttribute("aria-selected", b.dataset.rtab === A.ui.rik.tab); });
      document.querySelector(".wrap").classList.remove("wide");
      $("app").innerHTML = A.rikujo.view();
      renderStatus(); renderBanner(); renderSide();
      return;
    }
    if (km) {
      $("sub").textContent = A.kintai.sub();
      document.querySelectorAll("[data-ktab]").forEach(b => { if (b.classList.contains("tab")) b.setAttribute("aria-selected", b.dataset.ktab === A.ui.kin.tab); });
      document.querySelector(".wrap").classList.remove("wide");
      $("app").innerHTML = A.kintai.view();
      renderStatus(); renderBanner(); renderSide();
      return;
    }
    if (tm) {
      $("sub").textContent = A.seiseki.sub();
      document.querySelectorAll("[data-ttab]").forEach(b => b.setAttribute("aria-selected", b.dataset.ttab === A.ui.test.tab));
      document.querySelector(".wrap").classList.remove("wide");
      $("app").innerHTML = A.seiseki.view();
      renderStatus(); renderBanner(); renderSide();
      return;
    }
    if (wm) {
      $("sub").textContent = A.work.sub();
      document.querySelectorAll("[data-wtab]").forEach(b => b.setAttribute("aria-selected", b.dataset.wtab === A.ui.work.tab));
      document.querySelector(".wrap").classList.remove("wide");
      $("app").innerHTML = A.work.view();
      renderStatus(); renderBanner(); renderSide();
      return;
    }
    $("sub").textContent = A.st.term.name + "（" + J.md(A.st.term.start) + "〜" + J.md(A.st.term.end) + "）";
    $("asof").value = A.ui.asof;
    ["today", "plan", "grid", "unit", "sum", "lib", "memo"].forEach(t => $("tab-" + t).setAttribute("aria-selected", A.ui.tab === t));
    document.querySelector(".wrap").classList.toggle("wide", A.ui.tab === "grid");
    const old = document.querySelector(".gridwrap");
    const keep = old && !A.ui.gridReset ? { t: old.scrollTop, l: old.scrollLeft } : null;
    $("app").innerHTML = A.views[A.ui.tab]();
    const g = document.querySelector(".gridwrap");
    if (g) { fitGrid(); setTimeout(fitGrid, 400); if (keep) { g.scrollTop = keep.t; g.scrollLeft = keep.l; } else scrollGridToToday(g); }
    A.ui.gridReset = false;
    if (A.ui.cell && A.ui.cellRefresh) fillCell();
    A.ui.cellRefresh = false;
    renderStatus(); renderBanner(); renderSide();
  }
  function fatal(msg) {
    $("sub").textContent = "データを読み込めません";
    $("app").innerHTML = '<div class="banner err"><div>' + J.esc(msg) + "</div><div class=\"small\">index.html をファイルとして直接開くと、データを読めません。GitHub Pagesで開くか、このフォルダで <code>python3 -m http.server</code> を実行して http://localhost:8000/ を開いてください。手元のJSONを読み込むこともできます。</div>" +
      '<div><label class="btn" for="importfile2" style="color:var(--ink)">JSONを読み込む</label><input type="file" id="importfile2" accept="application/json,.json" hidden></div></div>';
    $("importfile2").addEventListener("change", e => importFile(e.target.files[0]));
  }

  /* ---------- 読み込み ---------- */
  async function loadTerm(id) {
    term = terms.find(t => t.id === id) || terms[terms.length - 1];
    A.terms = terms; A.termId = term.id;
    LS.set("jd.term", term.id);
    $("term").value = term.id;
    const s = S.getSettings();
    banner = null; sha = null; mode = "local"; dirty = false;
    let text = null;
    if (s.token && s.owner && s.repo) {
      try { const r = await S.remoteGet(s, "data/" + term.file); text = r.text; sha = r.sha; mode = "github"; }
      catch (e) { banner = { err: true, msg: "GitHubから最新のデータを読めませんでした：" + S.explain(e) + " 公開中のデータを表示します（この状態では保存されません）。", btns: [["b-reload", "もう一度読む"]] }; }
    }
    if (text == null) {
      try { const res = await fetch("data/" + term.file + "?t=" + Date.now(), { cache: "no-store" }); if (!res.ok) throw new Error(res.status); text = await res.text(); }
      catch (e) { fatal("データファイル（data/" + term.file + "）を読み込めませんでした。"); return; }
    }
    let remote;
    try { remote = normalize(JSON.parse(text)); } catch (e) { fatal("データファイルの形式が正しくありません。"); return; }
    let draft = null;
    try { const raw = LS.get("jd.draft." + term.id); draft = raw ? JSON.parse(raw) : null; } catch (e) { draft = null; }
    if (draft && draft.dirty && draft.st) {
      A.st = normalize(draft.st); dirty = true;
      banner = mode === "github"
        ? { msg: "この端末に、まだGitHubへ保存していない変更があります。", btns: [["b-push", "この変更をGitHubに保存"], ["b-discard", "破棄して最新を読む"]] }
        : { msg: "この端末の下書きを表示しています。", btns: [["export", "JSONを書き出す"], ["b-discard", "破棄して公開データに戻す"]] };
    } else A.st = remote;
    A.ui.open = null;
    if (!A.st.classes.some(c => c.id === A.ui.cls)) A.ui.cls = A.st.classes[0].id;
    clampAsof();
    render();
    openRem(true);
    if (dirty && mode === "github" && !banner) flush();
  }

  /* ---------- 保存 ---------- */
  function commit() {
    ver++; dirty = true;
    LS.set("jd.draft." + term.id, JSON.stringify({ st: A.st, dirty: true }));
    render();
    clearTimeout(timer); timer = setTimeout(flush, 1500);
  }
  /* 入力中の保存：画面は作り直さず（入力欄のカーソルを保つ）、下書きと自動保存だけ進める */
  function quiet() {
    ver++; dirty = true;
    LS.set("jd.draft." + term.id, JSON.stringify({ st: A.st, dirty: true }));
    renderStatus();
    clearTimeout(timer); timer = setTimeout(flush, 1500);
  }
  async function flush() {
    if (!dirty || mode !== "github") { renderStatus(); return; }
    if (saving) { clearTimeout(timer); timer = setTimeout(flush, 600); return; }
    saving = true; renderStatus();
    const v = ver, s = S.getSettings();
    try {
      const r = await S.remotePut(s, "data/" + term.file, J.toJSON(A.st), sha, "授業記録を更新（" + stamp() + "）");
      sha = r.sha;
      if (v === ver) { dirty = false; LS.del("jd.draft." + term.id); banner = null; }
      else { clearTimeout(timer); timer = setTimeout(flush, 300); }
    } catch (e) {
      const conflict = e.status === 409 || e.status === 422;
      banner = { err: true, msg: "GitHubに保存できませんでした：" + S.explain(e),
        btns: conflict ? [["b-force", "この端末の内容で上書き保存"], ["b-reload", "最新を読み込む（この端末の変更は破棄）"]]
          : [["b-push", "もう一度保存"], ["b-reload", "最新を読み込む（この端末の変更は破棄）"]] };
    }
    saving = false; renderStatus(); renderBanner();
  }
  async function forcePush() {
    const s = S.getSettings();
    try { const r = await S.remoteGet(s, "data/" + term.file); sha = r.sha; } catch (e) { if (e.status !== 404) { banner.msg = "最新の状態を取得できませんでした：" + S.explain(e); renderBanner(); return; } sha = null; }
    banner = null; await flush();
  }

  /* ---------- 変更操作 ---------- */
  function blockById(id) { for (const c in A.st.plans) { const b = A.st.plans[c].find(x => x.id === id); if (b) return b; } return null; }
  function planOf(id) { for (const c in A.st.plans) if (A.st.plans[c].some(x => x.id === id)) return c; return null; }
  function rowOf(key) {
    const c = A.st.classes.find(x => x.id === key.split("|")[0]);
    return c ? { c, r: J.project(A.st, c).rows.find(x => x.key === key) } : null;
  }
  function newBlockId(c) { return "b" + c + "_" + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36); }
  function shiftBlock(id, dir) {
    const c = planOf(id); if (!c) return; const a = A.st.plans[c], i = a.findIndex(b => b.id === id), j = i + dir;
    if (j < 0 || j >= a.length) { toast(dir < 0 ? "これより前には動かせません" : "これより後ろには動かせません"); return; }
    [a[i], a[j]] = [a[j], a[i]]; A.ui.cellRefresh = true; commit();
  }
  /* 「授業なし」は、同じ日の同じクラスの全時限に付ける（2時間続きでも、片方だけ残さない） */
  function dayKeys(key) { const o = rowOf(key); if (!o || !o.c) return [key]; const a = key.split("|"); return J.project(A.st, o.c).rows.filter(x => x.date === a[1]).map(x => x.key); }
  function setRec(key, patch) {
    const nx = Object.assign({}, A.st.rec[key] || {}, patch);
    if (!nx.s || nx.s === "plan") { delete nx.s; delete nx.t; delete nx.sj; delete nx.fu; }
    else if (nx.s !== "free") { delete nx.t; delete nx.sj; delete nx.fu; }
    if (!nx.sj) delete nx.sj; if (!nx.fu) delete nx.fu;
    if (!nx.s && !nx.n) delete A.st.rec[key]; else A.st.rec[key] = nx;
    commit();
  }
  function setRecQuiet(key, patch) {
    const nx = Object.assign({}, A.st.rec[key] || {}, patch);
    if (!nx.s || nx.s === "plan") { delete nx.s; delete nx.t; delete nx.sj; delete nx.fu; }
    else if (nx.s !== "free") { delete nx.t; delete nx.sj; delete nx.fu; }
    if (!nx.sj) delete nx.sj; if (!nx.fu) delete nx.fu;
    if (!nx.s && !nx.n) delete A.st.rec[key]; else A.st.rec[key] = nx;
    quiet();
  }
  function move(id, dir) {
    const cls = A.ui.cls, a = A.st.plans[cls], i = a.findIndex(b => b.id === id), j = i + dir;
    if (i < 0 || j < J.firstPendingIndex(A.st, A.st.classes.find(c => c.id === cls), A.ui.asof) || j >= a.length) return;
    [a[i], a[j]] = [a[j], a[i]]; commit();
  }
  /* コマに授業内容を入れる。計画のないコマは先頭から順に埋まるので、手前の空きコマには「内容なし」を置いてつなぐ */
  function insertAt(key, u, tx, where) {
    const o = rowOf(key); if (!o || !o.r) return false;
    if (!u || !A.st.units[u]) { toast("先に単元を選んでください"); return false; }
    const arr = A.st.plans[o.c.id], h = o.r.hrs > 1 ? 2 : 1;
    const nb = { id: newBlockId(o.c.id), u, t: tx, h };
    if (o.r.blocks.length) {
      const at = where === "before" ? arr.indexOf(o.r.blocks[0]) : arr.indexOf(o.r.blocks[o.r.blocks.length - 1]) + 1;
      arr.splice(at, 0, nb);
    } else {
      const rows = J.project(A.st, o.c).rows, before = rows.filter(x => x.kind === "empty" && x.date < o.r.date);
      before.forEach(x => arr.push({ id: newBlockId(o.c.id), u, t: "", h: x.hrs }));
      arr.push(nb);
    }
    A.ui.lastUnit[o.c.id] = u;
    return true;
  }
  function newUnit(nm, subj) {
    let n = 1; while (A.st.units["u" + n]) n++;
    A.st.units["u" + n] = { name: nm, subj: subj || "", allot: {}, items: [] };
    return "u" + n;
  }
  /* 特別授業（模試対策・演習など）用の単元。科目ごとに1つだけ、使うときに自動で作る */
  const SP_NAME = "★特別授業（模試対策・演習など）";
  function ensureSp(subj) {
    const ks = Object.keys(A.st.units).filter(u => (A.st.units[u].subj || "") === (subj || "") && (A.st.units[u].sp || String(A.st.units[u].name || "").indexOf("★特別授業") === 0));
    if (ks.length) { A.st.units[ks[0]].sp = 1; return ks[0]; }
    const id = newUnit(SP_NAME, subj || ""); A.st.units[id].sp = 1; return id;
  }
  function askNewUnit(cid) {
    const c = A.st.classes.find(x => x.id === cid), sj = c ? J.subjectOf(c) : "";
    const nm = (window.prompt("新しい単元の名前を入れてください（例：羅生門）" + (sj ? "\n科目は「" + sj + "」になります。" : "")) || "").trim();
    return nm ? newUnit(nm, sj) : null;
  }
  /* ---------- 新しい学期をアプリの中で作る ---------- */
  function openNewTerm() {
    const cur = A.st.term, Y = window.WB_SEED_3, seeded = Y && cur.id === "2026-2";
    const d = seeded ? { id: "2026-3", name: "2026年度 3学期", start: "2027-01-08", end: "2027-02-26" } : { id: "", name: "", start: "", end: "" };
    $("ntbody").innerHTML = '<h2 style="margin:0 0 4px">新しい学期を作る</h2><p class="note" style="margin:0 0 10px">日付の範囲を決めると、いまの学期のクラスと時間割をもとに、その期間の授業の時間が一覧に先に並びます。行事予定表が入っている期間は、行事と授業なしの日も入ります。単元は、そのあと「単元別」で作り、「単元の予定を計画に入れる」で流し込めます。</p>' +
      '<label class="small">学期の名前</label><input type="text" id="nt_name" value="' + J.esc(d.name) + '" placeholder="例：2026年度 3学期">' +
      '<label class="small">学期のID（半角。例：2026-3）</label><input type="text" id="nt_id" value="' + J.esc(d.id) + '" autocapitalize="off">' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><div><label class="small">はじまり</label><input type="date" id="nt_s" value="' + d.start + '"></div><div><label class="small">おわり</label><input type="date" id="nt_e" value="' + d.end + '"></div></div>' +
      '<p class="small" id="nt_msg" role="status" style="color:var(--bad,#b3261e)"></p>' +
      '<div class="dlg-btns"><button class="btn" data-act="newterm-cancel">やめる</button><button class="btn on" data-act="newterm-ok">作る</button></div>';
    $("ntdlg").showModal();
  }
  async function createTerm() {
    const id = $("nt_id").value.trim(), name = $("nt_name").value.trim(), start = $("nt_s").value, end = $("nt_e").value, msg = t => { $("nt_msg").textContent = t; };
    if (!/^[0-9A-Za-z_-]+$/.test(id)) return msg("IDは半角の英数字で入れてください（例：2026-3）。");
    if (!name || !start || !end) return msg("名前と日付を入れてください。");
    if (end < start) return msg("おわりの日が、はじまりより前になっています。");
    if (terms.some(x => x.id === id)) return msg("そのIDの学期はもうあります。");
    const s = S.getSettings();
    if (!(s.token && s.owner && s.repo)) return msg("GitHubの設定がまだです。右上の「設定」で入れてから作ってください。");
    const Y = window.WB_SEED_3, ev = {};
    if (Y && Y.all) Object.keys(Y.all).forEach(k => { if (k >= start && k <= end) ev[k] = Y.all[k]; });
    const st = { schema: A.st.schema || 1, term: { id, name, start, end }, classes: JSON.parse(JSON.stringify(A.st.classes)), events: ev, units: {}, plans: {}, rec: {}, off: {}, flags: {}, unitNotes: {} };
    st.classes.forEach(c => { st.plans[c.id] = []; });
    if (id === "2026-3" && Y && Y.days) st.days = JSON.parse(JSON.stringify(Y.days)); else st.days = [];
    const file = id + ".json";
    try {
      await S.remotePut(s, "data/" + file, J.toJSON(st), null, "新しい学期を作成（" + name + "）");
      let ix = await S.remoteGet(s, "data/index.json"), o = JSON.parse(ix.text);
      o.terms = (o.terms || []).concat([{ id, name, file }]);
      await S.remotePut(s, "data/index.json", JSON.stringify(o, null, 2) + "\n", ix.sha, "学期を追加（" + name + "）");
    } catch (e) { return msg("GitHubに保存できませんでした：" + S.explain(e)); }
    terms.push({ id, name, file });
    $("term").innerHTML = terms.map(t => '<option value="' + J.esc(t.id) + '">' + J.esc(t.name) + "</option>").join("");
    $("termwrap").hidden = false;
    $("ntdlg").close(); toast("学期を作りました");
    await loadTerm(id);
  }
  function importFile(f) {
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const o = JSON.parse(rd.result);
        if (!o.term || !o.classes || !o.plans || !o.units) throw new Error("形式");
        if (!term) { terms = [{ id: o.term.id, name: o.term.name, file: "" }]; term = terms[0]; }
        A.st = normalize(o); A.ui.open = null; A.ui.cls = A.st.classes[0].id; clampAsof(); commit(); toast("読み込みました");
      } catch (e) { toast("読み込めませんでした（授業ダイアリーのJSONではありません）"); }
    };
    rd.readAsText(f);
  }
  /* 設定の「自動バックアップ」を開いたときに、一覧を出す */
  document.addEventListener("toggle", e => {
    if (!e.target || e.target.id !== "s_bkd" || !e.target.open) return;
    const l = (S.backupList && S.backupList()) || [], box = $("s_bk");
    const nm = p => ({ "data/work.json": "校務", "data/kintai.json": "勤怠", "data/seiseki.json": "テスト成績", "data/jugyomemo.json": "授業メモ", "data/rikujo.json": "陸上部" }[p] || p.split("/").pop());
    box.innerHTML = l.length ? l.map(x => { const d = new Date(x.t), w = d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0") + "-" + String(d.getHours()).padStart(2, "0") + String(d.getMinutes()).padStart(2, "0");
      return '<div style="margin:3px 0"><button class="btn sm" data-act="bk-dl" data-id="' + x.id + '" data-p="' + J.esc(x.p) + '" data-w="' + w + '">書き出す</button> ' + J.esc(nm(x.p)) + "　" + (d.getMonth() + 1) + "/" + d.getDate() + " " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0") + "　" + Math.round(x.n / 1024) + "KB</div>"; }).join("") + '<p class="note" style="margin:6px 0 0">書き出したファイルは、元の場所のデータとして、GitHubのdataフォルダに入れ直せば戻せます。</p>' : "まだバックアップはありません（保存すると、ここに残ります）。";
  }, true);
  function exportJson() {
    const url = URL.createObjectURL(new Blob([J.toJSON(A.st)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = A.st.term.id + ".json"; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  /* 別のパソコンで直した内容を、画面に戻ったときに取り込む */
  async function refreshLatest() {
    if (mode !== "github" || dirty || saving || !term || document.hidden || A.ui.mode !== "class" || document.querySelector("dialog[open]")) return;
    try {
      const r = await S.remoteGet(S.getSettings(), "data/" + term.file);
      if (dirty || saving || r.sha === sha) return;
      A.st = normalize(JSON.parse(r.text)); sha = r.sha; A.ui.open = null; render();
      toast("別の端末の最新の記録に更新しました");
    } catch (e) { /* 通信できないときは何もしない */ }
  }

  /* ---------- 設定ダイアログ ---------- */
  function openSettings() {
    forgetArmed = false;
    const fb = document.querySelector('[data-act="forget"]'); if (fb) fb.textContent = "この端末の設定を消す";
    const s = S.getSettings();
    $("s_owner").value = s.owner; $("s_repo").value = s.repo; $("s_branch").value = s.branch; $("s_drepo").value = s.drepo || ""; $("s_token").value = s.token; $("s_msg").textContent = "";
    $("dlg").showModal();
  }
  const readForm = () => ({ owner: $("s_owner").value.trim(), repo: $("s_repo").value.trim(), branch: $("s_branch").value.trim() || "main", drepo: $("s_drepo").value.trim(), token: $("s_token").value.trim() });
  async function testConn() {
    const s = readForm();
    if (!s.owner || !s.repo || !s.token) { $("s_msg").textContent = "ユーザー名・リポジトリ名・トークンを入れてください。"; return; }
    $("s_msg").textContent = "確かめています…";
    try { await S.remoteGet(s, "data/index.json"); $("s_msg").textContent = "接続できました。書き込み権限は、最初の保存で確認されます。"; }
    catch (e) { $("s_msg").textContent = S.explain(e); }
  }

  /* ---------- イベント ---------- */
  document.addEventListener("click", e => {
    if (e.target.closest("a[target=_blank]")) return;
    if (e.target.closest(".hero") && !e.target.closest(".tools")) { goHome(); return; }
    const sd = e.target.closest("[data-side]");
    if (sd) {
      const [m, k] = sd.dataset.side.split(":");
      A.ui.mode = m; LS.set("jd.mode", m);
      if (sd.dataset.all && A.ui.mm) { A.ui.mm.cat.work = "all"; A.ui.mm.g = ""; A.ui.mm.q = ""; }   /* 「手順・メモ（すべて）」：全部の分類を、まとめて見る */
      if (m === "work") A.ui.work.tab = k; else if (m === "test") A.ui.test.tab = k; else if (m === "kin") A.ui.kin.tab = k; else if (m === "rik") A.ui.rik.tab = k; else A.ui.tab = k;
      A.ui.open = null; render(); window.scrollTo(0, 0); return;
    }
    const kt = e.target.closest("[data-ktab]");
    if (kt) { A.ui.mode = "kin"; LS.set("jd.mode", "kin"); A.ui.kin.tab = kt.dataset.ktab; A.ui.kin.ed = null; render(); window.scrollTo(0, 0); return; }
    const tt = e.target.closest("[data-ttab]");
    if (tt) { A.ui.test.tab = tt.dataset.ttab; A.ui.test.form = null; render(); window.scrollTo(0, 0); return; }
    const t = e.target.closest("[data-tab],[data-act]"); if (!t) return;
    if (t.dataset.tab) { A.ui.tab = t.dataset.tab; A.ui.open = null; render(); return; }
    const a = t.dataset.act, k = t.dataset.key, id = t.dataset.id;
    switch (a) {
      case "mode": A.ui.mode = t.dataset.v; LS.set("jd.mode", A.ui.mode); render(); window.scrollTo(0, 0); break;
      case "open": A.ui.open = A.ui.open === k ? null : k; render(); break;
      case "cell": A.ui.cell = k; A.ui.addUnit = null; fillCell(); if (!$("celldlg").open) $("celldlg").showModal(); break;
      case "close-cell": $("celldlg").close(); break;
      case "gord": A.ui.gridOrder = t.dataset.v; A.ui.gridReset = false; render(); break;
      case "url-open": $("urlbody").innerHTML = A.views.urls(); if (!$("urldlg").open) $("urldlg").showModal(); break;
      case "url-close": $("urldlg").close(); break;
      case "carry-open": A.ui.carry = { src: "", data: null, map: {}, on: {}, sel: {} }; fillCarry(); if (!$("carrydlg").open) $("carrydlg").showModal(); break;
      case "carry-close": $("carrydlg").close(); break;
      case "carry-mode": { const k2 = t.dataset.k, cur2 = A.ui.carry.sel[k2] || { on: true, mode: "act" }; A.ui.carry.sel[k2] = Object.assign({}, cur2, { mode: t.dataset.v }); fillCarry(); break; }
      case "carry-do": applyCarry(); break;
      case "rem-open": openRem(false); break;
      case "rem-close": $("remdlg").close(); break;
      case "rem-today": LS.set("jd.remind", J.ds(new Date())); $("remdlg").close(); toast("今日はもうお知らせしません（右上の「記録待ち」からいつでも見られます）"); break;
      case "rem-go": goCell(k); break;
      case "flow-open": if (t.dataset.u) A.ui.flow.u = t.dataset.u; A.ui.flow.cls = {}; fillFlow(); if (!$("flowdlg").open) $("flowdlg").showModal(); break;
      case "flow-close": $("flowdlg").close(); break;
      case "flow-all": A.st.classes.forEach(c => { const sj = A.st.units[A.ui.flow.u].subj; if ((!sj || sj === J.subjectOf(c)) && A.views.flowItems(A.ui.flow.u, c.id).length) A.ui.flow.cls[c.id] = true; }); fillFlow(); break;
      case "flow-do": {
        const u = A.ui.flow.u; let n = 0, cn = 0;
        A.st.classes.forEach(c => {
          if (!A.ui.flow.cls[c.id]) return;
          const sj = A.st.units[u].subj; if (sj && sj !== J.subjectOf(c)) return;
          const add = A.views.flowItems(u, c.id);
          add.forEach(tx => A.st.plans[c.id].push({ id: newBlockId(c.id), u, t: tx, h: 1 }));
          if (add.length) { cn++; n += add.length; A.ui.lastUnit[c.id] = u; }
        });
        $("flowdlg").close();
        if (n) { commit(); toast(cn + "クラスに計 " + n + " コマ分を入れました"); }
        break;
      }
      case "gedit": A.ui.gridEdit = t.dataset.v === "e"; LS.set("jd.gridEdit", A.ui.gridEdit ? "1" : "0"); render(); break;
      case "gsub": A.ui.gridSubj = t.dataset.v; render(); break;
      case "gridtoday": { const g = document.querySelector(".gridwrap"); if (g) scrollGridToToday(g); break; }
      case "qfree": A.ui.cellRefresh = true; { const cur = A.st.rec[k] || {}; setRec(k, cur.s === "free" && cur.t === t.dataset.v ? { s: "plan" } : { s: "free", t: t.dataset.v }); break; }
      case "st": A.ui.cellRefresh = true; { const cur = (A.st.rec[k] || {}).s || "plan", v = t.dataset.v; setRec(k, { s: cur === v && v !== "plan" ? "plan" : v }); break; }
      case "offset": { A.ui.cellRefresh = true; const why = (A.evOf ? A.evOf(k.split("|")[1]) : A.st.events[k.split("|")[1]]) || "授業なし"; dayKeys(k).forEach(x => { A.st.off[x] = why; delete A.st.rec[x]; if (A.st.on) delete A.st.on[x]; }); A.ui.open = null; commit(); break; }
      case "offclear": A.ui.cellRefresh = true; if (!A.st.on) A.st.on = {}; dayKeys(k).forEach(x => { delete A.st.off[x]; A.st.on[x] = 1; /* 特別日課で授業なしの日でも「授業を行う」にする */ }); commit(); break;
      case "bup": shiftBlock(id, -1); break;
      case "bdn": shiftBlock(id, 1); break;
      case "bdel": { const c = planOf(id); if (c) { A.st.plans[c] = A.st.plans[c].filter(b => b.id !== id); A.ui.cellRefresh = true; commit(); } break; }
      case "cins": {
        let cu = $("cu").value;
        if (cu === "__sp") { const o = rowOf(k); if (!o) break; cu = ensureSp(J.subjectOf(o.c)); }
        if (insertAt(k, cu, $("ct").value.trim(), t.dataset.v)) { A.ui.addUnit = cu; A.ui.cellRefresh = true; commit(); }
        break;
      }
      case "cnewunit": {
        const nm = $("cnu").value.trim(); if (!nm) { toast("単元名を入れてください"); break; }
        const o = A.ui.cell && rowOf(A.ui.cell), id2 = newUnit(nm, o ? J.subjectOf(o.c) : "");
        A.ui.addUnit = id2; A.ui.cellRefresh = true; commit(); break;
      }
      case "cls": A.ui.cls = id; A.ui.open = null; render(); break;
      case "goplan": A.ui.cls = id; A.ui.tab = "plan"; A.ui.open = null; render(); window.scrollTo(0, 0); break;
      case "usubj": A.ui.unitSubj = t.dataset.v; render(); window.scrollTo(0, 0); break;
      case "unit-addgo": { const el = $("unitadd"); if (el) { el.scrollIntoView({ behavior: "smooth", block: "start" }); const i = $("newunit"); if (i) setTimeout(() => i.focus({ preventScroll: true }), 400); } break; }
      case "pfilter": A.ui.planAll = t.dataset.v === "all"; render(); break;
      case "up": move(id, -1); break;
      case "dn": move(id, 1); break;
      case "del": A.st.plans[A.ui.cls] = A.st.plans[A.ui.cls].filter(b => b.id !== id); commit(); break;
      case "add": {
        const tx = $("addt").value.trim(); if (!tx) { toast("追加する内容を入れてください"); break; }
        A.st.plans[A.ui.cls].push({ id: "b" + A.ui.cls + "_" + Date.now().toString(36), u: $("addu").value, t: tx, h: Number($("addh").value) || 1 }); commit(); break;
      }
      case "tb-add": {
        const sel = $("tb_unit"); if (!sel || sel.value === "") { toast("教科書の単元を選んでください"); break; }
        const ix = sel.value.split(":").map(Number), bk = A.textbooks && A.textbooks[ix[0]], pt = bk && bk.parts[ix[1]], tu = pt && pt.units[ix[2]];
        if (!tu) break;
        const nm = tu.name;
        if (Object.keys(A.st.units).some(k => A.st.units[k].name === nm)) { toast("「" + nm + "」は、もう単元にあります"); break; }
        const id = newUnit(nm, $("tb_subj").value), un = A.st.units[id];
        un.mats = tu.mats.slice(0, 4).map(x => ({ n: x.n })).concat(tu.manabi && tu.mats.length < 4 ? [{ n: "学びを広げる：" + tu.manabi.n }] : []);
        un.tb = bk.book + " " + pt.part + (tu.no ? " " + tu.no : "");
        commit(); toast("「" + nm + "」を追加しました（教材名も入っています）"); break;
      }
      case "un-del": {
        const un = A.st.units[id]; if (!un) break;
        const used = []; A.st.classes.forEach(c => { const n = (A.st.plans[c.id] || []).filter(b => b.u === id).length; if (n) used.push(c.name + " " + n + "コマ"); });
        const recN = Object.keys(A.st.rec).filter(k => A.st.rec[k] && A.st.rec[k].fu === id).length;
        if (used.length || recN) { window.alert("「" + un.name + "」は、" + (used.length ? "計画（" + used.join("、") + "）" : "") + (used.length && recN ? "と" : "") + (recN ? "記録（" + recN + "件）" : "") + "で使われているので、削除できません。\n\n先に、計画表でこの単元のコマを外してから、もう一度お試しください。"); break; }
        if (!window.confirm("単元「" + un.name + "」を削除します。（教材・授業内容の予定・振り返りメモも消えます）\nよろしいですか？")) break;
        delete A.st.units[id]; delete A.st.unitNotes[id];
        Object.keys(A.ui.lastUnit || {}).forEach(c => { if (A.ui.lastUnit[c] === id) delete A.ui.lastUnit[c]; });
        commit(); toast("単元を削除しました"); break;
      }
      case "addunit": {
        const nm = $("newunit").value.trim(); if (!nm) { toast("単元名を入れてください"); break; }
        newUnit(nm, $("newunit_s").value); commit(); break;
      }
      case "newterm-open": openNewTerm(); break;
      case "newterm-cancel": $("ntdlg").close(); break;
      case "newterm-ok": createTerm(); break;
      case "settings": openSettings(); break;
      case "close-dlg": $("dlg").close(); break;
      case "test": testConn(); break;
      case "save-settings": { const before = S.getSettings(), nf0 = readForm(); S.saveSettings(nf0); $("dlg").close(); if ((before.drepo || "") !== (nf0.drepo || "")) { location.reload(); break; } loadTerm(term ? term.id : null); break; }
      case "export": exportJson(); break;
      case "bk-dl": {
        const txt = S.backupGet(t.dataset.id); if (!txt) { $("s_msg").textContent = "このバックアップは見つかりませんでした。"; break; }
        const url = URL.createObjectURL(new Blob([txt], { type: "application/json" })), a2 = document.createElement("a");
        a2.href = url; a2.download = (t.dataset.p || "backup").split("/").pop().replace(/\.json$/, "") + "-" + t.dataset.w + ".json"; document.body.appendChild(a2); a2.click(); a2.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000); break;
      }
      case "forget": {
        if (dirty) { $("s_msg").textContent = "まだ保存していない変更があります。先に保存するか、「JSONを書き出す」を押してください。"; break; }
        if (!forgetArmed) { forgetArmed = true; t.textContent = "もう一度押すと、設定を消します"; break; }
        LS.del("jd.settings"); terms.forEach(x => LS.del("jd.draft." + x.id));
        $("dlg").close(); toast("この端末の設定を消しました"); loadTerm(term.id); break;
      }
      case "b-push": banner = null; flush(); break;
      case "b-force": forcePush(); break;
      case "b-discard": case "b-reload": LS.del("jd.draft." + term.id); loadTerm(term.id); break;
    }
  });
  document.addEventListener("change", e => {
    const t = e.target, a = t.dataset && t.dataset.act, v = t.value;
    if (t.id === "asof") { if (v) { A.ui.asof = v; A.ui.open = null; A.ui.gridReset = true; render(); } return; }
    if (t.id === "term") { loadTerm(v); return; }
    if (t.id === "importfile") { importFile(t.files[0]); $("dlg").close(); return; }
    if (!a) return;
    if (a === "cls-url") {
      const c = A.st.classes.find(x => x.id === t.dataset.c), u = v.trim(), m = $("url_msg");
      if (!c) return;
      if (u && !/^https:\/\//i.test(u)) { m.textContent = "https:// から始まるアドレスを入れてください。"; return; }
      if (/[?&](cjc|invite)=|classroom\.google\.com\/(?:c\/[^/]+\/)?(?:invite|join)/i.test(u)) { m.textContent = "招待リンクのようです。公開される場所に保存されるため、クラスを開いたときの通常のアドレスを入れてください。"; return; }
      m.textContent = "";
      if (u) c.url = u; else delete c.url;
      commit(); return;
    }
    if (a === "mat") {
      const u = A.st.units[t.dataset.u]; if (!u) return;
      const f = t.dataset.f, i = Number(t.dataset.i), val = v.trim();
      if (f.indexOf("lb:") === 0) {
        const k = f.slice(3), m0 = u.mats = u.mats || []; while (m0.length <= i) m0.push({});
        const o = m0[i].lb = m0[i].lb || {}; if (val) o[k] = val; else delete o[k];
        if (!Object.keys(o).length) delete m0[i].lb;
        while (m0.length && !Object.keys(m0[m0.length - 1]).length) m0.pop();
        if (!m0.length) delete u.mats;
        quiet(); return;
      }
      if (f !== "n" && val && !/^https?:\/\//i.test(val)) { toast("https:// から始まるアドレスを入れてください"); return; }
      const m = u.mats = u.mats || [];
      while (m.length <= i) m.push({});
      if (val) m[i][f] = val; else delete m[i][f];
      while (m.length && !Object.keys(m[m.length - 1]).length) m.pop();
      if (!m.length) delete u.mats;
      quiet(); return;
    }
    if (a === "carry-src") {
      const C = A.ui.carry; C.src = v; C.data = null; C.err = ""; C.map = {}; C.on = {}; C.sel = {};
      if (!v) { fillCarry(); return; }
      C.loading = true; fillCarry();
      fetchTermData(terms.find(x => x.id === v)).then(d => { C.data = d; const o = A.views.carryDefaults(d); C.map = o.map; C.on = o.on; C.loading = false; fillCarry(); })
        .catch(() => { C.loading = false; C.err = "その学期のデータを読み込めませんでした。"; fillCarry(); });
      return;
    }
    if (a === "carry-map") { const C = A.ui.carry; C.map[t.dataset.c] = v; C.on[t.dataset.c] = !!v && !(A.st.plans[t.dataset.c] || []).length; fillCarry(); return; }
    if (a === "carry-on") { A.ui.carry.on[t.dataset.c] = t.checked; fillCarry(); return; }
    if (a === "carry-u") { const k2 = t.dataset.k, cur2 = A.ui.carry.sel[k2] || { on: true, mode: "act" }; A.ui.carry.sel[k2] = Object.assign({}, cur2, { on: t.checked }); return; }
    if (a === "flow-u") { A.ui.flow.u = v; A.ui.flow.cls = {}; fillFlow(); return; }
    if (a === "flow-c") { A.ui.flow.cls[t.dataset.c] = t.checked; fillFlow(); return; }
    if (a === "fsj") { const o = rowOf(t.dataset.key), own = o ? J.subjectOf(o.c) : ""; A.ui.cellRefresh = true; setRec(t.dataset.key, { sj: v === own ? "" : v, fu: "" }); return; }
    if (a === "ffu") { A.ui.cellRefresh = true; setRec(t.dataset.key, { fu: v }); return; }
    if (a === "note") { setRecQuiet(t.dataset.key, { n: v.trim() }); }
    else if (a === "ft") { setRecQuiet(t.dataset.key, { t: v.trim() }); }
    else if (a === "bt" || a === "blk-t") { const b = blockById(t.dataset.id); if (b) { b.t = v.trim(); quiet(); } }
    else if (a === "blk-u") {
      const b = blockById(t.dataset.id); if (!b) return;
      if (v === "__new") { const u = askNewUnit(planOf(b.id)); if (u) b.u = u; }
      else b.u = v;
      A.ui.lastUnit[planOf(b.id)] = b.u; A.ui.cellRefresh = true; commit();
    }
    else if (a === "bpick") { const b = blockById(t.dataset.id), u = b && A.st.units[b.u], it = u && u.items.filter(Boolean)[Number(v)]; if (b && it != null && v !== "") { b.t = it; A.ui.cellRefresh = true; commit(); } }
    else if (a === "gnew-u") {
      const cid = t.dataset.c; let u = v;
      if (v === "__new") u = askNewUnit(cid);
      if (u) A.ui.lastUnit[cid] = u;
      commit();
    }
    else if (a === "gnew-pick") {
      const td = t.closest("td"), u = td.querySelector(".gnew-u").value, un = A.st.units[u], it = un && un.items.filter(Boolean)[Number(v)];
      if (u === "__new" || it == null || v === "") return;
      if (insertAt(t.dataset.key, u, it, "after")) commit();
    }
    else if (a === "gnew-t") {
      const tx = v.trim(); if (!tx) return;
      const u = t.closest("td").querySelector(".gnew-u").value;
      if (u === "__new") { toast("先に単元を選んでください"); return; }
      if (insertAt(t.dataset.key, u, tx, "after")) commit();
    }
    else if (a === "cu") { A.ui.addUnit = v; const ct = $("ct"); if (ct) ct.placeholder = v === "__sp" ? "例：模試対策演習（○○模試の前）" : "授業内容を入力"; const p = $("cp"); if (p) { const u = A.st.units[v]; p.innerHTML = '<option value="">単元の予定から選ぶ…</option>' + (u ? u.items.filter(Boolean) : []).map((x, i) => '<option value="' + i + '">' + (i + 1) + "　" + J.esc(x.length > 50 ? x.slice(0, 50) + "…" : x) + "</option>").join(""); } }
    else if (a === "cp") { const u = A.st.units[$("cu").value], it = u && u.items.filter(Boolean)[Number(v)]; if (it != null && v !== "") { $("ct").value = it; } }
    else if (a === "un-items") { const u = A.st.units[t.dataset.id]; if (u) { u.items = v.split("\n").map(x => x.trim()).filter(Boolean); commit(); } }
    else if (a === "blk-h") { const b = blockById(t.dataset.id); if (b) { b.h = Number(v) || 1; A.ui.cellRefresh = true; commit(); } }
    else if (a === "un-subj") {
      const u = A.st.units[t.dataset.id];
      if (u) {
        /* 他の科目のクラスの計画で使われている単元の科目を変えると、表示がちぐはぐになるので、確かめる */
        const other = A.st.classes.filter(c => v && J.subjectOf(c) !== v && (A.st.plans[c.id] || []).some(b => b.u === t.dataset.id));
        if (other.length && !window.confirm("この単元は、" + other.map(c => c.name).join("・") + "の計画で使われています。\n科目を「" + v + "」に変えると、見出しや一覧の出方が変わります。変えますか？")) { render(); return; }
        u.subj = v; commit();
      }
    }
    else if (a === "un-pk") { const u = A.st.units[t.dataset.id]; if (u) { if (v.trim()) u.pastKey = v.trim(); else delete u.pastKey; commit(); } }
    else if (a === "un-name") { const u = A.st.units[t.dataset.id]; if (u && v.trim()) { u.name = v.trim(); commit(); } }
    else if (a === "allot") { const u = A.st.units[t.dataset.u]; if (v === "") delete u.allot[t.dataset.c]; else u.allot[t.dataset.c] = Math.max(0, Number(v) || 0); commit(); }
    else if (a === "un") { A.st.unitNotes[t.dataset.id] = v; commit(); }
  });
  document.addEventListener("input", e => {
    const t = e.target, a = t.dataset && t.dataset.act, v = t.value;
    if (!a || t.tagName === "SELECT") return;
    if (a === "note") setRecQuiet(t.dataset.key, { n: v.trim() });
    else if (a === "ft") setRecQuiet(t.dataset.key, { t: v.trim() });
    else if (a === "bt" || a === "blk-t") { const b = blockById(t.dataset.id); if (b) { b.t = v.trim(); quiet(); } }
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Enter" && e.target.matches && e.target.matches('td[data-act="cell"]')) e.target.click();
    if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches(".brand")) { e.preventDefault(); goHome(); }
  });
  /* ポップアップの外（暗い所）を押したら閉じる。入力は押した時点で保存されるので消えません */
  /* 「保存」を押して反映する形のポップアップは、何か入力したあとに外を押しても閉じません（入力が消えるのを防ぐため） */
  const FORMS = ["wdlg", "dlg", "carrydlg", "flowdlg"], touched = new Set();
  FORMS.forEach(id => {
    const d = $(id);
    ["input", "change"].forEach(ev => d.addEventListener(ev, () => touched.add(id)));
    d.addEventListener("close", () => touched.delete(id));
  });
  let downOn = null;
  document.addEventListener("pointerdown", e => { downOn = e.target; }, true);
  document.addEventListener("click", e => {
    const d = e.target;
    if (!(d instanceof HTMLDialogElement) || !d.open || downOn !== d || touched.has(d.id)) return;
    const r = d.getBoundingClientRect();
    if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) return;
    d.close();
  });
  $("celldlg").addEventListener("close", () => { A.ui.cell = null; render(); });
  /* 教材とリンクの開き・閉じは、自分で押したときだけ変わる */
  document.addEventListener("toggle", e => { const d = e.target; if (d && d.dataset && d.dataset.mat !== undefined && d.classList.contains("matdet")) { A.ui.matOpen = A.ui.matOpen || {}; if (d.open) A.ui.matOpen[d.dataset.mat] = true; else delete A.ui.matOpen[d.dataset.mat]; } }, true);
  window.addEventListener("beforeunload", e => { if (dirty && mode === "github") { e.preventDefault(); e.returnValue = ""; } });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && dirty) { clearTimeout(timer); flush(); }
    else if (document.visibilityState === "visible") refreshLatest();
  });
  window.addEventListener("focus", refreshLatest);
  setInterval(refreshLatest, 120000);

  A.remCheck = remCheck; A.renderStatus = renderStatus; A.newUnit = newUnit; A.render = render; A.toast = toast; A.commit = commit;

  /* ---------- 起動 ---------- */
  (async function boot() {
    try {
      terms = JSON.parse(await S.readData("data/index.json")).terms || [];
    } catch (e) { terms = []; }
    if (!terms.length) { fatal("data/index.json を読み込めませんでした。" + (S.getSettings().token ? "（GitHubの設定を確かめてください：ユーザー名・リポジトリ名・データ用リポジトリ・トークン）" : "（トークンが入っていません。「設定・保存」で入れてください）")); return; }
    $("term").innerHTML = terms.map(t => '<option value="' + J.esc(t.id) + '">' + J.esc(t.name) + "</option>").join("");
    $("termwrap").hidden = terms.length < 2;
    A.ui.gridEdit = LS.get("jd.gridEdit") !== "0";
    { const m0 = LS.get("jd.mode"); A.ui.mode = m0 === "work" || m0 === "test" || m0 === "kin" || m0 === "rik" ? m0 : "class"; }
    const saved = LS.get("jd.term");
    await loadTerm(terms.some(t => t.id === saved) ? saved : terms[terms.length - 1].id);
  })();
})();

/* GitHubボタン：設定してあるリポジトリのアップロードのページを開く */
(function () {
  document.addEventListener("click", e => {
    const a = e.target.closest && e.target.closest("#btn-gh"); if (!a) return;
    let s = {}; try { s = window.JDStore.getSettings() || {}; } catch (x) { s = {}; }
    a.href = s.owner && s.repo ? "https://github.com/" + encodeURIComponent(s.owner) + "/" + encodeURIComponent(s.repo) + "/upload/" + encodeURIComponent(s.branch || "main") : "https://github.com/";
  }, true);
})();
