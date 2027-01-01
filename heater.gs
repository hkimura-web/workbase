/**
 * THE WORKBASE「ヒーターの切り忘れ」を、スマホ（メール）に知らせるGAS（Google Apps Script）
 *
 * ワークベースを開いていないとき・パソコンを閉じたあとでも、メールが届きます。
 *
 * 動き方
 *   5分ごとに、このスクリプトが動きます（外で動くのは一瞬です）。次の条件が全部そろったときだけ、自分あてにメールを送ります。
 *     ・ワークベースで、ヒーターの確認が「確認中」になっている（勤怠の設定 → 今日から始める）
 *     ・設定した時刻（はじめは18:00）を過ぎている ／ 平日（土日は「土日も確認する」を入れたときだけ）
 *     ・今日の「切った」が、まだ記録されていない
 *   送る時刻は、画面と同じ順番です。 18:00 → 18:20 → 18:40 → そのあとは5分ごと（20:30まで）
 *   ワークベースで「切った」を押すと、メールは止まります（記録がGitHubに入ってから、数分かかることがあります）。
 *
 * はじめの設定（1回だけ）
 *   1. https://script.google.com で「新しいプロジェクト」を作り、このファイルの中身を、すべて貼り付けて保存
 *   2. 上の関数の選択欄で「testHeaterMail」を選んで「実行」→ 最初は、権限の許可の画面が出ます（許可する）→ メールが届けばOK
 *   3. 「setupHeaterTrigger」を選んで「実行」→ これで、5分ごとの自動実行が始まります
 *   4. ワークベースの「勤怠 → 設定 → ヒーターの確認」で、「今日から始める」を押す（始めないと、メールは送られません）
 *
 * 鍵（GH_TOKEN）が1つ要ります。ワークベースのデータは、非公開のリポジトリ（workbase-data）に置いてあるので、読む許可が必要です。
 *   ・GitHubでトークンを作る：Fine-grained token → Repository access は「Only select repositories」で workbase-data だけ
 *     → Permissions は Contents を「Read-only」（読むだけ。書く権限は付けない）
 *   ・Apps Script の「プロジェクトの設定 → スクリプト プロパティ」に、名前 GH_TOKEN で、そのトークンを入れる
 *   ・読めなかった日は、「読めませんでした」というメールが、1日1通だけ届きます（黙って止まらないように）
 */

/* ===== 設定（ここだけ書き換える） ===== */
const HCONF = {
  GH_OWNER: 'hkimura-web',
  GH_REPO: 'workbase-data',   // データを置いている、非公開のリポジトリ
  GH_BRANCH: 'main',
  GH_PATH: 'data/kintai.json',
  APP_URL: 'https://hkimura-web.github.io/workbase/',   // メールに付ける、ワークベースのアドレス
  TO: '',                       // 空のままなら、このスクリプトを持つGoogleアカウントのメールあて。ほかのアドレスにしたいときだけ入れる
  TZ: 'Asia/Tokyo',
  AT_DEFAULT: '18:00',          // ワークベースから読めなかったときの、はじめの時刻
  STEPS: [0, 20, 40],           // 1通目・2通目・3通目を送る、「はじめの時刻」からの分
  THEN_EVERY: 5,                // そのあとは、何分ごとか
  STOP_AT: '20:30',             // この時刻を過ぎたら、もう送らない
};

/* ============ 5分ごとに動く本体 ============ */
function heaterCheck() {
  const now = new Date();
  const today = Utilities.formatDate(now, HCONF.TZ, 'yyyy-MM-dd');
  const hm = Utilities.formatDate(now, HCONF.TZ, 'HH:mm');
  // 朝早い・夜遅い時間は、読みに行かずに終わる（動く時間を節約）
  if (hm < '06:00' || hm > HCONF.STOP_AT) return;

  const H = readHeat_();
  if (H === undefined) { console.warn('ワークベースのデータを読めませんでした'); if (hm >= HCONF.AT_DEFAULT) warnUnreadable_(today, hm); return; }
  if (!H) return;                                      // ヒーターの記録がまだない
  if (!H.on) return;                                   // 確認していない季節
  if (H.from && today < H.from) return;
  if (H.to && today > H.to) return;
  if (H.done && H.done[today]) return;                 // 切った（または、使っていない）と記録済み
  const dow = Number(Utilities.formatDate(now, HCONF.TZ, 'u')) % 7;   // 日=0 … 土=6
  if (H.no && H.no.indexOf(today) >= 0) return;        // カレンダーで「出さない」にした日
  const forced = !!(H.yes && H.yes.indexOf(today) >= 0);   // カレンダーで「出す」にした日（土日でも）
  if (!forced && !H.wk && (dow === 0 || dow === 6)) return;   // 土日は、お休み
  const at = /^\d{1,2}:\d{2}$/.test(H.at || '') ? H.at : HCONF.AT_DEFAULT;
  const atMin = toMin_(at), nowMin = toMin_(hm);
  if (nowMin < atMin) return;

  // きょう何通目か、から、次に送る時刻を決める
  const props = PropertiesService.getScriptProperties();
  let n = props.getProperty('day') === today ? Number(props.getProperty('n') || 0) : 0;
  const lastStep = HCONF.STEPS[HCONF.STEPS.length - 1];
  const nextAt = atMin + (n < HCONF.STEPS.length ? HCONF.STEPS[n] : lastStep + (n - HCONF.STEPS.length + 1) * HCONF.THEN_EVERY);
  if (nowMin < nextAt) return;

  n += 1;
  props.setProperties({ day: today, n: String(n) });
  sendMail_(n, hm);
}

