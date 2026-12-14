/* THE WORKBASE: 授業の変更（振り替える・足す・動かす・なくす）
 *  ・一覧の「授業の変更」、またはコマの「📅 この授業を動かす・なくす」から開きます。
 *  ・データは学期のデータの中（st.ch）。元の授業は「授業なし」になり、新しい授業は別のコマとして入るので、
 *    計画は日付順に自動でずれます（実施の記録は、そのコマにつきます）。取り消すと、両方がもとに戻ります。 */
(function (root) {
  "use strict";
  const A = root.A, J = root.JD, esc = J.esc, $ = id => document.getElementById(id);
  const okd = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const KINDS = [["move", "別の日時へ振り替える"], ["add", "授業を足す（補講など）"], ["drop", "授業をなくす"]];
  const F = { k: "move", c: "", fd: "", fp: 1, td: "", tp: 1, why: "", msg: "" };
  const save = () => { A.commit && A.commit(); };
  const rid = () => "c" + Math.random().toString(36).slice(2, 8);
  const wd = d => J.DOW[J.pd(d).getDay()];
  const cls = () => A.st.classes.find(c => c.id === F.c);
  const hasTT = (c, d, p) => !!(c && okd(d) && c.tt.some(t => t[0] === J.pd(d).getDay() && +t[1] === +p));
  const periodSel = (id, v) => '<select id="' + id + '" data-chf="' + id + '" style="width:auto">' + [1, 2, 3, 4, 5, 6, 7].map(p => '<option value="' + p + '"' + (+v === p ? " selected" : "") + ">" + p + "限</option>").join("") + "</select>";

  function view() {
    const st = A.st; if (!F.c || !cls()) F.c = (st.classes[0] || {}).id || "";
    const c = cls(), t = st.term, list = (st.ch || []).slice().sort((a, b) => ((a.f || a.t).d < (b.f || b.t).d ? -1 : 1));
    const needF = F.k !== "add", needT = F.k !== "drop";
    let h = '<h2 style="margin:0 0 4px">授業の変更</h2><p class="note" style="margin:0 0 10px">授業を別の日時へ振り替えたり、足したり、なくしたりします。計画は日付順に、自動でずれます。取り消せば、もとに戻ります。</p>' +
      '<div class="wcard" style="margin-bottom:10px"><div class="seg" style="margin-bottom:8px">' + KINDS.map(x => '<button data-ch="kind" data-v="' + x[0] + '" aria-pressed="' + (F.k === x[0]) + '">' + x[1] + "</button>").join("") + "</div>" +
      '<label for="chc">クラス</label><select id="chc" data-chf="c">' + st.classes.map(x => '<option value="' + esc(x.id) + '"' + (x.id === F.c ? " selected" : "") + ">" + esc(x.name) + "</option>").join("") + "</select>" +
      (needF ? '<label style="margin-top:8px">元の授業（なくなる授業）</label><div class="btns" style="align-items:center"><input type="date" id="chfd" data-chf="fd" value="' + esc(F.fd) + '" min="' + t.start + '" max="' + t.end + '" style="width:auto">' + periodSel("chfp", F.fp) + (okd(F.fd) ? '<span class="note">' + wd(F.fd) + "曜日" + (hasTT(c, F.fd, F.fp) ? "（時間割どおり）" : "") + "</span>" : "") + "</div>" : "") +
      (needT ? '<label style="margin-top:8px">' + (F.k === "add" ? "授業を足す日時" : "新しい日時（授業をやる日）") + '</label><div class="btns" style="align-items:center"><input type="date" id="chtd" data-chf="td" value="' + esc(F.td) + '" min="' + t.start + '" max="' + t.end + '" style="width:auto">' + periodSel("chtp", F.tp) + (okd(F.td) ? '<span class="note">' + wd(F.td) + "曜日</span>" : "") + "</div>" : "") +
      '<label for="chw" style="margin-top:8px">理由（なくても大丈夫）</label><input type="text" id="chw" data-chf="why" value="' + esc(F.why) + '" placeholder="例：他の先生が使うため" style="width:100%;box-sizing:border-box">' +
      (F.msg ? '<p class="late" style="margin:8px 0 0">' + esc(F.msg) + "</p>" : "") +
      '<div class="btns" style="margin-top:10px"><button class="btn on" data-ch="add">この内容で入れる</button></div></div>' +
      '<div class="wcard"><b>入っている変更（' + list.length + "件）</b>" +
      (list.length ? list.map(x => { const cc = st.classes.find(y => y.id === x.c); return '<div class="btns" style="align-items:center;margin-top:6px"><span><b>' + esc(cc ? cc.name : x.c) + "</b>　" + esc(J.chText(x)) + (x.why ? "　（" + esc(x.why) + "）" : "") + '</span><button class="btn sm danger" data-ch="del" data-id="' + esc(x.id) + '">取り消す</button></div>'; }).join("") : '<p class="note" style="margin:6px 0 0">まだありません。</p>') + "</div>";
    return h + '<div class="dlg-btns"><button class="btn" data-ch="close">閉じる</button></div>';
  }
  function open() { if ($("celldlg") && $("celldlg").open) $("celldlg").close(); $("wbody").innerHTML = view(); if (!$("wdlg").open) $("wdlg").showModal(); $("wdlg").scrollTop = 0; }
  function redraw() { const d = $("wdlg"), y = d ? d.scrollTop : 0; $("wbody").innerHTML = view(); if (d) d.scrollTop = y; }
  const inDlg = () => $("wdlg") && $("wdlg").open && $("wbody").querySelector("[data-ch=close]");

  function add() {
    const st = A.st, c = cls(), k = F.k, needF = k !== "add", needT = k !== "drop";
    const bad = m => { F.msg = m; redraw(); };
    if (!c) return bad("クラスを選んでください。");
    if (needF) {
      if (!okd(F.fd)) return bad("元の授業の日付を入れてください。");
      if (!hasTT(c, F.fd, F.fp)) return bad(c.name + "には、" + J.chText({ k: "drop", f: { d: F.fd, p: F.fp } }).replace(" の授業をなくす", "") + "に、時間割の授業がありません。日付と時限を確かめてください。");
      if ((st.ch || []).some(x => x.c === c.id && x.f && x.f.d === F.fd && +x.f.p === +F.fp)) return bad("その授業には、もう変更が入っています。下の一覧から取り消してください。");
    }
    if (needT) {
      if (!okd(F.td)) return bad("新しい授業の日付を入れてください。");
      if (F.td < st.term.start || F.td > st.term.end) return bad("新しい日付が、この学期（" + st.term.name + "）の外です。");
      if (hasTT(c, F.td, F.tp) && !(needF && F.fd === F.td && +F.fp === +F.tp)) return bad("その日時には、" + c.name + "の授業がもうあります。");
      if ((st.ch || []).some(x => x.c === c.id && x.t && x.t.d === F.td && +x.t.p === +F.tp)) return bad("その日時には、もう授業の変更が入っています。");
    }
    if (!Array.isArray(st.ch)) st.ch = [];
    st.ch.push({ id: rid(), c: c.id, k, f: needF ? { d: F.fd, p: +F.fp } : undefined, t: needT ? { d: F.td, p: +F.tp } : undefined, why: F.why.trim() });
    F.msg = ""; F.fd = ""; F.td = ""; F.why = "";
    save(); redraw(); A.render && A.render();
    if (A.toast) A.toast("授業の変更を入れました");
  }
  function del(id) {
    const st = A.st; if (!Array.isArray(st.ch)) return;
    const c = st.ch.find(x => x.id === id); if (!c) return;
    st.ch = st.ch.filter(x => x.id !== id);
    if (c.t) { const key = c.c + "|" + c.t.d + "|" + c.t.p + "|x"; delete (st.rec || {})[key]; delete (st.off || {})[key]; }   /* 新しい授業の記録は、いっしょに消える */
    save(); if (inDlg()) redraw(); else if ($("celldlg") && $("celldlg").open) $("celldlg").close(); A.render && A.render();
    if (A.toast) A.toast("変更を取り消しました");
  }
  document.addEventListener("click", e => {
    const t = e.target.closest && e.target.closest("[data-ch]"); if (!t || !A.st) return;
    const a = t.dataset.ch;
    if (a === "open") { F.msg = ""; open(); return; }
    if (a === "from") {
      const key = t.dataset.key, c = A.st.classes.find(x => x.id === key.split("|")[0]), row = c && J.project(A.st, c).rows.find(x => x.key === key);
      if (!row) return; F.c = c.id; F.k = "move"; F.fd = row.date; F.fp = (row.periods || [1])[0] || 1; F.td = ""; F.msg = ""; open(); return;
    }
    if (a === "close") { $("wdlg").close(); return; }
    if (a === "kind") { F.k = t.dataset.v; F.msg = ""; redraw(); return; }
    if (a === "add") { add(); return; }
    if (a === "del") { if (root.confirm("この変更を取り消して、授業をもとに戻しますか？")) del(t.dataset.id); return; }
  });
  document.addEventListener("change", e => {
    const t = e.target; if (!t || !t.dataset || !t.dataset.chf || !A.st) return;
    const k = t.dataset.chf, v = t.value;
    if (k === "c") { F.c = v; F.msg = ""; redraw(); return; }
    if (k === "why") { F.why = v; return; }   /* 理由の欄は、描きなおさない（押そうとしたボタンが消えるのを防ぐ） */
    if (k === "fd" || k === "td") F[k] = v; else if (k === "chfp") F.fp = +v; else if (k === "chtp") F.tp = +v;
    redraw();
  });
  document.addEventListener("input", e => { const t = e.target; if (t && t.dataset && t.dataset.chf === "why") F.why = t.value; });
  A.chg = { open };
})(window);
