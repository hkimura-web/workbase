/* THE WORKBASE: 「月間予定」タブ（毎月配られる月間行事予定表を取り込んで、仕事をブラッシュアップする）
 *  - 月間行事予定表を Claude に渡すと、木村先生に関係する予定を拾って「取り込み用データ」を作ります
 *  - ここに貼ると、予定の一覧が出ます。チェックを入れたものだけ、校務のやること／行事予定に入ります
 *  - 校務のやること（oy＝その年度だけ）と、既存の仕事への日付（ddy＝今年だけ。翌年度にもとへ戻る）
 *  - データは校務の入れもの（work.json）の gk に保存 */
(function (root) {
  "use strict";
  const J = root.JD, A = root.A, esc = J.esc, $ = id => document.getElementById(id);
  const M = () => A.work && A.work.mm;
  const S = () => (M() && M().S()) || null;
  const WD = "日月火水木金土";
  const P = s => s.split("-").map(Number);
  const wd = s => { const [a, b, c] = P(s); return WD[new Date(a, b - 1, c).getDay()]; };
  const md = s => { const [, b, c] = P(s); return b + "/" + c + "（" + wd(s) + "）"; };
  const fyOf = s => { const [y, m] = P(s); return y - (m < 4 ? 1 : 0); };
  const RL = { 担: "担任", 教: "教科", 部: "部活", 全: "全体", 授: "授業" };
  const ui = { ym: "", paste: "", msg: "" };
  A.gekkan = {};
  const inner = it => [it.tm, it.pl, it.ex].filter(Boolean).join(" ");
  const text = it => it.x || (it.t + (inner(it) ? "(" + inner(it) + ")" : ""));
  const ready = () => !!(A.work && A.work.ready && A.work.ready());
  const months = () => { const s = S(); return s ? Object.keys(s.gk || {}).sort() : []; };
  const curYm = () => { const ms = months(); if (!ms.length) return ""; if (ui.ym && ms.indexOf(ui.ym) >= 0) return ui.ym; const t = J.ds(new Date()).slice(0, 7); return ms.indexOf(t) >= 0 ? t : ms[ms.length - 1]; };
  const findTask = f => { const s = S(); return s && (s.tasks.find(t => t.t.indexOf(f.t) === 0 && t.m === f.m) || s.tasks.find(t => t.t.indexOf(f.t) === 0)); };

  function card(ym) {
    const s = S(), mo = s.gk[ym], now = J.ds(new Date());
    const items = (mo.items || []).slice().sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
    const row = it => {
      const wDone = !!(it.ap && it.ap.w), eDone = !!(it.ap && it.ap.e) || (A.kintai && A.kintai.hasEv && A.kintai.hasEv(it.d, text(it)));
      return '<div class="gkr' + (it.d < now ? " past" : "") + '"><div class="gkd">' + md(it.d) + '</div><div class="gkb"><b>' + esc(text(it)) + "</b>" + (it.n ? '<div class="note">' + esc(it.n) + "</div>" : "") + "</div>" +
        '<div class="gkc">' + (wDone ? '<span class="gkok">✓ 校務に入れた</span>' : '<label><input type="checkbox" data-gkchg="w" data-ym="' + ym + '" data-id="' + it.id + '"' + (it.w ? " checked" : "") + "> 校務に入れる（" + (RL[it.r] || "全体") + "）</label>") +
        (eDone ? '<span class="gkok">✓ 行事予定に入っている</span>' : '<label><input type="checkbox" data-gkchg="e" data-ym="' + ym + '" data-id="' + it.id + '"' + (it.e ? " checked" : "") + "> 行事予定に入れる</label>") + "</div></div>";
    };
    const fit = (mo.fit || []).map(f => {
      const t = findTask(f), done = !!f.ap;
      return '<div class="gkr"><div class="gkd">' + f.m + "/" + f.dd + '</div><div class="gkb"><b>' + esc(f.t) + "</b>" + (t ? "" : ' <span class="late">仕事が見つかりません</span>') + '<div class="note">' + (t && t.dd && !done ? "今は " + t.m + "/" + t.dd + " → " : t && !done ? "今は日付なし → " : "") + esc(f.why || "") + '</div></div><div class="gkc">' +
        (done ? '<span class="gkok">✓ 日付をつけた</span>' : t ? '<label><input type="checkbox" data-gkchg="f" data-ym="' + ym + '" data-id="' + f.id + '"' + (f.w ? " checked" : "") + "> 日付をつける</label>" : "") + "</div></div>";
    }).join("");
    const rk = A.rikujo && A.rikujo.inMonth ? A.rikujo.inMonth(ym) : [];
    const todo = items.filter(it => !(it.ap && it.ap.w) && it.w).length + items.filter(it => !(it.ap && it.ap.e) && it.e).length + (mo.fit || []).filter(f => !f.ap && f.w && findTask(f)).length;
    return '<section class="wcard gkcard"><h3 style="margin:0 0 4px">' + esc(ym.replace("-", "年").replace(/年0?/, "年") + "月") + '</h3><p class="note" style="margin:0 0 8px">' + esc(mo.src || "") + (mo.at ? "（" + esc(mo.at) + " 取り込み）" : "") + "</p>" +
      '<h4 class="gkh">予定</h4>' + (items.length ? items.map(row).join("") : '<p class="note">拾った予定はありません。</p>') +
      ((mo.fit || []).length ? '<h4 class="gkh">いまの仕事に日付をつける</h4>' + fit : "") +
      '<div class="btns" style="margin:10px 0"><button class="btn on" data-gkact="apply" data-ym="' + ym + '"' + (todo ? "" : " disabled") + ">チェックしたものを入れる（" + todo + "件）</button></div>" +
      (rk.length ? '<h4 class="gkh">陸上部の予定（陸上部モードより）</h4>' + rk.map(m => '<div class="gkr"><div class="gkd">' + md(m.d1) + (m.d2 && m.d2 !== m.d1 ? "〜" + md(m.d2) : "") + '</div><div class="gkb"><b>' + esc(m.n) + "</b></div></div>").join("") : '<h4 class="gkh">陸上部の予定</h4><p class="note">この月に、陸上部モードに入っている大会はありません。</p>') +
      ((mo.info || []).length ? '<h4 class="gkh">気づいたこと</h4><ul class="gkinfo">' + mo.info.map(x => "<li>" + esc(x) + "</li>").join("") + "</ul>" : "") + "</section>";
  }

  A.gekkan.view = function () {
    if (!ready()) return (A.work && A.work.banner ? A.work.banner() : "") + '<p class="note">' + (A.work && A.work.ready && A.work.ready() === false && A.work.conflictNow && A.work.conflictNow() ? "" : "読み込んでいます…") + "</p>";
    const ms = months(), ym = curYm();
    let h = A.work.banner ? A.work.banner() : "";
    h += '<h2 style="margin:0 0 4px">月間予定</h2><p class="note" style="margin:0 0 10px">毎月配られる「月間行事予定表」を、Claudeに渡してください。木村先生に関係する予定を拾って、「取り込み用データ」を作ります。それを下の欄に貼ると、予定の一覧が出ます。チェックを入れたものだけが、校務のやること・行事予定に入ります。</p>';
    if (ui.msg) h += '<div class="banner"><div>' + esc(ui.msg) + "</div></div>";
    if (ms.length > 1) h += '<div class="gktabs">' + ms.map(m => '<button class="btn sm' + (m === ym ? " on" : "") + '" data-gkact="ym" data-ym="' + m + '">' + esc(m.replace("-", "/")) + "</button>").join("") + "</div>";
    h += ym ? card(ym) : '<p class="note">まだ取り込んだ月はありません。</p>';
    h += '<details class="wdet"' + (ym ? "" : " open") + '><summary><b>＋ 新しい月（や直した分）の、取り込み用データを貼る</b></summary><div style="padding:6px 0"><textarea id="gk_paste" rows="6" placeholder="Claudeが作った取り込み用データを、ここに貼ります" style="width:100%">' + esc(ui.paste) + '</textarea><button class="btn on" data-gkact="load">読み込む</button></div></details>';
    return h;
  };

  function apply(ym) {
    const s = S(), mo = s.gk[ym]; let nw = 0, ne = 0, nf = 0, bad = 0;
    (mo.items || []).forEach(it => {
      it.ap = it.ap || {};
      if (it.w && !it.ap.w) {
        const [, m, d] = P(it.d);
        s.tasks.push({ id: "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), m, r: it.r || "全", tg: "", t: text(it), n: it.n || "", u: "", p: "", c: [], rep: false, k: "", dd: d, lk: [], oy: fyOf(it.d), gk: it.id });
        it.ap.w = 1; nw++;
      }
      if (it.e && !it.ap.e) { if (A.kintai && A.kintai.addEv && A.kintai.addEv(it.d, it.k || it.t, text(it), it.cat || "")) { it.ap.e = 1; ne++; } else bad++; }
    });
    (mo.fit || []).forEach(f => {
      if (f.w && !f.ap) { const t = findTask(f); if (t) { if (!t.ddy) { t.dd0 = t.dd || 0; t.m0 = t.m; } t.dd = f.dd; t.m = f.m; t.ddy = s.y; f.ap = 1; nf++; } }
    });
    M().save();
    ui.msg = "入れました：校務のやること " + nw + "件／行事予定 " + ne + "件／仕事の日付 " + nf + "件" + (bad ? "（行事予定 " + bad + "件は、勤怠の読み込みが終わっていないため入っていません。少し待って、もう一度押してください）" : "");
    A.render();
  }
  function load() {
    const el = $("gk_paste"); const raw = el ? el.value : ""; ui.paste = raw;
    let o; try { o = JSON.parse(raw); } catch (e) { ui.msg = "読み込めませんでした（データの形が正しくありません）。貼りつけ直してください。"; A.render(); return; }
    if (!o || !/^\d{4}-\d{2}$/.test(o.ym || "") || !Array.isArray(o.items)) { ui.msg = "読み込めませんでした（月 ym と予定 items が必要です）。"; A.render(); return; }
    const s = S(), old = s.gk[o.ym] || { items: [], fit: [] };
    const keep = (a, id) => (a || []).find(x => x.id === id);
    const items = o.items.filter(x => x && /^\d{4}-\d{2}-\d{2}$/.test(x.d || "") && x.t).map((x, i) => { const id = String(x.id || o.ym + "-" + i), b = keep(old.items, id); return Object.assign({}, x, { id, ap: b ? b.ap : undefined }); });
    const fit = (Array.isArray(o.fit) ? o.fit : []).filter(x => x && x.t && x.m && x.dd).map((x, i) => { const id = String(x.id || "f" + o.ym + "-" + i), b = keep(old.fit, id); return Object.assign({}, x, { id, ap: b ? b.ap : undefined }); });
    s.gk[o.ym] = { src: String(o.src || ""), at: String(o.at || J.ds(new Date())), items, fit, info: (Array.isArray(o.info) ? o.info : []).map(String) };
    ui.ym = o.ym; ui.paste = ""; ui.msg = o.ym + " の予定を読み込みました（予定 " + items.length + "件）。"; M().save(); A.render();
  }
  document.addEventListener("click", e => {
    const t = e.target.closest("[data-gkact]"); if (!t) return;
    const a = t.dataset.gkact;
    if (a === "ym") { ui.ym = t.dataset.ym; ui.msg = ""; A.render(); }
    else if (a === "apply") apply(t.dataset.ym);
    else if (a === "load") load();
  });
  document.addEventListener("change", e => {
    const t = e.target.closest("[data-gkchg]"); if (!t) return;
    const s = S(), mo = s && s.gk[t.dataset.ym]; if (!mo) return;
    const k = t.dataset.gkchg, list = k === "f" ? mo.fit : mo.items, it = (list || []).find(x => x.id === t.dataset.id); if (!it) return;
    it[k === "f" ? "w" : k] = t.checked ? 1 : 0; M().save(); A.render();
  });
})(window);