/** ヒーターの記録を読む。読めたら中身（なければ空の記録）、読めなかったら undefined */
function readHeat_() {
  try {
    const tok = PropertiesService.getScriptProperties().getProperty('GH_TOKEN');
    if (!tok) return undefined;
    const url = 'https://api.github.com/repos/' + HCONF.GH_OWNER + '/' + HCONF.GH_REPO + '/contents/' + HCONF.GH_PATH + '?ref=' + encodeURIComponent(HCONF.GH_BRANCH) + '&t=' + Date.now();
    const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github.raw+json', 'X-GitHub-Api-Version': '2022-11-28' } });
    if (res.getResponseCode() !== 200) return undefined;
    return JSON.parse(res.getContentText()).heat || null;
  } catch (e) { return undefined; }
}

/** 読めなかったことを、1日1通だけメールで知らせる（知らないうちに、メールが止まらないように） */
function warnUnreadable_(today, hm) {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('warnDay') === today) return;
  props.setProperty('warnDay', today);
  const to = HCONF.TO || Session.getEffectiveUser().getEmail();
  MailApp.sendEmail(to, '⚠【ヒーター】ワークベースのデータを読めませんでした（' + hm + '）',
    'ヒーターの確認のために、ワークベースのデータ（' + HCONF.GH_PATH + '）を読もうとしましたが、読めませんでした。\n' +
    'このままだと、切り忘れのメールが届きません。\n\n' +
    '確かめること：\n・Apps Script のスクリプト プロパティに GH_TOKEN が入っているか\n・そのトークンが、' + HCONF.GH_REPO + ' の Contents を読めるか（期限切れでないか）\n\n' +
    '今日は、ヒーターの切り忘れに、自分で気をつけてください。');
}

function sendMail_(n, hm) {
  const to = HCONF.TO || Session.getEffectiveUser().getEmail();
  const subject = '🔥【ヒーター】切りましたか？（' + hm + '・' + n + '回目）';
  const body = [
    '帰る前に、ヒーターのスイッチを、必ず切ってください。',
    '',
    '切ったら、ワークベースを開いて、「切った」を押してください。押すと、このメールは止まります。',
    HCONF.APP_URL,
    '',
    '（' + n + '回目のお知らせです。20:30までに、記録がないと、5分ごとに送ります）',
  ].join('\n');
  MailApp.sendEmail(to, subject, body);
}

const toMin_ = s => { const p = s.split(':'); return Number(p[0]) * 60 + Number(p[1]); };

/* ============ 最初に1回だけ動かすもの ============ */

/** 5分ごとの自動実行を登録します（最初に1回だけ。何度押しても、重ならないようにしてあります） */
function setupHeaterTrigger() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'heaterCheck').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('heaterCheck').timeBased().everyMinutes(5).create();
  console.log('5分ごとの自動実行を登録しました');
}

/** メールが届くかの、試し送りです（最初に1回、押して確かめてください。ワークベースの状態は見ません） */
function testHeaterMail() {
  sendMail_(0, Utilities.formatDate(new Date(), HCONF.TZ, 'HH:mm'));
  console.log('試しのメールを送りました');
}

/** いま、ワークベースの「ヒーター確認」の状態を、読めるかの確認です */
function showHeaterState() {
  console.log(JSON.stringify(readHeat_()));
}

/** 自動実行を止めます（シーズンが終わったら、止めておいてもかまいません） */
function removeHeaterTrigger() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'heaterCheck').forEach(t => ScriptApp.deleteTrigger(t));
  console.log('自動実行を止めました');
}
