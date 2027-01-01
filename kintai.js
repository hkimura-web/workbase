/* THE WORKBASE: 「勤怠」モード（有給・超過勤務・振替時間休・振替休日・行事予定）
 *  - データ: data/kintai.json（トークンがあれば GitHub に自動保存。なければこの端末の下書き）
 *  - 行事予定は、授業側の行事と1つにまとまります（勤怠の行事予定に入れたものは、授業の今日・計画表にも出ます）
 *  - 授業のコマ数を見ながら、振替日や有給の日を選べます */
(function (root) {
  "use strict";
  const J = root.JD, S = root.JDStore, A = root.A, LS = S.LS, esc = J.esc;
  const $ = id => document.getElementById(id);
  const WD = "日月火水木金土", pad = n => String(n).padStart(2, "0");
  const P = s => s.split("-").map(Number);
  const wd = s => { const [a, b, c] = P(s); return WD[new Date(a, b - 1, c).getDay()]; };
  const fy = s => { const [y, m] = P(s); return y - (m < 4 ? 1 : 0); };
  const fm = s => s ? s.slice(0, 4) + "/" + +s.slice(5, 7) + "/" + +s.slice(8) + "(" + wd(s) + ")" : "";
  const now = () => J.ds(new Date());
  const R = n => +(+n).toFixed(2);
  const okd = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const uid = () => Math.random().toString(36).slice(2, 9);
  const DEF = () => ({ v: 1, set: { base: 20, carry: {}, cap: 20, hpd: 8, halfMax: 20, hourMax: 40, duty: 5 }, yk: [], ot: [], tu: [], fh: [], ev: [], upd: 0 });
  const Q = { S: null, sha: null, dirty: false, saving: false, timer: null, token: false, conflict: false, ask: false, needCreate: false, draftP: null, canSave: true, st: "読み込み中…", ready: false };
  const ui = { tab: "home", Y: Math.max(2026, fy(now())), ed: null, cm: null, pk: null, msg: "" };
  A.kintai = {}; A.ui.kin = ui;
  const CK = ["高校大会", "中学大会", "中高大会", "練習なし", "釜利谷練習", "学校練習", "合宿"];

  /* ---------- データ ---------- */
  function mig(s) {
    s = s && typeof s === "object" && !Array.isArray(s) ? s : {};
    const d = DEF(); s.v = 1;
    s.set = Object.assign(d.set, s.set && typeof s.set === "object" ? s.set : {}); s.set.carry = s.set.carry && typeof s.set.carry === "object" ? s.set.carry : {};
    const arr = (k, dk) => { s[k] = (Array.isArray(s[k]) ? s[k] : []).filter(r => r && typeof r === "object" && okd(r[dk])).map(r => Object.assign({}, r, { id: String(r.id || uid()) })); };
    arr("yk", "date"); arr("ot", "date"); arr("tu", "date"); arr("ev", "date");
    s.fh = (Array.isArray(s.fh) ? s.fh : []).filter(r => r && typeof r === "object").map(r => Object.assign({}, r, { id: String(r.id || uid()) }));
    s.ev.forEach(e => { if (e.date === "2027-01-07" && e.text === "9/5市総体 教員研修会②") e.text = "教員研修会②"; });   /* 「9/5市総体」は不要（振替休日の記録とは別のメモだった） */
    s.heat = heatMig(s.heat);
    s.upd = s.upd || 0;
    return s;
  }
  /* ---------- ヒーターの確認（冬の間、帰る前に必ず切る） ---------- */
  const HDEF = () => ({ on: false, from: "", to: "", at: "18:00", wk: 0, done: {}, askS: "", askE: "", skip: 0, no: [], yes: [] });
  function heatMig(h) {
    h = h && typeof h === "object" && !Array.isArray(h) ? h : {};
    const d = HDEF(); d.on = !!h.on; d.from = okd(h.from) ? h.from : ""; d.to = okd(h.to) ? h.to : "";
    d.at = /^\d{1,2}:\d{2}$/.test(h.at) ? h.at : "18:00"; d.wk = h.wk ? 1 : 0; d.askS = okd(h.askS) ? h.askS : ""; d.askE = okd(h.askE) ? h.askE : ""; d.skip = +h.skip || 0;
    const old = J.addDays(J.ds(new Date()), -400);
    const dl = x => (Array.isArray(x) ? [...new Set(x.filter(v => okd(v) && v >= old))].sort() : []);   /* no＝この日は出さない／yes＝この日は出す（土日などでも） */
    d.no = dl(h.no); d.yes = dl(h.yes).filter(v => d.no.indexOf(v) < 0);
    if (h.done && typeof h.done === "object") Object.keys(h.done).forEach(k => { if (okd(k) && k >= old && typeof h.done[k] === "string") d.done[k] = h.done[k].slice(0, 8); });
    return d;
  }
  /* その日に、ヒーターの確認を出すか。土日は、はじめから出さない。カレンダーで決めた「出さない日」「出す日」が先 */
  const heatBase = (h, d) => { const w = J.pd(d).getDay(); return !!h.wk || (w !== 0 && w !== 6); };
  const heatOn = (h, d) => { if (!h || !h.on) return false; if (h.from && d < h.from) return false; if (h.to && d > h.to) return false; if (h.yes.indexOf(d) >= 0) return true; if (h.no.indexOf(d) >= 0) return false; return heatBase(h, d); };
  const hmark = (d, long) => { const v = Q.S.heat && Q.S.heat.done[d]; return v ? ' <span class="khm" title="ヒーター確認：' + esc(v) + '">🔥' + (v === "使わず" ? "－" : "✓" + (long ? v : "")) + "</span>" : ""; };

  /* ---------- 読み込み・保存（他のモードと同じ安全のしくみ） ---------- */
  const ghOn = () => { const s = S.getSettings(); return !!(s.token && s.owner && s.repo); };
  async function load() {
    const s = S.getSettings(); Q.token = ghOn();
    let text = null;
    if (Q.token) {
      try { const r = await S.remoteGet(s, "data/kintai.json"); text = r.text; Q.sha = r.sha; Q.st = "GitHubと同期中"; }
      catch (e) { if (e.status !== 404) { Q.canSave = false; Q.st = "⚠ " + S.explain(e) + "（GitHubへの保存は止めています）"; } else { Q.needCreate = true; Q.st = "GitHubに kintai.json がまだありません"; } }
    } else {
      try { const r = await fetch("data/kintai.json?t=" + Date.now(), { cache: "no-store" }); if (r.ok) text = await r.text(); } catch (e) { text = null; }
      Q.st = "この端末のみ保存（右上の「設定」でGitHubを接続できます）";
    }
    let p = null; try { p = text ? JSON.parse(text) : null; } catch (e) { p = null; }
    let dr = null; try { const raw = LS.get("jd.draft.kintai"); dr = raw ? JSON.parse(raw) : null; } catch (e) { dr = null; }
    if (dr && dr.dirty && dr.p) {
      if (Q.token && Q.sha && dr.base !== Q.sha) { Q.ask = true; Q.draftP = dr.p; }
      else { p = dr.p; Q.dirty = true; }
    }
    Q.S = mig(p);
    Q.ready = true; setTimeout(() => A.kintai.fold && A.kintai.fold(), 0);
    if (Q.dirty && Q.token && Q.canSave && !Q.ask && !Q.needCreate) flush(); else if (Q.dirty) LS.set("jd.draft.kintai", JSON.stringify({ p: Q.S, dirty: true, base: Q.sha }));
    A.render && A.render();
  }
  function save() {
    Q.S.upd = Date.now(); Q.dirty = true; LS.set("jd.draft.kintai", JSON.stringify({ p: Q.S, dirty: true, base: Q.sha }));
    clearTimeout(Q.timer); Q.timer = setTimeout(flush, 900); setStatus();
  }
  async function flush() {
    if (!Q.dirty || !Q.token || !Q.canSave || Q.conflict || Q.ask || Q.needCreate) { setStatus(); return; }
    if (Q.saving) { clearTimeout(Q.timer); Q.timer = setTimeout(flush, 600); return; }
    Q.saving = true; Q.st = "GitHubに保存中…"; setStatus();
    const snap = JSON.stringify(Q.S), body = J.toJSON(Q.S);
    try {
      const r = await S.remotePut(S.getSettings(), "data/kintai.json", body, Q.sha, "勤怠を更新");
      Q.sha = r.sha; Q.st = "GitHubに保存済み";
      if (JSON.stringify(Q.S) === snap) { Q.dirty = false; LS.del("jd.draft.kintai"); } else { clearTimeout(Q.timer); Q.timer = setTimeout(flush, 300); }
    } catch (e) {
      if (e.status === 409 || e.status === 422) Q.conflict = true;
      Q.st = "⚠ " + S.explain(e);
    }
    Q.saving = false; setStatus(); if (Q.conflict && A.ui.mode === "kin") A.render();
  }
  const setStatus = () => { if (A.ui.mode === "kin" && A.renderStatus) A.renderStatus(); };
  async function reloadRemote() {
    try { const r = await S.remoteGet(S.getSettings(), "data/kintai.json"); Q.sha = r.sha; Q.S = mig(JSON.parse(r.text)); Q.conflict = false; Q.canSave = true; Q.dirty = false; LS.del("jd.draft.kintai"); Q.st = "GitHubと同期中"; A.render(); }
    catch (e) { root.alert(S.explain(e)); }
  }
  async function refreshKin() {
    if (document.hidden || !Q.ready || !Q.token || Q.saving || Q.dirty || Q.conflict || Q.ask || Q.needCreate || !Q.canSave) return;
    if (document.querySelector("dialog[open]") || (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))) return;
    try { const r = await S.remoteGet(S.getSettings(), "data/kintai.json"); if (r.sha !== Q.sha && !Q.dirty && !Q.saving) { Q.sha = r.sha; Q.S = mig(JSON.parse(r.text)); A.render(); } } catch (e) { /* 次の機会に */ }
  }
  document.addEventListener("visibilitychange", refreshKin);
  window.addEventListener("focus", refreshKin);
  setInterval(refreshKin, 120000);
  function askH() {
    if (Q.needCreate) return '<div class="banner"><div>GitHubに data/kintai.json がまだありません。はじめて使うときは、下のボタンで作ってください。前に作ったことがあるのにこの表示が出るときは、押さずに、右上の「設定」のブランチ名などを確かめてください。</div><div class="btns"><button class="btn" data-kact="create">新しく作る</button></div></div>';
    if (Q.ask) return '<div class="banner err"><div>この端末に、GitHubにまだ保存していない変更があります。GitHubは別の端末で更新されているかもしれません。どちらを使いますか？</div><div class="btns"><button class="btn" data-kact="draft-drop">GitHubの最新を使う（この端末の変更は破棄）</button><button class="btn" data-kact="draft-use">この端末の変更で上書き保存</button></div></div>';
    if (Q.conflict) return '<div class="banner err"><div>別の端末で先に更新されています。</div><div class="btns"><button class="btn" data-kact="reload">最新を読み込み直す</button></div></div>';
    return "";
  }

  /* ---------- 計算（「勤怠管理」アプリと同じ） ---------- */
  const set = () => Q.S.set;
  const days = r => r.kind === "全休" ? 1 : r.kind === "半休" ? .5 : (+r.hours || 0) / set().hpd;
  const ykY = y => Q.S.yk.filter(r => fy(r.date) === y);
  const taken = y => ykY(y).reduce((a, r) => a + days(r), 0);
  const carry = y => set().carry[y] != null && set().carry[y] !== "" ? +set().carry[y] : (y <= 2026 ? 0 : Math.min(set().cap, remain(y - 1)));
  const remain = y => set().base + carry(y) - taken(y);
  const fhSt = r => {
    if (!r.d1 || (r.method === "半日×2" && !r.d2)) return "振替日未定";
    const l = [r.d1, r.d2].filter(Boolean).sort().pop(), ok = r.status === "申請済";
    return l < now() ? (ok ? "取得済" : "要確認") : (ok ? "取得前" : "未申請");
  };
  const fhY = y => Q.S.fh.filter(r => r.work && fy(r.work) === y);
  function otRem() {
    const o = {};
    [...new Set(Q.S.ot.map(r => fy(r.date)))].forEach(y => {
      let u = Q.S.tu.filter(r => fy(r.date) === y).reduce((a, r) => a + (+r.hours || 0), 0);
      Q.S.ot.filter(r => fy(r.date) === y).sort((a, b) => a.date < b.date ? -1 : 1).forEach(r => { const x = Math.min(u, +r.hours || 0); u -= x; o[r.id] = (+r.hours || 0) - x; });
    });
    return o;
  }
  function alloc() {
    const o = {}, cmp = (a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
    [...new Set(Q.S.tu.map(r => fy(r.date)))].forEach(y => {
      const q = Q.S.ot.filter(r => fy(r.date) === y).sort(cmp).map(r => ({ r, h: +r.hours || 0 }));
      Q.S.tu.filter(r => fy(r.date) === y).sort(cmp).forEach(u => {
        let n = +u.hours || 0; o[u.id] = [];
        for (const x of q) {
          if (n <= 0) break; if (x.h <= 0) continue;
          const t = Math.min(n, x.h); x.h -= t; n -= t;
          o[u.id].push(+x.r.date.slice(5, 7) + "/" + +x.r.date.slice(8) + " " + (x.r.what || "") + " " + R(t) + "h");
        }
        if (n > 0) o[u.id].push("不足 " + R(n) + "h");
      });
    });
    return o;
  }
  /* 日ごとの勤怠の印: [表示名, 短い表示, 色] */
  function marks() {
    const m = {}, a = (d, t, s, c) => { if (d) (m[d] = m[d] || []).push([t, s, c]); };
    Q.S.yk.forEach(r => { const t = r.kind === "全休" ? "有給" : r.kind === "半休" ? "半休" : "時間休"; a(r.date, t, t, r.kind === "全休" ? "c1" : "c2"); });
    Q.S.tu.forEach(r => a(r.date, "振替" + r.hours + "h", "振" + r.hours + "h", "c5"));
    Q.S.fh.forEach(r => {
      a(r.work, "休日出勤", "休日出勤", "c6"); const h = r.method === "半日×2";
      [r.d1, r.d2].forEach(d => a(d, r.kind === "振替休業" ? "振替休業" : h ? "振替半日" : "振替休日", r.kind === "振替休業" ? "振替休業" : h ? "振替半日" : "振替休日", h ? "c4" : "c3"));
    });
    return m;
  }

  A.kintai.heat = {
    ready: () => Q.ready,
    get: () => (Q.ready ? Q.S.heat : null),
    update: fn => { if (!Q.ready) return; fn(Q.S.heat); save(); A.render && A.render(); },
    isOnDay: d => !!Q.ready && heatOn(Q.S.heat, d),
    /* ほかの端末で「切った」を押した記録を、いま取りに行く（まだ自分の端末に、保存していない変更があるときは、取りに行かない） */
    sync: async () => {
      if (!Q.ready || !Q.token || Q.saving || Q.dirty || Q.conflict || Q.ask || Q.needCreate || !Q.canSave) return false;
      try { const r = await S.remoteGet(S.getSettings(), "data/kintai.json"); if (r.sha !== Q.sha && !Q.dirty && !Q.saving) { Q.sha = r.sha; Q.S = mig(JSON.parse(r.text)); } return true; } catch (e) { return false; }
    },
  };

  /* ---------- 授業側とのつながり ---------- */
  /* 振替休日の表示は、「振替休日」の記録（勤怠）を正とする：「振替休日（10/18 第二大会）」。
     行事予定に手で書いた「10/18第二大会」のようなメモは、記録と一致したら自動で隠す */
  const fhOn = d => (Q.ready ? Q.S.fh.filter(r => r.d1 === d || r.d2 === d) : []);
  const fhLabel = r => (r.kind === "振替休業" ? "振替休業" : r.method === "半日×2" ? "振替半日" : "振替休日") + "（" + [r.work ? md(r.work) : "", r.what || ""].filter(Boolean).join(" ") + "）";
  const nz = x => String(x || "").normalize("NFKC").replace(/\s+/g, "");
  /* 行事の文章の置き場は、学期データ（st.events）だけにしました。
     勤怠の「行事予定」には、部活区分と休日表示だけを持たせます（別の学期の日だけ、昔の文章が残っていれば、それを使います） */
  const inTerm = d => !!(A.st && A.st.term && d >= A.st.term.start && d <= A.st.term.end);
  const evRow = d => (Q.ready ? Q.S.ev.find(x => x.date === d) : null);
  const evTx = d => { if (inTerm(d)) { const t = (A.st.events && A.st.events[d]) || ""; if (t) return t; } const e = evRow(d); return (e && e.text) || ""; };
  function stripFh(d, text) {
    if (!text) return "";
    let t = nz(text), raw = String(text).trim();
    fhOn(d).forEach(r => {   /* 「10/18第二大会」を、記録（勤務日・要件）と照らして、取り除く */
      if (!r.work) return; const p2 = nz(md(r.work) + (r.what || ""));
      if (t.indexOf(p2) === 0) {   /* 取り除いたあとの文字は、元の書き方（②など）のまま残す */
        t = t.slice(p2.length); let n = 0, i = 0; const o = String(text);
        while (i < o.length && n < p2.length) { n += nz(o[i]).length; i++; }
        raw = o.slice(i).trim();
      }
    });
    return t ? raw : "";
  }
  const evJoin = (d, base) => [fhOn(d).map(fhLabel).join("・"), stripFh(d, base || evTx(d))].filter(Boolean).join("　");
  A.evOf = d => evJoin(d, "");
  A.evList = (from, to) => {
    const ds = new Set(); if (A.st && A.st.events) Object.keys(A.st.events).forEach(d => { if (A.st.events[d]) ds.add(d); });
    if (Q.ready) { Q.S.ev.forEach(e => { if (e.text) ds.add(e.date); }); Q.S.fh.forEach(r => { if (r.d1) ds.add(r.d1); if (r.d2) ds.add(r.d2); }); }
    return [...ds].filter(d => d >= from && d <= to && A.evOf(d)).sort();
  };
  J.evJoin = evJoin;
  const termSoon = () => { if (!Q._cm) Q._cm = setTimeout(() => { Q._cm = 0; A.commit && A.commit(); }, 0); };
  /* 勤怠に残っていた行事の文章（いま開いている学期の日付ぶん）を、学期データに移す（1回だけ・自動） */
  A.kintai.fold = () => {
    if (!Q.ready || !A.st || !A.st.term || Q._fold || Q.conflict || !Q.canSave || Q.ask || Q.needCreate) return;
    const todo = Q.S.ev.filter(e => e.text && inTerm(e.date)); if (!todo.length) return;
    Q._fold = 1;
    try {
      A.st.events = A.st.events || {};
      todo.forEach(e => {
        const b = A.st.events[e.date] || "", k = String(e.text).trim(), nb = nz(b), nk = nz(k);
        A.st.events[e.date] = !b ? k : !k ? b : nb.indexOf(nk) >= 0 ? b : nk.indexOf(nb) >= 0 ? k : b + "　／　" + k;
        e.text = "";
      });
      Q.S.ev = Q.S.ev.filter(e => e.text || e.cat || e.hol);
      save(); termSoon();
    } finally { Q._fold = 0; }
  };
  /* 月間予定の取り込み用: 行事予定に、その日の予定を書き足す（同じ言葉があれば詳しい書き方に置きかえる） */
  A.kintai.hasEv = (d, text) => !!(Q.ready && evTx(d).indexOf(text) >= 0);
  A.kintai.addEv = (d, key, text, cat) => {
    if (!Q.ready || Q.conflict || !Q.canSave || Q.ask || Q.needCreate) return false;
    const tx = evTx(d); let nt = tx;
    if (tx.indexOf(text) >= 0) { /* もう入っている */ } else if (key && tx.indexOf(key) >= 0) nt = tx.replace(key, text); else nt = tx ? tx + " " + text : text;
    if (inTerm(d)) { if (nt !== tx) { A.st.events = A.st.events || {}; A.st.events[d] = nt; termSoon(); } }
    else if (nt !== tx) { let e = evRow(d); if (!e) { e = { id: uid(), date: d, text: "", cat: "", hol: "" }; Q.S.ev.push(e); } e.text = nt; }
    if (cat) { let e = evRow(d); if (!e) { e = { id: uid(), date: d, text: "", cat: "", hol: "" }; Q.S.ev.push(e); } if (!e.cat) e.cat = cat; }
    save(); return true;
  };
  /* 行事予定の画面の一覧：勤怠の記録（部活区分・休日）＋学期データの行事 */
  const evRows = () => {
    const out = Q.S.ev.filter(r => fy(r.date) === ui.Y).map(r => Object.assign({}, r, { text: evTx(r.date) })), have = new Set(out.map(r => r.date));
    if (A.st && A.st.events) Object.keys(A.st.events).forEach(d => { if (A.st.events[d] && !have.has(d) && fy(d) === ui.Y) out.push({ id: "t:" + d, date: d, text: A.st.events[d], cat: "", hol: "" }); });
    return out;
  };
  const evDelDate = d => { if (inTerm(d) && A.st.events) delete A.st.events[d]; Q.S.ev = Q.S.ev.filter(x => x.date !== d); };
  function evSet(r, oldId) {
    const old = oldId ? (String(oldId).indexOf("t:") === 0 ? String(oldId).slice(2) : (Q.S.ev.find(x => x.id === oldId) || {}).date) : "";
    if (old && old !== r.date) evDelDate(old);
    const text = String(r.text || "").trim(), t = inTerm(r.date);
    if (t) { A.st.events = A.st.events || {}; if (text) A.st.events[r.date] = text; else delete A.st.events[r.date]; }
    const keep = t ? "" : text; let e = evRow(r.date);
    if (!e && (r.cat || r.hol || keep)) { e = { id: uid(), date: r.date, text: "", cat: "", hol: "" }; Q.S.ev.push(e); }
    if (e) { e.text = keep; e.cat = r.cat || ""; e.hol = r.hol || ""; }
    Q.S.ev = Q.S.ev.filter(x => x.text || x.cat || x.hol);
    if (t || old) termSoon();
  }
  function lessonMap() {
    const m = {}; if (!A.st) return m;
    A.st.classes.forEach(c => J.project(A.st, c).rows.forEach(r => { if (!r.off) m[r.date] = (m[r.date] || 0) + (r.hrs || 1); }));
    return m;
  }
  /* その日の勤怠の予定（有給・振替など）。授業の今日の画面に出す */
  A.kintai.dayNote = d => {
    if (!Q.ready) return "";
    const les = (lessonMap()[d] || 0) > 0;   /* 授業がない日は、「手配は済んでいますか？」とは聞かない（振替休日の表示は、行事の欄に出る） */
    const k = (marks()[d] || []).filter(x => x[0] !== "休日出勤" && (les || !/^振替(休日|半日|休業)$/.test(x[0]))).map(x => x[0]);
    return k.length ? "勤怠：" + k.join("・") + "の日です。授業が入っているときは、手配は済んでいますか？" : "";
  };

  /* ---------- 画面の部品 ---------- */
  const chip = s => '<span class="kst' + (s === "申請済" ? " s2" : "") + '">' + esc(s) + "</span>";
  const SPEC = {
    yk: { n: "有給", h: ["日付", "種類", "時間数", "申請状況", "備考"], f: [["date", "日付", "date"], ["kind", "種類", ["全休", "半休", "時間休"]], ["hours", "時間数（時間休のみ）", "number"], ["status", "申請状況", ["未申請", "申請済"]], ["note", "備考", "text"]], row: r => [esc(fm(r.date)), esc(r.kind), r.kind === "時間休" ? esc(r.hours) + "h" : "", chip(r.status), esc(r.note)], req: "date", dt: "date", list: () => ykY(ui.Y) },
    ot: { n: "超過勤務", h: ["勤務日", "超過(h)", "要件", "申請状況", "備考", "未完済(h)"], f: [["date", "勤務日", "date"], ["hours", "超過時間（h）", "number"], ["what", "要件", "text"], ["status", "申請状況", ["未申請", "申請済"]], ["note", "備考", "text"]], row: (r, x) => [esc(fm(r.date)), esc(r.hours), esc(r.what), chip(r.status), esc(r.note), x[r.id] > 0 ? '<b class="bad">' + R(x[r.id]) + "</b>" : "0"], req: "date", dt: "date", list: () => Q.S.ot.filter(r => fy(r.date) === ui.Y) },
    tu: { n: "振替時間休", h: ["使用日", "使用(h)", "充当元（古い超過分から自動）", "備考"], f: [["date", "使用日", "date"], ["hours", "使用時間（h）", "number"], ["note", "備考", "text"]], row: (r, x) => [esc(fm(r.date)), esc(r.hours), esc((x[r.id] || []).join(" ＋ ")), esc(r.note)], req: "date", dt: "date", list: () => Q.S.tu.filter(r => fy(r.date) === ui.Y) },
    fh: { n: "振替休日", h: ["種類", "勤務日", "要件", "振替方法", "振替日", "振替日2", "仮申請日", "申請状況", "状況", "備考"], f: [["kind", "種類", ["振替休日", "振替休業"]], ["work", "勤務日", "date"], ["what", "要件", "text"], ["method", "振替方法", ["1日", "半日×2"]], ["d1", "振替日（半日は1日目）", "date"], ["d2", "振替日2（半日の2日目）", "date"], ["tmp", "仮申請日", "date"], ["status", "申請状況", ["未申請", "申請済"]], ["note", "備考", "text"]], row: r => { const s = fhSt(r), c = { "取得前": "s5", "取得済": "s3", "振替日未定": "s4", "要確認": "s4" }[s] || ""; return [esc(r.kind), esc(fm(r.work)), esc(r.what), esc(r.method), esc(fm(r.d1)), esc(fm(r.d2)), esc(fm(r.tmp)), chip(r.status), '<span class="kst ' + c + '">' + s + "</span>", esc(r.note)]; }, req: "work", dt: "work", list: () => fhY(ui.Y) },
    ev: { n: "行事予定", h: ["日付", "行事・内容", "部活区分", "休日"], f: [["date", "日付", "date"], ["text", "行事・内容", "text"], ["cat", "部活区分", ["", ...CK]], ["hol", "休日表示（祝日・休校など）", ["", "○"]]], row: r => [esc(fm(r.date)), esc(r.text), esc(r.cat), esc(r.hol)], req: "date", dt: "date", list: () => evRows() }
  };
  function listView(k) {
    const sp = SPEC[k], x = k === "ot" ? otRem() : k === "tu" ? alloc() : {}, rec = ui.ed && ui.ed.k === k ? ((k === "ev" ? evRows() : Q.S[k]).find(r => r.id === ui.ed.id) || {}) : {};
    const fld = sp.f.map(([n, l, t]) => {
      const v = rec[n] != null ? rec[n] : (n === "status" ? "未申請" : n === "method" ? "1日" : "");
      return "<label>" + l + (Array.isArray(t) ? '<select name="' + n + '">' + t.map(o => "<option" + (o === v ? " selected" : "") + ">" + o + "</option>").join("") + "</select>" : '<input name="' + n + '" type="' + t + '"' + (t === "number" ? ' step="0.5" style="width:90px"' : "") + ' value="' + esc(v) + '">') + "</label>";
    }).join("");
    const rows = sp.list().sort((a, b) => a[sp.dt] < b[sp.dt] ? -1 : 1).map(r => "<tr>" + sp.row(r, x).map(c => "<td>" + c + "</td>").join("") + '<td><button class="btn sm" data-kact="e" data-k="' + k + '" data-id="' + r.id + '">編集</button> <button class="btn sm danger" data-kact="d" data-k="' + k + '" data-id="' + r.id + '">削除</button></td></tr>').join("");
    return '<section class="panel p-kin"><header class="panel-h"><h2>' + sp.n + "（" + ui.Y + "年度）</h2></header><div class=\"panel-b\"><form class=\"kform\" data-kform=\"" + k + '">' + fld + '<button class="btn on">' + (rec.id ? "更新" : "追加") + "</button>" + (rec.id ? '<button type="button" class="btn" data-kact="c">取消</button>' : "") + '</form><div class="kwrap"><table class="ktb"><tr>' + sp.h.map(h => "<th>" + h + "</th>").join("") + "<th></th></tr>" + (rows || '<tr><td colspan="12" class="note">まだ記録がありません</td></tr>') + "</table></div></div></section>";
  }
  const yearSel = () => '<select id="k_y" data-kchg="y" style="width:auto;margin:0 0 12px">' + [...new Set([2026, 2027, 2028, 2029, 2030, ui.Y])].sort().map(y => "<option" + (y === ui.Y ? " selected" : "") + ">" + y + "</option>").join("") + "</select> 年度";
  const hdr = t => '<div class="pghd"><div><h2 class="pgt">KINTAI</h2><p class="pgs">' + t + "</p></div></div>";

  function todos(y) {
    const f = fhY(y), cnt = s => f.filter(r => fhSt(r) === s).length;
    return [["有給の未申請", ykY(y).filter(r => r.status !== "申請済").length, "yk"], ["超過勤務の未申請", Q.S.ot.filter(r => fy(r.date) === y && r.status !== "申請済").length, "ot"], ["振替休日の未申請", cnt("未申請"), "fh"], ["振替日が未定", cnt("振替日未定"), "fh"], ["要確認の振替休日", cnt("要確認"), "fh"]];
  }
  /* ヒーターを出す日・出さない日を、カレンダーで決める */
  const hcs = () => { if (!ui.hc) { const d = J.pd(now()); ui.hc = { y: d.getFullYear(), m: d.getMonth() + 1, a: "", b: "", rng: false }; } return ui.hc; };
  function heatCalH(H) {
    const c = hcs(), first = new Date(c.y, c.m - 1, 1), last = new Date(c.y, c.m, 0).getDate(), t = now();
    const lo = c.a && c.b ? (c.a < c.b ? c.a : c.b) : c.a, hi = c.a && c.b ? (c.a < c.b ? c.b : c.a) : c.a;
    let g = "";
    ["日", "月", "火", "水", "木", "金", "土"].forEach(w => { g += '<span class="hcw">' + w + "</span>"; });
    for (let i = 0; i < first.getDay(); i++) g += "<span></span>";
    for (let d = 1; d <= last; d++) {
      const s = c.y + "-" + pad(c.m) + "-" + pad(d), on = heatOn(H, s), ov = H.yes.indexOf(s) >= 0 ? "yes" : H.no.indexOf(s) >= 0 ? "no" : "", sel = lo && s >= lo && s <= hi;
      g += '<button type="button" class="hcd ' + (on ? "on" : "off") + (ov ? " ov-" + ov : "") + (sel ? " sel" : "") + (s === t ? " today" : "") + '" data-kact="hc-day" data-d="' + s + '" title="' + (on ? "確認を出す日" : "確認を出さない日") + (ov === "yes" ? "（自分で「出す」にした日）" : ov === "no" ? "（自分で「出さない」にした日）" : "") + '"><b>' + d + "</b><i>" + (on ? "🔥" : "－") + "</i></button>";
    }
    return '<div class="hcal"><div class="hcn"><button class="btn sm" data-kact="hc-nav" data-v="-1" aria-label="前の月">◀</button><b>' + c.y + "年" + c.m + '月</b><button class="btn sm" data-kact="hc-nav" data-v="1" aria-label="次の月">▶</button>' +
      '<label class="hcr"><input type="checkbox" data-kheat="hcr"' + (c.rng ? " checked" : "") + '> 範囲で選ぶ（はじめの日と、終わりの日を押す）</label></div>' +
      '<p class="note" style="margin:4px 0">🔥＝確認を出す日　－＝出さない日。日を押すと、「出す」と「出さない」が入れかわります（土日は、はじめから「出さない」）。</p>' +
      '<div class="hcg">' + g + "</div>" +
      (c.rng && c.a ? '<div class="hcb"><b>' + md(lo) + (hi && hi !== lo ? "〜" + md(hi) : "") + '</b> を　<button class="btn" data-kact="hc-ap" data-v="no">出さない</button> <button class="btn" data-kact="hc-ap" data-v="yes">出す</button> <button class="btn" data-kact="hc-ap" data-v="auto">はじめの決まりに戻す</button> <button class="btn" data-kact="hc-ap" data-v="x">選びなおす</button></div>' : "") + "</div>";
  }
  const hhmm = () => { const d = new Date(); return pad(d.getHours()) + ":" + pad(d.getMinutes()); };
  function heatCard() {
    const H = Q.S.heat, n = now(), dn = H.done[n];
    let b;
    if (!H.on) b = '<div class="kbig" style="font-size:20px">お休み中</div><div class="note">冬になったら、始めてください（11月20日ごろに、聞きます）</div><button class="btn on" data-kact="heat-on">今日から始める</button>';
    else if (!heatOn(H, n)) b = '<div class="kbig" style="font-size:20px">今日は確認しない日</div><div class="note">土日、または、カレンダーで「出さない」にした日です</div><button class="btn" data-ktab="set">設定</button>';
    else b = '<div class="kbig ' + (dn ? "ok" : "bad") + '" style="font-size:20px">' + (dn ? (dn === "使わず" ? "今日は使っていない" : "✓ " + esc(dn) + " に切った") : "まだ確認されていません") + '</div><div class="note">' + esc(H.at) + "から、画面で確認します（" + md(H.from || n) + "から）</div>" +
      (dn ? '<button class="btn" data-kact="heat-undo" title="まちがえて「切った」にしたとき。もう一度、確認の画面を出します">まちがえた（記録を取り消す）</button> ' : '<button class="btn on" data-kact="heat-done">いま切った（記録する）</button> ') + '<button class="btn" data-ktab="set">設定</button>';
    return '<div class="kcard"><h3>🔥 ヒーターの確認</h3>' + b + "</div>";
  }
  const md = d => { const [, m, dd] = P(d); return m + "/" + dd; };
  function viewHome() {
    const y = ui.Y, b = set(), t = taken(y), rm = remain(y), duty = ykY(y).filter(r => r.kind !== "時間休").reduce((a, r) => a + days(r), 0);
    const hf = ykY(y).filter(r => r.kind === "半休").length, hh = ykY(y).filter(r => r.kind === "時間休").reduce((a, r) => a + (+r.hours || 0), 0);
    const oe = Q.S.ot.filter(r => fy(r.date) === y).reduce((a, r) => a + (+r.hours || 0), 0), ou = Q.S.tu.filter(r => fy(r.date) === y).reduce((a, r) => a + (+r.hours || 0), 0);
    const f = fhY(y), cnt = s => f.filter(r => fhSt(r) === s).length, td = todos(y), n = now();
    const nx = a => a.filter(d => d >= n).sort()[0], nk = nx(Q.S.yk.map(r => r.date)), nf = nx(Q.S.fh.filter(r => r.kind === "振替休日").flatMap(r => [r.d1, r.d2]).filter(Boolean));
    let h = askH() + hdr("有給・超過勤務・振替休日") + yearSel();
    h += '<div class="kgrid">' + heatCard() +
      '<div class="kcard"><h3>残有給</h3><div class="kbig">' + R(rm) + '日</div><div class="note">総枠 ' + R(b.base + carry(y)) + "日（付与" + b.base + "＋繰越" + R(carry(y)) + "）／取得 " + R(t) + "日</div></div>" +
      '<div class="kcard"><h3>取るべき有給（繰越上限' + b.cap + '日超過分）</h3><div class="kbig' + (rm > b.cap ? " bad" : "") + '">' + R(Math.max(0, rm - b.cap)) + "日</div></div>" +
      '<div class="kcard"><h3>5日義務（全休＋半休）</h3><div class="kbig' + (duty >= b.duty ? " ok" : "") + '">' + R(duty) + '日</div><div class="note">' + (duty >= b.duty ? "達成" : "あと" + R(b.duty - duty) + "日") + "（時間休は含めない）</div></div>" +
      '<div class="kcard"><h3>半休・時間休</h3><div>半休 ' + hf + " / " + b.halfMax + "回</div><div>時間休 " + R(hh) + " / " + b.hourMax + "時間</div></div>" +
      '<div class="kcard"><h3>超過勤務（時間振替）</h3><div class="kbig' + (oe - ou > 0 ? " bad" : "") + '">残 ' + R(oe - ou) + 'h</div><div class="note">超過 ' + R(oe) + "h／使用 " + R(ou) + "h</div></div>" +
      '<div class="kcard"><h3>振替休日（' + f.length + "件）</h3><div>取得前 " + cnt("取得前") + "／取得済 " + cnt("取得済") + "／未申請 " + cnt("未申請") + "</div></div>" +
      '<div class="kcard"><h3>やること</h3>' + td.map(([l, c, tb]) => '<div class="ktodo"><span>' + l + '</span><button class="kcnt ' + (c ? "bad" : "ok") + '" data-ktab="' + tb + '">' + c + "件</button></div>").join("") + "</div>" +
      '<div class="kcard"><h3>次の予定</h3><div>有給：' + (nk ? fm(nk) : "なし") + "</div><div>振替休日：" + (nf ? fm(nf) : "なし") + "</div></div></div>";
    return h;
  }
  const PRI = ["c1", "c3", "c4", "c2", "c5", "c6"], MS = [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3];
  const evObj = d => Object.assign({ cat: "", hol: "" }, evRow(d) || {}, { text: evTx(d) });
  function viewCal() {
    let h = askH() + hdr("カレンダー") + yearSel();
    const m = marks(), n = now();
    h += '<div class="kmbar"><button class="btn sm' + (ui.cm ? "" : " on") + '" data-kact="m" data-m="0">年間</button>' + MS.map(x => '<button class="btn sm' + (ui.cm === x ? " on" : "") + '" data-kact="m" data-m="' + x + '">' + x + "月</button>").join("") + "</div>";
    if (!ui.cm) {
      h += '<div class="kwrap"><table class="kcal"><tr>' + MS.map(x => "<th>" + x + "月</th>").join("") + "</tr>";
      for (let d = 1; d <= 31; d++) {
        h += "<tr>";
        MS.forEach(mo => {
          const yy = mo >= 4 ? ui.Y : ui.Y + 1, dt = new Date(yy, mo - 1, d);
          if (dt.getMonth() !== mo - 1) { h += '<td class="na"></td>'; return; }
          const s = yy + "-" + pad(mo) + "-" + pad(d), k = m[s] || [], e = evObj(s), w = dt.getDay(), off = w === 0 || e.hol === "○", c = PRI.find(x => k.some(a => a[2] === x)) || "";
          h += '<td class="' + c + (s === n ? " td" : "") + (!c && w === 6 ? " sa" : "") + (!c && off ? " su" : "") + '" title="' + esc([...k.map(a => a[0]), e.text].filter(Boolean).join(" / ")) + '">' + d + WD[w] + " " + esc(k.map(a => a[1]).join(" ")) + hmark(s) + "</td>";
        });
        h += "</tr>";
      }
      return h + '</table></div><p class="note">赤い日は日曜・休日表示の日。月のボタンを押すと、行事と授業のコマ数を見ながら、振替日を決められます。</p>';
    }
    const mo = ui.cm, yy = mo >= 4 ? ui.Y : ui.Y + 1, len = new Date(yy, mo, 0).getDate(), lm = lessonMap();
    const pd = Q.S.fh.filter(r => !r.d1 || (r.method === "半日×2" && !r.d2)); if (!pd.find(r => r.id === ui.pk)) ui.pk = pd[0] && pd[0].id;
    const ts = A.st ? A.st.term : null;
    h += '<div class="kcard" style="margin-bottom:8px">振替日を決める振替休日：' + (pd.length ? '<select id="k_pk" data-kchg="pk" style="width:auto">' + pd.map(r => '<option value="' + r.id + '"' + (r.id === ui.pk ? " selected" : "") + ">" + esc(fm(r.work)) + " " + esc(r.what || "") + (r.method === "半日×2" ? "（半日）" : "") + "</option>").join("") + '</select> <span class="note">日付の行の「ここを振替日に」を押すと入ります。授業のコマ数も見て選べます。</span>' : '<span class="note">振替日が未定のものはありません</span>') + '</div><div class="kwrap"><table class="ktb"><tr><th>日付</th><th>授業</th><th>勤怠</th><th>区分</th><th>行事・内容</th><th></th></tr>';
    for (let d = 1; d <= len; d++) {
      const s = yy + "-" + pad(mo) + "-" + pad(d), k = m[s] || [], e = evObj(s), w = new Date(yy, mo - 1, d).getDay(), off = w === 0 || w === 6 || e.hol === "○", ci = CK.indexOf(e.cat), c = PRI.find(x => k.some(a => a[2] === x)) || "";
      const inTerm = ts && s >= ts.start && s <= ts.end, ln = lm[s] || 0;
      const lt = inTerm ? (ln ? '<b>' + ln + "コマ</b>" : (off ? "" : '<span class="ok">授業なし</span>')) : '<span class="note">－</span>';
      h += '<tr class="' + (s === n ? "td" : "") + '"><td class="' + (w === 6 ? "sa" : off ? "su" : "") + '">' + mo + "/" + d + "(" + WD[w] + ")" + (e.hol === "○" ? " 休" : "") + "</td><td>" + lt + '</td><td class="' + c + '">' + esc(k.map(a => a[0]).join(" ")) + hmark(s, 1) + '</td><td class="' + (ci >= 0 ? "k" + (ci + 1) : "") + '">' + esc(e.cat || "") + '</td><td class="' + (/閉鎖|休校|休業/.test(e.text || "") ? "hl" : "") + '" style="white-space:normal">' + esc(e.text || "") + "</td><td>" + (!off && ui.pk && !k.length ? '<button class="btn sm" data-kact="assign" data-d="' + s + '">ここを振替日に</button>' : "") + "</td></tr>";
    }
    return h + "</table></div>" + (ts ? '<p class="note">授業のコマ数は、いま開いている学期（' + esc(ts.name) + "）の分だけです。</p>" : "");
  }
  const viewYk = () => askH() + hdr("有給") + yearSel() + listView("yk");
  const viewOt = () => askH() + hdr("超過勤務と振替時間休") + yearSel() + listView("ot") + listView("tu");
  const viewFh = () => askH() + hdr("振替休日") + yearSel() + listView("fh");
  function viewEv() {
    A.kintai.fold();
    return askH() + hdr("行事予定（授業側とも共通）") + yearSel() + '<p class="note" style="margin-top:0">行事の文章は、学期データの行事と<b>同じもの</b>です（ここで直すと、授業の「今日」「計画表」「一覧」も変わります）。部活区分と休日表示は、勤怠だけの情報です。別の学期の日付は、その学期を開くと、ここの文章が学期データに移ります。</p>' + listView("ev");
  }
  function viewSet() {
    const b = set(), y = ui.Y, num = (k, l) => "<label>" + l + '<input type="number" step="0.5" data-kset="' + k + '" value="' + b[k] + '"></label>';
    let h = askH() + hdr("設定");
    h += '<section class="panel p-kin"><header class="panel-h"><h2>有給などの基準</h2></header><div class="panel-b"><div class="ksetg">' + num("base", "年間の付与日数") + num("cap", "繰越の上限（日）") + num("hpd", "1日の時間数") + num("halfMax", "半休の上限（回）") + num("hourMax", "時間休の上限（時間）") + num("duty", "取得義務（日）") + '</div><label>' + y + '年度の繰越日数（空欄のときは、前の年度の残りから自動で計算）</label><input type="number" step="0.5" data-kset="carry" value="' + (b.carry[y] != null && b.carry[y] !== "" ? b.carry[y] : "") + '" style="max-width:160px"><div style="margin-top:8px">' + yearSel() + "</div></div></section>";
    const H = Q.S.heat;
    h += '<section class="panel p-kin"><header class="panel-h"><h2>🔥 ヒーターの確認</h2></header><div class="panel-b">' +
      '<p class="note" style="margin-top:0">冬の間、帰る前にヒーターを切ったか確認します。時刻になると、画面いっぱいに出て、「切った」を押すまで操作できません。「あとで」は、20分後・20分後・そのあとは5分ごとに出ます。押した時刻は、勤怠カレンダーに記録されます。</p>' +
      '<p><b>いまの状態：' + (H.on ? "確認中（" + md(H.from || now()) + "から" + (H.to ? "、" + md(H.to) + "まで" : "") + "）" : "お休み中") + "</b>　" + (H.on ? '<button class="btn" data-kact="heat-off">今日で終わりにする</button>' : '<button class="btn on" data-kact="heat-on">今日から始める</button>') + "</p>" +
      '<div class="ksetg"><label>確認を始める時刻<input type="time" data-kheat="at" value="' + esc(H.at.replace(/^(\d):/, "0$1:")) + '"></label><label class="kck"><input type="checkbox" data-kheat="wk"' + (H.wk ? " checked" : "") + "> 土日も確認する（ふだんは、土日は出しません）</label></div>" + heatCalH(H) +
      '<p>' + (H.on && H.done[now()] ? '<button class="btn" data-kact="heat-undo">まちがえた：今日の記録（' + esc(H.done[now()]) + '）を取り消す</button> ' : "") + '<button class="btn" data-kact="heat-test">確認画面を試しに出す</button> <button class="btn" data-kact="heat-notify">この端末の通知を許可する</button></p>' +
      '<p class="note">11月20日ごろに「始めますか？」、3月10日ごろに「終わりにしますか？」と聞きます。スマホへのメール通知は、tools/heater.gs（手順つき）です。</p></div></section>';
    h += '<section class="panel p-kin"><header class="panel-h"><h2>今の「勤怠管理」アプリから引き継ぐ</h2></header><div class="panel-b"><p class="note" style="margin-top:0">今のアプリの「バックアップ書き出し」で出るファイルを開き、中の文章をすべてコピーして、下に貼ってください。（行事予定だけの文章でも読み込めます。）</p><textarea id="k_imp" rows="4" placeholder="ここに貼り付け"></textarea><div class="btns" style="margin-top:6px"><button class="btn" data-kact="import">貼った内容で読み込む</button></div>' + (ui.msg ? '<p class="note">' + esc(ui.msg) + "</p>" : "") + "</div></section>";
    h += '<section class="panel p-kin"><header class="panel-h"><h2>バックアップ</h2></header><div class="panel-b"><button class="btn" data-kact="export">ファイルに書き出す</button></div></section>';
    return h;
  }
  A.kintai.data = () => (Q.ready ? Q.S : null);
  A.kintai.view = function () {
    if (!Q.ready) return '<p class="note">読み込んでいます…</p>';
    return { home: viewHome, cal: viewCal, yk: viewYk, ot: viewOt, fh: viewFh, ev: viewEv, set: viewSet }[ui.tab]();
  };
  A.kintai.sub = () => "勤怠" + (Q.ready ? " ・ " + ui.Y + "年度" : "");
  A.kintai.statusText = () => Q.st;
  A.kintai.dueCount = () => (Q.ready ? todos(Math.max(2026, fy(now()))).reduce((a, x) => a + x[1], 0) : 0);

  /* 「今日の校務」の枠に一緒に出す: やること＋1週間以内の有給・振替 */
  A.kintai.todayItems = function () {
    if (!Q.ready) return { n: 0, html: "" };
    const y = fy(now()), td = todos(y).filter(x => x[1] > 0), n0 = now(), lim = J.addDays(n0, 7), up = [];
    const mk = marks(); Object.keys(mk).filter(d => d >= n0 && d <= lim).sort().forEach(d => mk[d].filter(x => x[0] !== "休日出勤").forEach(x => up.push([d, x[0]])));
    if (!td.length && !up.length) return { n: 0, html: "" };
    const n = td.length + up.length;
    return { n, html: '<h3 class="tstd ktd">勤怠 <span class="note">' + n + "件</span></h3>" + up.map(([d, t]) => '<div class="ktodo"><span>' + J.md(d) + "（" + wd(d) + "）" + t + '</span><span class="note">' + (d === n0 ? "今日" : "あと" + Math.round((J.pd(d) - J.pd(n0)) / 864e5) + "日") + "</span></div>").join("") + td.map(([l, c]) => '<div class="ktodo"><span>' + l + '</span><b class="bad">' + c + "件</b></div>").join("") + '<p style="margin:8px 0 0"><button class="btn sm" data-kact="go">勤怠を開く</button></p>' };
  };

  /* ---------- 操作 ---------- */
  document.addEventListener("click", e => {
    const t = e.target.closest("[data-kact]"); if (!t) return;
    const a = t.dataset.kact, S0 = Q.S, k = t.dataset.k, id = t.dataset.id;
    switch (a) {
      case "go": A.ui.mode = "kin"; LS.set("jd.mode", "kin"); ui.tab = "home"; A.render(); root.scrollTo(0, 0); return;
      case "create": Q.needCreate = false; Q.dirty = true; save(); A.render(); return;
      case "reload": reloadRemote(); return;
      case "draft-drop": LS.del("jd.draft.kintai"); Q.ask = false; Q.draftP = null; Q.dirty = false; Q.st = "GitHubと同期中"; A.render(); return;
      case "draft-use": Q.S = mig(Q.draftP); Q.draftP = null; Q.ask = false; Q.needCreate = false; Q.dirty = true; save(); A.render(); return;
      case "m": ui.cm = +t.dataset.m || null; A.render(); return;
      case "e": ui.ed = { k, id }; A.render(); return;
      case "c": ui.ed = null; A.render(); return;
      case "d": if (root.confirm("この記録を削除しますか？")) { if (k === "ev") { const d0 = String(id).indexOf("t:") === 0 ? String(id).slice(2) : (S0.ev.find(x => x.id === id) || {}).date; if (d0) evDelDate(d0); termSoon(); } else S0[k] = S0[k].filter(r => r.id !== id); save(); A.render(); } return;
      case "assign": {
        const r = S0.fh.find(x => x.id === ui.pk), d = t.dataset.d;
        if (!r || !root.confirm(fm(d) + " を振替日にしますか？")) return;
        if (!r.d1) r.d1 = d; else r.d2 = d; save(); A.render(); return;
      }
      case "import": {
        let o; try { o = JSON.parse($("k_imp").value); } catch (x) { o = null; }
        const isEv = Array.isArray(o), isObj = o && !isEv && (Array.isArray(o.yk) || Array.isArray(o.fh) || Array.isArray(o.ot));
        if (!isEv && !isObj) { ui.msg = "読み込めませんでした。今のアプリのバックアップの全文を、そのまま貼ってください。"; A.render(); return; }
        if (!root.confirm(isEv ? "行事予定が、貼った内容に置き換わります。よろしいですか？" : "いまの勤怠のデータは、貼った内容に置き換わります。よろしいですか？")) return;
        if (isEv) { S0.ev = mig({ ev: o }).ev; ui.msg = "行事予定を " + S0.ev.length + "件、読み込みました。"; }
        else { Q.S = mig(o); ui.msg = "読み込みました（有給 " + Q.S.yk.length + "件・超過勤務 " + Q.S.ot.length + "件・振替時間休 " + Q.S.tu.length + "件・振替休日 " + Q.S.fh.length + "件・行事 " + Q.S.ev.length + "件）。"; }
        save(); A.render(); return;
      }
      case "heat-on": { const H = S0.heat; H.on = true; H.from = now(); H.to = ""; H.skip = 0; save(); A.render(); return; }
      case "heat-off": if (root.confirm("ヒーターの確認を、今日で終わりにしますか？（来シーズンにまた始められます）")) { const H = S0.heat; H.on = false; H.to = now(); save(); A.render(); } return;
      case "hc-nav": { const c = hcs(); let m = c.m + Number(t.dataset.v), y = c.y; if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; } c.m = m; c.y = y; A.render(); return; }
      case "hc-day": {
        const c = hcs(), H = S0.heat, d = t.dataset.d;
        if (c.rng) { if (!c.a || c.b) { c.a = d; c.b = ""; } else c.b = d; A.render(); return; }
        const on = heatOn(H, d), base = heatBase(H, d);
        H.no = H.no.filter(x => x !== d); H.yes = H.yes.filter(x => x !== d);
        if (on && base) H.no.push(d); else if (!on && !base) H.yes.push(d);   /* 決まりと同じになるときは、印を付けない */
        H.no.sort(); H.yes.sort(); save(); A.render(); return;
      }
      case "hc-ap": {
        const c = hcs(), H = S0.heat, v = t.dataset.v;
        if (v === "x") { c.a = c.b = ""; A.render(); return; }
        const lo = c.b && c.b < c.a ? c.b : c.a, hi = c.b && c.b > c.a ? c.b : (c.b || c.a); if (!lo) return;
        const days = []; for (let d = lo, n = 0; d <= hi && n < 190; d = J.addDays(d, 1), n++) days.push(d);
        const set = new Set(days); H.no = H.no.filter(x => !set.has(x)); H.yes = H.yes.filter(x => !set.has(x));
        days.forEach(d => { const base = heatBase(H, d); if (v === "no" && base) H.no.push(d); else if (v === "yes" && !base) H.yes.push(d); });
        H.no.sort(); H.yes.sort(); c.a = c.b = ""; save(); A.render(); return;
      }
      case "heat-undo": if (A.heater) A.heater.undoToday(); return;
      case "heat-done": { S0.heat.done[now()] = hhmm(); save(); A.render(); return; }
      case "heat-test": if (A.heater) A.heater.test(); return;
      case "heat-notify": if (A.heater) A.heater.notify(); return;
      case "export": {
        const url = URL.createObjectURL(new Blob([J.toJSON(Q.S)], { type: "application/json" })), el = document.createElement("a");
        el.href = url; el.download = "kintai-" + now() + ".json"; document.body.appendChild(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000); return;
      }
    }
  });
  document.addEventListener("change", e => {
    const t = e.target;
    if (t.dataset && t.dataset.kchg) {
      if (t.dataset.kchg === "y") { ui.Y = +t.value; ui.ed = null; A.render(); } else if (t.dataset.kchg === "pk") ui.pk = t.value;
      return;
    }
    if (t.dataset && t.dataset.kheat) {
      const H = Q.S.heat, k = t.dataset.kheat;
      if (k === "hcr") { const c = hcs(); c.rng = t.checked; c.a = c.b = ""; A.render(); return; }
      if (k === "at" && /^\d{1,2}:\d{2}$/.test(t.value)) H.at = t.value; else if (k === "wk") H.wk = t.checked ? 1 : 0;
      save(); A.render(); return;
    }
    if (t.dataset && t.dataset.kset) {
      const k = t.dataset.kset, b = Q.S.set;
      if (k === "carry") { if (t.value === "") delete b.carry[ui.Y]; else b.carry[ui.Y] = +t.value; } else b[k] = +t.value || 0;
      save();
    }
  });
  document.addEventListener("submit", e => {
    const f = e.target.closest && e.target.closest("form[data-kform]"); if (!f) return;
    e.preventDefault();
    const k = f.dataset.kform, sp = SPEC[k], r = {};
    new FormData(f).forEach((v, n) => { r[n] = v; });
    if (!r[sp.req]) { root.alert("日付を入力してください"); return; }
    if (k === "fh" && r.method !== "半日×2") r.d2 = "";
    if (k === "ev") { evSet(r, ui.ed && ui.ed.k === "ev" ? ui.ed.id : ""); ui.ed = null; save(); A.render(); return; }
    if (ui.ed && ui.ed.k === k) { const i = Q.S[k].findIndex(x => x.id === ui.ed.id); if (i >= 0) Q.S[k][i] = Object.assign({}, Q.S[k][i], r); } else Q.S[k].push(Object.assign({ id: uid() }, r));
    ui.ed = null; save(); A.render();
  });
  A.kintai.load = load;
  load();
})(window);
