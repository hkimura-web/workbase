/* データ（data/ の中）を、非公開のリポジトリへ引っ越す（設定・保存 → 「データを非公開リポジトリへ引っ越す…」）
 * 1) コピーして、全部そろっているか確かめる  2) 読み書きの場所を切りかえる  3) 公開側の data フォルダを消す（確かめたものだけ） */
(function (root) {
  "use strict";
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  let dlg = null, busy = false, last = null;
  const hd = s => ({ "Authorization": "Bearer " + s.token, "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" });
  const api = (s, repo) => "https://api.github.com/repos/" + encodeURIComponent(s.owner) + "/" + encodeURIComponent(repo);
  const enc = p => p.split("/").filter(Boolean).map(encodeURIComponent).join("/");
  const cfg = () => { const s = root.JDStore.getSettings(); return s && s.owner && s.repo && s.token ? Object.assign({ branch: "main" }, s) : null; };
  async function jget(url, s) {
    const r = await fetch(url, { headers: hd(s), cache: "no-store" });
    if (r.status === 404) return null;
    if (!r.ok) { let m = ""; try { m = (await r.json()).message || ""; } catch (e) { m = ""; } throw Object.assign(new Error(m || "HTTP " + r.status), { status: r.status }); }
    return r.json();
  }
  async function walk(s, repo, dir, out) {   /* フォルダの中身を、ぜんぶ集める */
    const l = await jget(api(s, repo) + "/contents/" + enc(dir) + "?ref=" + encodeURIComponent(s.branch) + "&t=" + Date.now(), s);
    if (!Array.isArray(l)) return out;
    for (const f of l) { if (f.type === "dir") await walk(s, repo, f.path, out); else if (f.type === "file") out.push({ path: f.path, sha: f.sha }); }
    return out;
  }
  const blob = async (s, repo, sha) => { const j = await jget(api(s, repo) + "/git/blobs/" + sha, s); if (!j) throw new Error("ファイルを読めません"); return String(j.content || "").replace(/\s/g, ""); };
  async function put(s, repo, path, b64, sha, msg) {
    const body = { message: msg, content: b64, branch: s.branch }; if (sha) body.sha = sha;
    const r = await fetch(api(s, repo) + "/contents/" + enc(path), { method: "PUT", headers: Object.assign({ "Content-Type": "application/json" }, hd(s)), body: JSON.stringify(body) });
    if (!r.ok) { let m = ""; try { m = (await r.json()).message || ""; } catch (e) { m = ""; } throw Object.assign(new Error(m || "HTTP " + r.status), { status: r.status }); }
  }
  const show = (html, cls) => { dlg.innerHTML = '<div class="tdh"><b>データを非公開リポジトリへ引っ越す</b><button class="btn sm" data-dm="close">✕ 閉じる</button></div>' + html; };
  const err = e => root.JDStore.explain ? root.JDStore.explain(e) : e.message;

  function home() {
    const s = cfg();
    if (!s) { show("<p>先に、「設定・保存」で、ユーザー名・リポジトリ名・トークンを入れてください。</p>"); return; }
    const cur = s.drepo || "";
    show('<p class="note">いまのデータ（data フォルダ）を、非公開のリポジトリへ移します。<b>先に GitHub で、非公開（Private）のリポジトリを作って</b>ください。トークンも、そのリポジトリに「Contents の読み書き」ができるようにしておきます。</p>' +
      '<label>データを入れるリポジトリの名前（あなたのアカウントの中）</label><input type="text" id="dm_name" value="' + esc(cur || "workbase-data") + '" autocomplete="off" autocapitalize="off">' +
      '<div class="tdbar"><button class="btn on" data-dm="copy">① コピーして、全部そろったか確かめる</button></div>' +
      '<div id="dm_log"></div>' +
      '<div class="tdbar"><button class="btn" data-dm="switch">② データの読み書きを、そのリポジトリに切りかえる</button></div>' +
      '<div class="tdbar"><button class="btn danger" data-dm="clean">③ 公開側（' + esc(s.repo) + '）の data フォルダを消す</button></div>' +
      '<p class="note">③は、②のあとにします。消すのは、②のリポジトリに同じものがそろっているファイルだけです。消しても、GitHubの履歴には残ります（完全に消すには、リポジトリを作り直します）。</p>' + (cur ? '<p class="note">いまの設定：データは「' + esc(cur) + '」に置いています。</p>' : ""));
  }
  const name = () => { const i = dlg.querySelector("#dm_name"); return i ? i.value.trim() : ""; };
  const log = h => { const l = dlg.querySelector("#dm_log"); if (l) l.innerHTML = h; };
  async function copy() {
    const s = cfg(), to = name(); if (!s || busy) return;
    if (!to || to === s.repo) { log('<p style="color:#b33">データを入れるリポジトリの名前を、プログラムのリポジトリ（' + esc(s.repo) + '）とは別の名前で入れてください。</p>'); return; }
    busy = true;
    try {
      log("<p>データの一覧を調べています…</p>");
      const src = await walk(s, s.repo, "data", []);
      if (!src.length) { log("<p>コピーするファイルが見つかりません（" + esc(s.repo) + " の data フォルダが空です）。</p>"); busy = false; return; }
      const probe = await jget(api(s, to) + "?t=" + Date.now(), s);
      if (!probe) { log('<p style="color:#b33">「' + esc(to) + '」が見つかりません。名前が違うか、トークンがそのリポジトリを使えるようになっていません。</p>'); busy = false; return; }
      if (probe.private === false) { log('<p style="color:#b33">「' + esc(to) + '」は<b>公開（Public）</b>です。非公開（Private）にしてから、もう一度やってください。</p>'); busy = false; return; }
      let n = 0, skip = 0; const bad = [];
      for (const f of src) {
        log("<p>コピーしています… " + (n + skip + bad.length + 1) + " / " + src.length + "（" + esc(f.path) + "）</p>");
        try {
          const ex = await jget(api(s, to) + "/contents/" + enc(f.path) + "?ref=" + encodeURIComponent(s.branch) + "&t=" + Date.now(), s);
          if (ex && ex.sha === f.sha) { skip++; continue; }
          await put(s, to, f.path, await blob(s, s.repo, f.sha), ex && ex.sha, "データの引っ越し：" + f.path); n++;
        } catch (e) { bad.push(f.path + "（" + err(e) + "）"); }
      }
      log("<p>確かめています…</p>");
      const dst = await walk(s, to, "data", []), ds = {}; dst.forEach(f => { ds[f.path] = f.sha; });
      const miss = src.filter(f => ds[f.path] !== f.sha).map(f => f.path);
      last = { to, ok: !miss.length && !bad.length, src };
      log(miss.length || bad.length ?
        '<p style="color:#b33"><b>うまくそろいませんでした。</b></p><ul>' + bad.concat(miss.filter(p => !bad.some(b => b.indexOf(p) === 0))).map(x => "<li>" + esc(x) + "</li>").join("") + "</ul><p class=\"note\">もう一度①を押すと、足りないものだけやり直します。</p>" :
        '<p style="color:#1a7a3c"><b>✔ ' + src.length + ' 個のファイルが、すべてそろいました。</b>（新しくコピー ' + n + '、すでに同じ ' + skip + '）<br>次に②を押してください。</p>');
    } catch (e) { log('<p style="color:#b33">できませんでした：' + esc(err(e)) + "</p>"); }
    busy = false;
  }
  async function sw() {
    const s = cfg(), to = name(); if (!s) return;
    if (!last || !last.ok || last.to !== to) { log('<p style="color:#b33">先に①で、コピーと確認を終えてください。</p>'); return; }
    if (!root.confirm("これからは、データを「" + to + "」から読み書きします。切りかえて、画面を読み込み直します。よろしいですか？")) return;
    root.JDStore.saveSettings(Object.assign({}, root.JDStore.getSettings(), { drepo: to })); root.location.reload();
  }
  async function clean() {
    const s = cfg(); if (!s || busy) return;
    const to = s.drepo; if (!to || to === s.repo) { log('<p style="color:#b33">先に②で、データの置き場所を切りかえてください。</p>'); return; }
    busy = true;
    try {
      log("<p>公開側の data フォルダを調べています…</p>");
      const src = await walk(s, s.repo, "data", []), dst = await walk(s, to, "data", []), ds = {}; dst.forEach(f => { ds[f.path] = f.sha; });
      if (!src.length) { log("<p>公開側の data フォルダは、もうありません。</p>"); busy = false; return; }
      const same = f => ds[f.path] === f.sha || f.path === "data/app.json";   /* app.json は、版の番号の印だけ（新しいほうにも作られる） */
      const ok = src.filter(same), ng = src.filter(f => !same(f));
      if (!ok.length) { log('<p style="color:#b33">「' + esc(to) + '」に同じファイルがないので、消しません。</p>'); busy = false; return; }
      if (!root.confirm("公開側（" + s.repo + "）の data フォルダのファイル " + ok.length + " 個を消します。" + (ng.length ? "\n（「" + to + "」にそろっていない " + ng.length + " 個は、消しません）" : "") + "\nよろしいですか？")) { log(""); busy = false; return; }
      let n = 0; const bad = [];
      for (const f of ok) {
        log("<p>消しています… " + (n + bad.length + 1) + " / " + ok.length + "（" + esc(f.path) + "）</p>");
        const r = await fetch(api(s, s.repo) + "/contents/" + enc(f.path), { method: "DELETE", headers: Object.assign({ "Content-Type": "application/json" }, hd(s)), body: JSON.stringify({ message: "データを非公開リポジトリへ移したので削除：" + f.path, sha: f.sha, branch: s.branch }) });
        if (r.ok) n++; else bad.push(f.path);
      }
      log('<p style="color:#1a7a3c"><b>' + n + " 個のファイルを消しました。</b></p>" + (bad.length ? '<p style="color:#b33">消せなかったもの：' + bad.map(esc).join("、") + "</p>" : "") + (ng.length ? "<p>消さずに残したもの：" + ng.map(x => esc(x.path)).join("、") + "</p>" : ""));
    } catch (e) { log('<p style="color:#b33">できませんでした：' + esc(err(e)) + "</p>"); }
    busy = false;
  }
  function open() {
    if (!dlg) {
      dlg = document.createElement("dialog"); dlg.id = "dmdlg"; dlg.className = "tdlg"; document.body.appendChild(dlg);
      dlg.addEventListener("click", e => { const b = e.target.closest("[data-dm]"); if (!b) return; const a = b.dataset.dm; if (a === "close") dlg.close(); else if (a === "copy") copy(); else if (a === "switch") sw(); else if (a === "clean") clean(); });
    }
    last = null; home(); if (!dlg.open) dlg.showModal();
  }
  document.addEventListener("click", e => { if (e.target.closest("[data-dmove-open]")) open(); });
})(window);
