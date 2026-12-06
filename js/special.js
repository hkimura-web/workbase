/* THE WORKBASE: 平常授業の終わりと、特別時間割
 *  ・期末試験が終わると、毎週の授業はなくなります。学期の設定に「平常授業の最終日（＝期末試験の最終日）」を入れると、
 *    その翌日から学期の終わりまで、授業の「授業なし」を、毎日出しません。
 *  ・かわりに、「特別時間割」（テストの返却・探究・LHRなど、自分の分）を、今日のページに出します（今日と明日と、これから1週間）。
 *  ・データは学期のデータの中（st.regEnd と st.sp）。毎学期、新しい学期を作るたびに、案を出して確認します。 */
(function (root) {
  "use strict";
  const A = root.A, J = root.JD, esc = J.esc, $ = id => document.getElementById(id);
  const WD = "日月火水木金土";
  const pad = n => String(n).padStart(2, "0");
  const okd = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const md = d => (okd(d) ? +d.slice(5, 7) + "/" + +d.slice(8, 10) : "");
  const mdw = d => md(d) + "（" + WD[J.pd(d).getDay()] + "）";
  const rid = () => "s" + Math.random().toString(36).slice(2, 8);
  const sp = () => (A.st && Array.isArray(A.st.sp) ? A.st.sp : []);
  const own = () => { if (!Array.isArray(A.st.sp)) A.st.sp = []; return A.st.sp; };
  const cmp = (a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : (+a.p || 0) - (+b.p || 0));

  /* ---------- 判定 ---------- */
  const isPost = (st, d) => !!(st && st.regEnd && st.term && d > st.regEnd && d <= st.term.end);
  /* 年間予定から、「期末試験の最終日」の案。「期末試験(…)」「学年末試験(…)」と、かっこがつく行を探す（「問題提出」などは除く） */
  function candidate(st) {
    if (!st || !st.events || !st.term) return "";
    let c = "";
    Object.keys(st.events).forEach(d => { if (d >= st.term.start && d <= st.term.end && /(期末|学年末)試験[(（]/.test(String(st.events[d])) && d > c) c = d; });
    return c;
  }
  const kindOf = t => (/LHR/.test(t) ? ["lhr", "LHR"] : /探究/.test(t) ? ["tan", "探究"] : /(現国|論国|言語文化|古探|国演|古特|現特|国語|古典|現代)/.test(t) ? ["les", "授業"] : ["etc", "その他"]);
  const rowH = e => { const k = kindOf(e.t || ""); return '<div class="spr"><span class="spp">' + esc(e.p) + '限</span><span class="spk k-' + k[0] + '">' + k[1] + "</span><b>" + esc(e.t) + "</b></div>"; };

  /* ---------- 今日のページ ---------- */
  function banner(st, asof) {
    if (st.regEnd || !st.term) return "";
    const c = candidate(st); if (!c) return "";
    if (asof < J.addDays(c, -3) || asof > st.term.end) return "";
    let later = ""; try { later = root.localStorage.getItem("jd.sp.later." + st.term.id) || ""; } catch (e) { later = ""; }
    if (later === J.ds(new Date())) return "";
    return '<div class="banner spbn"><div><b>期末試験が終わったあとの、授業の出し方を決めてください。</b>　年間予定では、期末試験の最終日は <b>' + mdw(c) + '</b> のようです。この日の翌日から学期の終わりまでは、毎日の「授業なし」を出さず、かわりに「特別時間割」を出します。</div>' +
      '<div class="btns"><button class="btn on" data-sp="set" data-d="' + c + '">' + md(c) + ' を最終日にする</button><button class="btn" data-sp="open">別の日にする</button><button class="btn" data-sp="later">あとで</button></div></div>';
  }
  function panel(st, asof) {
    const list = sp().filter(e => okd(e.d)).sort(cmp), tom = J.addDays(asof, 1), lim = J.addDays(asof, 7);
    const a = list.filter(e => e.d === asof), b = list.filter(e => e.d === tom), c = list.filter(e => e.d > tom && e.d <= lim);
    const isToday = asof === J.ds(new Date());
    if (!a.length && !b.length && !c.length) {
      if (isPost(st, asof) && !list.length) return '<section class="panel p-sp"><header class="panel-h"><h2>特別時間割</h2></header><div class="panel-b"><p class="note" style="margin:0 0 8px">期末試験のあとの特別時間割が、まだ入っていません。届いたPDFから、自分の分を入れてください。</p><button class="btn on" data-sp="open">特別時間割を入れる</button></div></section>';
      return "";
    }
    let h = "";
    const sect = (name, l) => (l.length ? '<div class="sps"><b class="spsn">' + name + "</b>" + l.map(rowH).join("") + "</div>" : "");
    h += sect(isToday ? "今日　" + mdw(asof) : mdw(asof), a);
    if (b.length) h += sect("明日　" + mdw(tom), b);
    if (c.length) {
      const g = {}; c.forEach(e => { (g[e.d] = g[e.d] || []).push(e); });
      h += '<div class="sps"><b class="spsn">このあと</b>' + Object.keys(g).sort().map(d => '<div class="spgd"><span class="spdd">' + mdw(d) + "</span>" + g[d].map(rowH).join("") + "</div>").join("") + "</div>";
    }
    return '<section class="panel p-sp"><header class="panel-h"><h2>' + (isToday ? "今日の特別時間割" : mdw(asof) + "の特別時間割") + '</h2><span class="panel-n">' + (a.length ? a.length + "コマ" : "") + '</span></header><div class="panel-b">' + h +
      '<div style="margin-top:8px"><button class="btn sm" data-sp="open">特別時間割を直す</button></div></div></section>';
  }

  /* ---------- 設定の窓 ---------- */
  function parse(txt) {
    const st = A.st, out = [], bad = [];
    const yearOf = (m, d) => {
      const ys = [+st.term.start.slice(0, 4), +st.term.end.slice(0, 4)];
      for (const y of ys) { const s = y + "-" + pad(m) + "-" + pad(d); if (s >= st.term.start && s <= st.term.end) return s; }
      return ys[0] + "-" + pad(m) + "-" + pad(d);
    };
    String(txt || "").split(/\r?\n/).map(s => s.replace(/　/g, " ").trim()).filter(Boolean).forEach(line => {
      const m = /^(\d{1,2})\s*[\/月]\s*(\d{1,2})日?(?:\s*[（(][^)）]*[)）])?\s+([1-7])\s*(?:限|時限|時間目)?\s+(.+)$/.exec(line.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 65248)));
      if (m) out.push({ id: rid(), d: yearOf(+m[1], +m[2]), p: +m[3], t: m[4].trim() }); else bad.push(line);
    });
    return { out, bad };
  }
  const save = () => { A.commit && A.commit(); };
  function view() {
    const st = A.st, c = candidate(st), list = sp().slice().sort(cmp);
    let h = '<h2 style="margin:0 0 4px">平常授業の終わりと、特別時間割</h2>' +
      '<div class="wcard" style="margin-bottom:10px"><b>① 平常授業の最終日（＝期末試験の最終日）</b><p class="note" style="margin:4px 0 8px">この日の翌日から、学期の終わり（' + md(st.term.end) + '）までは、毎日の「授業なし」を出しません。授業の進度の「残りの時間」にも、数えません。</p>' +
      '<div class="btns" style="align-items:center"><input type="date" value="' + esc(st.regEnd || "") + '" data-spf="regEnd" style="width:auto">' +
      (c && c !== st.regEnd ? '<button class="btn" data-sp="set" data-d="' + c + '" title="年間予定の「期末試験(…)」の、いちばん最後の日">年間予定から：' + md(c) + ' にする</button>' : "") +
      (st.regEnd ? '<button class="btn" data-sp="clear">設定しない</button>' : "") + "</div></div>" +
      '<div class="wcard" style="margin-bottom:10px"><b>② 特別時間割（自分の分）を、まとめて入れる</b><p class="note" style="margin:4px 0 6px">1行に1コマ。「日付 時限 内容」の形です。PDFから読み取った分を、そのまま貼れます。</p>' +
      '<textarea id="sp_paste" rows="5" placeholder="12/8 1 S1 LHR&#10;12/8 3 S1-3 現国&#10;12/10 2 S1 探究" style="width:100%;box-sizing:border-box"></textarea>' +
      '<div class="btns" style="margin-top:6px"><button class="btn on" data-sp="paste">読み込んで、足す</button><span class="note" id="sp_msg"></span></div></div>' +
      '<div class="wcard"><b>③ 入っている特別時間割（' + list.length + "件）</b>" +
      (list.length ? list.map(e => '<div class="btns spe" style="align-items:center;margin-top:6px"><input type="date" value="' + esc(e.d) + '" data-spe="d" data-id="' + e.id + '" style="width:auto"><select data-spe="p" data-id="' + e.id + '" style="width:auto">' + [1, 2, 3, 4, 5, 6, 7].map(p => '<option value="' + p + '"' + (+e.p === p ? " selected" : "") + ">" + p + "限</option>").join("") + '</select><input type="text" value="' + esc(e.t) + '" data-spe="t" data-id="' + e.id + '" style="flex:1;min-width:10em"><button class="btn sm danger" data-sp="del" data-id="' + e.id + '" aria-label="消す">✕</button></div>').join("") : '<p class="note" style="margin:6px 0 0">まだありません。</p>') +
      '<div style="margin-top:8px"><button class="btn" data-sp="add">＋ 1件足す</button></div></div>';
    return h + '<div class="dlg-btns"><button class="btn" data-sp="close">閉じる</button></div>';
  }
  function open() { $("wbody").innerHTML = view(); if (!$("wdlg").open) $("wdlg").showModal(); $("wdlg").scrollTop = 0; }
  function redraw(msg) { const d = $("wdlg"), y = d ? d.scrollTop : 0; $("wbody").innerHTML = view(); if (d) d.scrollTop = y; if (msg && $("sp_msg")) $("sp_msg").textContent = msg; }
  const inDlg = () => $("wdlg") && $("wdlg").open && $("wbody").querySelector("[data-sp=close]");

  document.addEventListener("click", e => {
    const t = e.target.closest && e.target.closest("[data-sp]"); if (!t || !A.st) return;
    const a = t.dataset.sp, st = A.st, id = t.dataset.id;
    if (a === "open") { open(); return; }
    if (a === "close") { $("wdlg").close(); return; }
    if (a === "later") { try { root.localStorage.setItem("jd.sp.later." + st.term.id, J.ds(new Date())); } catch (x) { /* 覚えられなくても動く */ } A.render(); return; }
    if (a === "set") { st.regEnd = t.dataset.d; save(); if (inDlg()) redraw(); return; }
    if (a === "clear") { st.regEnd = ""; save(); redraw(); return; }
    if (a === "del") { st.sp = own().filter(x => x.id !== id); save(); redraw(); return; }
    if (a === "add") { const base = st.regEnd ? J.addDays(st.regEnd, 1) : st.term.start; own().push({ id: rid(), d: base, p: 1, t: "" }); save(); redraw(); return; }
    if (a === "paste") {
      const r = parse($("sp_paste").value), arr = own(); let n = 0;
      r.out.forEach(x => { if (!arr.some(y => y.d === x.d && +y.p === x.p && y.t === x.t)) { arr.push(x); n++; } });
      save(); redraw(n + "件を足しました" + (r.bad.length ? "。読めなかった行：" + r.bad.join(" ／ ") : "")); return;
    }
  });
  document.addEventListener("change", e => {
    const t = e.target; if (!t || !A.st) return;
    if (t.dataset && t.dataset.spf === "regEnd") { A.st.regEnd = okd(t.value) ? t.value : ""; save(); redraw(); return; }
    if (t.dataset && t.dataset.spe) {
      const x = own().find(y => y.id === t.dataset.id); if (!x) return;
      const k = t.dataset.spe; if (k === "d") { if (okd(t.value)) x.d = t.value; } else if (k === "p") x.p = +t.value || 1; else x.t = t.value.trim();
      save(); redraw();
    }
  });
  /* 今日のページの見せ方：post＝平常授業を出さない／base＝特別時間割の「今日」にする日。
   * 学期がもう終わっている（学期の最終日のまま「基準日」が止まっている）ときは、本当の今日を使う */
  function mode(st, asof) {
    const real = J.ds(new Date()), beyond = !!(st.term && asof === st.term.end && real > st.term.end);
    return { post: !!st.regEnd && (isPost(st, asof) || beyond), base: beyond ? real : asof, beyond };
  }
  A.sp = { isPost, candidate, panel, banner, open, mode };
})(window);
