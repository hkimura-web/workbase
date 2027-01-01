/* 資料リンクの並べ替え（単元別の「教材とリンク」も同じ仕組み）：⠿ をつかんで上下に動かす（パソコンもスマホも）。
   動かしたあと、各メモのファイルが "wlsort" の合図を受けて、データの順番を入れ替えます。 */
(function () {
  "use strict";
  let g = null;
  const rowJ = r => { const i = r.querySelector("[data-j]"); return i ? +i.dataset.j : null; };
  document.addEventListener("pointerdown", e => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const h = e.target.closest && e.target.closest(".wlgrip"); if (!h) return;
    const w = h.closest(".wlrow, .matlk"); if (!w) return;
    g = { w, x: e.clientX, y: e.clientY, on: false, pid: e.pointerId }; e.preventDefault();
  });
  document.addEventListener("pointermove", e => {
    if (!g || e.pointerId !== g.pid) return;
    if (!g.on) {
      if (Math.hypot(e.clientX - g.x, e.clientY - g.y) < 5) return;
      g.on = true; g.w.classList.add("wldrag");
      const r = g.w.getBoundingClientRect(); g.dx = e.clientX - r.left; g.dy = e.clientY - r.top;
      g.g = g.w.cloneNode(true); g.g.classList.add("wlghost"); g.g.style.width = r.width + "px"; document.body.appendChild(g.g);
      try { g.w.setPointerCapture(e.pointerId); } catch (x) { /* なくても動く */ }
    }
    e.preventDefault();
    g.g.style.left = e.clientX - g.dx + "px"; g.g.style.top = e.clientY - g.dy + "px";
    const el = document.elementFromPoint(e.clientX, e.clientY), t = el && el.closest && el.closest(".wlrow, .matlk");
    if (t && t !== g.w && t.parentNode === g.w.parentNode) { const r = t.getBoundingClientRect(); t.parentNode.insertBefore(g.w, e.clientY > r.top + r.height / 2 ? t.nextSibling : t); }
    if (e.clientY < 50) window.scrollBy(0, -10); else if (e.clientY > window.innerHeight - 50) window.scrollBy(0, 10);
  }, { passive: false });
  function done(e) {
    if (!g || (e && e.pointerId !== g.pid)) return;
    const x = g; g = null; if (!x.on) return;
    x.g.remove(); x.w.classList.remove("wldrag");
    const order = [...x.w.parentNode.children].filter(c => c.classList && (c.classList.contains("wlrow") || c.classList.contains("matlk"))).map(rowJ);
    const first = x.w.querySelector("[data-j]");
    if (first && order.every(v => v !== null)) document.dispatchEvent(new CustomEvent("wlsort", { detail: { el: first, order } }));
  }
  document.addEventListener("pointerup", done);
  document.addEventListener("pointercancel", done);
  /* 並べ替え用：番号の並び(order)で、[最初のリンク, ...残り] を入れ替えた新しい並びを返す */
  window.wlReorder = function (all, order) {
    if (order.length !== all.length) return null;
    const n = order.map(j => all[j + 1]); return n.every(Boolean) ? n : null;
  };
})();
