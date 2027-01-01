/* THE WORKBASE: 「校務」モード（1年間の仕事・リンク集・手順・メモ・カレンダー）
 *  - 校務のデータ: data/work.json（トークンがあれば GitHub に自動保存。なければこの端末の下書き）
 *  - リンク集の元データ: work/links.json（tools/xlsx_to_work.py でスプレッドシートから作る。アプリでは読むだけ）
 *  - 自分で足したリンク・★は work.json に入る */
(function (root) {
  "use strict";
  const J = root.JD, S = root.JDStore, A = root.A, LS = S.LS, esc = J.esc;
  const { SEED, IMG, RL, tgl, OLDN, DOCS, ONCE } = root.WSEED;
  const $ = id => document.getElementById(id);
  const ORDER = [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3];
  const now = new Date(), FY = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
  const MAIL = "h.k1(サブ)のGmail";
  const EM = "\nClaudeアカウント: " + MAIL;
  const DAYS = { "前年度の出金伝票": 11, "中間試験問題作成": 28, "面談調査用紙": 20, "六浦祭: 実行委員を決める": 12, "六浦祭: 何をやりたいかをLHRで話し合う": 30, "スポーツ安全保険": 31, "六浦祭: 文化部・試合のある生徒を確認する": 30, "六浦祭: 飲食・物販の方向性を実行委員と決める": 10, "六浦祭: 出展団体募集フォームを出す": 15, "六浦祭: 飲食・物販の仕入れを決める": 20, "六浦祭: 服装デザイン申請": 15, "六浦祭: 決済端末使用者登録届": 23, "六浦祭: 会計の連絡を確認し、決算報告書を用意": 1, "六浦祭: 収支決算報告書を提出": 6, "年末調整の書類を準備する": 23, "3学期の授業計画を作る": 10, "1学期の授業計画を作る": 15, "2学期の授業計画を作る": 15 };
  const PAT = { "懇談会(S1)": "d11", "懇談会(S3)": "d12", "夏期面談の実施": "d13", "通知表プレビュー": "d7", "指導要録ほぼ完成": "d8", "指導要録の最終確認": "d8" };
  const PV = ["備考欄の「出停」「忌引」の数字が表と一致", "成績に抜けがない", "委員・係・検定の入力", "欠課時数の合算(遅刻3回=欠課1)"];
  /* 完了前チェックの印の鍵：項目の文章から作る */
  const ckh = x => { x = String(x == null ? "" : x); let h = 5381; for (let i = 0; i < x.length; i++) h = ((h << 5) + h + x.charCodeAt(i)) >>> 0; return h.toString(36); };
  const W = { S: null, links: null, sha: null, dirty: false, saving: false, timer: null, token: false, conflict: false, ask: false, needCreate: false, draftP: null, canSave: true, st: "読み込み中…", ready: false, ed: null };
  const ui = { tab: "home", q: "", grp: "", fav: false, tipSort: false, dq: "", docOpen: {} };
  A.work = {}; A.ui.work = ui;
  /* 授業時間表（分は「0時からの分」）。設定で変えられます */
  const BDEF = { p: { 1: [532, 582], 2: [590, 640], 3: [648, 698], 4: [706, 756], 5: [794, 844], 6: [852, 902], 7: [910, 960] }, yo: 500, gj: 1080, gh: 1125 };
  const hmm = m => Math.floor(m / 60) + ":" + String(m % 60).padStart(2, "0");
  const okm = v => typeof v === "number" && v >= 0 && v < 1440;
  function bellMig(b) {
    b = b && typeof b === "object" ? b : {}; const o = { p: {}, yo: okm(b.yo) ? b.yo : BDEF.yo, gj: okm(b.gj) ? b.gj : BDEF.gj, gh: okm(b.gh) ? b.gh : BDEF.gh };
    for (let i = 1; i <= 7; i++) { const x = b.p && b.p[i]; o.p[i] = Array.isArray(x) && okm(x[0]) && okm(x[1]) && x[1] > x[0] ? [x[0], x[1]] : BDEF.p[i].slice(); }
    return o;
  }
  A.work.bell = () => (W && W.S && W.S.bell) || BDEF;
  const dur = m => m >= 60 ? Math.floor(m / 60) + "時間" + (m % 60 ? m % 60 + "分" : "") : m + "分";
  /* 朝の確認の横: 予鈴までの時間／下校までの時間 */
  A.work.bellText = function () {
    const d = new Date(), now = d.getHours() * 60 + d.getMinutes(), b = A.work.bell(), dow = d.getDay();
    if (dow === 0 || dow === 6) return "";
    const gk = W.S && W.S.g === "J" ? b.gj : b.gh;
    if (now < b.yo) return "予鈴 " + hmm(b.yo) + " まで あと" + dur(b.yo - now);
    if (now < gk) return "下校 " + hmm(gk) + " まで あと" + dur(gk - now);
    return "";
  };
  const nl = s => A.rt.inl(esc(s)).replace(/\n/g, "<br>");
  const nfkc = s => String(s == null ? "" : s).normalize("NFKC").toLowerCase();
  const pad = n => String(n).padStart(2, "0");

  /* ---------- データ ---------- */
  const U = k => "https://docs.google.com/" + (k[0] === "s" ? "spreadsheets" : "document") + "/d/" + k.slice(1) + "/edit";
  const LK = { att: 's1coeU3UCaEPLb0k_0bHZIFzzz92B-26jThI2VIURSftA', yo: 'd1nTvqPpJnBGcaREvU8Hw5vh0gi6FHmshaCaP0wv9og9Q', sei: 's1KQE9tKWQsx0PwGnRogI59oAvlAlRAJSJuo8wQh0GIF8', sin: 'd1vWaba5FgTkuGDipEFjhQsgW7g947dzzsMJMNqu-am1Q', san: 's1Z85uVnzohQjYUHYhj1_84ia8kIeV5xb0zcrI7k2x4i8', pro: 'd1WnaKwGZBtXo6bmo58zCQCe4MSZpWb49b1PLKnDJBVGg', dat: 's1nunck2Sur7n2negbkOGUqZXK9B2xQYhLNumqkaakokU', cls: 's1LlrvW2Q69NHbk2mr7MJWbL-try9C9gAuyY9_VXKFDBA', tai: 's19nJUdkpWGQsLZuVlrYDP-6d0ddm6RNIkD0MusiWkjog', sui: 'd1Yz4mAAgKGstWST1GV1BIgFJjfnSqv63Ql5QLCN0genE' };
  const mkT = (a, i) => ({ id: "t" + i, m: a[0], r: a[1], tg: a[2], t: a[3], n: a[4] || "", u: a[5] && LK[a[5]] ? U(LK[a[5]]) : "", p: a[6] || "", c: a[7] === "__PV" ? PV.slice() : [], rep: !!a[8], k: "", dd: 0, lk: [] });
  function san(s) {
    return String(s == null ? "" : s)
      .replace(/Claudeで作成\(hayato\.kimura\.1@gmail\.com のアカウント\)/g, "Claudeアカウント: " + MAIL)
      .replace(/hayato\.kimura\.1@gmail\.com/g, MAIL)
      .replace(/カウンセラー直通[ 　]*[0-9０-９\-－ー]+\n?/g, "");
  }
  function mig(s) {
    s.tasks = s.tasks || []; s.docs = s.docs || [];
    s.once = Array.isArray(s.once) ? s.once : [];
    (ONCE || []).forEach(o => { if (s.y === o[0] && !s.once.includes(o[1]) && !s.tasks.find(t => t.id === "t" + o[1])) { const t = mkT([o[2], o[4], "", o[5], o[6]], o[1]); t.dd = o[3]; s.tasks.push(t); } if (s.y === o[0] && !s.once.includes(o[1])) s.once.push(o[1]); }); /* その年だけの仕事を、1回だけ入れる（消しても戻らない） */
    if (!s.fx6) { const o2 = s.tasks.find(t => t.id === "to2"); if (o2) { o2.t = "授業見学：佐々木先生 J2-3（1時間目）"; o2.n = "11/12（木）1時間目。J2-3（中学2年3組）の佐々木先生の授業を見学する。毎年あるかは未定"; } s.fx6 = 1; } /* 11/12の授業見学の内容を直す（1回だけ） */
    if (s.sn == null) s.sn = 81; /* 以前の版の仕事は81件 */
    if (s.sn < SEED.length) { SEED.forEach((a, i) => { if (i >= s.sn && !s.tasks.find(t => t.id === "t" + i)) s.tasks.push(mkT(a, i)); }); s.sn = SEED.length; } /* あとから足した仕事を、いまのデータにも1回だけ入れる（消した仕事は戻らない） */
    if ((s.v || 0) < 2) {
      DOCS.forEach(d => { if (!s.docs.find(x => x.id === d.id)) s.docs.push(JSON.parse(JSON.stringify(d))); });
      SEED.forEach((a, i) => { if (i >= OLDN && !s.tasks.find(t => t.id === "t" + i)) s.tasks.push(mkT(a, i)); });
      ["d2", "d6"].forEach(id => { const d = s.docs.find(x => x.id === id); if (d && !d.b.includes("h.k1")) d.b += EM; });
      s.v = 2;
    }
    if (s.v < 3) {
      DOCS.forEach(d => { if (!s.docs.find(x => x.id === d.id)) s.docs.push(JSON.parse(JSON.stringify(d))); });
      const d3 = s.docs.find(x => x.id === "d3"); if (d3) d3.b = d3.b.split("\n").filter(l => !l.startsWith("マイコプラズマ")).join("\n");
      s.docs.forEach(d => { if (["d3", "d4", "d5", "d15", "d16", "d17"].includes(d.id)) d.tip = true; });
      s.v = 3;
    }
    if (s.v < 4) {   /* 陸上部マニュアルから入れた手順・メモ（1回だけ。消しても戻らない） */
      DOCS.forEach(d => { if (d.nw && !s.docs.find(x => x.id === d.id)) s.docs.push(JSON.parse(JSON.stringify(d))); });
      s.v = 4;
    }
    if (s.v < 5) {   /* 申込サイト（NANS）の手順を、手順・メモから外す（1回だけ） */
      ["rk1", "rk2"].forEach(id => { const d = s.docs.find(x => x.id === id), n = DOCS.find(x => x.id === id); if (d && n && /NANS/.test(String(d.b))) { d.t = n.t; d.b = n.b; } });
      [["新人大会 横浜地区予選", "2026年度：7/20〜8/14。要項は、県陸協のHPに出る。返信用封筒は、入れなくてよい。", "2026年度：7/20〜8/14。要項は、県陸協のHPに出る。"],
       ["私学大会 登録", "要項は、私学のページ（https://kanagawa-shigaku-athletics.jimdofree.com/）。6月20日ごろに発表。Web申込のあと、一覧表を郵送（2026年度：締切 7/24）。", "要項は、私学のページ（https://kanagawa-shigaku-athletics.jimdofree.com/）。6月20日ごろに発表。申込のあと、一覧表を郵送（2026年度：締切 7/24）。"]]
        .forEach(f => { const t = s.tasks.find(x => String(x.t).indexOf(f[0]) === 0 && x.n === f[1]); if (t) t.n = f[2]; });
      s.v = 5;
    }
    s.docs = s.docs.filter(d => !(d.t === "新しいTips" && !String(d.b || "").trim() && !d.u && !(d.ls || []).length)); /* 追加ボタンで作ってしまった空のTipsは消す */
    s.docs.forEach(d => { if (d.tag === undefined) d.tag = TAGDEF[d.id] || ""; });
    s.docs.forEach(d => { d.img = (DOCS.find(x => x.id === d.id) || {}).img || d.img || []; d.b = san(d.b); d.t = san(d.t); d.u = d.u || ""; d.ut = typeof d.ut === "string" ? d.ut : ""; d.ls = (Array.isArray(d.ls) ? d.ls : []).filter(x => x && typeof x === "object").slice(0, 19).map(x => ({ t: String(x.t || ""), u: String(x.u || "") })); });
    if (!s.fx1) { const FX = {"六浦祭: 実行委員を決める": [4, 12], "六浦祭: 何をやりたいかをLHRで話し合う": [6, 30], "六浦祭: 文化部・試合のある生徒を確認する": [6, 30], "六浦祭: 飲食・物販の方向性を実行委員と決める": [7, 10], "六浦祭: 飲食・物販の仕入れを決める": [9, 20], "六浦祭: 服装デザイン申請": [10, 15], "六浦祭: 会計の連絡を確認し、決算報告書を用意": [10, 1]}; s.tasks.forEach(t => { if (FX[t.t]) { t.m = FX[t.t][0]; t.dd = FX[t.t][1]; } }); s.fx1 = 1; } /* 六浦祭の日付を先生の指定に合わせる（1回だけ） */
    if (!s.fx2) { const md = s.docs.find(d => String(d.t).indexOf("六浦祭") >= 0); if (md) { s.tasks.forEach(t => { if (!t.p && String(t.t).startsWith("六浦祭:")) t.p = md.id; }); s.fx2 = 1; } } /* 六浦祭の仕事を、六浦祭の手順・メモにつなぐ（メモがあるときに1回だけ） */
    if (!s.fx4) { const md = s.docs.find(d => String(d.t).indexOf("年末調整") >= 0); if (md) { s.tasks.forEach(t => { if (!t.p && String(t.t).startsWith("年末調整")) t.p = md.id; }); s.fx4 = 1; } } /* 年末調整の仕事を、年末調整の手順・メモにつなぐ（メモがあるときに1回だけ） */
    s.tasks.forEach(t => {
      if (t.dd == null) t.dd = 0;
      for (const k in DAYS) if (!t.dd && t.t.startsWith(k)) t.dd = DAYS[k];
      for (const k in PAT) if (!t.p && t.t.startsWith(k)) t.p = PAT[k];
      if (t.t.startsWith("11月個人面談 予定表") && !String(t.n).includes("h.k1") && !String(t.n).includes("hayato")) t.n += (t.n ? "\n" : "") + "Claudeアカウント: " + MAIL + " で作成";
      t.n = san(t.n); t.k = san(t.k); t.t = san(t.t); t.lk = Array.isArray(t.lk) ? t.lk : [];
    });
    const mo = s.morning = s.morning || {};
    if (!Array.isArray(mo.items)) mo.items = [{ id: "m1", t: "KGM通信", u: "" }, { id: "m2", t: "BLEND", u: "" }, { id: "m3", t: "学年のドキュメント", u: "" }, { id: "m4", t: "学年のスプレッドシート", u: "" }];
    mo.done = mo.done || {}; mo.weekend = !!mo.weekend;
    { const old = J.addDays(J.ds(new Date()), -3); Object.keys(mo.done).forEach(k => { if (k.slice(0, 10) < old) delete mo.done[k]; }); }
    if (!Array.isArray(s.tags) || !s.tags.length) s.tags = TAGS.map(t => ({ id: t[0], n: t[1], c: -1 }));
    s.tags = s.tags.filter(t => t && t.id).map(t => ({ id: String(t.id), n: String(t.n || "タグ"), c: A.rt.isHex(t.c) ? A.rt.nc(t.c) : (t.c >= 0 ? Math.min(8, +t.c) : -1) }));
    s.hide = Array.isArray(s.hide) ? s.hide.filter(x => typeof x === "string") : []; s.moved = s.moved && typeof s.moved === "object" ? s.moved : {}; s.d = s.d || {}; s.cd = s.cd || {}; s.tipOrder = Array.isArray(s.tipOrder) ? s.tipOrder : []; s.fav = Array.isArray(s.fav) ? s.fav : []; s.mine = Array.isArray(s.mine) ? s.mine : [];
    s.bell = bellMig(s.bell);
    s.roles = s.roles || ["担", "教", "部", "全"]; if (!s.fx3) { if (!s.roles.includes("全")) s.roles.push("全"); s.fx3 = 1; } if (!s.fx5) { if (!s.roles.includes("授")) s.roles.push("授"); s.tasks.forEach(t => { if (/^[123]学期の授業計画を作る/.test(t.t)) t.r = "授"; }); s.fx5 = 1; } /* 「授業」の区分を足し、授業計画の仕事をそこへ（1回だけ） */ /* 「教員共通」の区分を足す（1回だけ） */ s.g = s.g || "3";
    if (!s.y || s.y < FY) s.y = FY; /* 年度が変わると自動で新しい年度になる（完了チェックは年度ごとに別なので、未完了に戻る） */
    if (!s.hr6) { s.hr6 = 1; s.tasks.forEach(t => { if (t.t.indexOf("通知表準備") === 0) { if (t.m === 7) t.dd = 1; else if (t.m === 12) { t.m = 11; t.dd = 28; } else if (t.m === 3) { t.m = 2; t.dd = 26; } } if (t.t.indexOf("指導要録作成開始") === 0) t.dd = 5; }); } /* 通知表準備は、終業式・修了式の20日前から。指導要録作成開始は12/5（1回だけ） */
    if (!s.xm1) { s.xm1 = 1; /* 2学期の通知表：クリスマス礼拝の奉仕（聖歌隊・吹奏楽など）の生徒を、通知表と指導要録に書く。目立つ注意＋完了前チェック（1回だけ入れる） */
      const XN = "★クリスマス礼拝の奉仕（聖歌隊・吹奏楽など）をした生徒を、通知表に書く。指導要録にも書く！", XC1 = "クリスマス礼拝の奉仕（聖歌隊・吹奏楽など）の生徒を通知表に記載した", XC2 = "同じ生徒を指導要録にも記載した";
      s.tasks.forEach(t => {
        const T = String(t.t), two = t.m === 11 || t.m === 12;
        if (two && T.indexOf("通知表準備") === 0) { if (String(t.n || "").indexOf("クリスマス") < 0) t.n = XN + (t.n ? "\n" + t.n : ""); t.c = Array.isArray(t.c) ? t.c : []; if (!t.c.includes(XC1)) t.c.push(XC1); if (!t.c.includes(XC2)) t.c.push(XC2); }
        else if (t.m === 12 && T.indexOf("指導要録作成開始") === 0) { if (String(t.n || "").indexOf("クリスマス") < 0) t.n = XN + (t.n ? "\n" + t.n : ""); }
        else if (t.m === 12 && T.indexOf("通知表プレビューチェック") === 0) { t.c = Array.isArray(t.c) ? t.c : []; if (!t.c.includes(XC1)) t.c.push(XC1); }
      });
    }
    if (!s.ck2) { s.ck2 = 1;   /* 完了前チェックの印を、「何番目か」ではなく「文章」に結びつけ直す（項目を足したり並べ替えても、別の項目に印が移らないように）。
        通知表準備は、項目を足した時期に印がずれた可能性があるので、念のため印を外す（確認し直し）。 */
      s.cd = s.cd || {};
      s.tasks.forEach(t => (Array.isArray(t.c) ? t.c : []).forEach((c, i) => { const o = s.y + ":" + t.id + ":c" + i; if (s.cd[o]) { if (String(t.t).indexOf("通知表準備") !== 0) s.cd[s.y + ":" + t.id + ":k" + ckh(c)] = true; delete s.cd[o]; } }));
    }
    if (!s.ny1) { s.ny1 = 1;   /* 来年度の準備（3月に入ったら少しずつ）：手順・メモと、仕事2件を、1回だけ入れる */
      const B = "【3月に入ったら（今年度のうちに）】\n❶ 来年度の授業担当表をつくる（国語科の担当表。Excel）\n❷ 授業時間数・計画（Googleスプレッドシート）の来年度版を用意する\n❸ 来年度の行事予定表（年間）を手に入れる。手に入ったら、勤怠の「行事予定」に入れる（または月間予定の取り込み）\n❹ 3学期の通知表・指導要録・成績処理を、年度末までに終わらせる（それぞれの仕事を見る）\n❺ 次年度の責任者へのシラバス引継ぎ資料、教室の引き継ぎ（掃除）\n\n【4月に入ったら（新年度のはじめ）】\n❶ 授業の画面の「新しい学期を作る」で、1学期を作る。\n　・IDは「2027-1」のように、半角で。名前は「2027年度 1学期」。\n　・はじまりとおわりの日を入れる（1学期は4月はじめ〜終業式）。\n　・クラスと時間割は、いまの学期から引き継がれる。担当クラスや時間割が変わるときは、作ったあとに直す。\n❷ 行事は、勤怠の「行事予定」タブか、月間予定の取り込みで入れる。ここに入れた行事が、授業の「今日」「計画表」にも出る（学期データの行事と同じもの）。休校・授業なしの日を確認する。\n❸ 校務のページは、4月に自動で新しい年度に切り替わる。完了チェックは、すべて未完了に戻る。\n❹ 勤怠は、年度を新しい年にする。繰越日数は自動で計算される（設定で直せる）。\n❺ 陸上部：新年度の大会とJAAF登録を、陸上部のページで新しい年度として足す。\n❻ 単元目標・定期試験の作成方針を、新しい学年・教科書に合わせて見直す。\n\n※前の年度・学期のデータは、そのまま残る。消さなくてよい。\n※通知表準備の開始日（7/1・11/28・2/26）は、終業式・修了式の20日前に合うか、年度のはじめに見直す。";
      if (!s.docs.find(d => d.id === "dny")) s.docs.push({ id: "dny", t: "来年度の準備（3月から少しずつ）", b: B, u: "", ut: "", ls: [], tip: false, kw: "", img: [], tag: "", go: "" });
      const mk = (id, m, dd, t, n, c) => { if (!s.tasks.find(x => x.id === id)) s.tasks.push({ id, m, r: "教", tg: "", t, n, u: "", p: "dny", c, rep: false, k: "", dd, lk: [] }); };
      mk("ny1", 3, 1, "来年度の準備（3月）", "★3月に入ったら、来年度の準備を少しずつ始める。手順は「手順・メモ」を見る。", ["来年度の授業担当表をつくった", "授業時間数・計画の来年度版を用意した", "来年度の行事予定表を手に入れて、行事予定に入れた"]);
      mk("ny2", 4, 1, "新年度のはじめの設定（学期データ・勤怠・陸上部）", "★授業の画面で「新しい学期を作る」。行事予定も入れる。手順は「手順・メモ」を見る。", ["新しい学期（1学期）を作った", "クラス・時間割を確認して直した", "行事予定を入れた（授業なしの日の確認）", "勤怠の年度を新しい年にした", "陸上部：新年度の大会とJAAF登録を足した"]);
    }
    if (!s.xm2) { s.xm2 = 1; /* 通知表準備（毎学期）：出席停止・忌引の回数は、BLENDで自動にならないので、備考欄に書かれているか確認（1回だけ入れる） */
      const KN = "★出席停止・忌引の回数は、BLENDで自動にならない。備考欄に正しく書かれているか確認！（毎学期）", KC = "出席停止・忌引の回数が、通知表の備考欄に記載されている（BLENDは自動にならない）";
      s.tasks.forEach(t => { if (String(t.t).indexOf("通知表準備") !== 0) return;
        const ls = String(t.n || "").split("\n").filter(Boolean); if (!ls.some(x => x.indexOf("出席停止") >= 0)) { ls.unshift(KN); t.n = ls.join("\n"); }
        t.c = Array.isArray(t.c) ? t.c : []; if (!t.c.includes(KC)) t.c.unshift(KC); });
      const dd = (s.docs || []).find(d => d.id === "d2"); if (dd && String(dd.b || "").indexOf("出席停止・忌引の回数") < 0) dd.b = String(dd.b || "") + "\n※出席停止・忌引の回数はBLENDで自動にならない。毎学期、備考欄に書かれているか必ず確認";
    }
    s.gk = s.gk && typeof s.gk === "object" && !Array.isArray(s.gk) ? s.gk : {};
    if (root.GK_SEED) {   /* 月間予定：プログラムに入れた月を、まだ入っていなければ入れる（一度入れた月は、消しても戻らない） */
      s.gkdone = s.gkdone && typeof s.gkdone === "object" ? s.gkdone : {};
      if (s.gkseed && !s.gkdone["2026-12"]) s.gkdone["2026-12"] = 1;   /* 以前の版で入れ済みの12月 */
      Object.keys(root.GK_SEED).forEach(k => { if (!s.gkdone[k]) { if (!s.gk[k]) s.gk[k] = JSON.parse(JSON.stringify(root.GK_SEED[k])); s.gkdone[k] = 1; } });
      s.gkseed = 1;
      /* すでに入っている月に、あとからプログラムで足した予定（番号がまだ無いもの）があれば、1回だけ足す（消した予定は戻らない） */
      s.gkadd = s.gkadd && typeof s.gkadd === "object" ? s.gkadd : {};
      Object.keys(root.GK_SEED).forEach(k => { const mo = s.gk[k], sd = root.GK_SEED[k]; if (!mo || !Array.isArray(mo.items)) return;
        (sd.items || []).forEach(it => { if (s.gkadd[it.id]) return; s.gkadd[it.id] = 1; if (!mo.items.some(x => x.id === it.id)) mo.items.push(JSON.parse(JSON.stringify(it))); }); });
    }
    s.tasks.forEach(t => { if (t.ddy && t.ddy !== s.y) { t.dd = t.dd0 || 0; if (t.m0) t.m = t.m0; delete t.ddy; delete t.dd0; delete t.m0; } }); /* 月間予定で今年だけ付けた日付は、翌年度にもとへ戻す */
    return s;
  }
  const fresh = () => mig({ v: 3, y: FY, g: "3", roles: ["担", "教", "部", "全", "授"], docs: JSON.parse(JSON.stringify(DOCS)), d: {}, cd: {}, tasks: SEED.map(mkT), fav: [], mine: [], sn: SEED.length });

  /* ---------- 読み込み・保存 ---------- */
  const ghOn = () => { const s = S.getSettings(); return !!(s.token && s.owner && s.repo); };
  async function load() {
    try { const r = await fetch("work/links.json?t=" + Date.now(), { cache: "no-store" }); W.links = r.ok ? await r.json() : { sections: [] }; } catch (e) { W.links = { sections: [] }; }
    const s = S.getSettings(); W.token = ghOn();
    let text = null;
    if (W.token) {
      try { const r = await S.remoteGet(s, "data/work.json"); text = r.text; W.sha = r.sha; W.st = "GitHubと同期中"; }
      catch (e) { if (e.status !== 404) { W.canSave = false; W.st = "⚠ " + S.explain(e) + "（GitHubへの保存は止めています）"; } else { W.needCreate = true; W.st = "GitHubに work.json が見つかりません"; } }
    } else {
      try { const r = await fetch("data/work.json?t=" + Date.now(), { cache: "no-store" }); if (r.ok) text = await r.text(); } catch (e) { text = null; }
      W.st = "この端末のみ保存（右上の「設定」でGitHubを接続できます）";
    }
    let p = null; try { p = text ? JSON.parse(text) : null; } catch (e) { p = null; }
    let dr = null; try { const raw = LS.get("jd.draft.work"); dr = raw ? JSON.parse(raw) : null; } catch (e) { dr = null; }
    /* この端末に未保存の下書きがあるとき: GitHubが別の端末で更新されていたら、勝手に上書きせず、どちらを使うか聞く */
    if (dr && dr.dirty && dr.p && dr.p.tasks) {
      if (W.token && W.sha && dr.base !== W.sha) { W.ask = true; W.draftP = dr.p; }
      else if (W.token && W.needCreate) { W.draftP = dr.p; W.ask = true; }
      else { p = dr.p; W.dirty = true; }
    }
    W.S = mig(p && p.tasks ? p : fresh());
    if (!(p && p.tasks) && !W.token) W.dirty = true; /* GitHub未接続: この端末にひな形を保存 */
    W.ready = true;
    if (W.dirty && W.token && W.canSave && !W.ask && !W.needCreate) flush(); else if (W.dirty) LS.set("jd.draft.work", JSON.stringify({ p: W.S, dirty: true, base: W.sha }));
    A.render && A.render(); A.remCheck && A.remCheck();
  }
  function save() {
    W.dirty = true; LS.set("jd.draft.work", JSON.stringify({ p: W.S, dirty: true, base: W.sha }));
    clearTimeout(W.timer); W.timer = setTimeout(flush, 900); setStatus();
  }
  async function flush() {
    if (!W.dirty || !W.token || !W.canSave || W.conflict || W.ask || W.needCreate) { setStatus(); return; }
    if (W.saving) { clearTimeout(W.timer); W.timer = setTimeout(flush, 600); return; }
    W.saving = true; W.st = "GitHubに保存中…"; setStatus();
    const snap = JSON.stringify(W.S), body = J.toJSON(W.S);
    try {
      const r = await S.remotePut(S.getSettings(), "data/work.json", body, W.sha, "校務タブを更新");
      W.sha = r.sha; W.st = "GitHubに保存済み";
      if (JSON.stringify(W.S) === snap) { W.dirty = false; LS.del("jd.draft.work"); } else { clearTimeout(W.timer); W.timer = setTimeout(flush, 300); }
    } catch (e) {
      if (e.status === 409 || e.status === 422) W.conflict = true;
      W.st = "⚠ " + S.explain(e);
    }
    W.saving = false; setStatus(); if (W.conflict && A.ui.mode === "work") A.render();
  }
  function setStatus() { if (A.ui.mode === "work" && A.renderStatus) A.renderStatus(); }
  async function reloadRemote() {
    try { const r = await S.remoteGet(S.getSettings(), "data/work.json"); W.sha = r.sha; W.S = mig(JSON.parse(r.text)); W.conflict = false; W.canSave = true; W.dirty = false; LS.del("jd.draft.work"); W.st = "GitHubと同期中"; A.render(); }
    catch (e) { root.alert(S.explain(e)); }
  }
  /* 開いたままの画面でも、ときどきGitHubの最新を確かめて取り込む（古い内容で上書きしないため） */
  async function refreshWork() {
    if (document.hidden || !W.ready || !W.token || W.saving || W.dirty || W.conflict || W.ask || W.needCreate || !W.canSave || $("wdlg").open) return;
    try { const r = await S.remoteGet(S.getSettings(), "data/work.json"); if (r.sha !== W.sha && !W.dirty && !W.saving) { W.sha = r.sha; W.S = mig(JSON.parse(r.text)); A.render(); } } catch (e) { /* 次の機会に */ }
  }
  document.addEventListener("visibilitychange", refreshWork);
  window.addEventListener("focus", refreshWork);
  setInterval(refreshWork, 120000);
  function askH() {
    if (W.needCreate) return '<div class="banner err"><div>GitHubに work.json が見つかりません。ブランチ名やリポジトリ名が違っていないか、設定を確かめてください。新しく作ってよい場合だけ、下のボタンを押してください（今のデータがあるリポジトリでは押さないでください）。</div><div class="btns"><button class="btn" data-wact="create">ひな形から新しく作る</button></div></div>';
    if (W.ask) return '<div class="banner err"><div>この端末に、GitHubにまだ保存していない変更があります。GitHubは別の端末で更新されているかもしれません。どちらを使いますか？</div><div class="btns"><button class="btn" data-wact="draft-drop">GitHubの最新を使う（この端末の変更は破棄）</button><button class="btn" data-wact="draft-use">この端末の変更で上書き保存</button></div></div>';
    if (W.conflict) return '<div class="banner err"><div>別の端末（または別のタブ）で先に更新されています。いまの画面は古いので、「最新を読み込み直す」を押してください。</div><div class="btns"><button class="btn on" data-wact="reload">最新を読み込み直す</button></div></div>';
    return "";
  }


  /* ---------- 重要Tipsの並べ替え: つかんで動かす（パソコンもスマホも） ---------- */
  let dg = null;
  document.addEventListener("pointerdown", e => {
    if (!ui.tipSort || (e.pointerType === "mouse" && e.button !== 0)) return;
    const w = e.target.closest && e.target.closest(".p-tips .wtpw"); if (!w) return;
    dg = { w, id: w.dataset.id, x: e.clientX, y: e.clientY, on: false, pid: e.pointerId };
  });
  document.addEventListener("pointermove", e => {
    if (!dg || e.pointerId !== dg.pid) return;
    if (!dg.on) {
      if (Math.hypot(e.clientX - dg.x, e.clientY - dg.y) < 6) return;
      dg.on = true; dg.w.classList.add("dragging");
      const r = dg.w.getBoundingClientRect(); dg.dx = e.clientX - r.left; dg.dy = e.clientY - r.top;
      dg.g = dg.w.cloneNode(true); dg.g.className = "wtpw wghost"; dg.g.style.width = r.width + "px"; document.body.appendChild(dg.g);
      try { dg.w.setPointerCapture(e.pointerId); } catch (x) { /* なくても動く */ }
    }
    e.preventDefault();
    dg.g.style.left = e.clientX - dg.dx + "px"; dg.g.style.top = e.clientY - dg.dy + "px";
    const el = document.elementFromPoint(e.clientX, e.clientY), t = el && el.closest && el.closest(".p-tips .wtpw");
    if (t && t !== dg.w && !t.classList.contains("wghost")) {
      const r = t.getBoundingClientRect(), after = e.clientX > r.left + r.width / 2;
      t.parentNode.insertBefore(dg.w, after ? t.nextSibling : t);
    }
  }, { passive: false });
  function endDrag(e) {
    if (!dg || (e && e.pointerId !== dg.pid)) return;
    const d = dg; dg = null;
    if (!d.on) return;
    d.g.remove(); d.w.classList.remove("dragging");
    const ids = [...d.w.parentNode.querySelectorAll(".wtpw")].map(x => x.dataset.id);
    if (A.tipsSetOrder) A.tipsSetOrder(d.w.dataset.src || "work", ids); else { W.S.tipOrder = ids; save(); }
    A.render();
  }
  document.addEventListener("pointerup", endDrag);
  document.addEventListener("pointercancel", endDrag);

  /* ---------- 計算 ---------- */
  const vis = t => (!t.oy || t.oy === W.S.y) && W.S.roles.includes(t.r) && (!t.tg || t.tg.includes(W.S.g));   /* oy＝その年度だけの仕事（月間予定から入れたもの） */
  const key = (t, m) => W.S.y + ":" + t.id + (t.rep ? ":" + m : "");
  const ck = (t, i) => W.S.y + ":" + t.id + ":k" + ckh(t.c[i]);
  const isD = (t, m) => !!W.S.d[key(t, m)];
  const inM = m => W.S.tasks.filter(t => vis(t) && (t.rep || t.m === m));
  const calYear = m => m >= 4 ? W.S.y : W.S.y + 1;
  const idx = m => ORDER.indexOf(m);
  const fyIdx = () => W.S.y === FY ? idx(now.getMonth() + 1) : W.S.y > FY ? 0 : 11;
  function dueOf(t, m) {
    const y = calYear(m);
    if (t.rep) return y + "-" + pad(m) + "-" + pad(new Date(y, m, 0).getDate());
    return t.dd ? y + "-" + pad(m) + "-" + pad(Math.min(t.dd, new Date(y, m, 0).getDate())) : null;
  }
  /* 期限が今日までに来ている／2日以内に来る校務 */
  function dueList() {
    if (!W.ready || W.S.y !== FY) return [];
    const today = J.ds(new Date()), lim = J.addDays(today, 2), m0 = new Date().getMonth() + 1, out = [];
    W.S.tasks.filter(vis).forEach(t => {
      const m = t.rep ? m0 : t.m;
      if (isD(t, m)) return;
      const due = dueOf(t, m);
      if (!due || due > lim || (t.rep && due > today)) return;   /* 毎月の仕事（月末）は、月末の当日から出す（2日前からは出さない） */
      out.push({ t, m, due, kind: due < today ? "late" : due === today ? "today" : "soon" });
    });
    return out.sort((a, b) => a.due < b.due ? -1 : a.due > b.due ? 1 : 0);
  }
  function monthCounts() {
    if (!W.ready || W.S.y !== FY) return { cur: 0, carry: 0 };
    const m0 = new Date().getMonth() + 1, i0 = idx(m0); let cur = 0, carry = 0;
    W.S.tasks.filter(t => vis(t) && !t.rep && !t.dd).forEach(t => { if (isD(t, t.m)) return; const i = idx(t.m); if (i === i0) cur++; else if (i < i0) carry++; });
    return { cur, carry, m0 };
  }
  const dueTag = x => x.kind === "late" ? '<span class="late">期限切れ ' + J.md(x.due) + "</span>" : x.kind === "today" ? '<span class="late today">今日</span>' : '<span class="late soon">' + J.md(x.due) + "</span>";

  /* ---------- 画面の部品 ---------- */
  const imgs = d => (d.img || []).filter(k => IMG[k]).map(k => '<img class="wim" title="押すと大きく開きます" loading="lazy" src="' + IMG[k] + '" alt="">').join("");
  const linkOf = u => { const t = linkTitle(u); return '<a class="ml" href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(t) + "</a>"; };
  /* リンク集の全部（消したリンクも含む）／消したリンクを除いたもの。元データ（work/links.json）は直せないので、消したリンクのアドレスを、S.hide に覚えておく */
  function allLinksRaw() {
    const o = []; ((W.links && W.links.sections) || []).forEach(s => s.items.forEach(i => o.push({ t: i.t, u: i.u, sec: s.title, grp: s.group })));
    W.S.mine.forEach(i => o.push({ t: i.t, u: i.u, sec: i.sec || "自分で追加", grp: "自分で追加", mine: i.id }));
    return o;
  }
  const allLinks = () => allLinksRaw().filter(x => W.S.hide.indexOf(x.u) < 0);
  function linkTitle(u) { const f = allLinksRaw().find(x => x.u === u); if (f) return f.t; const m = /^https?:\/\/([^/]+)/.exec(u); return m ? m[1] : u; }
  function item(t, m, tag) {
    const dn = isD(t, m);
    return '<div class="wit' + (dn ? " dn" : "") + (/^【出題】/.test(t.t) ? " wex" : /^【監督】/.test(t.t) ? " wkn" : "") + '"><input type="checkbox" aria-label="完了" ' + (dn ? "checked" : "") + ' data-wchg="tg" data-id="' + t.id + '" data-m="' + m + '"><div class="wbody" data-wact="op" data-id="' + t.id + '" data-m="' + m + '"><b class="tsedt" data-wact="eo" data-id="' + t.id + '" role="button" tabindex="0" title="押すと、名前・月日などをすぐ直せます">' + esc(t.t) + '</b> <span class="wc">' + RL[t.r] + (t.tg ? " " + tgl(t.tg) : "") + (t.dd && !t.rep ? " " + m + "/" + t.dd : "") + "</span>" + (tag || "") +
      (t.n ? '<div class="ww">⚠ ' + esc(t.n.split("\n").filter(Boolean).slice(0, 3).join("　／　")) + "</div>" : "") + (t.k ? '<div class="wk">📝 ' + esc(t.k.split("\n")[0]) + "</div>" : "") + (t.p ? (() => { const p = (W.S.docs.find(d => d.id === t.p)) || (A.movedDoc && A.movedDoc(t.p)); return p ? '<div class="wpm">📖 手順・メモ：' + esc(p.t) + "</div>" : ""; })() : "") + "</div></div>";
  }
  const TAGS = [["komu", "校務全般"], ["class", "クラス"], ["jugyo", "授業"], ["kokugo", "国語科"], ["seiseki", "テスト成績"], ["bukatsu", "部活動"]]; /* この順番で、重要Tipsも並ぶ */
  const TAGDEF = { d1: "seiseki", d17: "seiseki", d2: "class", d3: "class", d4: "class", d5: "class", d6: "class", d7: "class", d8: "class", d9: "class", d10: "class", d11: "class", d12: "class", d13: "class", d14: "class", d15: "class", d16: "class" };
  const tagsOf = () => (W.S && Array.isArray(W.S.tags) && W.S.tags.length ? W.S.tags : TAGS.map(t => ({ id: t[0], n: t[1], c: -1 })));
  const tagName = k => (tagsOf().find(x => x.id === k) || { n: "" }).n;
  const tagCls = k => { const t = tagsOf().find(x => x.id === k); return t && (A.rt.isHex(t.c) || t.c >= 0) ? "tgx tg-" + A.rt.tgk(t.c) : "t-" + (t ? k : "none"); };
  const TGN = ["ピンク", "ブルー", "グリーン", "オレンジ", "パープル", "ティール", "レッド", "グレー"];
  const TO = ["d5", "d3", "d15", "d4", "d16", "d17"];
  /* 重要Tipsの並び: はじめは「公務全般→クラス→授業→部活動」の順。手で動かしたら、その順番を覚える */
  function tipList() {
    const tr = x => { const k = tagsOf().findIndex(t => t.id === x.tag); return k < 0 ? 99 : k; }, f = x => { const i = TO.indexOf(x.id); return tr(x) * 100 + (i < 0 ? 99 : i); };
    const ord = W.S.tipOrder || [], pos = x => { const i = ord.indexOf(x.id); return i < 0 ? 1e6 : i; };
    return W.S.docs.filter(d => d.tip).sort((a, b) => ord.length ? (pos(a) - pos(b) || f(a) - f(b)) : f(a) - f(b));
  }
  /* 重要Tipsのボタンを押したとき: 自動＝説明が空でURLがあればすぐ開く／説明があれば説明を出す。手で「すぐ開く」「説明を出す」に固定もできる */
  /* 資料リンク: 1つ目（d.u と名前 d.ut）と、2つ目以降（d.ls）。URLが空のものは数えない */
  function dlinks(d) { const o = []; if (d.u) o.push({ t: d.ut || "リンク1", u: d.u }); (d.ls || []).forEach((x, k) => { if (x.u) o.push({ t: x.t || "リンク" + (k + 2), u: x.u }); }); return o; }
  const lnkH = d => dlinks(d).map(x => '<a class="btn wlnk" href="' + esc(x.u) + '" target="_blank" rel="noopener noreferrer">' + esc(x.t) + " ↗</a>").join("");
  /* ボタンを押したとき: 自動＝リンクが1つで説明が空ならすぐ開く（複数ならリンクの選択、説明があれば説明）。手で固定もできる */
  function goLink(d) { const n = dlinks(d).length; if (!n) return false; if (d.go === "link") return true; if (d.go === "detail") return false; return n === 1 && !String(d.b || "").trim(); }
  /* 校務の手順・メモから、授業・テスト成績の側へ移したメモ（タスクの「手順」のリンクは、移したあとも開けるように覚えておく） */
  A.work.conflictNow = () => !!W.conflict;
  A.work.ready = () => !!(W.ready && W.S && !W.ask && !W.conflict && !W.needCreate && W.canSave);
  A.work.peekDocs = tags => W.S.docs.filter(d => tags.includes(d.tag));
  A.work.takeDocs = function (tags) {
    const out = W.S.docs.filter(d => tags.includes(d.tag)); if (!out.length) return [];
    W.S.moved = W.S.moved || {}; out.forEach(d => { W.S.moved[d.id] = d.tag === "jugyo" ? "class" : "test"; });
    W.S.docs = W.S.docs.filter(d => !tags.includes(d.tag)); W.S.tipOrder = (W.S.tipOrder || []).filter(id => !W.S.moved[id]); save(); A.render(); return out;
  };
  A.work.movedIds = () => Object.keys((W.S && W.S.moved) || {});
  document.addEventListener("toggle", e => { const d = e.target; if (d && d.classList && d.classList.contains("wtagmgr")) ui.tagOpen = d.open; }, true);
  A.work.imgsH = d => imgs(d);
  A.work.mm = { S: () => W.S, save }; A.work.banner = askH; A.work.usedByH = d => usedBy(d);   /* 共通の「手順・メモ」画面（memo.js）から使う */
  /* 校務・テスト共通の「やること・見通し」に出す行（校務の分） */
  A.work.todo = function () {
    const o = { late: [], now: [], soon: [] }; if (!W.ready || !W.S) return o;
    const cur = fyIdx(), seen = new Set(), m = ORDER[Math.max(0, Math.min(11, cur))], nx = cur < 11 ? ORDER[cur + 1] : null;
    const add = (b, t, mm, tag) => { const k = key(t, mm); if (seen.has(k)) return; seen.add(k); o[b].push({ html: item(t, mm, tag) }); };
    const due = dueList();
    due.filter(x => x.kind === "late").forEach(x => add("late", x.t, x.m, dueTag(x)));
    for (let i = 0; i < cur; i++) { const mo = ORDER[i]; inM(mo).filter(t => !isD(t, mo)).forEach(t => add("late", t, mo, '<span class="late">' + mo + "月</span>")); }
    due.filter(x => x.kind !== "late").forEach(x => add("now", x.t, x.m, dueTag(x)));
    inM(m).filter(t => !t.rep).forEach(t => add("now", t, m));   /* 毎月の仕事（月末）は、月末の当日になったら、上の期限の行に出る */
    o.m = m; o.nx = nx;
    if (nx) inM(nx).filter(t => !t.rep && !isD(t, nx)).forEach(t => add("soon", t, nx));
    return o;
  };
  A.work.setTipOrder = ids => { const old = W.S.tipOrder || []; W.S.tipOrder = ids.length ? ids.concat(old.filter(x => ids.indexOf(x) < 0)) : []; save(); };   /* 校務とクラスは同じ並び順の入れものを使うので、動かした段の分だけ入れかえる */
  function tipsOf() {   /* 校務の入れもの（work.json）のTips全部。分類ごとの段分けは、重要Tipsの帯のほうでする */
    if (!W.ready || !W.S) return [];
    return tipList().map(d => ({ src: "work", id: d.id, t: d.t, cls: tagCls(d.tag), tag: tagName(d.tag), href: goLink(d) ? dlinks(d)[0].u : "", n: dlinks(d).length, sortable: true,
      detail: () => '<div style="margin-top:8px">' + nl(d.b) + "</div>" + (dlinks(d).length ? '<div class="wlnks">' + lnkH(d) + "</div>" : "") + imgs(d) }));
  }
  A.work.tips = () => tipsOf();
  A.work.alldocs = function () {
    if (!W.ready || !W.S) return [];
    return W.S.docs.map(d => ({ src: "work", id: d.id, t: d.t, tag: tagName(d.tag), star: !!d.tip,
      detail: () => '<div>' + nl(d.b) + "</div>" + (dlinks(d).length ? '<div class="wlnks">' + lnkH(d) + "</div>" : "") + imgs(d) }));
  };
  A.work.openTask = (id, m) => openTask(id, m);
  A.work.openDoc = id => { ui.docOpen[id] = true; ui.tab = "docs"; };
  function tipsH() {
    const l = tipList(), used = TAGS.filter(t => l.some(d => d.tag === t[0])), sorting = ui.tipSort;
    const btn = d => (goLink(d) && !sorting) ? '<a class="wtp t-' + esc(d.tag || "none") + '" href="' + esc(dlinks(d)[0].u) + '" target="_blank" rel="noopener noreferrer" title="押すと資料がすぐ開きます">' + esc(d.t) + ' <span class="wgo">↗</span></a>' : '<button class="wtp t-' + esc(d.tag || "none") + '" data-wact="tip" data-id="' + d.id + '"' + (dlinks(d).length > 1 ? ' title="押すとリンクを選べます"' : "") + ">" + esc(d.t) + (dlinks(d).length > 1 ? ' <span class="wgo">▾' + dlinks(d).length + "</span>" : "") + "</button>";
    const body = l.map((d, k) => sorting ? '<span class="wtpw" data-id="' + d.id + '"><span class="wgrip" aria-hidden="true">⠿</span>' + btn(d) + "</span>" : btn(d)).join("");
    return '<section class="panel p-work p-tips"><header class="panel-h"><h2>重要Tips</h2><span class="panel-n"><button class="btn sm" data-wact="tip-sort">' + (sorting ? "完了" : "並べ替え") + '</button></span></header><div class="panel-b">' +
      (sorting ? '<p class="note" style="margin:0 0 8px">ボタンをつかんで、動かしたい場所にドラッグして離してください。よく使うものを前にしてください。 <button class="btn sm" data-wact="tip-auto">自動の並び（校務→クラス→授業→国語科→テスト成績→部活動）に戻す</button></p>' : (used.length ? '<div class="wleg">' + used.map(t => '<span class="wtag t-' + t[0] + '">' + t[1] + "</span>").join("") + "</div>" : "")) +
      body + "</div></section>";
  }
  const panel = (cls, title, count, body) => '<section class="panel ' + cls + '"><header class="panel-h"><h2>' + title + "</h2>" + (count ? '<span class="panel-n">' + count + "</span>" : "") + '</header><div class="panel-b">' + body + "</div></section>";

  /* ---------- 各タブ ---------- */
  function viewHome() {
    const s = W.S, all = s.tasks.filter(t => vis(t) && !t.rep), dn = all.filter(t => isD(t, t.m)).length;
    let h = A.work.morning();
    h += '<div class="pghd"><div><h2 class="pgt">WORK</h2><p class="pgs">校務を、1年のながれで。</p></div><div class="pgd num">' + (new Date().getMonth() + 1) + "/" + new Date().getDate() + " <small>" + "日月火水木金土"[new Date().getDay()] + "曜日</small></div></div>";
    h += askH();
    h += A.tipsBand ? A.tipsBand("work") : tipsH();
    h += panel("p-rem", s.y + "進捗状況", "", '<div class="note">' + esc(s.g === "J" ? "中学" : "高" + s.g) + "担当 ・ " + esc(W.st) + '</div><div class="bar"><i style="width:' + (all.length ? dn / all.length * 100 : 0) + '%"></i></div><div class="note">年間の進み: ' + dn + " / " + all.length + "</div>");
    h += A.todoBand ? A.todoBand("work") : "";
    return h;
  }
  function viewYear() {
    const cur = fyIdx();
    return '<p><button class="btn on" data-wact="eo">＋ タスク追加</button></p>' + ORDER.map((m, i) => {
      const l = inM(m), d = l.filter(t => isD(t, m)).length;
      return '<details class="wdet"' + (i === cur ? " open" : "") + "><summary><b>" + m + '月</b> <span class="note">' + d + "/" + l.length + "</span></summary>" + (l.map(t => item(t, m)).join("") || '<div class="note">なし</div>') + "</details>";
    }).join("");
  }
  function linkRow(x) {
    const fav = W.S.fav.indexOf(x.u) >= 0;
    return '<div class="wlink"><button class="wstar" data-wact="fav" data-u="' + esc(x.u) + '" aria-pressed="' + fav + '" title="★よく使う">' + (fav ? "★" : "☆") + '</button><a class="ml" href="' + esc(x.u) + '" target="_blank" rel="noopener noreferrer">' + esc(x.t) + "</a>" +
      (ui.lEdit ? (x.mine ? '<button class="btn sm danger" data-wact="mine-del" data-id="' + esc(x.mine) + '">消す</button>' : '<button class="btn sm danger" data-wact="link-hide" data-u="' + esc(x.u) + '" data-t="' + esc(x.t) + '" title="このリンクを、一覧から消します（あとで戻せます）">消す</button>') : (x.mine ? '<button class="btn sm danger" data-wact="mine-del" data-id="' + esc(x.mine) + '">消す</button>' : "")) + "</div>";
  }
  function linkResults() {
    const q = nfkc(ui.q).split(/\s+/).filter(Boolean), secs = {};
    const list = allLinks().filter(x => (!ui.grp || x.grp === ui.grp) && (!ui.fav || W.S.fav.indexOf(x.u) >= 0) && q.every(t => nfkc(x.t + " " + x.sec).indexOf(t) >= 0));
    list.forEach(x => { (secs[x.sec + "\u0001" + x.grp] = secs[x.sec + "\u0001" + x.grp] || []).push(x); });
    let h = "";
    if (!q.length && !ui.fav && !ui.grp) {
      const fs = allLinks().filter(x => W.S.fav.indexOf(x.u) >= 0);
      h += panel("p-ev", "★よく使う", fs.length + "件", fs.length ? fs.map(linkRow).join("") : '<p class="note" style="margin:0">リンクの左の ☆ を押すと、ここに出ます。</p>');
    } else h += '<p class="note"><b>' + list.length + "件</b>見つかりました</p>";
    const memoOf = {}; ((W.links && W.links.sections) || []).forEach(s => { memoOf[s.title] = s.memo; });
    Object.keys(secs).forEach(k => {
      const [t, g] = k.split("\u0001"), open = q.length || ui.fav || ui.grp;
      h += '<details class="wdet"' + (open ? " open" : "") + "><summary><b>" + esc(t) + '</b> <span class="note">' + secs[k].length + "件 ・ " + esc(g) + "</span></summary>" + secs[k].map(linkRow).join("") + ((memoOf[t] || []).length && !q.length ? '<p class="note">' + (memoOf[t] || []).map(esc).join(" ／ ") + "</p>" : "") + "</details>";
    });
    return h;
  }
  function viewLinks() {
    const grps = ["", "ポータル", "ICTマニュアル", "自分で追加"], nm = { "": "すべて" };
    const secs = []; ((W.links && W.links.sections) || []).forEach(s => { if (secs.indexOf(s.title) < 0) secs.push(s.title); });
    let h = '<div class="seg">' + grps.map(g => '<button data-wact="grp" data-v="' + g + '" aria-pressed="' + (ui.grp === g) + '">' + (nm[g] || g) + "</button>").join("") + "</div>";
    h += '<div class="lbar"><input type="search" id="wq" class="lq" data-wf="lq" placeholder="リンクをさがす（例：勤怠　BLEND　推薦書　陸上）" value="' + esc(ui.q) + '" autocomplete="off"><label class="lfav"><input type="checkbox" data-wchg="favonly"' + (ui.fav ? " checked" : "") + '> ★だけ</label><button class="btn' + (ui.lEdit ? " on" : "") + '" data-wact="link-edit" aria-pressed="' + !!ui.lEdit + '" title="いらないリンク・リンク先がなくなったリンクを、一覧から消せます">' + (ui.lEdit ? "✓ 整理を終わる" : "🗑 リンクを整理する") + "</button></div>" +
      (ui.lEdit ? '<p class="note" style="margin:0 0 8px">整理中です。消したいリンクの右の「消す」を押してください。消したリンクは、いちばん下の「消したリンク」から、元に戻せます。</p>' : "");
    h += '<div id="wres">' + linkResults() + "</div>";
    const hid = allLinksRaw().filter(x => W.S.hide.indexOf(x.u) >= 0);
    if (hid.length) h += '<details class="wdet"><summary><b>消したリンク</b> <span class="note">' + hid.length + "件</span></summary>" + hid.map(x => '<div class="wlink"><span class="ml" style="opacity:.7">' + esc(x.t) + '</span><span class="note">' + esc(x.sec) + '</span><button class="btn sm" data-wact="link-show" data-u="' + esc(x.u) + '">元に戻す</button></div>').join("") + "</details>";
    h += '<details class="wdet"><summary><b>＋ リンクを追加する</b></summary><div style="padding:6px 0"><label>名前</label><input type="text" id="wl_t" placeholder="例：新しい手順書"><label>URL</label><input type="text" id="wl_u" placeholder="https://…"><label>分類</label><select id="wl_s"><option value="">自分で追加（分類なし）</option>' + secs.map(s => "<option>" + esc(s) + "</option>").join("") + '</select><button class="btn on" data-wact="mine-add">追加</button></div></details>';
    return h + '<p class="note">リンク一覧の作成日：' + esc((W.links && W.links.built) || "—") + "（" + esc((W.links && W.links.year) || "") + "年度のシートから）。パスワード・IDはここには入れません。</p>";
  }
  /* 手順・メモ: 上に「＋ 新しいメモ」と検索。メモは見出しだけに畳んであり、押すと開く */
  function linkRows(d, i) {
    const row = (t, u, fn, fu, j, ph) => '<div class="wlrow"><input type="text" value="' + esc(t) + '" placeholder="' + ph + '" data-wf="' + fn + '" data-i="' + i + '" data-j="' + j + '" aria-label="リンクの名前"><input type="url" value="' + esc(u) + '" placeholder="https://…" data-wf="' + fu + '" data-i="' + i + '" data-j="' + j + '" autocomplete="off" aria-label="リンクのURL">' + '<span class="wlbtn"><span class="wlgrip" title="つかんで上下に動かす" aria-label="つかんで動かす">⠿</span><button type="button" class="btn sm" data-wact="doc-lmv" data-i="' + i + '" data-j="' + j + '" data-d="-1" aria-label="ひとつ上へ"' + (j < 0 ? " disabled" : "") + '>↑</button><button type="button" class="btn sm" data-wact="doc-lmv" data-i="' + i + '" data-j="' + j + '" data-d="1" aria-label="ひとつ下へ"' + (j + 1 >= (d.ls || []).length ? " disabled" : "") + '>↓</button>' + (j >= 0 ? '<button class="btn sm" data-wact="doc-ldel" data-i="' + i + '" data-j="' + j + '" aria-label="このリンクを消す">消す</button>' : "") + "</span></div>";
    return row(d.ut || "", d.u || "", "doc-ut", "doc-u", -1, "名前（例：ブレンド）") + (d.ls || []).map((x, j) => row(x.t, x.u, "doc-lt", "doc-lu", j, "名前（例：参考サイト）")).join("");
  }
  const usedBy = d => { const l = W.S.tasks.filter(t => t.p === d.id); return l.length ? '<div class="wuse"><span class="note">この手順を使う仕事：</span>' + l.map(t => '<button class="btn sm" data-wact="op" data-id="' + t.id + '" data-m="' + (t.rep ? ORDER[Math.max(0, Math.min(11, fyIdx()))] : t.m) + '">' + (t.rep ? "毎月" : t.m + "月") + " " + esc(t.t) + "</button>").join(" ") + "</div>" : '<div class="wuse"><span class="note">この手順を使う仕事は、まだありません。仕事の編集画面の「手順・メモ」で選ぶと、つながります。</span></div>'; };
  function docCard(d, i) {
    const open = ui.docOpen[d.id] ? " open" : "";
    return '<details class="wdet wdoc" data-id="' + d.id + '"' + open + '><summary><span class="wtag ' + esc(tagCls(d.tag)) + '">' + esc(tagName(d.tag) || "タグなし") + '</span> <b class="wdt">' + esc(d.t || "（無題）") + "</b>" + (d.tip ? ' <span class="wst">★</span>' : "") + "</summary>" +
      '<div class="wcard" style="border:0;padding:4px 0 8px"><input type="text" value="' + esc(d.t) + '" data-wf="doc-t" data-i="' + i + '" aria-label="見出し"><button class="wstar" data-wact="doc-star" data-i="' + i + '" aria-pressed="' + !!d.tip + '" title="★を付けると、ホームの重要Tipsに出ます">' + (d.tip ? "★" : "☆") + '</button><label class="wck">タグ（ボタンの色）： <select data-wchg="doc-tag" data-i="' + i + '" style="width:auto"><option value="">なし</option>' + tagsOf().map(t => '<option value="' + esc(t.id) + '"' + (d.tag === t.id ? " selected" : "") + ">" + esc(t.n) + "</option>").join("") + '</select></label><label class="wck">重要Tipsのボタンを押したら： <select data-wchg="doc-go" data-i="' + i + '" style="width:auto"><option value="">自動（説明が空なら資料をすぐ開く／説明があれば説明を出す）</option><option value="link"' + (d.go === "link" ? " selected" : "") + '>いつも資料をすぐ開く</option><option value="detail"' + (d.go === "detail" ? " selected" : "") + '>いつも説明を出す</option></select></label><div class="wlset"><b class="small">資料リンク（最大20個）　リンク先のアドレス（URL）と、ボタンに出す名前を入れます。足りないときは、下の「＋ リンクを足す」を押します</b>' + linkRows(d, i) + (1 + (d.ls || []).length < 20 ? '<button class="btn sm" data-wact="doc-ladd" data-i="' + i + '">＋ リンクを足す</button>' : "") + '</div>' + A.rt.bar() + '<textarea style="min-height:260px" data-wf="doc-b" data-i="' + i + '">' + esc(d.b) + "</textarea>" + imgs(d) + usedBy(d) + '<button class="btn" data-wact="doc-del" data-i="' + i + '">削除</button></div></details>';
  }
  function docList() {
    const q = nfkc(ui.dq).split(/\s+/).filter(Boolean);
    const l = W.S.docs.map((d, i) => [d, i]).filter(x => q.every(t => nfkc(x[0].t + " " + x[0].b).indexOf(t) >= 0));
    return l.length ? A.rt.grp(W.S.tags, l, docCard, t => '<span class="wtag ' + esc(t ? tagCls(t.id) : "t-none") + '">' + esc(t ? t.n : "タグなし") + "</span>") : '<p class="note">見つかりません。</p>';
  }
  function tagMgr() {
    const t = W.S.tags;
    return '<details class="wdet wtagmgr"' + (ui.tagOpen ? " open" : "") + "><summary><b>タグを管理する（順番・名前・色を変える／増やす）</b></summary><div><p class=\"note\" style=\"margin:6px 0\">▲▼でタグの順番を変えると、メモの一覧もその順に並びます。</p>" +
      t.map((x, i) => '<div class="tstg"><span class="wtag ' + esc(tagCls(x.id)) + '">' + esc(x.n) + '</span><input type="text" value="' + esc(x.n) + '" data-wf="tag-n" data-i="' + i + '" aria-label="タグの名前">' + (x.c >= 0 ? '<select data-wchg="tag-c" data-i="' + i + '" aria-label="色">' + TGN.map((n, c) => '<option value="' + c + '"' + (x.c === c ? " selected" : "") + ">" + n + "</option>").join("") + "</select>" : '<span class="small" style="white-space:nowrap">元の色</span>') + '' + A.rt.mvBtns(i, t.length, 'data-wact="tag-mv"') + '<button class="btn sm danger" data-wact="tag-del" data-i="' + i + '">消す</button></div>').join("") +
      '<div class="tstg"><input type="text" id="wtg_n" placeholder="新しいタグの名前"><select id="wtg_c">' + TGN.map((n, c) => '<option value="' + c + '">' + n + "</option>").join("") + '</select><button class="btn on" data-wact="tag-add">タグを足す</button></div></div></details>';
  }
  function viewDocs() {
    if (A.memo) return A.memo.view("work");   /* 手順・メモは、授業・テスト成績と同じ共通の画面 */
    return A.memoHead("work") + '<div class="wdocbar"><input type="search" id="wdq" data-wf="dq" placeholder="メモをさがす" value="' + esc(ui.dq) + '" autocomplete="off"><button class="btn on" data-wact="doc-add">＋ 新しいメモ</button></div>' +
      '<p class="note">タスクの「手順」として紐づけられる共通メモです。1か所直せば全部に反映されます。</p>' + tagMgr() + '<div id="wdocs">' + docList() + '</div>' + A.memoOthers("work") + '<button class="wfab" data-wact="doc-add" aria-label="新しいメモを足す" title="新しいメモを足す">＋</button>';
  }
  function icsText(o) {
    const yr = calYear, e = s => String(s).replace(/\\/g, "\\\\").replace(/[,;]/g, "\\$&").replace(/\n/g, "\\n"), s = W.S, ev = []; let n = 0;
    const add = (ds, sum, desc, rr) => ev.push(["BEGIN:VEVENT", "UID:work" + (n++) + "-" + s.y + "@myclassblueprint", "DTSTAMP:20260101T000000Z", "DTSTART;VALUE=DATE:" + ds, "SUMMARY:" + e(sum), "DESCRIPTION:" + e(desc), rr || "", "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + e(sum), "TRIGGER:PT9H", "END:VALARM", "END:VEVENT"].filter(Boolean).join("\r\n"));
    ORDER.forEach(m => {
      const l = s.tasks.filter(t => vis(t) && !t.rep && t.m === m); if (!l.length) return;
      const tx = l.map(t => "・" + t.t + (t.n ? "\n   ⚠ " + t.n.split("\n")[0] : "")).join("\n");
      if (o.a) add(yr(m) + pad(m) + "01", "【今月】" + m + "月のタスク(" + l.length + "件)", tx);
      if (o.b) { const pm = m === 1 ? 12 : m - 1; add((m === 4 ? s.y : yr(pm)) + pad(pm) + "25", "【来月の準備】" + m + "月のタスク", tx); }
      if (o.c) l.filter(t => t.dd).forEach(t => add(yr(m) + pad(m) + pad(t.dd), t.t, t.n || ""));
    });
    if (o.d) s.tasks.filter(t => vis(t) && t.rep).forEach(t => add(s.y + "0430", t.t, t.n || "", "RRULE:FREQ=MONTHLY;BYMONTHDAY=-1;COUNT=12"));
    return "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//myclassblueprint-work//JA\r\nCALSCALE:GREGORIAN\r\n" + ev.join("\r\n") + "\r\nEND:VCALENDAR";
  }
  function lessonIcs(onlyFuture) {
    const st = A.st, asof = A.ui.asof, e = x => String(x).replace(/\\/g, "\\\\").replace(/[,;]/g, "\\$&").replace(/\n/g, "\\n"), ev = []; let n = 0;
    const stamp = (d, m) => d.replace(/-/g, "") + "T" + pad(Math.floor(m / 60)) + pad(m % 60) + "00";
    st.classes.forEach(c => {
      const pj = J.classStats(st, c, asof).pj;
      pj.rows.forEach(r => {
        if (r.kind === "off" || r.kind === "cancel" || (onlyFuture && r.date < asof)) return;
        const t = A.timeSpan(r); if (!t) return;
        const ttl = A.rowTitle(r), per = (r.periods || []).filter(Boolean).join("・") + "時間目";
        ev.push(["BEGIN:VEVENT", "UID:lesson" + (n++) + "-" + c.id + "-" + r.date + "@workbase", "DTSTAMP:20260101T000000Z", "DTSTART;TZID=Asia/Tokyo:" + stamp(r.date, t[0]), "DTEND;TZID=Asia/Tokyo:" + stamp(r.date, t[1]),
          "SUMMARY:" + e(c.name.replace(/\s+/g, " ") + " " + (ttl || "")), "DESCRIPTION:" + e(per + (r.rec && r.rec.n ? "\n" + r.rec.n : "")), "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + e(c.name), "TRIGGER:-PT10M", "END:VALARM", "END:VEVENT"].join("\r\n"));
      });
    });
    return { n: ev.length, text: "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//workbase-lessons//JA\r\nCALSCALE:GREGORIAN\r\nBEGIN:VTIMEZONE\r\nTZID:Asia/Tokyo\r\nBEGIN:STANDARD\r\nDTSTART:19700101T000000\r\nTZOFFSETFROM:+0900\r\nTZOFFSETTO:+0900\r\nTZNAME:JST\r\nEND:STANDARD\r\nEND:VTIMEZONE\r\n" + ev.join("\r\n") + "\r\nEND:VCALENDAR" };
  }
  function viewCal() {
    const o = (k, l) => '<label class="wck"><input type="checkbox" id="' + k + '" checked> ' + l + "</label>";
    return '<div class="wcard"><b>Googleカレンダーなどに取り込む(.icsファイル)</b><p class="note">' + W.S.y + "年度・今の担当設定で表示されるタスクが対象です。日付は各タスクの編集画面の「日」で設定できます(未設定はまとめ予定になります)。</p>" +
      o("c1", "毎月1日に「今月のタスク一覧」") + o("c2", "前月25日に「来月の準備」(前倒し用)") + o("c3", "日付を設定したタスクを個別の予定に") + o("c4", "毎月末の繰り返しタスク(出欠確認など)") + '<button class="btn on" data-wact="ics">.icsを書き出す</button><textarea id="icsx" style="display:none"></textarea></div>' +
      '<div class="wcard"><b>授業もカレンダーに（時刻つき）</b><p class="note">授業の計画表から、実際の授業の時刻（授業時間表のとおり）で、予定を作ります。開始の10分前に通知が出ます。休講や授業なしの日は入りません。</p><label class="wck"><input type="checkbox" id="lc1" checked> 基準日（今日の画面の日付）以降の授業だけ</label><button class="btn on" data-wact="ics-lesson">授業の.icsを書き出す</button></div>' +
      '<div class="wcard"><b>取り込み方</b><p>Googleカレンダー(PC) → 右上の歯車 → 設定 → 「インポート/エクスポート」 → ファイルを選んで取り込み。予定の通知はカレンダー側で届きます。</p><p class="note">一度取り込んだ予定は自動では更新されません。タスクを変更したら、古い予定を消して取り込み直してください。</p></div>';
  }
  const tin = m => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
  function bellCard() {
    const b = W.S.bell, row = i => '<div class="bellrow"><span>第' + i + "時限</span>" + '<input type="time" value="' + tin(b.p[i][0]) + '" data-wchg="bell" data-k="p' + i + 's" aria-label="第' + i + '時限の始まり"> 〜 <input type="time" value="' + tin(b.p[i][1]) + '" data-wchg="bell" data-k="p' + i + 'e" aria-label="第' + i + '時限の終わり"></div>';
    return '<div class="wcard"><b>授業時間表</b><p class="note">「いま／次の授業」や、授業の時刻の表示に使います。短縮授業の日などは、ここを直してください（直したら、すべての端末に反映されます）。</p>' + [1, 2, 3, 4, 5, 6, 7].map(row).join("") +
      '<div class="bellrow"><span>予鈴</span><input type="time" value="' + tin(b.yo) + '" data-wchg="bell" data-k="yo"></div>' +
      '<div class="bellrow"><span>下校（中学）</span><input type="time" value="' + tin(b.gj) + '" data-wchg="bell" data-k="gj"></div>' +
      '<div class="bellrow"><span>下校（高校）</span><input type="time" value="' + tin(b.gh) + '" data-wchg="bell" data-k="gh"></div>' +
      '<button class="btn" data-wact="bell-reset">初期の時間表に戻す</button></div>';
  }
  function viewSet() {
    const s = W.S;
    return '<div class="wcard"><b>担当</b><br>' + [["J", "中学"], ["1", "高1"], ["2", "高2"], ["3", "高3"]].map(([v, l]) => '<label class="wck" style="display:inline-block;margin-right:12px"><input type="radio" name="wg" ' + (s.g === v ? "checked" : "") + ' data-wchg="grade" data-v="' + v + '"> ' + l + "</label>").join("") + "<br><b>表示する校務</b><br>" +
      Object.entries(RL).map(([v, l]) => '<label class="wck" style="display:inline-block;margin-right:12px"><input type="checkbox" ' + (s.roles.includes(v) ? "checked" : "") + ' data-wchg="role" data-v="' + v + '"> ' + l + "</label>").join("") + "</div>" +
      '<div class="wcard"><b>朝の確認</b><p class="note">毎朝、ホームに小さく出ます。名前とURL（任意）を入れてください。URLがあると、押して開くと同時に「確認済み」になります。</p>' + s.morning.items.map((x, i) => '<div class="wlink"><input type="text" value="' + esc(x.t) + '" data-wf="m-t" data-i="' + i + '" placeholder="名前" style="flex:1;margin:0"><input type="text" value="' + esc(x.u) + '" data-wf="m-u" data-i="' + i + '" placeholder="https://…" style="flex:2;margin:0"><button class="btn sm" data-wact="m-up" data-i="' + i + '" aria-label="上へ">↑</button><button class="btn sm" data-wact="m-dn" data-i="' + i + '" aria-label="下へ">↓</button><button class="btn sm danger" data-wact="m-del" data-i="' + i + '">消す</button></div>').join("") + '<button class="btn" data-wact="m-add">＋ 追加</button><label class="wck"><input type="checkbox" data-wchg="m-weekend"' + (s.morning.weekend ? " checked" : "") + '> 土日にも出す</label></div>' +
      bellCard() +
      '<div class="wcard"><b>保存</b><p class="note">' + esc(W.st) + '</p><p class="note">GitHubの接続は、画面右上の「設定」で授業の記録と共通です（トークンは1つで足ります）。校務のデータは <code>data/work.json</code> に保存されます。</p></div>' +
      '<div class="wcard"><b>バックアップ</b><p class="note">いままでの「1年間の仕事」アプリで書き出した .json は、そのまま読み込めます（完了チェックも引き継がれます）。</p><button class="btn" data-wact="bk-out">ファイルに書き出す</button> <label class="btn" for="wbk" style="margin:0">ファイルから読み込む</label><input type="file" id="wbk" accept="application/json,.json" hidden></div>' +
      '<div class="wcard"><b>年度</b><p class="note">いまは ' + s.y + "年度です。4月になると自動で新しい年度になり、完了チェックは未完了に戻ります（タスクの内容と「来年へのメモ」はそのまま残ります）。</p></div>";
  }
  /* 毎朝の確認（KGM通信・BLEND・学年の資料など）。小さな1行にして、全部済んだら細い線に畳む */
  A.work.morning = function () {
    if (!W.ready) return "";
    const m = W.S.morning, today = J.ds(new Date()), dow = new Date().getDay();
    if (!m.items.length || (!m.weekend && (dow === 0 || dow === 6))) return "";
    const done = id => !!m.done[today + ":" + id], n = m.items.filter(x => done(x.id)).length, all = n === m.items.length;
    if (all && !ui.mornOpen) return '<div class="wmorn wmorn-done"><span class="wm-t">☀ 朝の確認</span><span class="wm-ok">✓ すべて確認しました</span><span class="wm-b lv-yo">' + A.work.bellText() + '</span><button class="wm-more" data-wact="m-fold">ひらく</button></div>';
    const chips = m.items.map(x => '<span class="wmc' + (done(x.id) ? " on" : "") + '"><button class="wmck" data-wact="m-toggle" data-id="' + x.id + '" aria-pressed="' + done(x.id) + '" aria-label="確認済みにする">' + (done(x.id) ? "✓" : "") + "</button>" +
      (x.u ? '<a class="wml" href="' + esc(x.u) + '" target="_blank" rel="noopener noreferrer" data-wact="m-link" data-id="' + x.id + '">' + esc(x.t) + " ↗</a>" : '<span class="wml" data-wact="m-toggle" data-id="' + x.id + '">' + esc(x.t) + "</span>") + "</span>").join("");
    return '<div class="wmorn"><span class="wm-t">☀ 朝の確認</span><span class="wm-chips">' + chips + '</span><span class="wm-b lv-yo">' + A.work.bellText() + '</span><span class="wm-n">' + n + "/" + m.items.length + "</span>" + (all ? '<button class="wm-more" data-wact="m-fold">とじる</button>' : "") + "</div>";
  };
  A.work.view = function () {
    if (!W.ready) return '<p class="note">読み込んでいます…</p>';
    return { home: viewHome, year: viewYear, links: viewLinks, shiryo: () => (A.shiryo ? A.shiryo.view() : ""), docs: viewDocs, repeat: () => (A.yearly ? A.yearly.view() : ""), ai: () => (A.ai ? A.ai.view() : ""), gk: () => (A.gekkan ? A.gekkan.view() : ""), cal: viewCal, set: viewSet }[ui.tab]();
  };
  A.work.sub = () => W.ready ? "校務 ・ " + W.S.y + "年度" : "校務";
  A.work.statusText = () => W.st;
  A.work.dueCount = () => dueList().length;

  /* 授業の「今日」タブの下に出す「今日の校務」 */
  A.work.todayPanel = function () {
    if (!W.ready) return "";
    const due = dueList(), mc = monthCounts(), ts = A.seiseki && A.seiseki.todayItems ? A.seiseki.todayItems() : { n: 0, html: "" };
    let b = due.length ? due.map(x => item(x.t, x.m, dueTag(x))).join("") : '<p class="note" style="margin:0 0 6px">今日が期限の校務はありません。</p>';
    if (mc.cur || mc.carry) b += '<p class="note" style="margin:8px 0 0">' + (mc.cur ? mc.m0 + "月の校務（日付なし）：未完了 " + mc.cur + "件" : "") + (mc.cur && mc.carry ? " ／ " : "") + (mc.carry ? "繰越 " + mc.carry + "件" : "") + ' <button class="btn sm wbtn" data-wact="go-home">校務タブを開く</button></p>';
    b += ts.html;
    const kn = A.kintai && A.kintai.todayItems ? A.kintai.todayItems() : { n: 0, html: "" }; b += kn.html;
    const rk = A.rikujo && A.rikujo.todayItems ? A.rikujo.todayItems() : { n: 0, html: "" }; b += rk.html;
    const n = due.length + ts.n + kn.n + rk.n;
    return panel("p-work" + (!due.length && !mc.cur && !mc.carry && !ts.n && !kn.n && !rk.n ? " p-slim" : ""), "今日の校務", n ? n + "件" : "", b);
  };
  /* 「記録待ち」と同じお知らせ画面に出す、期限が近い校務 */
  A.work.remHtml = function () {
    const due = dueList(); if (!due.length) return "";
    return '<h2 class="wrem-h">期限が近い校務があります</h2><div class="remlist">' + due.map(x => '<div class="wit"><div class="wbody"><b>' + esc(x.t.t) + "</b> " + dueTag(x) + (x.t.n ? '<div class="ww">⚠ ' + esc(x.t.n.split("\n")[0]) + "</div>" : "") + "</div></div>").join("") + '</div><p><button class="btn wbtn" data-wact="go-home">校務タブで開く</button></p>';
  };
  A.work.dueCount = () => dueList().length;

  /* ---------- 操作 ---------- */
  function modal(h) { $("wbody").innerHTML = h; if (!$("wdlg").open) $("wdlg").showModal(); $("wdlg").scrollTop = 0; }
  function cl() { if ($("wdlg").open) $("wdlg").close(); }
  function redraw() { if (A.ui.mode === "work") A.render(); else A.render(); }
  function toggle(id, m) {
    const t = W.S.tasks.find(x => x.id === id), k = key(t, m);
    if (!W.S.d[k] && t.c.length && !t.c.every((_, i) => W.S.cd[ck(t, i)])) { root.alert("完了前チェックがまだ終わっていません。詳細を開いて確認してください。"); redraw(); return; }
    if (W.S.d[k]) delete W.S.d[k]; else W.S.d[k] = true;
    save(); redraw();
  }
  function openTask(id, m) {
    const t = W.S.tasks.find(x => x.id === id), p = W.S.docs.find(d => d.id === t.p) || (A.movedDoc && A.movedDoc(t.p)), dn = isD(t, m);
    modal('<h2 style="margin:0">' + esc(t.t) + '</h2><div class="note">' + (t.rep ? "毎月" : t.m + "月") + " ・ " + RL[t.r] + " ・ " + (t.tg ? tgl(t.tg) : "全学年") + "</div>" +
      (t.n ? '<div class="ww2">⚠ ' + nl(t.n) + "</div>" : "") +
      (p ? '<details class="wdet" open><summary>' + esc(p.t) + "</summary><div>" + (p.b ? nl(p.b) : '<p class="note">まだ何も書いていません。「手順・メモを書く・直す」から、手順やリンクを入れられます。</p>') + "</div>" + (dlinks(p).length ? '<div class="wlnks">' + lnkH(p) + "</div>" : "") + imgs(p) + "</details>" : "") +
      (W.S.docs.find(d => d.id === t.p) ? '<p style="margin:6px 0"><button class="btn" data-wact="tmemo-edit" data-id="' + t.id + '">📖 手順・メモを書く・直す（手順・リンク）</button></p>' : (!t.p ? '<p style="margin:6px 0"><button class="btn" data-wact="tmemo-new" data-id="' + t.id + '">＋ この仕事の手順・メモを作る（手順・リンクを書ける）</button></p>' : "")) +
      (t.c.length ? "<b>完了前チェック</b>" : "") + t.c.map((c, i) => '<label class="wck"><input type="checkbox" ' + (W.S.cd[ck(t, i)] ? "checked" : "") + ' data-wchg="cc" data-id="' + t.id + '" data-i="' + i + '"> ' + esc(c) + "</label>").join("") +
      (t.u ? '<p><a href="' + esc(t.u) + '" target="_blank" rel="noopener">資料を開く ↗</a></p>' : "") + (t.lk.length ? "<p>" + t.lk.map(linkOf).join(" ") + "</p>" : "") +
      '<div class="note">📝 来年へのメモ(次の年度の注意として残ります)</div><textarea data-wchg="mk" data-id="' + t.id + '">' + esc(t.k) + "</textarea>" +
      '<div class="dlg-btns" style="justify-content:flex-start"><button class="btn on" data-wact="done" data-id="' + t.id + '" data-m="' + m + '">' + (dn ? "未完了に戻す" : "完了にする") + '</button><button class="btn" data-wact="eo" data-id="' + t.id + '">編集</button><button class="btn" data-wact="cl">閉じる</button></div>');
  }
  function openEdit(id) {
    const t = id ? W.S.tasks.find(x => x.id === id) : { m: fyIdx() >= 0 && fyIdx() < 12 ? ORDER[fyIdx()] : 4, r: "担", tg: "", t: "", n: "", u: "", p: "", c: [], rep: false, k: "", dd: 0, lk: [] };
    W.ed = Object.assign({}, t, { _id: id || "", c: t.c.slice(), lk: (t.lk || []).slice() }); renderEdit();
  }
  function renderEdit() {
    const t = W.ed, id = t._id, secs = {};
    allLinks().forEach(x => { (secs[x.sec] = secs[x.sec] || []).push(x); });
    modal('<h2 style="margin:0">' + (id ? "編集" : "タスク追加") + '</h2><label>タイトル</label><input type="text" id="we1" value="' + esc(t.t) + '"><label>月</label><select id="we2">' + ORDER.map(m => "<option " + (m === t.m ? "selected" : "") + ">" + m + "</option>").join("") + "</select>" +
      '<label>役割</label><select id="we3">' + ["担", "教", "部", "全", "授"].map(r => '<option value="' + r + '" ' + (r === t.r ? "selected" : "") + ">" + RL[r] + "</option>").join("") + "</select>" +
      '<div>対象(未選択=全学年): ' + ["J", "1", "2", "3"].map(g => '<label class="wck" style="display:inline-block;margin-right:8px"><input type="checkbox" class="we4" value="' + g + '" ' + (t.tg.includes(g) ? "checked" : "") + "> " + (g === "J" ? "中学" : "高" + g) + "</label>").join("") + '<label class="wck" style="display:inline-block"><input type="checkbox" id="we8" ' + (t.rep ? "checked" : "") + "> 毎月繰り返す</label></div>" +
      '<label>日(任意・期限のお知らせとカレンダー用)</label><input type="number" id="we10" min="0" max="31" value="' + (t.dd || "") + '" style="width:90px"><label>注意事項(見落とし防止)</label><textarea id="we5">' + esc(t.n) + '</textarea><label>資料URL</label><input type="text" id="we6" value="' + esc(t.u) + '">' +
      '<label>手順・メモ</label><select id="we7"><option value="">なし</option>' + W.S.docs.map(d => '<option value="' + d.id + '" ' + (d.id === t.p ? "selected" : "") + ">" + esc(d.t) + "</option>").join("") + (A.memo ? A.memo.otherDocs() : []).map(d => '<option value="' + esc(d.id) + '" ' + (d.id === t.p ? "selected" : "") + ">" + esc(d.t) + "（" + d.cat + "）</option>").join("") + "</select>" +
      '<label>リンク集のリンク（タスクを開いたときに出ます）</label>' + (t.lk.length ? t.lk.map((u, i) => '<div class="wlink"><span class="ml">' + esc(linkTitle(u)) + '</span><button class="btn sm danger" data-wact="lk-del" data-i="' + i + '">外す</button></div>').join("") : "") +
      '<div class="wlink"><select id="we_lk"><option value="">リンク集から選ぶ…</option>' + Object.keys(secs).map(k => '<optgroup label="' + esc(k) + '">' + secs[k].map(x => '<option value="' + esc(x.u) + '">' + esc(x.t) + "</option>").join("") + "</optgroup>").join("") + '</select><button class="btn sm" data-wact="lk-add">追加</button></div>' +
      '<label>完了前チェック(1行1項目)</label><textarea id="we9">' + esc(t.c.join("\n")) + '</textarea><div class="dlg-btns" style="justify-content:flex-start"><button class="btn on" data-wact="es">保存</button>' + (id ? '<button class="btn danger" data-wact="task-del" data-id="' + id + '">削除</button>' : "") + '<button class="btn" data-wact="cl">キャンセル</button></div>');
  }
  function readEd() {
    const t = W.ed;
    Object.assign(t, { t: $("we1").value, m: +$("we2").value, r: $("we3").value, tg: [].slice.call(document.querySelectorAll(".we4:checked")).map(x => x.value).join(""), n: $("we5").value, u: $("we6").value.trim(), p: $("we7").value, c: $("we9").value.split("\n").filter(x => x.trim()), rep: $("we8").checked, dd: +$("we10").value || 0 });
  }
  function saveEdit() {
    readEd(); const e = W.ed; let t = e._id ? W.S.tasks.find(x => x.id === e._id) : null;
    if (!t) { t = { id: "n" + Date.now(), k: "" }; W.S.tasks.push(t); }
    Object.assign(t, { t: e.t || "(無題)", m: e.m, r: e.r, tg: e.tg, n: e.n, u: e.u, p: e.p, c: e.c, rep: e.rep, dd: e.dd, lk: e.lk });
    save(); cl(); redraw();
  }
  function exportBackup() {
    const text = JSON.stringify(W.S, null, 1), name = "shigoto-backup-" + new Date().toISOString().slice(0, 10) + ".json";
    try { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "application/json" })); a.download = name; a.click(); } catch (e) { root.alert("書き出せませんでした。"); }
  }
  function importBackup(f) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const o = JSON.parse(r.result); if (!o.tasks || !o.docs) throw 0;
        if (!root.confirm("いまの校務タブのデータを、このファイルの内容に置き換えます。よろしいですか？\n（メールアドレスや電話番号は自動で伏せ字に置き換えます。生徒の名前など個人情報が書いていないかは、念のため確認してください）")) return;
        o.y = o.y || FY; W.S = mig(o); save(); ui.tab = "home"; A.render(); A.toast && A.toast("読み込みました");
      } catch (e) { root.alert("読み込めませんでした。「1年間の仕事」アプリで書き出したバックアップ(.json)を選んでください。"); }
    };
    r.readAsText(f);
  }

  function zoom(z) {
    const i = $("wimgbig"); i.dataset.z = z; i.style.width = z === "fit" ? "100%" : z === "x2" ? "200%" : "300%";
    document.querySelectorAll("[data-wzoom]").forEach(b => b.setAttribute("aria-pressed", b.dataset.wzoom === z));
  }
  document.addEventListener("wlsort", e => {
    const el = e.detail.el; if (!el.dataset.wf) return; const d = W.S.docs[+el.dataset.i]; if (!d) return;
    const all0 = [{ t: d.ut || "", u: d.u || "" }].concat(d.ls || []), n = window.wlReorder(all0, e.detail.order); if (!n) return;
    d.ut = n[0].t; d.u = n[0].u; d.ls = n.slice(1); ui.docOpen[d.id] = true; save(); A.render();
  });
  document.addEventListener("click", e => {
    const im = e.target.closest(".wim");
    if (im) { $("wimgbig").src = im.src; zoom("fit"); if (!$("wimgdlg").open) $("wimgdlg").showModal(); return; }
    const zb = e.target.closest("[data-wzoom]"); if (zb) { zoom(zb.dataset.wzoom); return; }
    if (e.target.id === "wimgbig") { zoom($("wimgbig").dataset.z === "fit" ? "x2" : "fit"); return; }
    if (e.target.id === "wimgclose") { $("wimgdlg").close(); return; }
    const tb = e.target.closest("[data-wtab]");
    if (tb) { ui.tab = tb.dataset.wtab; A.render(); root.scrollTo(0, 0); return; }
    const t = e.target.closest("[data-wact]"); if (!t) return;
    const a = t.dataset.wact, id = t.dataset.id, i = +t.dataset.i;
    switch (a) {
      case "op": openTask(id, +t.dataset.m); break;
      case "cl": cl(); break;
      case "done": toggle(id, +t.dataset.m); cl(); break;
      case "eo": openEdit(id || ""); break;
      case "es": saveEdit(); break;
      case "task-del": if (root.confirm("削除しますか？")) { W.S.tasks = W.S.tasks.filter(x => x.id !== id); save(); cl(); redraw(); } break;
      case "lk-add": { readEd(); const u = $("we_lk").value; if (u && W.ed.lk.indexOf(u) < 0) W.ed.lk.push(u); renderEdit(); break; }
      case "lk-del": readEd(); W.ed.lk.splice(i, 1); renderEdit(); break;
      case "tip": { if (ui.tipSort) break; const d = W.S.docs.find(x => x.id === id); modal('<h2 style="margin:0">' + esc(d.t) + '</h2><div style="margin-top:8px">' + nl(d.b) + "</div>" + (dlinks(d).length ? '<div class="wlnks">' + lnkH(d) + "</div>" : "") + imgs(d) + '<div class="dlg-btns"><button class="btn" data-wact="cl">閉じる</button></div>'); break; }
      case "tip-add": W.S.docs.push({ id: "d" + Date.now(), t: "新しいTips", b: "", tip: true, img: [], u: "", tag: "" }); save(); ui.tab = "docs"; A.render(); root.scrollTo(0, document.body.scrollHeight); break;
      case "doc-add": {
        const d = { id: "d" + Date.now(), t: "", b: "", img: [], u: "", tag: "" };
        W.S.docs.unshift(d); ui.docOpen[d.id] = true; ui.dq = ""; ui.tab = "docs"; save(); A.render(); root.scrollTo(0, 0);
        const el = document.querySelector('.wdoc[data-id="' + d.id + '"] [data-wf="doc-t"]'); if (el) el.focus();
        break;
      }
      case "doc-del": if (root.confirm("削除しますか？")) { W.S.docs.splice(i, 1); save(); A.render(); } break;
      case "fav": { const u = t.dataset.u, k = W.S.fav.indexOf(u); if (k >= 0) W.S.fav.splice(k, 1); else W.S.fav.push(u); save(); A.render(); break; }
      case "doc-ladd": { const d = W.S.docs[i]; d.ls = d.ls || []; if (1 + d.ls.length < 20) d.ls.push({ t: "", u: "" }); ui.docOpen[d.id] = true; save(); A.render(); break; }
      case "doc-lmv": { const d = W.S.docs[i]; if (!d) return; const all = [{ t: d.ut || "", u: d.u || "" }].concat(d.ls || []), a = +t.dataset.j + 1, b = a + (+t.dataset.d); if (b < 0 || b >= all.length) return; const x = all[a]; all[a] = all[b]; all[b] = x; d.ut = all[0].t; d.u = all[0].u; d.ls = all.slice(1); ui.docOpen[d.id] = true; save(); A.render(); return; }
      case "doc-ldel": { const d = W.S.docs[i]; d.ls.splice(+t.dataset.j, 1); ui.docOpen[d.id] = true; save(); A.render(); break; }
      case "doc-star": W.S.docs[i].tip = !W.S.docs[i].tip; save(); A.render(); break;
      case "tag-add": { const n = ($("wtg_n").value || "").trim(); if (!n) break; W.S.tags.push({ id: "g" + Date.now(), n, c: +$("wtg_c").value || 0 }); ui.tagOpen = true; save(); A.render(); break; }
      case "tag-mv": if (A.rt.mv(W.S.tags, +t.dataset.i, +t.dataset.d)) { ui.tagOpen = true; save(); A.render(); } break;
      case "tag-del": { const tg = W.S.tags[+t.dataset.i]; if (tg && root.confirm("タグ「" + tg.n + "」を消しますか？（メモは残り、タグだけ外れます）")) { W.S.docs.forEach(d => { if (d.tag === tg.id) d.tag = ""; }); W.S.tags.splice(+t.dataset.i, 1); ui.tagOpen = true; save(); A.render(); } break; }
      case "tip-sort": ui.tipSort = !ui.tipSort; A.render(); break;
      case "tip-auto": if (A.tipsClearOrder) A.tipsClearOrder(); else { W.S.tipOrder = []; save(); } A.render(); break;
      case "tip-mv": {
        const ids = tipList().map(d => d.id), k = ids.indexOf(id), to = k + (+t.dataset.d);
        if (k >= 0 && to >= 0 && to < ids.length) { ids.splice(to, 0, ids.splice(k, 1)[0]); A.work.setTipOrder(ids); A.render(); }
        break;
      }
      case "m-toggle": { const k = J.ds(new Date()) + ":" + id; if (W.S.morning.done[k]) delete W.S.morning.done[k]; else W.S.morning.done[k] = true; save(); A.render(); break; }
      case "m-link": { W.S.morning.done[J.ds(new Date()) + ":" + id] = true; save(); setTimeout(() => A.render(), 120); break; }
      case "m-fold": ui.mornOpen = !ui.mornOpen; A.render(); break;
      case "m-add": W.S.morning.items.push({ id: "m" + Date.now(), t: "", u: "" }); save(); A.render(); break;
      case "m-del": W.S.morning.items.splice(i, 1); save(); A.render(); break;
      case "m-up": if (i > 0) { const a = W.S.morning.items; a.splice(i - 1, 0, a.splice(i, 1)[0]); save(); A.render(); } break;
      case "m-dn": if (i < W.S.morning.items.length - 1) { const a = W.S.morning.items; a.splice(i + 1, 0, a.splice(i, 1)[0]); save(); A.render(); } break;
      case "grp": ui.grp = t.dataset.v; A.render(); break;
      case "mine-add": {
        const n = $("wl_t").value.trim(), u = $("wl_u").value.trim();
        if (!n || !/^https?:\/\//.test(u)) { root.alert("名前と、https:// から始まるURLを入れてください。"); break; }
        W.S.mine.push({ id: "m" + Date.now(), t: n, u, sec: $("wl_s").value }); save(); A.render(); break;
      }
      case "tmemo-new": {
        const tk = W.S.tasks.find(x => x.id === id); if (!tk || !A.memo || !A.memo.create) break;
        const r = A.memo.create("work", tk.t); if (!r) break;
        tk.p = r.id; save(); cl(); A.memo.openDoc(r.src, r.id, true); break;
      }
      case "tmemo-edit": { const tk = W.S.tasks.find(x => x.id === id); if (tk && tk.p && A.memo) { cl(); A.memo.openDoc("work", tk.p, true); } break; }
      case "link-edit": ui.lEdit = !ui.lEdit; A.render(); break;
      case "link-hide": if (root.confirm("「" + (t.dataset.t || "このリンク") + "」を、リンク集から消しますか？\n（いちばん下の「消したリンク」から、元に戻せます）")) { const u = t.dataset.u; if (W.S.hide.indexOf(u) < 0) W.S.hide.push(u); W.S.fav = W.S.fav.filter(x => x !== u); save(); A.render(); } break;
      case "link-show": W.S.hide = W.S.hide.filter(x => x !== t.dataset.u); save(); A.render(); break;
      case "mine-del": if (root.confirm("このリンクを消しますか？")) { W.S.mine = W.S.mine.filter(x => x.id !== id); save(); A.render(); } break;
      case "ics-lesson": {
        const r = lessonIcs($("lc1").checked);
        if (!r.n) { root.alert("書き出せる授業がありません。"); break; }
        try { const el = document.createElement("a"); el.href = URL.createObjectURL(new Blob([r.text], { type: "text/calendar" })); el.download = "jugyo-" + A.st.term.id + ".ics"; el.click(); } catch (x) { root.alert("書き出せませんでした。"); }
        break;
      }
      case "ics": {
        const txt = icsText({ a: $("c1").checked, b: $("c2").checked, c: $("c3").checked, d: $("c4").checked });
        try { const el = document.createElement("a"); el.href = URL.createObjectURL(new Blob([txt], { type: "text/calendar" })); el.download = "shigoto-" + W.S.y + ".ics"; el.click(); } catch (x) { const ta = $("icsx"); ta.style.display = "block"; ta.value = txt; ta.select(); root.alert("自動保存できなかったので、下の欄に出しました。コピーして .ics として保存してください。"); }
        break;
      }
      case "bk-out": exportBackup(); break;
      case "reload": reloadRemote(); break;
      case "bell-reset": W.S.bell = bellMig(null); save(); A.render(); break;
      case "create": W.needCreate = false; W.dirty = true; save(); A.render(); break;
      case "draft-drop": LS.del("jd.draft.work"); W.ask = false; W.draftP = null; W.dirty = false; W.st = "GitHubと同期中"; A.render(); break;
      case "draft-use": W.S = mig(W.draftP); W.draftP = null; W.ask = false; W.needCreate = false; W.dirty = true; save(); A.render(); break;
      case "go-home": { const rd = $("remdlg"); if (rd && rd.open) rd.close(); A.ui.mode = "work"; LS.set("jd.mode", "work"); ui.tab = "home"; A.render(); root.scrollTo(0, 0); break; }
    }
  });
  document.addEventListener("change", e => {
    const t = e.target;
    if (t.id === "wbk") { if (t.files[0]) importBackup(t.files[0]); t.value = ""; return; }
    const c = t.dataset && t.dataset.wchg; if (!c) return;
    const id = t.dataset.id, i = +t.dataset.i;
    switch (c) {
      case "tg": toggle(id, +t.dataset.m); break;
      case "cc": { const tk = W.S.tasks.find(x => x.id === id), k = ck(tk, i); if (W.S.cd[k]) delete W.S.cd[k]; else W.S.cd[k] = true; save(); break; }
      case "mk": W.S.tasks.find(x => x.id === id).k = t.value; save(); if (A.ui.mode === "work") A.render(); break;
      case "doc-tag": W.S.docs[i].tag = t.value; save(); break;
      case "tag-c": { const tg = W.S.tags[i]; if (tg) { tg.c = +t.value || 0; ui.tagOpen = true; save(); A.render(); } break; }
      case "doc-go": W.S.docs[i].go = t.value; save(); break;
      case "grade": W.S.g = t.dataset.v; save(); break;
      case "role": { const v = t.dataset.v; W.S.roles = W.S.roles.includes(v) ? W.S.roles.filter(x => x !== v) : W.S.roles.concat(v); save(); break; }
      case "bell": {
        const m = /^(\d{1,2}):(\d{2})$/.exec(t.value); if (!m) break;
        const v = +m[1] * 60 + +m[2], k = t.dataset.k, b = W.S.bell;
        if (k === "yo" || k === "gj" || k === "gh") b[k] = v; else { const i = +k[1], e = k[2] === "e"; b.p[i][e ? 1 : 0] = v; if (b.p[i][1] <= b.p[i][0]) { root.alert("終わりの時刻は、始まりより後にしてください。"); b.p[i] = BDEF.p[i].slice(); } }
        save(); A.render(); break;
      }
      case "m-weekend": W.S.morning.weekend = t.checked; save(); break;
      case "favonly": ui.fav = t.checked; A.render(); break;
    }
  });
  document.addEventListener("input", e => {
    const t = e.target, f = t.dataset && t.dataset.wf; if (!f) return;
    const i = +t.dataset.i;
    if (f === "m-t" || f === "m-u") { W.S.morning.items[i][f === "m-t" ? "t" : "u"] = t.value.trim(); save(); return; }
    if (f === "dq") { ui.dq = t.value; const r = $("wdocs"); if (r) r.innerHTML = docList(); return; }
    if (f === "lq") { ui.q = t.value; const r = $("wres"); if (r) r.innerHTML = linkResults(); return; }
    if (f === "tag-n") { const tg = W.S.tags[i]; if (tg) { tg.n = t.value; save(); } return; }
    if (f === "doc-t") { W.S.docs[i].t = t.value; const sm = t.closest(".wdoc"); if (sm) sm.querySelector(".wdt").textContent = t.value || "（無題）"; } else if (f === "doc-b") W.S.docs[i].b = t.value; else if (f === "doc-u") W.S.docs[i].u = t.value; else if (f === "doc-ut") W.S.docs[i].ut = t.value; else if (f === "doc-lt") W.S.docs[i].ls[+t.dataset.j].t = t.value; else if (f === "doc-lu") W.S.docs[i].ls[+t.dataset.j].u = t.value;
    save();
  });

  document.addEventListener("toggle", e => { const d = e.target; if (d && d.classList && d.classList.contains("wdoc")) { if (d.open) ui.docOpen[d.dataset.id] = true; else delete ui.docOpen[d.dataset.id]; } }, true);
  A.work.load = load;
  load();
})(window);
