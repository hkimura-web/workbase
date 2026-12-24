/* 授業ダイアリー: 日付と計画のロジック（画面に依存しない部分）
 * ブラウザでは window.JD、Node では module.exports として使える。 */
(function (root) {
  "use strict";
  const DOW = "日月火水木金土";
  const pad = n => String(n).padStart(2, "0");
  const ds = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const pd = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const md = s => { const d = pd(s); return (d.getMonth() + 1) + "/" + (d.getDate()); };
  const dw = s => DOW[pd(s).getDay()];
  const addDays = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return ds(d); };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clone = o => JSON.parse(JSON.stringify(o));
  /* クラス名「S1-1 現代の国語」から科目名（空白より後ろ）を取り出す */
  const subjectOf = c => { const n = (c && c.name) || "", i = n.indexOf(" "); return i < 0 ? n : n.slice(i + 1).trim(); };
  /* 単元に「科目」を持たせる。古いデータ（科目名が単元名の頭に付いている）は、科目を切り出して移行する */
  function migrateUnits(st) {
    const subs = []; st.classes.forEach(c => { const x = subjectOf(c); if (x && subs.indexOf(x) < 0) subs.push(x); });
    Object.keys(st.units).forEach(u => {
      const un = st.units[u];
      if (typeof un.subj === "string") return;
      const hit = subs.find(x => un.name.indexOf(x + " ") === 0 || un.name.indexOf(x + "　") === 0);
      if (hit) { un.subj = hit; un.name = un.name.slice(hit.length).trim() || un.name; return; }
      const used = {}; st.classes.forEach(c => { if ((st.plans[c.id] || []).some(b => b.u === u)) used[subjectOf(c)] = 1; });
      const ks = Object.keys(used);
      un.subj = ks.length === 1 ? ks[0] : "";
    });
  }
  /* 古いデータ（2時間続きを1コマとして記録していた）を、1時限ごとのコマに移す。記録・授業なし・しるしを各時限にコピーする */
  function migrateSlots(st) {
    ["rec", "off", "flags"].forEach(m => {
      const map = st[m]; if (!map) return;
      Object.keys(map).forEach(k => {
        const a = k.split("|"); if (a.length !== 2) return;
        const cls = st.classes.find(c => c.id === a[0]); if (!cls) return;
        const w = pd(a[1]).getDay(), pers = cls.tt.filter(t => t[0] === w).map(t => t[1]).sort((x, y) => x - y);
        if (pers.length < 2) return;
        const v = map[k]; delete map[k];
        pers.forEach((p, i) => {
          const nk = k + "|" + p; if (map[nk] != null) return;
          if (m === "rec" && v && typeof v === "object") {
            const r = Object.assign({}, v);
            if (r.s === "part" && i < pers.length - 1) r.s = "done";   /* 「途中まで」は最後の時限だけ */
            if (i > 0) delete r.n;                                      /* 記録メモは最初の時限だけ */
            map[nk] = r;
          } else map[nk] = v;
        });
      });
    });
  }
  /* 特別日課（短縮授業・模試・行事の日）：st.days = [{id, from, to, name, off:[時限…]|"all", why, bell:{s,len,brk}|null}] */
  /* 平常授業の最終日（st.regEnd＝期末試験の最終日）の翌日から、学期の終わりまでは、全部の時限を「授業なし」にする（特別日課がある日は、そちらが先） */
  const POST = { id: "_post", from: "", name: "特別時間割期間", off: "all", why: "期末試験のあと（平常授業なし）", virtual: true };
  function dayOf(st, d) {
    const e = ((st && st.days) || []).find(x => x && x.from && d >= x.from && d <= (x.to || x.from));
    if (e) return e;
    return st && st.regEnd && st.term && d > st.regEnd && d <= st.term.end ? POST : null;
  }
  function dayOff(st, d, p, cls) { const e = dayOf(st, d); if (!e) return null; if (cls && Array.isArray(e.ex) && e.ex.some(x => x && String(cls.name || "").indexOf(x) === 0)) return null; /* 「通常どおり授業をするクラス」（例：模試を受けないGLE）は授業なしにしない */ return e.off === "all" || (Array.isArray(e.off) && e.off.indexOf(p) >= 0) ? (e.why || e.name || "授業なし") : null; }
  /* その日の授業時間表。日課に「時間を変える」があれば、1限の開始・1コマの長さ・休み時間から作る。なければ普通の時間表 */
  function bellFor(st, d, base) {
    const e = dayOf(st, d); if (!e || !e.bell || !(e.bell.len > 0)) return base;
    const o = {}; for (let i = 1; i <= 7; i++) { const s = e.bell.s + (i - 1) * (e.bell.len + (e.bell.brk || 0)); o[i] = [s, s + e.bell.len]; }
    return o;
  }
  const hrsOf = b => (b && b.h) || 1;

  /* 学期内の各日について、その授業の時間割に当たる日を「コマ」にする（1日1コマ、hrs=その日の時数）。 */
  /* 授業の変更（st.ch）：振り替える(move)／足す(add)／なくす(drop)。
   *  ch = {id, c:クラス, k:"move"|"add"|"drop", f:{d,p}=元の授業, t:{d,p}=新しい授業, why:理由}
   *  元の授業は「授業なし」になり、新しい授業は「クラス|日付|時限|x」という別のコマとして入る（ふだんの時間割のコマとは混ざらない） */
  const chOf = (st, cls) => (Array.isArray(st.ch) ? st.ch.filter(x => x && x.c === cls.id) : []);
  const wdTxt = d => { const x = pd(d); return (x.getMonth() + 1) + "/" + x.getDate() + "（" + DOW[x.getDay()] + "）"; };
  function chText(ch) {
    const f = ch.f ? wdTxt(ch.f.d) + ch.f.p + "限" : "", t = ch.t ? wdTxt(ch.t.d) + ch.t.p + "限" : "";
    return ch.k === "move" ? f + " → " + t : ch.k === "add" ? t + " に授業を足す" : f + " の授業をなくす";
  }
  function buildSlots(st, cls) {
    const out = [], chs = chOf(st, cls);
    const chOff = (d, p) => {
      const c = chs.find(x => (x.k === "move" || x.k === "drop") && x.f && x.f.d === d && +x.f.p === p); if (!c) return null;
      return { c, why: (c.k === "move" ? "振替：" + wdTxt(c.t.d) + c.t.p + "限へ" : "授業なし") + (c.why ? "（" + c.why + "）" : "") };
    };
    for (let d = st.term.start; d <= st.term.end; d = addDays(d, 1)) {
      const w = pd(d).getDay();
      const pers = cls.tt.filter(t => t[0] === w).map(t => t[1]).sort((a, b) => a - b), hrs = pers.length;
      if (!hrs) continue;
      /* 2時間続きなど、1日に複数の時限がある授業は、1時限ごとに別のコマにする（キーは「クラス|日付|時限」）。1時限だけの日は今までどおり「クラス|日付」 */
      const multi = hrs > 1;
      (multi ? pers : [null]).forEach(p => {
        const key = cls.id + "|" + d + (multi ? "|" + p : "");
        const co = chOff(d, multi ? p : pers[0]);
        const s = { key, date: d, hrs: 1, periods: multi ? [p] : pers, off: (st.off && st.off[key]) || (co && co.why) || ((st.on && st.on[key]) ? null : dayOff(st, d, (multi ? p : pers[0]), cls)) || null, ev: (api.evJoin ? api.evJoin(d, st.events && st.events[d]) : ((st.events && st.events[d]) || (api.evExtra ? api.evExtra(d) : ""))) || "" };
        if (co && !(st.off && st.off[key])) { s.chId = co.c.id; s.chk = co.c.k; }
        out.push(s);
      });
    }
    chs.forEach(c => {
      if ((c.k !== "move" && c.k !== "add") || !c.t || !c.t.d || c.t.d < st.term.start || c.t.d > st.term.end) return;
      const key = cls.id + "|" + c.t.d + "|" + c.t.p + "|x";
      out.push({ key, date: c.t.d, hrs: 1, periods: [+c.t.p], extra: true, chId: c.id, chk: c.k, xlabel: c.k === "move" ? "振替" : "追加", why: c.why || "", off: (st.off && st.off[key]) || ((st.on && st.on[key]) ? null : dayOff(st, c.t.d, +c.t.p, cls)) || null, ev: (st.events && st.events[c.t.d]) || (api.evExtra ? api.evExtra(c.t.d) : "") || "" });
    });
    if (chs.length) out.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : ((a.periods[0] || 0) - (b.periods[0] || 0)) || (a.key < b.key ? -1 : 1));
    return out;
  }

  /* 計画ブロックを、休講・授業なし・別内容のコマを飛ばしながら順番にコマへ割り当てる。
   * 「途中まで」のコマでは最後のブロックが次のコマに続く。 */
  function project(st, cls) {
    const blocks = st.plans[cls.id] || [];
    let p = 0, contFrom = -1, rem = 0, cur = null;
    const rows = buildSlots(st, cls).map(s => {
      if (s.off) return Object.assign({}, s, { kind: "off", blocks: [], used: 0, rec: {} });
      const rec = st.rec[s.key] || {}, stt = rec.s || "plan";
      if (stt === "cancel" || stt === "free") return Object.assign({}, s, { kind: stt, blocks: [], used: 0, rec });
      const assigned = [];
      let cont = false, b2 = false;
      if (rem > 0 && cur) { assigned.push(cur); rem--; b2 = true; }          /* 2時間ぶんのブロックの、2時間目以降 */
      else if (p < blocks.length) {
        cont = contFrom === p;
        cur = blocks[p]; assigned.push(cur); rem = hrsOf(cur) - 1; p++;
      }
      if (stt === "part" && assigned.length) { p--; contFrom = p; rem = 0; cur = null; } else contFrom = -1;
      const kind = assigned.length || stt !== "plan" ? stt : "empty";
      return Object.assign({}, s, { kind, blocks: assigned, used: assigned.length, cont, b2, rec });
    });
    return { rows, left: blocks.slice(p), rem };
  }

  function classStats(st, cls, asof) {
    const pj = project(st, cls);
    const fut = pj.rows.filter(r => r.date >= asof && (r.kind === "plan" || r.kind === "empty"));
    const remain = fut.reduce((a, r) => a + r.hrs, 0);
    const blank = r => r.blocks.filter(b => !(b.t || "").trim()).reduce((x, b) => x + hrsOf(b), 0);
    const spare = fut.reduce((a, r) => a + Math.max(0, r.hrs - r.used) + Math.min(r.hrs, blank(r)), 0);
    const needed = pj.left.reduce((a, b) => a + hrsOf(b), 0) + (pj.rem || 0);
    return { pj, remain, needed, spare };
  }

  function unitStats(st, cls, u) {
    const pj = project(st, cls);
    const blocks = st.plans[cls.id] || [];
    const planned = blocks.filter(b => b.u === u).reduce((a, b) => a + hrsOf(b), 0);
    let actual = 0, slotsU = 0, start = null, end = null;
    pj.rows.forEach(r => r.blocks.forEach(b => {
      if (b.u !== u) return;
      slotsU += 1;
      if (r.kind === "done" || r.kind === "part") actual += 1;
      if (!start) start = r.date;
      end = r.date;
    }));
    const leftU = pj.left.filter(b => b.u === u).reduce((a, b) => a + hrsOf(b), 0);
    /* 「別の内容」で、この単元を実施したコマ（他の科目への入れ替えなど）も実績に数える */
    let swapped = 0;
    pj.rows.forEach(r => {
      if (r.kind !== "free" || !r.rec || r.rec.fu !== u) return;
      swapped += r.hrs;
      if (!start || r.date < start) start = r.date;
      if (!end || r.date > end) end = r.date;
    });
    actual += swapped;
    return { planned, actual, slotsU, leftU, start, end, swapped };
  }

  /* 画面で見せる最初の（これからの）計画ブロックの位置 */
  function firstPendingIndex(st, cls, asof) {
    const pj = project(st, cls), blocks = st.plans[cls.id] || [];
    for (const r of pj.rows) if (r.date >= asof && r.blocks.length) return blocks.indexOf(r.blocks[0]);
    return pj.left.length ? blocks.length - pj.left.length : blocks.length;
  }

  /* 保存用: キー順を固定して差分が読みやすいJSONにする */
  function stable(v) {
    if (Array.isArray(v)) return v.map(stable);
    if (v && typeof v === "object") { const o = {}; Object.keys(v).sort().forEach(k => { o[k] = stable(v[k]); }); return o; }
    return v;
  }
  const toJSON = st => JSON.stringify(stable(st), null, 1) + "\n";

  const api = { chText, chOf, dayOf, dayOff, bellFor, subjectOf, migrateUnits, migrateSlots, DOW, pad, ds, pd, md, dw, addDays, esc, clone, hrsOf, buildSlots, project, classStats, unitStats, firstPendingIndex, toJSON };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.JD = api;
})(typeof window !== "undefined" ? window : globalThis);
