/* THE WORKBASE: 全機能横断検索（画面の上の「🔍 さがす」／ Ctrl+K ／ / キー）
 *  授業・校務・テスト成績・勤怠・陸上部・AI・資料のすべてから、まとめて探して、結果を押すとその画面を開きます。
 *  データはどこにも送らず、この画面の中だけで探します。 */
(function (root) {
  "use strict";
  const A = root.A, esc = root.JD.esc, $ = id => document.getElementById(id);
  const ui = { q: "", k: "", sel: 0 }; let items = [], shown = [];
  const kata = s => s.replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
  const nf = x => kata(String(x == null ? "" : x).normalize("NFKC").toLowerCase());
  const isUrl = v => /^(https?:)?\/\//i.test(v);
  const TK = ["t", "title", "name", "l", "n", "text", "what", "note"];
  const ttl = o => { for (const k of TK) { const v = o[k]; if (typeof v === "string" && v.trim()) return v.trim(); } return ""; };
  function flat(o, d, out) {
    out = out || []; d = d || 0; if (o == null || d > 6) return out;
    if (typeof o === "string") { if (o.trim() && !isUrl(o)) out.push(o); return out; }
    if (typeof o === "number") return out;
    if (Array.isArray(o)) { o.forEach(x => flat(x, d + 1, out)); return out; }
    if (typeof o === "object") Object.keys(o).forEach(k => { if (k !== "id" && k !== "u" && k !== "url") flat(o[k], d + 1, out); });
    return out;
  }
  function walk(o, cb, d) {
    d = d || 0; if (!o || d > 7) return;
    if (Array.isArray(o)) { o.forEach(x => walk(x, cb, d + 1)); return; }
    if (typeof o !== "object") return;
    const t = ttl(o); if (t) { cb(o, t); return; }
    Object.keys(o).forEach(k => walk(o[k], cb, d + 1));
  }
  const LS = { set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 保存できなくても動く */ } } };
  function nav(mode, tab) {
    A.ui.mode = mode; LS.set("jd.mode", mode);
    if (mode === "work") A.ui.work.tab = tab; else if (mode === "test") A.ui.test.tab = tab; else if (mode === "kin") A.ui.kin.tab = tab; else if (mode === "rik") A.ui.rik.tab = tab; else A.ui.tab = tab;
    if (mode === "kin" && A.ui.kin) A.ui.kin.ed = null;
  }
  const to = (mode, tab, extra) => () => { nav(mode, tab); if (extra) extra(); };
  function collect() {
    const out = [];
    const add = (kind, title, body, go, sub) => { title = String(title || "").trim(); if (!title && !body) return; out.push({ kind, title: title || "（無題）", body: body || "", sub: sub || "", go, ht: nf(title), hb: nf(body) }); };
    const gen = (kind, root0, mode, tab, tabOf, sub) => { walk(root0, (o, t) => add(kind, t, flat(o).filter(x => x !== t).join(" ／ "), to(mode, tabOf ? tabOf(o) : tab), sub)); };
    const W = A.work && A.work.mm && A.work.mm.S && A.work.mm.S(), J = A.jmemo && A.jmemo.mm && A.jmemo.mm.S && A.jmemo.mm.S(), T = A.seiseki && A.seiseki.mm && A.seiseki.mm.S && A.seiseki.mm.S();
    /* 校務の仕事 */
    if (W && W.tasks) W.tasks.forEach(t => add("校務の仕事", t.t, flat([t.n, t.k, t.c, (t.lk || []).map(l => l.t || l.l)]).join(" ／ "), () => { nav("work", "year"); A.render(); if (A.work.openTask) A.work.openTask(t.id, t.rep ? new Date().getMonth() + 1 : t.m); }, (t.rep ? "毎月" : t.m + "月") + (t.n ? "　⚠ " + t.n.split("\n")[0] : "")));
    /* 手順・メモ（授業・校務・テスト成績のすべて） */
    [["class", "授業のメモ", J, "class"], ["work", "校務のメモ", W, "work"], ["test", "テストのメモ", T, "test"]].forEach(([src, kind, S, mode]) => {
      if (S && S.docs) S.docs.forEach(d => add(kind, d.t, flat([d.b, d.ut, (d.ls || []).map(l => l.t), d.tag]).join(" ／ "), () => {
        A.ui.mode = mode; LS.set("jd.mode", mode); if (A.memo && A.memo.openDoc) A.memo.openDoc(src, d.id, false); A.render();
        setTimeout(() => { const el = document.querySelector('[data-ph="d' + d.id + '"]'); if (el) el.scrollIntoView({ block: "start" }); }, 80);
      }, d.tag ? "分類：" + d.tag : ""));
    });
    if (W) { gen("月間予定", W.gk, "work", "gk"); gen("AI使い分け", W.ai, "work", "ai"); }
    /* テスト成績 */
    if (T) { gen("テストの作業", T.tasks, "test", "tasks"); gen("テストのリンク", T.links, "test", "links"); gen("印刷・ひな形", T.tpl, "test", "print"); }
    /* 勤怠・陸上部・繰り返し・学校資料・資料ライブラリ */
    const K = A.kintai && A.kintai.data && A.kintai.data();
    if (K) ["ev", "fh", "ot", "yk", "tu"].forEach(k => walk(k === "ev" ? K[k].filter(o => o.text) : K[k], (o, t) => add("勤怠", (o.date ? o.date + " " : "") + t, flat(o).filter(x => x !== t).join(" ／ "), to("kin", k === "tu" ? "home" : k), ""))); 
    const R = A.rikujo && A.rikujo.data && A.rikujo.data(); if (R) gen("陸上部", R, "rik", "meets");
    const Y = A.yearly && A.yearly.data && A.yearly.data(); if (Y) gen("繰り返し・年間", Y, "work", "repeat");
    const SH = A.shiryo && A.shiryo.data && A.shiryo.data(); if (SH) gen("学校資料", SH.sections, "work", "shiryo");
    if (A.lib) gen("資料ライブラリ", [A.lib.materials, A.lib.general], "class", "lib");
    /* 授業（いま開いている学期） */
    const st = A.st;
    if (st) {
      const cn = {}; (st.classes || []).forEach(c => { cn[c.id] = c.short || c.name; add("授業", c.name, "", to("class", "plan"), "クラス・授業"); });
      Object.keys(st.units || {}).forEach(id => { const u = st.units[id]; add("単元", u.name, flat([u.items, (u.mats || []).map(m => m.n)]).join(" ／ "), to("class", "unit"), u.subj || ""); });
      Object.keys(st.plans || {}).forEach(cid => (st.plans[cid] || []).forEach((p, i) => { if (p && p.t) add("授業の計画", p.t.slice(0, 60), p.t, to("class", "plan"), (cn[cid] || "") + " " + (i + 1) + "時間目"); }));
      Object.keys(st.events || {}).forEach(d => add("行事・予定", d + " " + st.events[d], "", to("class", "grid"), ""));
      Object.keys(st.off || {}).forEach(k => add("授業なしの理由", k.replace("|", " ") + " " + st.off[k], "", to("class", "grid"), ""));
      Object.keys(st.rec || {}).forEach(k => { const r = st.rec[k]; if (r && r.n) { const p = k.split("|"); add("授業の記録", (cn[p[0]] || p[0]) + " " + (p[1] || ""), r.n, () => { nav("class", "grid"); A.render(); setTimeout(() => { const td = document.querySelector('.gridwrap td[data-k="' + k.replace(/"/g, '\\"') + '"]'); if (td) { td.scrollIntoView({ block: "center", inline: "center" }); td.classList.add("flash"); setTimeout(() => td.classList.remove("flash"), 2500); } }, 80); }, ""); } });
    }
    return out;
  }
  function snip(it, terms) {
    const raw = it.body || ""; if (!raw) return "";
    const h = nf(raw); let at = -1; for (const t of terms) { const i = h.indexOf(t); if (i >= 0 && (at < 0 || i < at)) at = i; }
    if (at < 0) return esc(raw.slice(0, 70)) + (raw.length > 70 ? "…" : "");
    const s = Math.max(0, at - 24), seg = raw.slice(s, s + 90);
    return (s > 0 ? "…" : "") + mark(seg, terms) + (s + 90 < raw.length ? "…" : "");
  }
  function mark(txt, terms) {
    const h = nf(txt); if (h.length !== txt.length) return esc(txt);   /* 全角半角などで長さが変わるときは、色づけなし */
    const hit = new Array(txt.length).fill(false);
    terms.forEach(t => { if (!t) return; let i = h.indexOf(t); while (i >= 0) { for (let j = i; j < i + t.length; j++) hit[j] = true; i = h.indexOf(t, i + t.length); } });
    let o = "", on = false; for (let i = 0; i < txt.length; i++) { if (hit[i] !== on) { o += on ? "</mark>" : "<mark>"; on = hit[i]; } o += esc(txt[i]); } return o + (on ? "</mark>" : "");
  }
  function run() {
    const terms = nf(ui.q).split(/\s+/).filter(Boolean), kinds = {};
    let hits = [];
    if (terms.length) items.forEach(it => {
      let sc = 0; for (const t of terms) { const inT = it.ht.indexOf(t) >= 0; if (!inT && it.hb.indexOf(t) < 0) { sc = -1; break; } sc += inT ? 3 : 1; }
      if (sc > 0) { hits.push({ it, sc }); kinds[it.kind] = (kinds[it.kind] || 0) + 1; }
    });
    hits.sort((a, b) => b.sc - a.sc);
    const all = hits.length; if (ui.k) hits = hits.filter(h => h.it.kind === ui.k);
    shown = hits.slice(0, 120).map(h => h.it);
    const chips = Object.keys(kinds).sort((a, b) => kinds[b] - kinds[a]);
    $("gs_k").innerHTML = terms.length ? '<button class="gsk' + (ui.k ? "" : " on") + '" data-gs="k" data-k="">すべて ' + all + "</button>" + chips.map(k => '<button class="gsk' + (ui.k === k ? " on" : "") + '" data-gs="k" data-k="' + esc(k) + '">' + esc(k) + " " + kinds[k] + "</button>").join("") : "";
    $("gs_r").innerHTML = !terms.length ? '<p class="note">言葉を入れると、授業・校務・テスト成績・勤怠・陸上部・手順・メモ・資料のすべてから探します。<br>例：体育祭　／　通知表　／　出停　（空白で区切ると、両方を含むものを探します）</p>'
      : !shown.length ? '<p class="note">見つかりませんでした。別の言葉や、ひらがな・カタカナを変えて試してください。</p>'
      : shown.map((it, i) => '<button type="button" class="gsr' + (i === ui.sel ? " sel" : "") + '" data-gs="go" data-i="' + i + '"><span class="gskind">' + esc(it.kind) + '</span><b>' + mark(it.title, terms) + '</b>' + (it.sub ? ' <span class="gssub">' + esc(it.sub) + "</span>" : "") + (it.body ? '<span class="gssn">' + snip(it, terms) + "</span>" : "") + "</button>").join("") + (hits.length > shown.length ? '<p class="note">ほかに ' + (hits.length - shown.length) + " 件あります。言葉を足して絞ってください。</p>" : "");
  }
  function ensure() {
    if ($("gsdlg")) return;
    const d = document.createElement("dialog"); d.id = "gsdlg"; d.className = "gsdlg"; d.setAttribute("aria-label", "全部から さがす");
    d.innerHTML = '<div class="gsh"><input type="search" id="gs_q" placeholder="全部からさがす（例：体育祭、通知表、出停）" autocomplete="off"><button type="button" class="btn" data-gs="x">閉じる</button></div><div id="gs_k" class="gskinds"></div><div id="gs_r" class="gsres"></div>';
    document.body.appendChild(d);
  }
  function open() {
    ensure(); items = collect(); ui.sel = 0; const d = $("gsdlg"), q = $("gs_q"); q.value = ui.q; run();
    if (!d.open) d.showModal(); q.focus(); q.select();
  }
  function go(i) {
    const it = shown[i]; if (!it) return; const d = $("gsdlg"); if (d.open) d.close();
    try { it.go(); } catch (e) { /* 開けないときも画面は壊さない */ }
    A.render(); root.scrollTo(0, 0);
  }
  document.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest("[data-gs], #btn-gs"); if (!b) return;
    if (b.id === "btn-gs") { open(); return; }
    const a = b.dataset.gs;
    if (a === "x") $("gsdlg").close(); else if (a === "go") go(+b.dataset.i); else if (a === "k") { ui.k = b.dataset.k; ui.sel = 0; run(); }
  });
  document.addEventListener("input", e => { if (e.target.id === "gs_q") { ui.q = e.target.value; ui.k = ""; ui.sel = 0; run(); } });
  document.addEventListener("keydown", e => {
    const d = $("gsdlg");
    if (d && d.open) {
      if (e.key === "Enter" && e.target.id === "gs_q") { e.preventDefault(); go(ui.sel); }
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault(); ui.sel = Math.max(0, Math.min(shown.length - 1, ui.sel + (e.key === "ArrowDown" ? 1 : -1)));
        const rs = d.querySelectorAll(".gsr"); rs.forEach((r, i) => r.classList.toggle("sel", i === ui.sel)); if (rs[ui.sel]) rs[ui.sel].scrollIntoView({ block: "nearest" });
      }
      return;
    }
    const inField = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target.tagName || "")) || e.target.isContentEditable;
    if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") || (!inField && e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey)) { e.preventDefault(); open(); }
  });
  A.gsearch = { open, collect };
})(window);
