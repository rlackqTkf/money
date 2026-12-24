'use strict';
/* =========================== 저장소 · 상태 =========================== */
var APP_VER = '2026-12-24';    // 앱을 고칠 때마다 올려요
var RECV_VER = '2026-12-24';   // 지금 가장 새 Code.gs의 VERSION. 설정에서 수신기가 최신인지 알려 줘요
var LS = {
  get: function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
};
var NOW = new Date();
var TODAY = ymd(NOW);
var S = {
  conf: LS.get('gb.conf', null),
  demo: false,
  data: null,
  syncedAt: '',
  loading: false,
  error: '',
  tab: 'home',
  ym: TODAY.slice(0, 7),
  sel: 0,
  filter: 'all',
  sortKey: 'date',
  sortDir: 'desc',
  q: '',
  searchOpen: false,
  pickerOpen: false,
  pickYear: NOW.getFullYear(),
  sheet: null,
  dismissed: LS.get('gb.dismissed', []),
  alerts: [],                         // 수신기가 읽지 못한 알림
  ver: null,                          // 수신기 버전 (null 아직 모름 · '' 버전 표시가 없던 예전 것)
  stuck: '',                          // 저장이 밀린 까닭
  failed: LS.get('gb.failed', [])     // 끝내 저장하지 못한 것 (사용자가 확인할 때까지 보여요)
};

/* =========================== 작은 도구 =========================== */
function p2(n) { n = Number(n); return n < 10 ? '0' + n : String(n); }
function ymd(d) { return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
function fmt(n) { n = Math.round(Number(n) || 0); return (n < 0 ? '-' : '') + String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
function won(n) { return fmt(n) + '원'; }
function num(v) { if (typeof v === 'number') return v; var s = String(v == null ? '' : v).replace(/[^0-9.-]/g, ''); return s ? Number(s) : 0; }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function md(date) { return date.slice(5, 7) + '.' + date.slice(8, 10); }
function dotted(date) { return date.slice(0, 4) + '.' + md(date); }
var WK = ['일', '월', '화', '수', '목', '금', '토'];
function dow(date) { return new Date(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)).getDay(); }
function addDays(date, n) { var d = new Date(date + 'T00:00:00'); d.setDate(d.getDate() + n); return ymd(d); }
function dayGap(a, b) { return Math.round(Math.abs(new Date(a + 'T00:00:00') - new Date(b + 'T00:00:00')) / 864e5); }
function monthOf(ym) { return +ym.slice(5, 7) + '월'; }
/** 달이 바뀌고 열흘 동안은 지난달 것도 같이 확인해요 (월말에 나갈 돈은 다음 달 초가 돼야 안 나간 걸 알 수 있어요) */
function checkMonths() { var ym = TODAY.slice(0, 7); return +TODAY.slice(8, 10) <= 10 ? [shiftYM(ym, -1), ym] : [ym]; }
function daysIn(ym) { return new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate(); }
function shiftYM(ym, d) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7) + d; while (m < 1) { m += 12; y--; } while (m > 12) { m -= 12; y++; } return y + '-' + p2(m); }
function isTrue(v) { return v === true || v === 'TRUE' || v === 'true'; }
function normWhen(s) {
  var m = String(s || '').match(/(\d{4})[-.](\d{1,2})[-.](\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (!m) return TODAY + ' 00:00';
  return m[1] + '-' + p2(m[2]) + '-' + p2(m[3]) + ' ' + p2(m[4] || 0) + ':' + (m[5] || '00');
}
var ICON = {
  gear: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/></svg>',
  home: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>',
  list: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
  wallet: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="14" rx="2"/><path d="M16 14h2M3 10h18"/></svg>',
  target: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/></svg>',
  left: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>',
  right: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>',
  search: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  plus: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  refresh: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg>'
};

/* =========================== 데이터 해석 =========================== */
var CAT_BG = {
  '식비': '#FFF4EC', '카페': '#F8F1EA', '교통': '#EAF6F0', '쇼핑': '#EEF2FF', '생활': '#F3F0FF',
  '주거': '#E7F5FF', '통신': '#E7F5FF', '구독': '#E7F5FF', '보험': '#E7F5FF',
  '이체': '#F1F3F5', '저축': '#FFF0F6', '경조사': '#FFF0F6', '경조사 수입': '#E8EFFE', '급여': '#E8EFFE', '기타 수입': '#E8EFFE', '확인 필요': '#FFF4E6', '취소': '#F1F3F5', '정산': '#EAF6F0'
};
var ASSET_EMOJI = { '현금': '💵', '예금': '🏦', '적금': '🐷', '주식': '📈', '코인': '🪙', '연금': '🌱', '보험': '🛡️', '기타': '📦' };
function table(name) { return (S.data && S.data[name]) || []; }
function categories(kind) {
  return table('카테고리').filter(function (c) { return c['이름'] && (!kind || c['구분'] === kind); })
    .sort(function (a, b) { return num(a['정렬']) - num(b['정렬']); });
}
function catEmoji(name) {
  if (name === '이체') return '🔁';
  if (name === '저축') return '🐷';
  if (name === '확인 필요') return '❓';
  if (name === '취소') return '↩️';
  if (name === '정산') return '🤝';
  var c = table('카테고리').filter(function (x) { return x['이름'] === name; })[0];
  return c && c['이모지'] ? esc(c['이모지']) : '💬';   // 이모지 칸에 기호가 들어가도 화면 코드로 읽히지 않게
}
function catBg(name) { return CAT_BG[name] || '#F1F3F5'; }
function assets() { return table('자산').filter(function (a) { return a.id && !isTrue(a['숨김']); }).sort(function (a, b) { return num(a['정렬']) - num(b['정렬']); }); }
function assetById(id) { return table('자산').filter(function (a) { return a.id === id; })[0]; }
function normTx(r) {
  var when = normWhen(r['거래일시']);
  var memo = String(r['메모'] || '');
  var t = {
    id: String(r.id), when: when, date: when.slice(0, 10), time: when.slice(11, 16), ym: when.slice(0, 7), day: +when.slice(8, 10),
    type: String(r['유형'] || '확인 필요'), amt: num(r['금액']), name: String(r['가맹점'] || ''), cat: String(r['카테고리'] || ''),
    reason: String(r['분류근거'] || ''), via: String(r['결제수단명'] || ''), payId: String(r['결제수단ID'] || ''),
    inst: num(r['할부개월']), instNo: num(r['할부회차']), link: String(r['연결거래ID'] || ''), assetId: String(r['자산ID'] || ''),
    memo: memo, auto: r['원본행'] !== '' && r['원본행'] != null, deleted: isTrue(r['삭제됨']),
    cum: r['알림누적금액'] === '' || r['알림누적금액'] == null ? null : num(r['알림누적금액'])
  };
  t.fullCanceled = /(^|\s)취소됨/.test(memo) && !/부분 취소됨/.test(memo);
  t.partCanceled = /부분 취소됨/.test(memo);
  t.partCancel = t.type === '취소' && /^부분 취소/.test(memo);
  var sm = /(^|\/ )정산:(t\d+)/.exec(memo); t.settleOf = t.type === '정산' && sm ? sm[2] : '';
  var fm = /(^|\/ )고정:([\w-]+)(?:@(\d{4}-\d\d))?/.exec(memo); t.fixedOf = fm ? fm[2] : ''; t.fixedYm = fm && fm[3] || '';   // '@2026-12'는 그 달 몫이라는 표시
  if (t.inst > 1 && (t.type === '지출' || t.type === '확인 필요')) { t.share = Math.floor(t.amt / t.inst); t.instNo = 1; }
  return t;
}
/** 실제로 시트에 있는 거래만 */
function realTx() {
  var list = table('거래').map(normTx).filter(function (t) { return !t.deleted; });
  // 부분 취소는 원래 결제 날짜에서 빼요(카드사·쇼핑앱 내역과 같게). 다 합쳐 결제액 이상이면 전액 취소로 봐요
  var byId = {}, cut = {};
  list.forEach(function (t) { byId[t.id] = t; });
  list.forEach(function (t) {
    if (!t.partCancel || !t.link || !byId[t.link]) return;
    cut[t.link] = (cut[t.link] || 0) + t.amt; t.cutApplied = true;
  });
  Object.keys(cut).forEach(function (id) {
    var o = byId[id];
    if (o.share != null) return;   // 할부 결제의 부분 취소는 예전처럼 취소 날짜에서 빼요
    if (cut[id] >= o.amt) { o.fullCanceled = true; o.partCanceled = false; }
    else { o.cutAmt = cut[id]; o.partCanceled = true; }
  });
  list.forEach(function (t) { if (t.cutApplied && byId[t.link].share != null) t.cutApplied = false; });
  // 정산: 같이 먹고 내가 결제한 뒤 받은 돈은 그 결제에서 빼요(카드 실적은 그대로)
  list.forEach(function (t) {
    var o = t.settleOf && byId[t.settleOf];
    if (!o || o.share != null || !(o.type === '지출' || o.type === '확인 필요')) return;
    o.settledAmt = (o.settledAmt || 0) + t.amt; (o.settlers = o.settlers || []).push(t);
    t.settleTo = o;
  });
  list.forEach(function (t) { if (t.settledAmt && !t.fullCanceled && t.amt - (t.cutAmt || 0) - t.settledAmt <= 0) t.settledFull = true; });
  return list;
}
/** 할부는 산 달부터 n개월 동안 매달 나눠서 보여 줘요. 2회차부터는 화면에서만 만드는 줄이에요 */
function allTx() {
  var real = realTx(), out = real.slice();
  real.forEach(function (t) {
    if (t.share == null || t.fullCanceled) return;
    for (var k = 2; k <= t.inst; k++) {
      var ym = shiftYM(t.ym, k - 1), day = Math.min(t.day, daysIn(ym)), date = ym + '-' + p2(day);
      out.push(Object.assign({}, t, {
        id: t.id + '#' + k, virtual: true, origId: t.id, when: date + ' ' + t.time, date: date, ym: ym, day: day,
        instNo: k, amt: k === t.inst ? t.amt - t.share * (t.inst - 1) : t.share, share: null, cum: null, auto: false
      }));
    }
  });
  return out;
}
function txById(id) { id = String(id).split('#')[0]; return realTx().filter(function (t) { return t.id === id; })[0]; }
/** 카드 실적·누락 점검용: 할부도 산 날 전액 */
function fullSpend(t) {
  if ((t.type === '지출' || t.type === '확인 필요') && !t.fullCanceled) return t.amt - (t.cutAmt || 0);
  if (t.partCancel) return t.cutApplied ? 0 : -t.amt;
  return 0;
}
/** 지출 합계에 들어가는 금액: 취소된 결제는 빼고, 부분 취소는 차감, 할부는 이달 몫만 */
function spendOf(t) {
  if (t.share != null && !t.fullCanceled) return t.share;
  if ((t.type === '지출' || t.type === '확인 필요') && !t.fullCanceled) return Math.max(0, t.amt - (t.cutAmt || 0) - (t.settledAmt || 0));
  if (t.partCancel) return t.cutApplied ? 0 : -t.amt;
  return 0;
}
function amtText(t) {
  if (!t.amt && t.type === '확인 필요') return '금액 없음';
  if (t.share != null) return '-' + won(t.share);
  if (t.settledFull) return '-' + won(t.amt);
  if ((t.cutAmt || t.settledAmt) && !t.fullCanceled) return '-' + won(Math.max(0, t.amt - (t.cutAmt || 0) - (t.settledAmt || 0)));
  if (t.type === '정산') return '+' + won(t.amt);
  if (t.type === '수입' || t.type === '취소') return '+' + won(t.amt);
  if (t.type === '이체' || t.type === '저축') return won(t.amt);
  return '-' + won(t.amt);
}
function amtColor(t) {
  if (t.fullCanceled || t.settledFull || t.type === '취소') return '#8B95A1';
  if (t.type === '정산') return '#0F7B55';
  if (t.type === '수입') return '#1F4FC7';
  if (t.type === '이체') return '#6B7684';
  if (t.type === '저축') return '#0F7B55';
  if (t.type === '확인 필요') return '#8A4B00';
  return '#191F28';
}
function txIcon(t) {
  if (t.type === '저축') { var a = assetById(t.assetId); return a ? (ASSET_EMOJI[a['종류']] || '🐷') : '🐷'; }
  if (t.type === '이체' || t.type === '확인 필요' || t.type === '취소') return catEmoji(t.type);
  return catEmoji(t.cat);
}
function txBg(t) { return catBg(t.type === '지출' || t.type === '수입' ? t.cat : t.type); }
function tagOf(t) {
  if (t.fullCanceled) return ['취소됨 · 취소 내역과 연결', '#F1F3F5', '#4E5968'];
  if (t.settledAmt) return [(t.settledFull ? '정산 완료 · 받은 돈 ' : '정산 받음 ') + won(t.settledAmt) + (t.cutAmt ? ' · 취소 ' + won(t.cutAmt) : '') + ' · 원래 ' + won(t.amt), '#EAF6F0', '#0F7B55'];
  if (t.type === '정산') return [t.settleTo ? md(t.settleTo.date) + ' ' + t.settleTo.name + ' 정산' : '연결한 결제를 못 찾았어요 · 눌러서 다시 고르기', '#EAF6F0', '#0F7B55'];
  if (t.partCanceled) return [t.cutAmt ? '부분 취소 ' + won(t.cutAmt) + ' · 원래 ' + won(t.amt) : '부분 취소됨', '#F1F3F5', '#4E5968'];
  if (t.type === '취소') { var o = t.link ? txById(t.link) : null; return [o ? md(o.date) + ' 결제와 자동 연결' : '원래 결제를 못 찾았어요', '#F1F3F5', '#4E5968']; }
  if (t.type === '확인 필요') return [/해석 실패/.test(t.reason) ? '알림 형식이 낯설어요 · 눌러서 정리' : /^해외 결제/.test(t.reason) ? (!t.amt ? '해외 결제 · 눌러서 원화 금액 넣기' : /누적금액으로/.test(t.reason) ? '해외 결제 · 금액은 카드 누적금액으로 계산 · 눌러서 분류' : '해외 결제 · 눌러서 분류') : '처음 보는 가맹점 · 눌러서 분류', '#FFF4E6', '#8A4B00'];
  if (t.type === '저축') { var a = assetById(t.assetId); return [(a ? a['이름'] : '자산') + ' 잔액 +', '#E6F7F0', '#0F7B55']; }
  if (t.inst > 1) { var o2 = t.virtual ? txById(t.origId) : t; return [t.inst + '개월 할부 · ' + (t.instNo || 1) + '/' + t.inst + '회차 · 총 ' + won(o2 ? o2.amt : t.amt), '#EEF2FF', '#3730A3']; }
  return null;
}
function relDay(date) {
  if (date === TODAY) return '오늘';
  var y = new Date(NOW); y.setDate(y.getDate() - 1);
  if (date === ymd(y)) return '어제';
  return md(date);
}
function txRow(t, withDate) {
  var tg = tagOf(t);
  var meta = (withDate ? relDay(t.date) + ' · ' : '') + (t.via || '직접 입력') + ' · ' + t.time;
  if (t.type === '지출' || t.type === '수입') meta += ' · ' + t.cat;
  return '<button class="txrow" data-a="openTx" data-v="' + esc(t.id) + '" style="opacity:' + (t.fullCanceled || t.settledFull ? '.7' : '1') + '">' +
    '<span class="ico" aria-hidden="true" style="background:' + txBg(t) + '">' + txIcon(t) + '</span>' +
    '<span class="txmain"><span class="txname">' + esc(t.name || '(이름 없음)') + '</span><span class="txmeta">' + esc(meta) + '</span>' +
    (tg ? '<span class="tag" style="background:' + tg[1] + ';color:' + tg[2] + '">' + esc(tg[0]) + '</span>' : '') + '</span>' +
    '<span class="amt" style="color:' + amtColor(t) + ';text-decoration:' + (t.fullCanceled || t.settledFull ? 'line-through' : 'none') + '">' + amtText(t) + '</span></button>';
}

/* =========================== API =========================== */
/** 오류의 종류. net: 답을 못 받음(들어갔는지 모름) · busy: 차례가 안 옴(안 들어감) · auth: 비밀키가 다름 · server: 수신기가 거절 */
function apiErr(kind, msg) { var e = new Error(msg); e.kind = kind; return e; }
function api(action, payload) {
  if (S.demo) return Promise.resolve(demoApi(action, payload || {}));
  var body = Object.assign({}, payload || {}, { key: S.conf.key, action: action });   // 비밀키가 항상 마지막에 들어가서 덮이지 않게
  var ctl = window.AbortController ? new AbortController() : null, timer = setTimeout(function () { if (ctl) ctl.abort(); }, 60000);
  return fetch(S.conf.url, { method: 'POST', body: JSON.stringify(body), redirect: 'follow', signal: ctl ? ctl.signal : undefined })
    .then(function (r) { if (!r.ok) throw apiErr('net', '구글 서버가 응답하지 않아요 (' + r.status + ')'); return r.text(); })
    .then(function (s) { clearTimeout(timer); return s; }, function (e) {
      clearTimeout(timer);
      throw e.kind ? e : apiErr('net', navigator.onLine === false ? '인터넷이 끊겨 있어요' : '구글 서버에 연결하지 못했어요');
    })
    .then(function (s) {
      var j; try { j = JSON.parse(s); } catch (e) { throw apiErr('net', '수신기가 아닌 다른 답이 왔어요'); }
      if (j && j.ok !== false) return j;
      var m = (j && j.error) || '알 수 없는 오류';
      throw m === 'unauthorized' ? apiErr('auth', '비밀키가 맞지 않아요') : apiErr(j && j.busy ? 'busy' : 'server', m);
    });
}
function load(silent) {
  if (!S.conf && !S.demo) return;
  S.loading = true; if (!silent) render();
  var mark = doneN, conf = S.conf, began = ++tick;
  return api('load').then(function (j) {
    S.loading = false;
    if (S.conf !== conf) return;
    if (mark !== doneN) return scheduleSync(300);   // 불러오는 사이에 저장이 끝났으면 받은 내용은 그 저장 전 것이라 다시 불러와요
    S.data = j.data; S.syncedAt = j.time || ''; S.error = ''; S.alerts = j.alerts || []; S.ver = j.ver || '';
    if (!S.demo) { replay(began); saveCache(); }
    if (!waiting().length) retryN = 0;
    render(true); pump();
  }).catch(function (e) {
    S.loading = false;
    if (S.conf !== conf) return;
    S.error = e.message || String(e); render(true);
    if (e.kind !== 'auth') retryLater();
  });
}
function saveCache() { LS.set('gb.cache', { data: S.data, time: S.syncedAt, alerts: S.alerts, ver: S.ver }); }
function readCache() { var c = LS.get('gb.cache', null); if (c) { S.data = c.data; S.syncedAt = c.time; S.alerts = c.alerts || []; S.ver = c.ver == null ? null : c.ver; } }

/* ---------- 저장 ----------
 * 화면에 먼저 반영하고, 시트에는 뒤에서 하나씩 순서대로 보내요.
 * 보낼 것은 휴대폰에 적어 둬서(gb.queue) 앱을 닫거나 인터넷이 끊겨도 다음에 이어서 보내요. 시트가 받았다고 답해야 목록에서 지워요.
 * 답을 못 받은 저장은 들어갔는지 알 수 없어서(again), 그 뒤에 시트를 새로 불러와 이미 들어갔는지 보고 나서 다시 보내요. */
var OUT = LS.get('gb.queue', []), sending = false, tick = 1, doneN = 0, syncTimer = null, retryTimer = null, retryN = 0;
if (!Array.isArray(OUT)) OUT = [];
OUT.forEach(function (j) { j.again = 1; });   // 지난번에 보내다 앱이 닫혔을 수 있어요
var ID_PREFIX = { '자산': 'a_', '부채': 'd_', '고정항목': 'f_', '목표': 'g_', '계좌카드': 'x_' };
var NO_RETRY = /찾을 수 없어요|꼭 필요해요|골라주세요|넣어주세요|알 수 없는 요청|고칠 수 없는|지울 수 없는|탭이 없어요/;   // 다시 보내도 똑같이 거절될 답
function commit(action, payload, msg) {
  if (action === 'saveRow' && ID_PREFIX[payload.table] && !payload.row.id && !payload.match) payload.row.id = ID_PREFIX[payload.table] + Date.now().toString(36) + Math.floor(Math.random() * 90 + 10);
  if (action === 'addTx' && payload.tx && !payload.tx.id) { var w = String(payload.tx['거래일시'] || ''); payload.tx.id = 't' + w.replace(/\D/g, '') + Math.floor(Math.random() * 9000 + 1000); }
  var copy = JSON.parse(JSON.stringify(payload));
  if (!S.demo) { OUT.push({ rid: Date.now().toString(36) + Math.random().toString(36).slice(2, 10), a: action, p: copy, to: S.conf.url, tries: 0 }); saveOut(); }
  var res = applyHere(action, payload);
  if (!S.demo) saveCache();
  if (msg) toast(msg + (res && res.applied ? ' · 같은 가맹점 ' + res.applied + '건도 함께 분류했어요' : ''));
  pump();
  return res;
}
/** 화면에 먼저 반영. 다른 기기에서 지운 줄이면 화면에는 못 얹어요 (시트에는 보내요) */
function applyHere(action, payload) { try { return demoApi(action, JSON.parse(JSON.stringify(payload))); } catch (e) { return null; } }
function saveOut() {
  if (!OUT.length) return LS.del('gb.queue');
  if (!LS.set('gb.queue', OUT)) { LS.del('gb.cache'); LS.set('gb.queue', OUT); }   // 자리가 모자라면 다시 받을 수 있는 임시 저장본부터 지워요
}
/** 지금 연결한 시트로 보낼 저장들 */
function waiting() { return S.conf && !S.demo ? OUT.filter(function (j) { return j.to === S.conf.url; }) : []; }
function dropJob(job) { OUT = OUT.filter(function (j) { return j.rid !== job.rid; }); saveOut(); }
function giveUp(job, why) {
  var p = job.p, t = p.tx || table('거래').filter(function (r) { return r.id === p.id; })[0], row = p.row || p.match || {};
  S.failed = S.failed.concat([{ what: t ? (t['가맹점'] || '내역') + ' ' + won(num(t['금액'])) : [p.table || '자산 잔액', row['이름'] || row['패턴'] || ''].join(' ').trim(), why: String(why).replace(/: ?t\d+$/, '') }]).slice(-20);
  LS.set('gb.failed', S.failed); dropJob(job); doneN++;
}
function pump() {
  if (sending) return;
  var job = waiting()[0];
  if (!job) return;
  if (job.again) { if (!S.loading) load(true); return; }
  sending = true; clearTimeout(retryTimer);
  api(job.a, Object.assign({}, job.p, { rid: job.rid })).catch(function (e) {
    if (/^delete/.test(job.a) && !job.p.restore && /찾을 수 없어요/.test(e.message)) return;   // 이미 없는 줄을 지우려던 거면 된 거예요
    throw e;
  }).then(function () {
    var was = S.stuck;
    sending = false; dropJob(job); doneN++; retryN = 0; S.stuck = '';
    if (waiting().length) pump(); else scheduleSync();
    if (was) render(true);
  }, function (e) {
    sending = false; job.tries++;
    if (e.kind === 'server' && (NO_RETRY.test(e.message) || job.tries >= 6)) {   // 계속 거절되면 뒤에 밀린 것까지 막히지 않게 빼고 알려요
      giveUp(job, e.message); render(true);
      if (waiting().length) pump(); else scheduleSync(0);
      return;
    }
    if (e.kind !== 'busy') job.again = ++tick;
    saveOut(); S.stuck = e.message; render(true);
    if (e.kind !== 'auth') retryLater();
  });
}
/** 조금씩 간격을 늘리며 다시 해요. 화면이 꺼져 있으면 다시 켤 때 이어서 해요 */
function retryLater() { clearTimeout(retryTimer); retryTimer = setTimeout(retry, [3, 8, 20, 60, 180][Math.min(retryN++, 4)] * 1000); }
/** 못 보낸 저장이 있으면 이어서 보내고, 새로고침만 실패했으면 다시 불러와요 */
function retry() {
  if (document.visibilityState === 'hidden' || !S.conf || S.demo) return;
  if (waiting().length) pump(); else if (S.error && !S.loading) load(true);
}
/** 새로 받은 시트 내용 위에 아직 못 보낸 저장을 다시 얹어요. 이미 들어간 건 목록에서 지워요. began: 이 내용을 불러오기 시작한 순서 */
function replay(began) {
  var list = waiting(), now = sending ? list[0] : null;   // 지금 보내는 중인 것은 답이 올 때까지 그대로 둬요
  list.forEach(function (job) {
    if (landed(job)) { if (job !== now) dropJob(job); return; }
    applyHere(job.a, job.p);
    if (job.again && job.again < began) job.again = 0;
  });
  if (!waiting().length) S.stuck = '';
  saveOut();
}
function landed(job) {
  var p = job.p, has = function (t, key) { var ks = Object.keys(key || {}); return ks.length > 0 && table(t).some(function (r) { return ks.every(function (k) { return String(r[k]) === String(key[k]); }); }); };
  var tx = function (id) { return table('거래').some(function (r) { return r.id === id && !isTrue(r['삭제됨']); }); };
  if (job.a === 'addTx') return tx(p.tx.id);
  if (job.a === 'deleteTx') return !p.restore && !tx(p.id);
  if (job.a === 'deleteRow') return !has(p.table, p.match);
  if (job.a === 'saveRow' && p.match) {
    var to = {}; Object.keys(p.match).forEach(function (k) { to[k] = p.row[k]; });   // 이름 바꾸기: 옛 이름이 어디에도 안 남아야 다 된 거예요
    var from = p.table === '카테고리' && p.match['이름'];
    return !has(p.table, p.match) && has(p.table, to) && !(from && S.ver && ['거래', '분류규칙', '고정항목'].some(function (t) { return has(t, { '카테고리': from }); }));
  }
  return false;
}
function scheduleSync(ms) {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(function () { if (sending) return scheduleSync(700); load(true); }, ms == null ? 1200 : ms);
}
/** 저장하고 창 닫기 */
function finish(action, payload, msg) { commit(action, payload, msg); S.sheet = null; render(); }
window.addEventListener('online', function () { retryN = 0; retry(); });

/* =========================== 견본 데이터 =========================== */
function demoData() {
  var y = TODAY.slice(0, 7), d = +TODAY.slice(8, 10);
  function at(day, time) { var dd = Math.max(1, Math.min(day, d)); return y + '-' + p2(dd) + ' ' + time; }
  var rows = [
    ['d1', at(d, '08:42'), '지출', 6500, '카페 역앞점', '카페', "키워드 '카페'", '신한카드'],
    ['d2', at(d, '01:32'), '이체', 5000, '홍길동', '이체', '내 이름으로 오간 돈', '신한 입출금'],
    ['d3', at(d, '12:36'), '확인 필요', 5600, '동네 피부과', '', '처음 보는 가맹점', '신한카드'],
    ['d4', at(d - 1, '21:10'), '지출', 32900, '온라인 쇼핑', '쇼핑', "키워드 '쿠팡'", 'KB국민카드', '', '', '취소됨'],
    ['d5', at(d, '10:05'), '취소', 32900, '온라인 쇼핑', '취소', '', 'KB국민카드', 'd4', '', '전액 취소'],
    ['d6', at(d - 1, '12:15'), '지출', 10150, '동네 분식', '식비', "키워드 '분식'", '신한카드'],
    ['d7', at(d - 2, '09:00'), '저축', 300000, '청년미래적금', '저축', '자산 연결 규칙', '신한 입출금', '', 'a_youth_savings'],
    ['d8', at(d - 3, '16:00'), '지출', 115000, '무신사', '쇼핑', "키워드 '무신사'", '신한카드', '', '', '', 3],
    ['d9', at(d - 4, '19:00'), '지출', 42000, '저녁 식사', '식비', '직접 분류', '신한카드'],
    ['d10', at(d - 5, '07:00'), '지출', 34875, '핸드폰비', '통신', '가맹점 규칙', '신한카드'],
    ['d11', at(1, '00:30'), '수입', 1250, '예금 이자', '기타 수입', '입금', '우리 입출금'],
    ['d12', at(d - 1, '18:20'), '확인 필요', 18000, '(주)한빛상사', '', '처음 보는 가맹점', '신한카드', '', '', '누락 의심: 12000원'],
    ['d13', at(3, '12:00'), '지출', 100000, '김민수', '경조사', '직접 입력', '', '', '', '경조사:결혼'],
    ['d14', at(2, '12:00'), '수입', 50000, '이지은', '경조사 수입', '직접 입력', '', '', '', '경조사:생일 / 케이크도 받음']
  ];
  var H = ['id', '거래일시', '유형', '금액', '가맹점', '카테고리', '분류근거', '결제수단명', '연결거래ID', '자산ID', '메모', '할부개월'];
  var tx = rows.map(function (r) {
    var o = { '수신일시': '', '시각추정': false, '결제수단ID': '', '할부회차': '', '알림잔액': '', '알림누적금액': '', '원본행': 1, '수정됨': false, '삭제됨': false };
    H.forEach(function (h, i) { o[h] = r[i] === undefined ? '' : r[i]; });
    if (o['할부개월']) o['할부회차'] = 1;
    return o;
  });
  var cats = [['식비', '지출', '🍚', 1], ['카페', '지출', '☕️', 2], ['교통', '지출', '🚇', 3], ['쇼핑', '지출', '🛍️', 4], ['생활', '지출', '🧺', 5], ['주거', '지출', '🏠', 6], ['통신', '지출', '📱', 7], ['구독', '지출', '📺', 8], ['보험', '지출', '🛡️', 9], ['기타', '지출', '💬', 10], ['경조사', '지출', '💌', 11], ['급여', '수입', '💰', 1], ['기타 수입', '수입', '🎁', 2], ['경조사 수입', '수입', '💐', 3]]
    .map(function (c) { return { '이름': c[0], '구분': c[1], '이모지': c[2], '정렬': c[3] }; });
  // 지난 5개월 견본 지출
  var shops = [['스타벅스 역앞점', '카페', 5600], ['동네 분식', '식비', 9800], ['쿠팡', '쇼핑', 32000], ['GS25 동네점', '생활', 4300], ['카카오모빌리티', '교통', 12800], ['맥도날드 시내점', '식비', 8900], ['올리브영 시내점', '쇼핑', 27000]];
  for (var mo = 1; mo <= 5; mo++) {
    var ym2 = shiftYM(y, -mo);
    for (var k = 0; k < 14; k++) {
      var sp = shops[(k * 3 + mo) % shops.length], dd2 = 1 + (k * 2 + mo) % daysIn(ym2);
      tx.push({ id: 'p' + mo + '_' + k, '거래일시': ym2 + '-' + p2(dd2) + ' 1' + (k % 9) + ':10', '유형': '지출', '금액': sp[2] + (k % 4) * 1500 + mo * 700, '가맹점': sp[0], '카테고리': sp[1], '분류근거': '키워드', '결제수단명': '신한카드', '결제수단ID': 'c_shinhan', '원본행': 1, '삭제됨': false, '메모': '', '연결거래ID': '', '자산ID': '', '할부개월': '', '할부회차': '', '알림누적금액': '' });
    }
    tx.push({ id: 'f' + mo, '거래일시': ym2 + '-05 07:00', '유형': '지출', '금액': 34875, '가맹점': '핸드폰비', '카테고리': '통신', '분류근거': '가맹점 규칙', '결제수단명': '신한카드', '결제수단ID': 'c_shinhan', '원본행': 1, '삭제됨': false, '메모': '' });
    tx.push({ id: 's' + mo, '거래일시': ym2 + '-25 09:00', '유형': '수입', '금액': 2600000, '가맹점': '(주)예시회사', '카테고리': '급여', '분류근거': "키워드 '예시회사'", '결제수단명': '신한 입출금', '결제수단ID': 'b_shinhan', '원본행': 1, '삭제됨': false, '메모': '' });
  }
  tx.forEach(function (r) { if (r['결제수단명'] === '신한카드' && !r['결제수단ID']) r['결제수단ID'] = 'c_shinhan'; });
  var logs = [];
  [['a_youth_savings', 900000, 300000], ['a_kr_stock', 4800000, 280000], ['a_cash', 1500000, 60000]].forEach(function (a) {
    for (var mo2 = 5; mo2 >= 1; mo2--) logs.push({ '날짜': shiftYM(y, -mo2) + '-28 21:00', '자산ID': a[0], '잔액': a[1] + (5 - mo2) * a[2], '출처': a[0] === 'a_youth_savings' ? '내역' : '수기', '메모': '' });
  });
  return {
    '자산기록': logs,
    '거래': tx,
    '자산': [
      { id: 'a_cash', '이름': '입출금·파킹', '종류': '예금', '현재잔액': 1800000, '정렬': 1, '갱신방식': '수기', '마지막갱신': shiftYM(y, -1) + '-28 21:00' },
      { id: 'a_youth_savings', '이름': '청년미래적금', '종류': '적금', '현재잔액': 2400000, '정렬': 2, '갱신방식': '자동-내역', '마지막갱신': at(d - 2, '09:00') },
      { id: 'a_kr_stock', '이름': '국내 주식', '종류': '주식', '그룹': '투자', '현재잔액': 6200000, '정렬': 3, '갱신방식': '수기', '마지막갱신': shiftYM(y, -1) + '-28 21:00' },
      { id: 'a_coin', '이름': '코인', '종류': '코인', '그룹': '투자', '현재잔액': '', '정렬': 4, '갱신방식': '수기', '마지막갱신': '' },
      { id: 'a_deposit', '이름': '임차보증금', '종류': '기타', '현재잔액': 120000000, '정렬': 5, '갱신방식': '수기', '마지막갱신': at(1, '09:00') }
    ],
    '부채': [{ id: 'd_jeonse', '이름': '전세대출', '원금': 100000000, '현재잔액': 100000000, '금리': 3.0, '시작일': '2026-01-15', '종료일': '2028-01-14', '거치개월': '', '상환방식': '만기일시', '상환일': 15, '지출자동반영': true },
      { id: 'd_student', '이름': '학자금대출', '원금': 3000000, '현재잔액': 3000000, '금리': 2.0, '시작일': '2026-03-01', '종료일': '2030-03-01', '거치개월': 24, '상환방식': '원금균등', '상환일': 1, '지출자동반영': true }],
    '고정항목': [
      { id: 'f1', '구분': '지출', '이름': '핸드폰비', '카테고리': '통신', '금액': 34875, '주기': '매월', '결제일': 5 },
      { id: 'f2', '구분': '지출', '이름': '유튜브 프리미엄', '카테고리': '구독', '금액': 12900, '주기': '매월', '결제일': 25 },
      { id: 'f3', '구분': '지출', '이름': '관리비', '카테고리': '주거', '금액': 100000, '주기': '매월', '결제일': 28 },
      { id: 'f4', '구분': '수입', '이름': '급여', '카테고리': '급여', '금액': '', '주기': '매월', '결제일': 25, '결제수단ID': 'b_shinhan' },
      { id: 'f5', '구분': '저축', '이름': '청년미래적금 납입', '카테고리': '청년미래적금', '금액': 300000, '주기': '매월', '결제일': 10 }
    ],
    '목표': [{ id: 'g_home', '이름': '내 집 마련', '목표금액': 200000000, '목표월': '2031-01', '기준': '순자산' }, { id: 'g_jeonse', '이름': '전세 갱신 대비', '목표금액': 30000000, '목표월': '2028-01', '기준': '순자산' }],
    '카테고리': cats, '분류규칙': [{ '종류': '키워드', '패턴': '카페', '카테고리': '카페' }, { '종류': '키워드', '패턴': '커피', '카테고리': '카페' }, { '종류': '키워드', '패턴': '김밥', '카테고리': '식비' }, { '종류': '키워드', '패턴': '쿠팡', '카테고리': '쇼핑' }, { '종류': '가맹점', '패턴': '동네 피부과', '카테고리': '기타' }],
    '계좌카드': [{ id: 'c_shinhan', '종류': '카드', '이름': '신한카드', '금융사': '신한', '끝4자리': '1234', '알림앱': '신한카드', '결제일': 14, '실적기준': 300000 }, { id: 'b_shinhan', '종류': '계좌', '이름': '신한 입출금', '금융사': '신한', '끝4자리': '5678', '알림앱': '신한 슈퍼SOL', '연결자산ID': '' }]
  };
}
function demoApi(action, d) {
  var D = S.data, tx = D['거래'];
  var KEYS = { '자산': ['id'], '부채': ['id'], '고정항목': ['id'], '목표': ['id'], '카테고리': ['이름'], '분류규칙': ['종류', '패턴'], '계좌카드': ['id'] };
  var now = TODAY + ' ' + p2(new Date().getHours()) + ':' + p2(new Date().getMinutes());
  function find(id) { return tx.filter(function (r) { return r.id === id; })[0]; }
  function findIn(t, key) { return (D[t] || []).filter(function (r) { return KEYS[t].every(function (k) { return String(r[k]) === String(key[k]); }); })[0]; }
  function adjust(id, delta) { var a = findIn('자산', { id: id }); if (!a || !delta) return; a['현재잔액'] = num(a['현재잔액']) + delta; a['마지막갱신'] = now; D['자산기록'].push({ '날짜': now, '자산ID': id, '잔액': a['현재잔액'], '출처': '내역', '메모': '' }); }
  function counted(r) { return r['유형'] === '저축' && r['자산ID'] && !r['삭제됨']; }
  if (action === 'load') return { ok: true, data: D || demoData(), time: '' };
  if (action === 'updateTx' || action === 'deleteTx') {
    var r = find(d.id), before = { c: counted(r), a: r['자산ID'], m: num(r['금액']) };
    if (action === 'deleteTx') r['삭제됨'] = !d.restore;
    else {
      Object.assign(r, d.set, { '분류근거': '직접 분류' });
      if (r['유형'] !== '저축') r['자산ID'] = '';
      if (r['유형'] === '이체') r['카테고리'] = '이체';
      if (r['유형'] === '저축') r['카테고리'] = '저축';
    }
    if (before.c) adjust(before.a, -before.m);
    if (counted(r)) adjust(r['자산ID'], num(r['금액']));
    var n = 0;
    if (d.learn) tx.forEach(function (x) { if (x !== r && x['유형'] === '확인 필요' && x['가맹점'] === r['가맹점']) { x['유형'] = r['유형']; x['카테고리'] = r['카테고리']; x['자산ID'] = r['자산ID']; x['분류근거'] = '가맹점 규칙 · ' + r['가맹점']; n++; } });
    return { ok: true, applied: n };
  }
  if (action === 'addTx') {
    var pay = (D['계좌카드'] || []).filter(function (c) { return c.id === d.tx['결제수단ID']; })[0];
    tx.push(Object.assign({ id: 'n' + Date.now(), '분류근거': '직접 입력', '결제수단명': pay ? pay['이름'] : '', '삭제됨': false, '원본행': '', '메모': '', '수정됨': true }, d.tx));
    return { ok: true };
  }
  if (action === 'saveRow') {
    var t = d.table, row = Object.assign({}, d.row), found = findIn(t, d.match || row);
    if (KEYS[t][0] === 'id' && !row.id && !found) row.id = 'x' + Date.now().toString(36);
    if (t === '자산' && row['현재잔액'] !== undefined && (!found || num(found['현재잔액']) !== num(row['현재잔액']))) { row['마지막갱신'] = now; D['자산기록'].push({ '날짜': now, '자산ID': row.id || found.id, '잔액': row['현재잔액'], '출처': '수기', '메모': '' }); }
    if (t === '카테고리' && found && row['이름'] !== found['이름']) { var from = found['이름']; tx.concat(D['분류규칙'], D['고정항목']).forEach(function (x) { if (x['카테고리'] === from) x['카테고리'] = row['이름']; }); }
    if (found) Object.assign(found, row); else (D[t] = D[t] || []).push(row);
    return { ok: true, row: found || row };
  }
  if (action === 'deleteRow') { var f = findIn(d.table, d.match); if (f) D[d.table].splice(D[d.table].indexOf(f), 1); return { ok: true }; }
  if (action === 'bulkAssets') {
    (d.items || []).forEach(function (it) { var a = findIn('자산', { id: it.id }); if (a) { a['현재잔액'] = it['현재잔액']; a['마지막갱신'] = now; D['자산기록'].push({ '날짜': now, '자산ID': a.id, '잔액': a['현재잔액'], '출처': '수기', '메모': '' }); } });
    return { ok: true, updated: (d.items || []).length };
  }
  return { ok: true };
}

/* =========================== 렌더링 =========================== */
var app = document.getElementById('app');
var layer = document.getElementById('layer');
/** keepSheet: 뒤에서 데이터를 다시 받아 그릴 때, 열려 있는 입력창은 건드리지 않아요 (입력하던 내용이 사라지지 않게) */
function typing() { var a = document.activeElement; return !!a && app.contains(a) && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName); }
function render(keepSheet) {
  if (keepSheet && S.data && typing()) { S.late = true; return; }   // 검색이나 잔액을 치는 중이면 다 친 뒤에 그려요 (자판이 닫히지 않게)
  S.late = false;
  if (!S.conf && !S.demo) { app.innerHTML = setupView(); layer.innerHTML = ''; return; }
  var body = '';
  if (!S.data) body = '<div class="view"><p class="empty">' + (S.error ? esc(S.error) : '<span class="spin"></span> 불러오는 중') + '</p>' + (S.error ? '<button class="secondary" data-a="reload">다시 시도</button><button class="secondary" data-a="openConnect">연결 정보 고치기</button>' : '') + '</div>';
  else if (S.tab === 'home') body = homeView();
  else if (S.tab === 'ledger') body = ledgerView();
  else if (S.tab === 'settings') body = settingsView();
  else if (S.tab === 'assets') body = assetsView();
  else body = analysisView();
  app.innerHTML = body + navView() + (S.data && (S.tab === 'home' || S.tab === 'ledger') ? '<button class="fab" aria-label="직접 입력" data-a="openAdd">' + ICON.plus + '</button>' : '');
  if (!keepSheet || !S.sheet) renderSheet();
  onScroll();
}
function navView() {
  var tabs = [['home', '홈', ICON.home], ['ledger', '내역', ICON.list], ['assets', '자산', ICON.wallet], ['analysis', '분석', ICON.target], ['settings', '설정', ICON.gear]];
  return '<nav class="nav" aria-label="하단 메뉴">' + tabs.map(function (t) {
    return '<button class="' + (S.tab === t[0] ? 'on' : '') + '" data-a="tab" data-v="' + t[0] + '" aria-current="' + (S.tab === t[0] ? 'page' : 'false') + '">' + t[2] + '<span>' + t[1] + '</span></button>';
  }).join('') + '</nav>';
}
function statusBanner() {
  if (S.demo) return '<div class="banner"><span>견본 데이터로 보는 중이에요</span><button data-a="exitDemo">연결하기</button></div>';
  var h = '', n = waiting().length, why = S.stuck || S.error, f = S.failed;
  if (f.length) h += '<div class="banner"><span>시트에 저장하지 못한 변경이 ' + f.length + '건 있어요: ' + esc(f.slice(0, 3).map(function (x) { return x.what; }).join(', ')) + (f.length > 3 ? ' 외' : '') + ' (' + esc(f[0].why) + '). 다시 넣어 주세요</span><button data-a="failedOk">확인</button></div>';
  if (n && why) h += '<div class="banner"><span>아직 시트에 못 보낸 변경이 ' + n + '건 있어요. 휴대폰에 적어 뒀다가 이어서 보내요 · ' + esc(why) + '</span>' + (/비밀키/.test(why) ? '<button data-a="openConnect">연결 고치기</button>' : '<button data-a="sendNow">지금 보내기</button>') + '</div>';
  else if (S.error) h += '<div class="banner"><span>최신 내용을 못 불러왔어요: ' + esc(S.error) + '</span><button data-a="reload">다시</button></div>';
  return h;
}

/* ---------- 연결 설정 ---------- */
function setupView() {
  var c = S.conf || {};
  return '<div class="view" style="padding-top:calc(var(--safe-t) + 48px)">' +
    '<h1 class="h1">가계부 연결</h1>' +
    '<p style="margin:0;font-size:14px;color:var(--sub);line-height:1.6">구글 시트에 쌓이는 내역을 이 앱에서 보려면, 수신기 주소와 비밀키를 한 번만 넣어 주세요. 이 휴대폰에만 저장돼요.</p>' +
    '<div class="card" style="display:flex;flex-direction:column;gap:14px">' +
    '<label class="field"><span class="lbl">수신기 주소</span><input id="cfUrl" type="url" inputmode="url" autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec" value="' + esc(c.url || '') + '"></label>' +
    '<label class="field"><span class="lbl">비밀키</span><input id="cfKey" type="password" autocomplete="off" placeholder="단축어에 넣은 비밀키" value="' + esc(c.key || '') + '"></label>' +
    '<span id="cfMsg" style="font-size:13px;color:var(--red);min-height:18px"></span>' +
    '<button class="primary" data-a="saveConnect">연결하기</button>' +
    '</div>' +
    '<button class="secondary" data-a="demo">견본 데이터로 먼저 둘러보기</button>' +
    '</div>';
}

/* ---------- 홈 ---------- */
function homeView() {
  var ym = TODAY.slice(0, 7), last = daysIn(ym);
  var tx = allTx();
  var month = tx.filter(function (t) { return t.ym === ym; });
  var spent = month.reduce(function (s, t) { return s + spendOf(t); }, 0);
  var income = month.filter(function (t) { return t.type === '수입'; }).reduce(function (s, t) { return s + t.amt; }, 0);
  var today = month.filter(function (t) { return t.date === TODAY && spendOf(t) !== 0; });
  var todaySum = today.reduce(function (s, t) { return s + spendOf(t); }, 0);
  var unc = tx.filter(function (t) { return t.type === '확인 필요'; });
  var missing = cardGaps().filter(function (g) { return S.dismissed.indexOf(g.key) < 0; });
  var fxGaps = fixedGaps().filter(function (g) { return S.dismissed.indexOf(g.key) < 0; });
  var recent = tx.filter(function (t) { return t.date <= TODAY; }).sort(function (a, b) { return a.when < b.when ? 1 : -1; }).slice(0, 5);   // 앞으로 나갈 할부 회차는 빼고
  var h = '<div class="view">' + statusBanner() +
    '<div class="row" style="justify-content:space-between;padding:0 4px">' +
    '<div class="row" style="align-items:baseline;gap:8px"><h1 class="h1">' + (+ym.slice(5)) + '월</h1><span style="font-size:14px">(' + ym.slice(5) + '.01 ~ ' + ym.slice(5) + '.' + last + ')</span></div></div>' +
    // 오늘 지출 · 이번 달 수입 · 이번 달 지출을 한 칸에
    '<section class="card" style="padding:0;display:flex;flex-direction:column">' +
    '<button data-a="goLedger" data-v="today" style="border:0;background:transparent;text-align:left;display:flex;align-items:center;gap:12px;padding:18px 20px 14px;width:100%">' +
    '<span style="flex:1;display:flex;flex-direction:column;gap:4px;min-width:0"><span style="font-size:13px;color:var(--mute)">오늘 지출</span>' +
    '<span style="font-size:24px;font-weight:800;letter-spacing:-.4px">' + won(todaySum) + '</span>' +
    '<span style="font-size:12px;color:var(--mute)">' + (today.length ? today.length + '건 기록 · ' + md(TODAY) : '오늘은 아직 쓴 돈이 없어요') + '</span></span>' + ICON.right + '</button>' +
    '<div style="display:grid;grid-template-columns:1fr 1fr;border-top:1px solid #F2F4F6">' +
    homeStat('이번 달 수입', won(income), month.filter(function (t) { return t.type === '수입'; }).length + '건', 'income', 'var(--blue2)') +
    homeStat('이번 달 지출', won(spent), month.filter(function (t) { return spendOf(t) > 0; }).length + '건', 'spend', '', true) + '</div></section>';
  var raws = openAlerts();
  if (unc.length || missing.length || fxGaps.length || raws.length) {
    h += '<section class="issue"><span style="font-size:13px;font-weight:700;color:var(--warn);padding-bottom:4px">확인이 필요해요</span>';
    if (unc.length) h += issueBtn('goAlert', '', '❓', '분류 안 된 내역 ' + unc.length + '건', '자동으로 기록했지만 카테고리를 못 정했어요');
    if (raws.length) h += issueBtn('openAlerts', '', '📩', '못 읽은 알림 ' + raws.length + '건', '기록하지 못했어요 · ' + md(raws[0].at) + ' ' + (raws[0].app || '알림') + (raws.length > 1 ? ' 외 ' + (raws.length - 1) + '건' : ''));
    missing.forEach(function (g) {
      h += issueBtn('openMissing', g.key, '🔍', g.name + ' ' + won(g.gap) + ' 빠진 것 같아요', md(g.to.date) + ' ' + g.to.time + ' ' + g.to.name + (g.to.type === '취소' ? ' 취소 전' : ' 결제 전') + (g.from.date !== g.to.date ? ' (' + md(g.from.date) + ' ' + g.from.time + ' 이후)' : ' (' + g.from.time + ' 이후)'));
    });
    fxGaps.forEach(function (g) {
      var whose = (g.ym === ym ? '' : monthOf(g.ym) + ' ') + g.f['이름'];
      h += issueBtn('openFixedGap', g.id + '|' + g.ym, '🗓️', g.paid ? whose + ' ' + won(g.short) + ' 덜 나갔어요' : whose + ' 아직 안 나갔어요',
        '매월 ' + num(g.f['결제일']) + '일 · ' + (g.want ? '예정 ' + won(g.want) : '금액 매달 다름') + (g.paid ? ' · 찾은 금액 ' + won(g.paid) : ''));
    });
    h += '</section>';
  }
  h += fixedHomeCard();
  h += goalCard();
  h += '<section class="card" style="padding:18px 20px 8px"><div class="row" style="justify-content:space-between;padding-bottom:6px"><h2 class="h2">최근 내역</h2><button style="border:0;background:transparent;font-size:13px;color:var(--sub);padding:6px" data-a="tab" data-v="ledger">전체 보기</button></div>' +
    (recent.length ? recent.map(function (t) { return txRow(t, true); }).join('') : '<p class="empty">아직 기록된 내역이 없어요</p>') + '</section>';
  return h + '</div>';
}
function homeStat(title, big, sub, v, color, line) {
  return '<button data-a="goLedger" data-v="' + v + '" style="border:0;' + (line ? 'border-left:1px solid #F2F4F6;' : '') + 'background:transparent;text-align:left;display:flex;flex-direction:column;gap:4px;padding:14px 20px 16px;min-width:0">' +
    '<span style="font-size:12px;color:var(--mute)">' + title + '</span>' +
    '<span style="font-size:17px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:' + (color || 'var(--ink)') + '">' + big + '</span>' +
    '<span style="font-size:12px;color:var(--mute)">' + esc(sub) + '</span></button>';
}
function miniCard(title, big, sub, a, v, color) {
  var tag = a ? 'button' : 'div';
  return '<' + tag + (a ? ' data-a="' + a + '" data-v="' + esc(v) + '"' : '') + ' style="border:0;text-align:left;background:#fff;border-radius:18px;padding:16px;display:flex;flex-direction:column;gap:6px;min-width:0;width:100%"><div style="font-size:13px;color:var(--mute)">' + title + '</div><div style="font-size:20px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:' + (color || 'var(--ink)') + '">' + big + '</div><div style="font-size:12px;color:var(--mute);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(sub) + '</div></' + tag + '>';
}
function activeFixed(ym) {
  return table('고정항목').filter(function (f) {
    if (f['구분'] !== '지출' || !f['이름']) return false;
    var s = String(f['시작월'] || '').slice(0, 7), e = String(f['종료월'] || '').slice(0, 7);
    if (s && s > ym) return false;
    if (e && e < ym) return false;
    return true;
  });
}
/** 고정 지출 항목마다 그 달 몫으로 나간 거래를 찾아 상태를 매겨요.
 *  직접 고른 결제(메모 '고정:항목id')가 있으면 그것만 써요(금액이 달라도 '나감').
 *  아니면 가맹점키워드가 있으면 그 이름이 들어간 거래를 모두 더하고, 없으면 같은 카테고리에서 금액이 ±10%(금액변동 항목은 ±50%) 안인 거래를 하나 찾아요.
 *  그 달에서 못 찾으면 결제일 앞뒤 7일 안에서 옆 달까지 봐요 (31일 결제가 주말이라 다음 달 2일에 나간 경우).
 *  금액변동 항목은 찾기만 하면 금액이 달라도 '나감'.
 *  상태: paid 나감 · short 덜 나감 · missing 안 나감(결제일+3일 지남) · upcoming 예정 · unknown 결제일 없음 */
/** 그 달과 앞뒤 며칠의 지출. 앞으로 나갈 할부 회차는 아직 안 나간 걸로 */
function fixedTx(ym, pad, all) {
  var a = addDays(ym + '-01', -pad), b = addDays(ym + '-' + p2(daysIn(ym)), pad);
  return (all || allTx()).filter(function (t) { return t.date >= a && t.date <= b && t.date <= TODAY && spendOf(t) > 0; });
}
function fixedStatus(ym, back, all) {
  all = all || allTx(); if (back == null) back = 2;
  var tx = fixedTx(ym, 7, all), used = {}, last = daysIn(ym);
  tx.forEach(function (t) { if (t.fixedOf) used[t.id] = 1; });   // 직접 고른 결제는 다른 항목이 자동으로 가져가지 않게
  if (back) fixedStatus(shiftYM(ym, -1), back - 1, all).forEach(function (x) { x.hits.forEach(function (t) { used[t.id] = 1; }); });   // 지난달 몫으로 이미 나간 것
  var norm = function (x) { return String(x || '').replace(/\s/g, '').toLowerCase(); };
  var items = activeFixed(ym).filter(function (f) {
    if (!(num(f['금액']) > 0) && !isTrue(f['금액변동'])) return false;
    return !(f['주기'] === '매년' && String(f['시작월'] || '').slice(5, 7) !== ym.slice(5, 7));
  }).slice().sort(function (a, b) { return (b['가맹점키워드'] ? 1 : 0) - (a['가맹점키워드'] ? 1 : 0); });   // 키워드가 있는 것부터 짝을 지어요
  var out = items.map(function (f) {
    var want = num(f['금액']), fday = num(f['결제일']), vary = isTrue(f['금액변동']);
    var due = fday > 0 ? ym + '-' + p2(Math.min(fday, last)) : '';
    var hits = all.filter(function (t) { return t.fixedOf === f.id && (t.fixedYm || t.ym) === ym && t.date <= TODAY && spendOf(t) > 0; }), manual = hits.length > 0;
    // 가맹점 이름은 쉼표로 여러 개 (예: SK텔레콤,에스케이텔레콤). 결제일이 있으면 그 앞뒤 7일 안의 거래만 봐요 (같은 가맹점에서 나가는 고정비가 여럿일 때 섞이지 않게)
    var kws = String(f['가맹점키워드'] || '').split(',').map(norm).filter(Boolean);
    var off = function (t) { return Math.abs(spendOf(t) - want); }, near = function (t) { return !due || dayGap(t.date, due) <= 7; };
    if (manual) { /* 직접 고른 결제 */ }
    else if (kws.length) {
      var named = tx.filter(function (t) { return !used[t.id] && near(t) && kws.some(function (k) { return norm(t.name).indexOf(k) >= 0; }); });
      hits = named.filter(function (t) { return t.ym === ym; });
      if (!hits.length && due) hits = named.filter(function (t) { return !want || off(t) <= Math.max(1000, want * (vary ? 0.5 : 0.1)); });
    } else if (want > 0) {
      var best = null, bestSc = null;
      tx.forEach(function (t) {
        if (used[t.id] || t.cat !== f['카테고리'] || off(t) > want * (vary ? 0.5 : 0.1)) return;
        if (t.ym !== ym && (!due || !near(t))) return;
        var sc = [near(t) ? 0 : 1, t.ym === ym ? 0 : 1, off(t), due ? dayGap(t.date, due) : 0];   // 결제일 근처 → 그 달 → 비슷한 금액 → 가까운 날짜
        for (var i = 0; best && i < 4; i++) { if (sc[i] < bestSc[i]) break; if (sc[i] > bestSc[i] || i === 3) return; }
        best = t; bestSc = sc;
      });
      if (best) hits = [best];
    }
    hits.forEach(function (t) { used[t.id] = 1; });
    var paid = hits.reduce(function (q, t) { return q + spendOf(t); }, 0), short = want - paid;
    var late = !!due && addDays(due, 3) <= TODAY;
    var ok = paid > 0 && (manual || vary || short <= Math.max(1000, want * 0.02));   // 몇 원~천 원 차이는 정상
    var st = ok ? 'paid' : paid > 0 ? (late ? 'short' : 'paid') : !due ? 'unknown' : late ? 'missing' : 'upcoming';
    var plan = paid > 0 && (manual || vary) ? paid : want;   // 금액이 매달 다른 건 나간 달은 실제 금액으로
    return { f: f, id: f.id, ym: ym, want: want, plan: plan, paid: paid, short: short, hits: hits, manual: manual, vary: vary, due: due, status: st, key: 'fx|' + f.id + '|' + ym + '|' + paid };
  });
  return out.sort(function (a, b) { return (a.due || '9') < (b.due || '9') ? -1 : 1; });
}
/** 결제일이 3일 지났는데 못 찾았거나 덜 나간 것만 (홈 경고용) */
function fixedGaps() {
  var all = allTx(), out = [];
  checkMonths().forEach(function (ym) { out = out.concat(fixedStatus(ym, 2, all).filter(function (x) { return x.status === 'missing' || x.status === 'short'; })); });
  return out;
}
var FX_ST = { paid: ['나감', '#E6F7F0', 'var(--green)'], short: ['덜 나감', 'var(--warnbg)', 'var(--warn)'], missing: ['안 나감', '#FFF0F0', 'var(--red)'], upcoming: ['예정', '#EEF2FF', '#3730A3'], unknown: ['결제일 없음', '#F1F3F5', 'var(--sub)'] };
function fixedSum(ym) {
  var list = fixedStatus(ym);
  var plan = list.reduce(function (q, x) { return q + x.plan; }, 0), paid = list.reduce(function (q, x) { return q + x.paid; }, 0);
  var left = list.filter(function (x) { return x.paid === 0; });
  return { list: list, plan: plan, paid: paid, left: left, leftSum: left.reduce(function (q, x) { return q + x.plan; }, 0) };
}
function fixedHomeCard() {
  var ym = TODAY.slice(0, 7), F = fixedSum(ym);
  if (!F.list.length) return '';
  var pct = F.plan ? Math.min(1, F.paid / F.plan) : 0;
  return '<button class="card" data-a="openFixedMonth" style="border:0;text-align:left;width:100%;display:flex;flex-direction:column;gap:10px">' +
    '<div class="row" style="justify-content:space-between;width:100%"><h2 class="h2">이번 달 고정 지출</h2><span style="display:flex;align-items:center;gap:4px;font-size:14px;font-weight:700;color:var(--blue2)">' + Math.round(pct * 100) + '%' + ICON.right + '</span></div>' +
    '<div class="bar" role="img" aria-label="고정 지출 ' + Math.round(pct * 100) + '% 나감"><i style="width:' + Math.round(pct * 100) + '%"></i></div>' +
    '<div style="font-size:14px"><b>' + won(F.paid) + '</b><span style="color:var(--mute)"> 나감 / 예정 ' + won(F.plan) + '</span></div>' +
    '<div style="font-size:12px;color:var(--mute);line-height:1.5">' + (F.left.length ? '남은 예정 ' + F.left.length + '건 ' + won(F.leftSum) + ' · ' + esc(F.left.map(function (x) { return x.f['이름']; }).join(', ')) : '이번 달 고정 지출이 모두 나갔어요') + '</div></button>';
}
function fixedMonthSheet() {
  var F = fixedSum(TODAY.slice(0, 7));
  return '<h2 style="margin:0;font-size:19px;font-weight:800">' + (+TODAY.slice(5, 7)) + '월 고정 지출</h2>' +
    '<div class="infobox"><div><span>예정 합계</span><span>' + won(F.plan) + '</span></div><div><span>지금까지 나간 돈</span><span style="font-weight:700;color:var(--ink)">' + won(F.paid) + '</span></div>' +
    '<div><span>아직 안 나간 예정</span><span>' + F.left.length + '건 · ' + won(F.leftSum) + '</span></div></div>' +
    '<div style="display:flex;flex-direction:column">' + F.list.map(function (x) {
      var st = FX_ST[x.status], f = x.f;
      var sub = (num(f['결제일']) ? '매월 ' + num(f['결제일']) + '일' : '결제일 미정') + ' · ' + (x.vary ? (x.want ? '약 ' + won(x.want) : '금액 매달 다름') : '예정 ' + won(x.want)) + (x.hits.length ? ' · ' + (x.manual ? '직접 고름 ' : '') + esc(x.hits[0].name) + (x.hits.length > 1 ? ' 외 ' + (x.hits.length - 1) + '건' : '') : '');
      return '<button data-a="fixedPick" data-v="' + esc(f.id) + '" style="border:0;border-top:1px solid #F2F4F6;background:transparent;width:100%;display:flex;align-items:center;gap:10px;padding:12px 0;text-align:left">' +
        '<span style="flex:1;display:flex;flex-direction:column;gap:3px;min-width:0"><span style="font-size:15px;font-weight:700">' + esc(f['이름']) + '</span><span style="font-size:12px;color:var(--mute)">' + sub + '</span></span>' +
        '<span style="display:flex;flex-direction:column;align-items:flex-end;gap:4px"><span style="font-size:14px;font-weight:700;white-space:nowrap">' + (x.paid ? won(x.paid) : '–') + '</span>' +
        '<span class="tag" style="background:' + st[1] + ';color:' + st[2] + '">' + st[0] + '</span></span></button>';
    }).join('') + '</div>' +
    '<p style="margin:0;font-size:12px;color:var(--mute);line-height:1.55">항목을 누르면 이번 달 어느 결제가 그 고정 지출인지 직접 고를 수 있어요. 결제일·금액은 그 안의 \'항목 고치기\'에서 바꿔요. 결제일이 없으면 안 나갔는지 판단하지 못해요.</p>';
}
function fixedGapSheet(sh) {
  var g = fixedGaps().filter(function (x) { return x.id + '|' + x.ym === sh.id; })[0];
  if (!g) return '<h2 style="margin:0;font-size:19px;font-weight:800">이 고정 지출은 나갔어요</h2>';
  var f = g.f, mon = monthOf(g.ym), old = g.ym !== TODAY.slice(0, 7);
  return '<h2 style="margin:0;font-size:19px;font-weight:800">' + (old ? mon + ' ' : '') + esc(f['이름']) + (g.paid ? ' 금액이 예정보다 적어요' : ' 아직 안 나갔어요') + '</h2>' +
    '<p style="margin:0;font-size:14px;color:var(--sub);line-height:1.55">' + (g.paid ? '할인을 받았거나 일부만 결제됐을 수 있어요. 매달 금액이 다른 항목이면 \'고정 지출 고치기\'에서 \'매달 금액이 달라요\'를 켜 두세요.' : '결제일이 지났는데 ' + mon + (g.due.slice(8) > '21' ? '과 다음 달 초' : '') + ' 내역에서 찾지 못했어요. 알림이 빠졌거나, 결제일이 바뀌었거나, 다른 이름으로 기록됐을 수 있어요.') + '</p>' +
    '<div class="infobox"><div><span>결제일</span><span>매월 ' + num(f['결제일']) + '일</span></div><div><span>예정 금액</span><span>' + (g.want ? won(g.want) : '매달 다름') + '</span></div>' +
    '<div><span>찾은 거래</span><span>' + (g.hits.length ? g.hits.map(function (t) { return esc(t.name) + ' ' + won(spendOf(t)); }).join('<br>') : '없음') + '</span></div>' +
    '<div><span>찾는 방법</span><span>' + (f['가맹점키워드'] ? '이름에 \'' + esc(f['가맹점키워드']) + '\' 포함' + (num(f['결제일']) ? ' · 결제일 앞뒤 7일' : '') : esc(f['카테고리'] || '카테고리 없음') + ' · 금액 ±10%') + '</span></div>' +
    (g.want ? '<div style="padding-top:8px;border-top:1px solid var(--line)"><span style="font-weight:700;color:var(--ink)">덜 나간 금액</span><span style="font-weight:800;color:var(--red)">' + won(g.short) + '</span></div>' : '') + '</div>' +
    '<button class="primary" data-a="fixedPick" data-v="' + esc(g.id + '|' + g.ym) + '">결제 직접 고르기</button>' +
    '<button class="secondary" data-a="fixedEdit" data-v="' + esc(f.id) + '">고정 지출 고치기</button>' +
    '<button class="secondary" data-a="dismissMissing" data-v="' + esc(g.key) + '">' + (old ? mon + '은' : '이번 달은') + ' 괜찮아요, 다시 안 띄우기</button>';
}
/** 고정 지출 직접 고르기 후보: 그 달 지출과 결제일 앞뒤 2주. 이미 고른 것 → 이름·카테고리·금액·결제일이 비슷한 것 → 최근 순 */
function fixedCands(f, ym) {
  var want = num(f['금액']), fday = num(f['결제일']), due = fday > 0 ? ym + '-' + p2(Math.min(fday, daysIn(ym))) : '';
  var norm = function (x) { return String(x || '').replace(/\s/g, '').toLowerCase(); };
  var kws = String(f['가맹점키워드'] || '').split(',').map(norm).filter(Boolean);
  var seen = {};
  return fixedTx(ym, 14).filter(function (t) {
    if (t.ym !== ym && (!due || t.inst > 1 || dayGap(t.date, due) > 14)) return false;
    var base = t.origId || t.id;
    if (seen[base]) return false; seen[base] = 1;
    return !t.fixedOf || (t.fixedOf === f.id && (t.fixedYm || t.ym) === ym);   // 다른 고정 지출이나 다른 달 몫으로 고른 결제는 빼요
  }).map(function (t) {
    var sc = t.ym === ym ? 0 : -1, a = spendOf(t);
    if (t.fixedOf === f.id) sc += 100;
    if (kws.some(function (k) { return norm(t.name).indexOf(k) >= 0; })) sc += 5;
    if (f['카테고리'] && t.cat === f['카테고리']) sc += 2;
    if (want > 0) { var g = Math.abs(a - want) / want; sc += g <= 0.1 ? 3 : g <= 0.3 ? 1 : 0; }
    if (due) { var dd = dayGap(t.date, due); sc += dd <= 3 ? 2 : dd <= 7 ? 1 : 0; }
    return { t: t, sc: sc };
  }).sort(function (a, b) { return b.sc - a.sc || (a.t.when < b.t.when ? 1 : a.t.when > b.t.when ? -1 : 0); })
    .slice(0, 80).map(function (x) { return x.t; });
}
function fixedPickSheet(sh) {
  var f = table('고정항목').filter(function (x) { return x.id === sh.id; })[0];
  if (!f) return '';
  var ym = sh.ym, x = fixedStatus(ym).filter(function (y) { return y.id === f.id; })[0];
  var cands = fixedCands(f, ym), sel = sh.sel;
  var shown = cands.filter(function (t, i) { return sh.all || i < 5 || sel[t.origId || t.id]; });
  var picked = cands.filter(function (t) { return sel[t.origId || t.id]; });
  var sum = picked.reduce(function (q, t) { return q + spendOf(t); }, 0);
  var names = [], norm = function (v) { return String(v || '').replace(/\s/g, '').toLowerCase(); };
  var kws = String(f['가맹점키워드'] || '').split(',').map(norm).filter(Boolean);
  picked.forEach(function (t) { if (t.name && names.indexOf(t.name) < 0 && !kws.some(function (k) { return norm(t.name).indexOf(k) >= 0; })) names.push(t.name); });
  var h = '<h2 style="margin:0;font-size:19px;font-weight:800">' + esc(f['이름']) + ' · ' + (+ym.slice(5, 7)) + '월 결제 고르기</h2>' +
    '<p style="margin:0;font-size:13px;color:var(--sub);line-height:1.5">' + monthOf(ym) + ' 고정 지출로 나간 결제를 골라 주세요. 여러 건을 골라도 되고, 금액이 예정과 달라도 \'나감\'으로 봐요.</p>' +
    '<div class="infobox"><div><span>' + (x && x.vary ? '대략 금액' : '예정 금액') + '</span><span>' + (num(f['금액']) ? won(num(f['금액'])) : '없음') + (num(f['결제일']) ? ' · 매월 ' + num(f['결제일']) + '일' : '') + '</span></div>' +
    (x && x.hits.length && !x.manual ? '<div><span>자동으로 찾은 결제</span><span>' + x.hits.map(function (t) { return esc(t.name) + ' ' + won(spendOf(t)); }).join('<br>') + '</span></div>' : '') +
    '<div><span>고른 결제</span><span style="font-weight:700;color:var(--ink)">' + picked.length + '건 · ' + won(sum) + '</span></div></div>' +
    '<div style="display:flex;flex-direction:column;gap:8px">' +
    (cands.length ? shown.map(function (t) {
      var b = t.origId || t.id, on = !!sel[b];
      return '<button class="assetbtn' + (on ? ' on' : '') + '" role="checkbox" aria-checked="' + on + '" data-a="fxPickTog" data-v="' + esc(b) + '"><span aria-hidden="true" style="font-size:20px">' + txIcon(t) + '</span><span style="flex:1;display:flex;flex-direction:column;gap:2px;min-width:0"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(t.name || '(이름 없음)') + '</span><span style="font-size:12px;color:var(--mute)">' + md(t.date) + ' · ' + won(spendOf(t)) + (t.cat ? ' · ' + esc(t.cat) : '') + (t.virtual ? ' · 할부 ' + t.instNo + '회차' : '') + '</span></span><span style="font-size:13px;color:var(--green);font-weight:800">' + (on ? '✓' : '') + '</span></button>';
    }).join('') + (!sh.all && cands.length > shown.length ? '<button class="assetbtn" data-a="fxPickMore" style="justify-content:center;color:var(--sub);font-weight:700">다른 결제 더 보기 (' + (cands.length - shown.length) + '건)</button>' : '')
      : '<p class="empty">' + monthOf(ym) + ' 지출이 아직 없어요</p>') + '</div>';
  if (names.length) h += '<label class="check"><input type="checkbox" data-a="fxPickLearn" ' + (sh.learn ? 'checked' : '') + '><span>다음 달부터 \'' + esc(names.join(', ')) + '\' 이름으로 자동으로 찾기</span></label>';
  return h + '<button class="primary" data-a="fxPickSave">저장</button>' +
    '<button class="secondary" data-a="fixedEdit" data-v="' + esc(f.id) + '">항목 고치기 (결제일·금액·찾을 이름)</button>';
}
function issueBtn(a, v, icon, title, sub) {
  return '<button data-a="' + a + '" data-v="' + esc(v) + '"><span aria-hidden="true" style="font-size:20px">' + icon + '</span><span style="flex:1;display:flex;flex-direction:column;gap:2px"><span style="font-size:14px;font-weight:700">' + esc(title) + '</span><span style="font-size:12px">' + esc(sub) + '</span></span>' + ICON.right + '</button>';
}
function netWorth() {
  var filled = 0;
  var a = table('자산').reduce(function (s, x) { if (x['현재잔액'] !== '' && x['현재잔액'] != null) filled++; return s + num(x['현재잔액']); }, 0);
  var d = table('부채').reduce(function (s, x) { return s + num(x['현재잔액']); }, 0);
  return { net: a - d, filled: filled };
}
function goalCard() {
  var goals = table('목표').filter(function (g) { return g['이름'] && num(g['목표금액']) > 0; });
  if (!goals.length) return '';
  var nw = netWorth();
  var nowIdx = NOW.getFullYear() * 12 + NOW.getMonth() + 1;
  var h = '<section class="card" style="display:flex;flex-direction:column;gap:14px"><div class="row" style="justify-content:space-between"><h2 class="h2">목표</h2><button data-a="goGoals" style="border:0;background:transparent;font-size:13px;color:var(--sub);padding:6px">수정</button></div>';
  goals.forEach(function (g) {
    var base = g['기준'] === '자산 합계' ? { net: assetTotal(), filled: nw.filled } : nw;
    var target = num(g['목표금액']);
    var gm = String(g['목표월'] || '').slice(0, 7);
    var left = gm ? (+gm.slice(0, 4) * 12 + +gm.slice(5, 7)) - nowIdx : 0;
    var gap = target - base.net;
    var pct = Math.max(0, Math.min(1, base.net / target));
    var line;
    if (!nw.filled) line = '자산 잔액을 넣으면 매달 얼마씩 모아야 하는지 알려줘요';
    else if (gap <= 0) line = '이미 달성했어요';
    else if (left <= 0) line = '목표 시점이 지났어요 · ' + won(gap) + ' 남았어요';
    else line = '월 <b style="color:var(--ink)">' + won(Math.ceil(gap / left / 1000) * 1000) + '</b>씩 모으면 돼요 · ' + left + '개월 남음';
    h += '<div style="display:flex;flex-direction:column;gap:8px"><div class="row" style="justify-content:space-between;gap:8px"><span style="font-size:15px;font-weight:700">' + esc(g['이름']) + '</span><span style="font-size:13px;color:var(--mute);white-space:nowrap">' + (gm ? gm.replace('-', '.') + ' · ' : '') + won(target) + '</span></div>' +
      '<div class="bar" role="img" aria-label="진행률 ' + Math.round(pct * 100) + '%"><i style="width:' + (nw.filled ? Math.round(pct * 100) : 0) + '%"></i></div>' +
      '<span style="font-size:13px;color:var(--sub)">' + line + '</span></div>';
  });
  return h + '</section>';
}

/* ---------- 내역 ---------- */
function ledgerData() {
  var tx = allTx();
  var month = tx.filter(function (t) { return t.ym === S.ym; });
  var q = S.q.trim();
  var searching = !!q;
  function match(t) {
    var f = S.filter;
    if (f === 'income' && t.type !== '수입') return false;
    if (f === 'spend' && !(t.type === '지출' || t.type === '취소')) return false;
    if (f === 'transfer' && t.type !== '이체') return false;
    if (f === 'saving' && t.type !== '저축') return false;
    if (f === 'alert' && t.type !== '확인 필요') return false;
    if (searching) {
      var needle = q.replace(/\s/g, '').toLowerCase();
      var digits = q.replace(/[^0-9]/g, '');
      var hay = (t.name + t.via + t.cat + t.memo).replace(/\s/g, '').toLowerCase();
      if (!(hay.indexOf(needle) >= 0 || (digits.length >= 2 && String(t.amt).indexOf(digits) >= 0))) return false;
    }
    return true;
  }
  var pool = searching ? tx : month;   // 검색은 전체 기간에서
  var list = pool.filter(function (t) { return match(t) && (searching || !S.sel || t.day === S.sel); });
  var dir = S.sortDir === 'asc' ? 1 : -1;
  list.sort(function (a, b) { var v = S.sortKey === 'amount' ? a.amt - b.amt : (a.when < b.when ? -1 : a.when > b.when ? 1 : 0); return v * dir; });
  var alertCount = tx.filter(function (t) { return t.type === '확인 필요'; }).length;
  return { tx: tx, month: month, list: list, searching: searching, alertCount: alertCount };
}
function ledgerView() {
  var L = ledgerData();
  var y = +S.ym.slice(0, 4), m = +S.ym.slice(5, 7);
  var headH = S.searchOpen ? 136 : 80;
  var h = '<div class="pillwrap" id="pillwrap"><div class="pill">' +
    '<button class="iconbtn" style="width:40px" aria-label="이전 달" data-a="month" data-v="-1">' + ICON.left + '</button>' +
    '<button class="ymbtn' + (S.pickerOpen ? ' on' : '') + '" data-a="picker" aria-expanded="' + S.pickerOpen + '" aria-label="연도와 월 선택">' + y + '년 ' + m + '월</button>' +
    '<button class="iconbtn" style="width:40px" aria-label="다음 달" data-a="month" data-v="1">' + ICON.right + '</button>' +
    '<span style="flex:1"></span>' +
    '<button class="iconbtn" style="color:var(--ink);background:' + (S.searchOpen ? 'var(--line)' : 'transparent') + '" aria-label="' + (S.searchOpen ? '검색 닫기' : '내역 검색') + '" aria-pressed="' + S.searchOpen + '" data-a="search">' + ICON.search + '</button></div>';
  if (S.searchOpen) h += '<label class="searchbar"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#6B7684" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><span class="sr">내역 검색</span><input id="q" type="search" placeholder="가맹점, 금액, 카드, 카테고리" value="' + esc(S.q) + '" autocomplete="off"></label>';
  if (S.pickerOpen) {
    h += '<div class="picker" role="dialog" aria-label="연도와 월 선택"><div class="row" style="justify-content:center;gap:8px"><button class="iconbtn" style="width:40px;height:40px" aria-label="이전 해" data-a="pickYear" data-v="-1">' + ICON.left + '</button><span style="font-size:16px;font-weight:800;min-width:72px;text-align:center">' + S.pickYear + '년</span><button class="iconbtn" style="width:40px;height:40px" aria-label="다음 해" data-a="pickYear" data-v="1">' + ICON.right + '</button></div><div class="mgrid">';
    for (var i = 1; i <= 12; i++) {
      var key = S.pickYear + '-' + p2(i);
      h += '<button class="' + (key === S.ym ? 'on' : '') + (key > TODAY.slice(0, 7) ? ' future' : '') + '" data-a="pickMonth" data-v="' + key + '">' + i + '월</button>';
    }
    h += '</div></div>';
  }
  h += '</div><div class="view" id="ledgerMain" style="padding-top:calc(var(--safe-t) + ' + (headH + 20) + 'px)">' + ledgerBody(L) + '</div>';
  return h;
}
function ledgerBody(L) {
  var h = statusBanner();
  var filters = [['all', '전체'], ['income', '수입'], ['spend', '지출'], ['transfer', '이체'], ['saving', '저축'], ['alert', '확인 필요 ' + L.alertCount]];
  h += '<div class="chips" role="tablist" aria-label="내역 종류">' + filters.map(function (f) {
    return '<button role="tab" class="chip' + (f[0] === 'alert' ? ' warn' : '') + (S.filter === f[0] ? ' on' : '') + '" aria-selected="' + (S.filter === f[0]) + '" data-a="filter" data-v="' + f[0] + '">' + f[1] + '</button>';
  }).join('') + '</div>';
  var cm = calMode(), monthSum = L.month.reduce(function (s, t) { return s + cm.val(t); }, 0);
  var monthLine = S.filter === 'alert' ? '확인 필요 ' + L.month.filter(function (t) { return t.type === '확인 필요'; }).length + '건 · ' + won(monthSum)
    : (+S.ym.slice(5)) + '월 ' + cm.label + ' ' + won(monthSum);
  var sub = L.searching ? '전체 기간에서 \'' + S.q.trim() + '\' 검색 결과 ' + L.list.length + '건'
    : (S.sel ? md(S.ym + '-' + p2(S.sel)) + ' · 같은 날짜를 한 번 더 누르면 전체 보기' : monthLine);
  h += '<span style="font-size:12px;color:var(--mute)">' + esc(sub) + '</span>';
  if (!L.searching) h += calendar(L.month);
  h += '<section class="card" style="padding:14px 20px 8px"><div class="row" style="justify-content:flex-end"><div class="seg" role="group" aria-label="정렬">' +
    [['date', '날짜'], ['amount', '금액']].map(function (s) {
      var on = S.sortKey === s[0];
      return '<button class="' + (on ? 'on' : '') + '" aria-pressed="' + on + '" data-a="sort" data-v="' + s[0] + '">' + s[1] + (on ? (S.sortDir === 'desc' ? ' ↓' : ' ↑') : '') + '</button>';
    }).join('') + '</div></div>';
  if (!L.list.length) h += '<p class="empty">' + (L.searching ? '\'' + esc(S.q.trim()) + '\'에 맞는 내역이 없어요' : '해당하는 내역이 없어요') + '</p>';
  else if (S.sortKey === 'date' && (!S.sel || L.searching)) {
    var order = [];
    L.list.forEach(function (t) { if (order.indexOf(t.date) < 0) order.push(t.date); });
    order.forEach(function (date) {
      var items = L.list.filter(function (t) { return t.date === date; });
      var tot = L.tx.filter(function (t) { return t.date === date; }).reduce(function (s, t) { return s + spendOf(t); }, 0);
      h += '<div class="grouphead"><span>' + (L.searching ? dotted(date) : md(date)) + ' (' + WK[dow(date)] + ')</span><span>' + (tot && !L.searching ? '-' + won(tot) : '') + '</span></div>' +
        items.map(function (t) { return txRow(t, false); }).join('');
    });
  } else {
    h += '<div style="padding-top:6px">' + L.list.map(function (t) { return txRow(t, !S.sel || L.searching); }).join('') + '</div>';
  }
  return h + '</section>';
}
/** 내역 위 필터(전체·수입·지출·이체·저축·확인 필요)에 맞춰 캘린더에 어떤 금액을 보여 줄지 */
function calMode() {
  var f = S.filter;
  function only(type) { return function (t) { return t.type === type ? t.amt : 0; }; }
  if (f === 'income') return { label: '수입', val: only('수입'), sign: '+', color: 'var(--blue2)' };
  if (f === 'transfer') return { label: '이체', val: only('이체'), sign: '', color: 'var(--sub)' };
  if (f === 'saving') return { label: '저축', val: only('저축'), sign: '', color: 'var(--green)' };
  if (f === 'alert') return { label: '확인 필요', val: only('확인 필요'), sign: '', color: 'var(--warn)' };
  return { label: '지출', val: spendOf, sign: '-', color: '' };
}
function calendar(month) {
  var first = dow(S.ym + '-01'), last = daysIn(S.ym);
  var totals = {}, cm = calMode();
  month.forEach(function (t) { totals[t.day] = (totals[t.day] || 0) + cm.val(t); });
  var h = '<section class="cal"><div class="calgrid calhead"><span style="color:var(--sun)">일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span style="color:var(--sat)">토</span></div><div class="calgrid">';
  for (var b = 0; b < first; b++) h += '<div style="height:46px"></div>';
  for (var n = 1; n <= last; n++) {
    var date = S.ym + '-' + p2(n), w = (first + n - 1) % 7, t = totals[n] || 0;
    var future = date > TODAY;
    var color = future && S.sel !== n ? '#8B95A1' : (w === 0 ? 'var(--sun)' : w === 6 ? 'var(--sat)' : 'var(--ink)');
    var short = function (x) { return x >= 10000 ? (x / 10000).toFixed(1).replace(/\.0$/, '') + '만' : fmt(x); };
    var label = t > 0 ? cm.sign + short(t) : (t < 0 && cm.sign === '-' ? '+' + fmt(-t) : '');
    h += '<button class="day' + (S.sel === n ? ' sel' : '') + (date === TODAY ? ' today' : '') + '" data-a="day" data-v="' + n + '" aria-label="' + n + '일' + (t ? ' ' + cm.label + ' ' + won(Math.abs(t)) : '') + '">' +
      '<span class="n" style="color:' + color + '">' + n + '</span><span class="a"' + (cm.color && label ? ' style="color:' + cm.color + '"' : '') + '>' + label + '</span></button>';
  }
  return h + '</div></section>';
}
function onScroll() {
  var w = document.getElementById('pillwrap');
  if (w) w.classList.toggle('scrolled', window.scrollY > 4);
  var ap = document.getElementById('assetPill');
  if (ap) { var on = window.scrollY > 170; ap.style.opacity = on ? '1' : '0'; ap.style.visibility = on ? 'visible' : 'hidden'; ap.style.transform = on ? 'translate(-50%,0)' : 'translate(-50%,-8px)'; }
}
window.addEventListener('scroll', onScroll, { passive: true });

/* =========================== 공통 계산 =========================== */
function monthIdx(ym) { return +ym.slice(0, 4) * 12 + +ym.slice(5, 7) - 1; }
function ymFromIdx(i) { return Math.floor(i / 12) + '-' + p2(i % 12 + 1); }
function compact(n) {
  n = Math.round(Number(n) || 0); var a = Math.abs(n), s = n < 0 ? '-' : '';
  if (a >= 100000000) return s + (a / 100000000).toFixed(a >= 1000000000 ? 0 : 1).replace(/\.0$/, '') + '억';
  if (a >= 10000) return s + (a >= 1000000 ? Math.round(a / 10000) : (a / 10000).toFixed(1).replace(/\.0$/, '')) + '만';
  return s + fmt(a);
}
function signed(n) { return (n > 0 ? '+' : n < 0 ? '-' : '') + won(Math.abs(n)); }
/** 대출 한 달 납입 계산: 만기일시·원금균등·원리금균등, 거치 기간 반영 */
function loanPlan(d, ym) {
  var bal = num(d['현재잔액']), p0 = num(d['원금']) || bal, r = num(d['금리']) / 100 / 12;
  var s = String(d['시작일'] || '').slice(0, 7), e = String(d['종료일'] || '').slice(0, 7);
  var z = { interest: 0, principal: 0, total: 0, k: 0, inGrace: false };
  if (!s || !bal) return z;
  var k = monthIdx(ym) - monthIdx(s);
  if (k < 1) return z;
  var total = e ? monthIdx(e) - monthIdx(s) : 0, grace = num(d['거치개월']);
  var way = String(d['상환방식'] || ''), interest = Math.floor(bal * r), pr = 0;
  if (way.indexOf('만기') >= 0) { if (e && ym >= e) pr = bal; }
  else if (k > grace) {
    if (way.indexOf('원금') >= 0) pr = Math.round(p0 / Math.max(1, total - grace));
    else { var n = Math.max(1, total - k + 1); var pmt = r ? bal * r / (1 - Math.pow(1 + r, -n)) : bal / n; pr = Math.round(pmt - interest); }
    pr = Math.min(bal, Math.max(0, pr));
  }
  return { interest: interest, principal: pr, total: interest + pr, k: k, inGrace: k <= grace && way.indexOf('만기') < 0 };
}
function isAutoAsset(a) {
  if (/^자동/.test(String(a['갱신방식'] || ''))) return true;
  return table('계좌카드').some(function (c) { return c['연결자산ID'] === a.id; });
}
function assetLogs(id) {
  return table('자산기록').filter(function (l) { return l['자산ID'] === id; })
    .map(function (l) { return { when: normWhen(l['날짜']), bal: num(l['잔액']), src: String(l['출처'] || ''), memo: String(l['메모'] || '') }; })
    .sort(function (a, b) { return a.when < b.when ? -1 : 1; });
}
/** 그 달 말 기준 잔액. 기록이 없으면 지금 잔액을 그대로 씀 */
function assetAt(a, ym, logs) {
  logs = logs || assetLogs(a.id);
  var cur = TODAY.slice(0, 7);
  if (ym >= cur) return num(a['현재잔액']);
  if (!logs.length) return num(a['현재잔액']);
  var end = ym + '-31 23:59', v = null;
  logs.forEach(function (l) { if (l.when <= end) v = l.bal; });
  return v;
}
function debtTotal() { return table('부채').filter(function (d) { return d.id; }).reduce(function (s, d) { return s + num(d['현재잔액']); }, 0); }
function assetTotal() { return table('자산').filter(function (a) { return a.id && !isTrue(a['숨김']); }).reduce(function (s, a) { return s + num(a['현재잔액']); }, 0); }
/** 최근 n개월 순자산. 기록이 시작되기 전 달은 비워 둠 */
function netSeries(n) {
  var cur = monthIdx(TODAY.slice(0, 7)), list = assets(), debt = debtTotal();
  var logsById = {}; list.forEach(function (a) { logsById[a.id] = assetLogs(a.id); });
  var first = null;
  table('자산기록').forEach(function (l) { var w = normWhen(l['날짜']).slice(0, 7); if (!first || w < first) first = w; });
  var out = [];
  for (var i = n - 1; i >= 0; i--) {
    var ym = ymFromIdx(cur - i);
    var known = i === 0 || (first && ym >= first);
    var v = 0;
    if (known) list.forEach(function (a) { var x = assetAt(a, ym, logsById[a.id]); v += x == null ? 0 : x; });
    out.push({ ym: ym, v: known ? v - debt : null });
  }
  return out;
}
function lineChart(points, color, h) {
  h = h || 96;
  var vals = points.filter(function (p) { return p.v != null; }).map(function (p) { return p.v; });
  var W = 310, top = 14, bottom = h - 26;
  var svg = '<svg viewBox="0 0 ' + W + ' ' + h + '" width="100%" role="img" aria-label="최근 ' + points.length + '개월 흐름">' +
    '<line x1="0" y1="' + top + '" x2="' + W + '" y2="' + top + '" stroke="#F2F4F6"/><line x1="0" y1="' + ((top + bottom) / 2) + '" x2="' + W + '" y2="' + ((top + bottom) / 2) + '" stroke="#F2F4F6"/><line x1="0" y1="' + bottom + '" x2="' + W + '" y2="' + bottom + '" stroke="#E5E8EB"/>';
  var step = W / points.length;
  var min = Math.min.apply(null, vals.length ? vals : [0]), max = Math.max.apply(null, vals.length ? vals : [1]);
  if (max === min) { max += 1; min -= 1; }
  var pts = [];
  points.forEach(function (p, i) {
    var x = step * i + step / 2;
    svg += '<text x="' + x + '" y="' + (h - 6) + '" text-anchor="middle" font-size="11" fill="' + (i === points.length - 1 ? '#191F28' : '#6B7684') + '"' + (i === points.length - 1 ? ' font-weight="700"' : '') + '>' + (+p.ym.slice(5)) + '월</text>';
    if (p.v != null) pts.push([x, bottom - (p.v - min) / (max - min) * (bottom - top - 4) - 2]);
  });
  if (pts.length > 1) svg += '<polyline points="' + pts.map(function (q) { return q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join(' ') + '" fill="none" stroke="' + color + '" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>';
  if (pts.length) { var l = pts[pts.length - 1]; svg += '<circle cx="' + l[0] + '" cy="' + l[1] + '" r="5" fill="' + color + '" stroke="#fff" stroke-width="2.5"/>'; }
  return svg + '</svg>';
}

/* =========================== 자산 탭 =========================== */
function assetSub(a) {
  var last = String(a['마지막갱신'] || '');
  var day = last ? md(normWhen(last).slice(0, 10)) : '';
  if (isAutoAsset(a)) {
    var src = assetLogs(a.id).map(function (l) { return l.src; }).pop();   // 마지막에 잔액이 바뀐 방법 (통장을 연결한 적금도 알림에 잔액이 없으면 내역으로 늘어요)
    var how = a['갱신방식'] === '자동-계산' ? '알림 입출금으로 계산' : src !== '내역' && table('계좌카드').some(function (c) { return c['연결자산ID'] === a.id; }) ? '입출금 알림 잔액' : '내역에서 연결';
    return ['자동 · ' + how + (day ? ' · ' + day : ''), '#0F7B55'];
  }
  if (a['현재잔액'] === '' || a['현재잔액'] == null) return ['수기 · 잔액을 넣어 주세요', '#C2410C'];
  var nag = MANUAL_KINDS.indexOf(a['종류']) >= 0;
  if (nag && (!last || normWhen(last).slice(0, 7) < shiftYM(TODAY.slice(0, 7), -1))) return ['수기 · ' + (day || '-') + ' · 업데이트가 필요해요', '#C2410C'];
  if (!nag) return ['수기 · 바뀔 때만 고쳐요' + (day ? ' · ' + day : ''), '#6B7684'];
  return ['수기 · ' + day + ' 업데이트', '#6B7684'];
}
/** 값이 오르내려서 매달 직접 넣어야 하는 종류 */
var MANUAL_KINDS = ['현금', '주식', '코인', '연금'];
function staleCount() { return assets().filter(function (a) { return !isAutoAsset(a) && assetSub(a)[1] === '#C2410C'; }).length; }
function assetsView() {
  if (S.page && S.page.kind === 'asset') return assetDetailPage();
  if (S.page && S.page.kind === 'debt') return debtDetailPage();
  if (S.page && S.page.kind === 'bulk') return bulkPage();
  var A = assetTotal(), D = debtTotal(), net = A - D;
  var ser = netSeries(6), prev = ser[ser.length - 2] && ser[ser.length - 2].v;
  var tab = S.assetTab || 'all';
  var stale = staleCount();
  var h = '<div class="pillwrap" id="assetPill" aria-hidden="true" style="opacity:0;visibility:hidden;transform:translate(-50%,-8px);transition:opacity .2s,transform .2s,visibility .2s"><div class="pill" style="padding:0 20px;gap:10px;box-shadow:0 6px 20px rgba(25,31,40,.12);pointer-events:none"><span style="font-size:13px;color:var(--mute)">순자산</span><span style="font-size:16px;font-weight:800">' + won(net) + '</span></div></div>';
  h += '<div class="view">' + statusBanner() +
    '<div class="row" style="gap:4px"><button data-a="openBulk" style="margin-right:auto;height:36px;padding:0 14px 0 10px;border:0;border-radius:18px;background:#fff;color:var(--ink2);font-size:13px;font-weight:700;display:flex;align-items:center;gap:6px;box-shadow:0 1px 3px rgba(25,31,40,.06)">' +
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 21v-5h5"/></svg><span>한 번에 업데이트</span>' +
    (stale ? '<span style="min-width:18px;height:18px;border-radius:9px;background:#FF922B;color:#fff;font-size:11px;display:flex;align-items:center;justify-content:center;padding:0 5px">' + stale + '</span>' : '') + '</button>' +
    '<button data-a="openGroups" style="height:36px;padding:0 12px;border:0;border-radius:18px;background:#fff;color:var(--ink2);font-size:13px;font-weight:700;box-shadow:0 1px 3px rgba(25,31,40,.06)">🗂️ 그룹</button>' +
    '<button class="iconbtn" style="color:var(--ink)" aria-label="자산 또는 부채 추가" data-a="addPick">' + ICON.plus + '</button></div>' +
    '<section class="card" style="padding:16px 20px;display:flex;flex-direction:column;gap:4px"><div style="font-size:13px;color:var(--mute)">순자산</div><div style="font-size:26px;line-height:32px;font-weight:800;letter-spacing:-.5px">' + won(net) + '</div>' +
    (prev != null ? '<div style="font-size:12px;color:var(--sub)">지난달보다 ' + signed(net - prev) + '</div>' : '') +
    '<div role="img" aria-label="자산과 대출 비율" style="display:flex;gap:3px;height:8px;margin-top:10px"><div style="flex:' + Math.max(A, 1) + ';background:#3268F0;border-radius:4px 0 0 4px"></div><div style="flex:' + Math.max(D, 0.0001) + ';background:#E5534B;border-radius:0 4px 4px 0"></div></div>' +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px"><div style="display:flex;flex-direction:column;gap:2px"><div class="row" style="gap:6px;font-size:12px;color:var(--sub)"><span style="width:8px;height:8px;border-radius:4px;background:#3268F0"></span>자산</div><span style="font-size:14px;font-weight:700;color:#1F4FC7">' + won(A) + '</span></div>' +
    '<div style="display:flex;flex-direction:column;gap:2px"><div class="row" style="gap:6px;font-size:12px;color:var(--sub)"><span style="width:8px;height:8px;border-radius:4px;background:#E5534B"></span>대출</div><span style="font-size:14px;font-weight:700;color:var(--red)">' + won(D) + '</span></div></div></section>';
  var known = ser.filter(function (p) { return p.v != null; }).length;
  h += '<section class="card" style="padding:16px 20px 12px;display:flex;flex-direction:column;gap:6px"><div class="row" style="justify-content:space-between;align-items:baseline"><h2 class="h2" style="font-size:15px">자산 흐름</h2><span style="font-size:12px;color:var(--mute)">최근 6개월 순자산</span></div>' +
    (known > 1 ? lineChart(ser, '#3268F0') : '<p class="empty" style="padding:16px 0">잔액 기록이 두 달 이상 쌓이면 흐름이 그려져요</p>') + '</section>';
  h += '<div style="padding:0 4px;font-size:12px;color:var(--mute)">' + (+TODAY.slice(5, 7)) + '월 말 기준으로 정리돼요</div>';
  h += '<section class="card" style="padding:14px 16px 6px">' + segTabs('assetTab', [['all', '전체'], ['asset', '자산'], ['debt', '부채']], tab);
  var sum = tab === 'asset' ? A : tab === 'debt' ? D : net;
  h += '<div class="row" style="justify-content:space-between;align-items:baseline;padding:14px 4px 4px"><span style="font-size:13px;color:var(--mute)">' + (tab === 'asset' ? '자산 합계' : tab === 'debt' ? '부채 합계' : '순자산') + '</span><span style="font-size:15px;font-weight:800;color:' + (tab === 'debt' ? 'var(--red)' : tab === 'asset' ? '#1F4FC7' : 'var(--ink)') + '">' + won(sum) + '</span></div>';
  if (tab !== 'debt') {
    var groups = {}, order = [];
    assets().forEach(function (a) {
      var g = String(a['그룹'] || '').trim();
      if (!g) order.push({ a: a });
      else { if (!groups[g]) { groups[g] = []; order.push({ g: g }); } groups[g].push(a); }
    });
    var assetRow = function (a, indent) {
      var sub = assetSub(a);
      return listRow('openAsset', a.id, '#3268F0', (ASSET_EMOJI[a['종류']] || '📦') + ' ' + a['이름'], sub[0], sub[1], a['현재잔액'] === '' ? '-' : won(num(a['현재잔액'])), '#1F4FC7', indent);
    };
    order.forEach(function (o) {
      if (o.a) { h += assetRow(o.a); return; }
      var list = groups[o.g], open = S.grpOpen && S.grpOpen[o.g];
      var tot = list.reduce(function (q, a) { return q + num(a['현재잔액']); }, 0);
      var need = list.filter(function (a) { return assetSub(a)[1] === '#C2410C'; }).length;
      h += '<button data-a="grpToggle" data-v="' + esc(o.g) + '" aria-expanded="' + !!open + '" style="width:100%;border:0;border-top:1px solid #F2F4F6;background:transparent;text-align:left;display:flex;align-items:center;gap:12px;padding:11px 4px">' +
        '<span style="width:10px;height:10px;flex-shrink:0;border-radius:3px;background:#3268F0"></span><span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px"><span style="font-size:15px;font-weight:700">🗂️ ' + esc(o.g) + '</span><span style="font-size:11px;color:' + (need ? '#C2410C' : 'var(--mute)') + '">' + list.length + '개 자산' + (need ? ' · ' + need + '개 업데이트 필요' : '') + '</span></span>' +
        '<span style="font-size:15px;font-weight:700;color:#1F4FC7;white-space:nowrap">' + won(tot) + '</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#B0B8C1" stroke-width="2" stroke-linecap="round" aria-hidden="true" style="transform:rotate(' + (open ? 270 : 90) + 'deg);transition:transform .15s"><path d="m9 6 6 6-6 6"/></svg></button>';
      if (open) list.forEach(function (a) { h += assetRow(a, true); });
    });
  }
  if (tab !== 'asset') table('부채').filter(function (d) { return d.id; }).forEach(function (d) {
    var plan = loanPlan(d, TODAY.slice(0, 7));
    h += listRow('openDebt', d.id, '#E5534B', d['이름'], (d['금리'] ? '연 ' + d['금리'] + '% · ' : '') + (plan.total ? '이번 달 ' + won(plan.total) + ' 예상' : String(d['상환방식'] || '')), '#6B7684', won(num(d['현재잔액'])), 'var(--red)');
  });
  if (!assets().length && !table('부채').length) h += '<p class="empty">오른쪽 위 + 버튼으로 자산을 추가해 주세요</p>';
  return h + '</section></div>';
}
function segTabs(key, items, cur) {
  return '<div role="tablist" style="display:grid;grid-template-columns:repeat(' + items.length + ',1fr);gap:4px;background:var(--bg);border-radius:12px;padding:4px">' + items.map(function (t) {
    var on = cur === t[0];
    return '<button role="tab" aria-selected="' + on + '" data-a="seg" data-k="' + key + '" data-v="' + t[0] + '" style="height:36px;border:0;border-radius:9px;font-size:14px;background:' + (on ? '#fff' : 'transparent') + ';color:' + (on ? 'var(--ink)' : 'var(--mute)') + ';font-weight:' + (on ? 700 : 500) + ';box-shadow:' + (on ? '0 1px 3px rgba(25,31,40,.12)' : 'none') + '">' + t[1] + '</button>';
  }).join('') + '</div>';
}
function listRow(a, v, dot, name, sub, subColor, amt, amtColor, indent) {
  return '<button data-a="' + a + '" data-v="' + esc(v) + '" style="width:100%;border:0;border-top:1px solid #F2F4F6;background:' + (indent ? '#FAFBFC' : 'transparent') + ';text-align:left;display:flex;align-items:center;gap:12px;padding:11px 4px 11px ' + (indent ? '26px' : '4px') + '">' +
    '<span style="width:' + (indent ? 6 : 10) + 'px;height:' + (indent ? 6 : 10) + 'px;flex-shrink:0;border-radius:5px;background:' + dot + (indent ? ';opacity:.6' : '') + '"></span>' +
    '<span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px"><span style="font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(name) + '</span>' + (sub ? '<span style="font-size:11px;color:' + subColor + ';font-weight:500">' + esc(sub) + '</span>' : '') + '</span>' +
    '<span style="font-size:15px;font-weight:700;color:' + amtColor + ';white-space:nowrap">' + amt + '</span>' +
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#B0B8C1" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>';
}
function backBar(title, label) {
  return '<div style="position:sticky;top:0;z-index:8;margin:calc(-1 * (var(--safe-t) + var(--top,20px))) -20px 0;padding:calc(var(--safe-t) + 8px) 12px 8px;background:var(--bg)">' +
    '<button data-a="back" aria-label="뒤로" style="height:44px;border:0;background:transparent;display:flex;align-items:center;gap:2px;padding:0 8px 0 2px;color:var(--ink);font-size:16px;font-weight:700"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>' + esc(label || '뒤로') + '</button></div>' +
    (title ? '<h1 style="margin:0;padding:0 4px;font-size:22px;font-weight:800">' + esc(title) + '</h1>' : '');
}
function assetDetailPage() {
  var a = assetById(S.page.id); if (!a) { S.page = null; return assetsView(); }
  var logs = assetLogs(a.id), cur = TODAY.slice(0, 7), ser = [];
  for (var i = 5; i >= 0; i--) { var ym = shiftYM(cur, -i); var v = assetAt(a, ym, logs); ser.push({ ym: ym, v: logs.length && ym < (logs[0].when.slice(0, 7)) ? null : v }); }
  var prev = ser[4].v;
  var bal = num(a['현재잔액']);
  var h = '<div class="view">' + backBar('', '자산') +
    '<div style="display:flex;flex-direction:column;gap:4px;padding:0 4px"><span style="font-size:14px;color:var(--mute)">' + esc(a['종류'] || '자산') + (a['메모'] ? ' · ' + esc(a['메모']) : '') + '</span><h1 style="margin:0;font-size:22px;font-weight:800">' + esc(a['이름']) + '</h1>' +
    '<span style="font-size:28px;font-weight:800;color:#1F4FC7">' + (a['현재잔액'] === '' ? '잔액 없음' : won(bal)) + '</span>' + (prev != null ? '<span style="font-size:13px;color:var(--sub)">지난달보다 ' + signed(bal - prev) + '</span>' : '') + '</div>' +
    '<section class="card" style="padding:16px 20px 12px;display:flex;flex-direction:column;gap:6px"><div class="row" style="justify-content:space-between"><h2 class="h2" style="font-size:15px">잔액 추이</h2><span style="font-size:12px;color:var(--mute)">최근 6개월</span></div>' +
    (ser.filter(function (p) { return p.v != null; }).length > 1 ? lineChart(ser, '#3268F0', 110) : '<p class="empty" style="padding:16px 0">기록이 두 달 이상 쌓이면 추이가 그려져요</p>') + '</section>' +
    '<section class="card" style="padding:16px 20px 6px"><h2 class="h2" style="font-size:15px;margin-bottom:4px">변동 내역</h2>';
  var hist = logs.slice().reverse().slice(0, 30);
  if (!hist.length) h += '<p class="empty">아직 기록이 없어요</p>';
  hist.forEach(function (l, i) {
    var before = logs[logs.length - 2 - i];
    var diff = before ? l.bal - before.bal : null;
    var title = l.src === '계산' ? '알림 입출금 반영' : l.src === '내역' ? (diff != null && diff < 0 ? '연결 해제' : '내역에서 연결') : l.src === '알림' ? '알림 잔액 갱신' : '잔액 업데이트';
    h += '<div class="row" style="gap:12px;padding:12px 0;border-top:1px solid #F2F4F6"><span style="flex:1;display:flex;flex-direction:column;gap:2px"><span style="font-size:15px">' + title + '</span><span style="font-size:12px;color:var(--mute)">' + dotted(l.when.slice(0, 10)) + ' ' + l.when.slice(11, 16) + ' · 잔액 ' + won(l.bal) + '</span></span>' +
      '<span style="font-size:15px;font-weight:700;color:' + (diff == null ? 'var(--ink)' : diff >= 0 ? '#1F4FC7' : 'var(--red)') + '">' + (diff == null ? won(l.bal) : signed(diff)) + '</span></div>';
  });
  h += '</section><button class="secondary" style="background:#fff;border:1px solid var(--line2)" data-a="editBal" data-v="' + esc(a.id) + '">잔액 업데이트</button>' +
    '<button class="secondary" data-a="editAsset" data-v="' + esc(a.id) + '">이름·종류 수정</button></div>';
  return h;
}
function debtDetailPage() {
  var d = table('부채').filter(function (x) { return x.id === S.page.id; })[0]; if (!d) { S.page = null; return assetsView(); }
  var cur = TODAY.slice(0, 7), plan = loanPlan(d, cur);
  var h = '<div class="view">' + backBar('', '자산') +
    '<div style="display:flex;flex-direction:column;gap:4px;padding:0 4px"><span style="font-size:14px;color:var(--mute)">부채</span><h1 style="margin:0;font-size:22px;font-weight:800">' + esc(d['이름']) + '</h1><span style="font-size:28px;font-weight:800;color:var(--red)">' + won(num(d['현재잔액'])) + '</span></div>' +
    '<section class="card"><div class="infobox" style="background:transparent;padding:0">' +
    '<div><span>원금</span><span>' + won(num(d['원금'])) + '</span></div><div><span>금리</span><span>연 ' + esc(d['금리']) + '%</span></div>' +
    '<div><span>기간</span><span>' + esc(String(d['시작일']).slice(0, 10).replace(/-/g, '.')) + ' ~ ' + esc(String(d['종료일']).slice(0, 10).replace(/-/g, '.')) + '</span></div>' +
    (num(d['거치개월']) ? '<div><span>거치 기간</span><span>' + num(d['거치개월']) + '개월</span></div>' : '') +
    '<div><span>상환 방식</span><span>' + esc(d['상환방식']) + '</span></div><div><span>매월 상환일</span><span>' + esc(d['상환일']) + '일</span></div>' +
    '<div style="padding-top:8px;border-top:1px solid var(--line)"><span style="font-weight:700;color:var(--ink)">이번 달 예상 납입액</span><span style="font-weight:800">' + won(plan.total) + '</span></div>' +
    '<div><span>그중 이자</span><span>' + won(plan.interest) + (plan.inGrace ? ' (거치 기간)' : '') + '</span></div>' +
    '</div></section>' +
    '<p style="margin:0;padding:0 4px;font-size:12px;color:var(--mute);line-height:1.5">예상 납입액은 남은 원금 기준으로 계산한 값이에요. 실제 청구 금액과 조금 다를 수 있어요.</p>' +
    '<button class="secondary" style="background:#fff;border:1px solid var(--line2)" data-a="editDebt" data-v="' + esc(d.id) + '">부채 정보 수정</button></div>';
  return h;
}
function bulkPage() {
  // 값이 날마다 오르내리는 주식·코인·연금(현금)만. 보증금처럼 계약 때만 바뀌는 건 자산 화면에서 직접 고쳐요
  var list = assets().filter(function (a) { return !isAutoAsset(a) && MANUAL_KINDS.indexOf(a['종류']) >= 0; });
  var auto = assets().filter(isAutoAsset).map(function (a) { return a['이름']; });
  var vals = S.page.vals || {};
  var h = '<div class="view">' + backBar('', '자산') + '<div style="padding:0 4px;display:flex;flex-direction:column;gap:4px"><h1 style="margin:0;font-size:22px;font-weight:800">수기 자산 업데이트</h1><span style="font-size:13px;color:var(--mute)">' + dotted(TODAY) + ' 기준 · 바뀐 자산만 새 잔액을 넣으면 돼요</span></div>' +
    '<section class="card" style="padding:6px 20px">';
  list.forEach(function (a) {
    var sub = assetSub(a);
    h += '<div style="display:flex;flex-direction:column;gap:8px;padding:12px 0;border-top:1px solid #F2F4F6"><div class="row" style="justify-content:space-between;gap:8px"><span style="font-size:15px;font-weight:700">' + (ASSET_EMOJI[a['종류']] || '📦') + ' ' + esc(a['이름']) + '</span><span style="font-size:12px;color:' + sub[1] + '">' + esc(sub[0].replace(/^수기 · /, '')) + '</span></div>' +
      '<input class="bulkIn" data-id="' + esc(a.id) + '" inputmode="numeric" placeholder="지금 ' + (a['현재잔액'] === '' ? '잔액 없음' : won(num(a['현재잔액']))) + '" value="' + esc(vals[a.id] ? fmt(vals[a.id]) : '') + '" style="height:46px;border:1px solid var(--line2);border-radius:12px;padding:0 14px;font-size:16px;width:100%"></div>';
  });
  if (!list.length) h += '<p class="empty">수기로 업데이트할 자산이 없어요</p>';
  h += '</section>' + (auto.length ? '<p style="margin:0;padding:0 4px;font-size:12px;color:var(--mute);line-height:1.5">알림이나 내역으로 자동 갱신되는 자산(' + esc(auto.join(', ')) + ')은 여기 나오지 않아요.</p>' : '') +
    '<p style="margin:0;padding:0 4px;font-size:12px;color:var(--mute);line-height:1.5">보증금처럼 계약할 때만 바뀌는 자산은 자산 화면에서 눌러 직접 고쳐요.</p>' +
    '<button class="primary" data-a="saveBulk" ' + (S.page.busy ? 'disabled' : '') + '>' + (S.page.busy ? '저장하는 중' : '업데이트 저장') + '</button></div>';
  return h;
}

/* ---------- 그룹 관리 ---------- */
function groupNames() { var g = []; table('자산').forEach(function (a) { var n = String(a['그룹'] || '').trim(); if (a.id && n && g.indexOf(n) < 0) g.push(n); }); return g; }
function groupsSheet() {
  var names = groupNames();
  var h = '<h2 style="margin:0;font-size:19px;font-weight:800">자산 그룹</h2><p style="margin:-6px 0 0;font-size:13px;color:var(--sub);line-height:1.5">비슷한 자산을 묶으면 목록에서 한 줄로 합계가 보이고, 누르면 펼쳐져요.</p>';
  names.forEach(function (n) {
    var list = assets().filter(function (a) { return String(a['그룹'] || '').trim() === n; });
    h += '<button class="assetbtn" data-a="editGroup" data-v="' + esc(n) + '" style="height:auto;padding:12px 14px"><span style="font-size:20px" aria-hidden="true">🗂️</span><span style="flex:1;display:flex;flex-direction:column;gap:2px"><span>' + esc(n) + '</span><span style="font-size:12px;color:var(--mute);font-weight:500">' + esc(list.map(function (a) { return a['이름']; }).join(', ')) + '</span></span><span style="font-size:13px;color:var(--blue);font-weight:700">수정</span></button>';
  });
  if (!names.length) h += '<p class="empty">아직 그룹이 없어요</p>';
  return h + '<button class="primary" data-a="editGroup" data-v="">+ 새 그룹 만들기</button>';
}
function groupFormSheet(sh) {
  var d = sh.draft;
  var h = '<h2 style="margin:0;font-size:19px;font-weight:800">' + (sh.orig ? '그룹 수정' : '새 그룹') + '</h2>' +
    '<label class="field"><span class="lbl">그룹 이름</span><input id="grpName" value="' + esc(d.name) + '" placeholder="예: 투자, 보증금, 적금"></label>' +
    '<div style="display:flex;flex-direction:column;gap:6px"><span class="lbl">묶을 자산을 골라요</span>';
  assets().forEach(function (a) {
    var on = d.ids.indexOf(a.id) >= 0, other = String(a['그룹'] || '').trim();
    h += '<button class="assetbtn' + (on ? ' on' : '') + '" data-a="grpPick" data-v="' + esc(a.id) + '" role="checkbox" aria-checked="' + on + '"><span style="font-size:20px" aria-hidden="true">' + (ASSET_EMOJI[a['종류']] || '📦') + '</span><span style="flex:1;display:flex;flex-direction:column;gap:1px"><span>' + esc(a['이름']) + '</span>' + (other && other !== sh.orig ? '<span style="font-size:11px;color:var(--mute);font-weight:500">지금 \'' + esc(other) + '\' 그룹</span>' : '') + '</span><span style="font-size:18px;color:' + (on ? 'var(--blue)' : 'var(--line2)') + '">' + (on ? '✓' : '○') + '</span></button>';
  });
  return h + '</div><button class="primary" data-a="saveGroup">저장</button>' + (sh.orig ? '<button class="textbtn" data-a="delGroup">그룹 풀기 (자산은 그대로 남아요)</button>' : '');
}

/* ---------- 자산·부채 시트(입력 창) ---------- */
var ASSET_KINDS = ['현금', '예금', '적금', '주식', '코인', '연금', '보험', '기타'];
function addPickSheet() {
  return '<h2 style="margin:0;font-size:19px;font-weight:800">무엇을 추가할까요?</h2>' +
    '<button class="assetbtn" data-a="newAsset" style="height:64px"><span style="font-size:22px" aria-hidden="true">💰</span><span style="flex:1;display:flex;flex-direction:column;gap:2px"><span>자산 추가</span><span style="font-size:12px;color:var(--mute);font-weight:500">현금, 예금, 주식처럼 가진 돈</span></span></button>' +
    '<button class="assetbtn" data-a="newDebt" style="height:64px"><span style="font-size:22px" aria-hidden="true">🏦</span><span style="flex:1;display:flex;flex-direction:column;gap:2px"><span>부채 추가</span><span style="font-size:12px;color:var(--mute);font-weight:500">전세대출, 학자금대출처럼 갚을 돈</span></span></button>';
}
function assetFormSheet(sh) {
  var d = sh.draft;
  if (!d['종류']) {
    return '<h2 style="margin:0;font-size:19px;font-weight:800">어떤 자산을 추가할까요?</h2><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px">' +
      ASSET_KINDS.map(function (k) { return '<button data-a="aKind" data-v="' + k + '" style="height:78px;border:1px solid var(--line);border-radius:16px;background:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;font-size:13px;font-weight:500"><span style="font-size:24px" aria-hidden="true">' + ASSET_EMOJI[k] + '</span>' + k + '</button>'; }).join('') + '</div>';
  }
  var accts = table('계좌카드').filter(function (c) { return c['종류'] === '계좌'; });
  var h = '<h2 style="margin:0;font-size:19px;font-weight:800">' + ASSET_EMOJI[d['종류']] + ' ' + (d.id ? '자산 수정' : d['종류'] + ' 추가') + '</h2>' +
    (d.id ? '<div class="cats">' + ASSET_KINDS.map(function (k) { return '<button class="' + (d['종류'] === k ? 'on' : '') + '" data-a="aKind" data-v="' + k + '"><span aria-hidden="true">' + ASSET_EMOJI[k] + '</span><span>' + k + '</span></button>'; }).join('') + '</div>' : '') +
    '<label class="field"><span class="lbl">이름</span><input id="fName" value="' + esc(d['이름'] || '') + '" placeholder="예: 비상금 통장"></label>' +
    '<label class="field"><span class="lbl">금융사 (선택)</span><input id="fMemo" value="' + esc(d['메모'] || '') + '" placeholder="예: 토스뱅크"></label>';
  var gnames = []; table('자산').forEach(function (a) { var g = String(a['그룹'] || '').trim(); if (g && gnames.indexOf(g) < 0) gnames.push(g); });
  h += '<label class="field"><span class="lbl">그룹 (선택 · 비슷한 자산을 하나로 묶어 보여줘요)</span><input id="fGroup" value="' + esc(d['그룹'] || '') + '" placeholder="예: 주식, 보증금"></label>' +
    (gnames.length ? '<div class="quick" style="flex-wrap:wrap;margin-top:-8px">' + gnames.map(function (g) { return '<button data-a="pickGroup" data-v="' + esc(g) + '">' + esc(g) + '</button>'; }).join('') + '<button data-a="pickGroup" data-v="">그룹 없음</button></div>' : '');
  if (!d.id) h += '<label class="field"><span class="lbl">현재 잔액</span><input id="fBal" inputmode="numeric" value="' + esc(d['현재잔액'] ? fmt(d['현재잔액']) : '') + '" placeholder="0원"></label>' +
    '<div class="quick"><button data-a="addBal" data-v="50000">+5만</button><button data-a="addBal" data-v="100000">+10만</button><button data-a="addBal" data-v="1000000">+100만</button><button data-a="addBal" data-v="0">지우기</button></div>';
  if (accts.length) h += '<label class="field"><span class="lbl">알림으로 잔액 자동 갱신 (입출금 알림에 잔액이 있으면 바로 바꿔요)</span><select id="fLink"><option value="">사용 안 함</option>' +
    accts.map(function (c) { return '<option value="' + esc(c.id) + '"' + (d.link === c.id ? ' selected' : '') + '>' + esc(c['이름']) + '</option>'; }).join('') + '</select></label>';
  var mode = /내역/.test(String(d['갱신방식'] || '')) ? '내역' : '수기';
  h += '<div style="display:flex;flex-direction:column;gap:8px"><span class="lbl">잔액을 어떻게 바꿀까요?</span><div class="kinds" style="grid-template-columns:1fr 1fr">' +
    [['수기', '직접 입력'], ['내역', '내역에서 연결']].map(function (k) { return '<button class="' + (mode === k[0] ? 'on' : '') + '" data-a="aMode" data-v="' + k[0] + '" style="font-size:13px">' + k[1] + '</button>'; }).join('') +
    '</div><span style="font-size:12px;color:var(--mute);line-height:1.5">' + (mode === '내역' ? '적금·보험처럼 매달 넣는 돈은 내역에서 이 자산으로 연결하면 잔액이 자동으로 늘어요. 한 번에 업데이트 목록에는 나오지 않아요.' : '주식·코인처럼 값이 오르내리는 자산은 한 번에 업데이트에서 지금 잔액을 넣어요.') + '</span></div>';
  h += '<label class="check"><input type="checkbox" id="fHide" ' + (isTrue(d['숨김']) ? 'checked' : '') + '><span>목록과 순자산에서 숨기기</span></label>' +
    '<button class="primary" data-a="saveAsset" ' + (sh.busy ? 'disabled' : '') + '>' + (sh.busy ? '저장하는 중' : '저장') + '</button>' +
    (d.id ? '<button class="textbtn" data-a="delRow" data-t="자산" data-v="' + esc(d.id) + '">이 자산 삭제</button>' : '');
  return h;
}
function debtFormSheet(sh) {
  var d = sh.draft;
  var months = d['시작일'] && d['종료일'] ? monthIdx(d['종료일'].slice(0, 7)) - monthIdx(d['시작일'].slice(0, 7)) : 0;
  var preview = loanPlan({ '현재잔액': d.id ? d['현재잔액'] : d['원금'], '원금': d['원금'], '금리': d['금리'], '시작일': d['시작일'], '종료일': d['종료일'], '거치개월': d['거치개월'], '상환방식': d['상환방식'] }, shiftYM((d['시작일'] || TODAY).slice(0, 7), num(d['거치개월']) + 1));
  return '<h2 style="margin:0;font-size:19px;font-weight:800">' + (d.id ? '부채 수정' : '어떤 부채를 추가할까요?') + '</h2>' +
    '<label class="field"><span class="lbl">이름</span><input id="dName" value="' + esc(d['이름'] || '') + '" placeholder="예: 전세대출"></label>' +
    '<label class="field"><span class="lbl">대출 금액</span><input id="dAmt" inputmode="numeric" value="' + esc(d['원금'] ? fmt(d['원금']) : '') + '"></label>' +
    (d.id ? '<label class="field"><span class="lbl">남은 원금</span><input id="dBal" inputmode="numeric" value="' + esc(d['현재잔액'] !== '' ? fmt(d['현재잔액']) : '') + '"></label>' : '') +
    '<div class="two"><label class="field"><span class="lbl">대출 시작일</span><input id="dStart" type="date" value="' + esc(String(d['시작일'] || '').slice(0, 10)) + '"></label><label class="field"><span class="lbl">대출 종료일</span><input id="dEnd" type="date" value="' + esc(String(d['종료일'] || '').slice(0, 10)) + '"></label></div>' +
    (months > 0 ? '<span style="font-size:12px;color:var(--mute);margin-top:-8px">대출 기간 ' + (months >= 12 ? Math.floor(months / 12) + '년 ' : '') + (months % 12 ? months % 12 + '개월' : '') + '</span>' : '') +
    '<div class="two"><label class="field"><span class="lbl">금리 (연 %)</span><input id="dRate" inputmode="decimal" value="' + esc(d['금리'] || '') + '"></label><label class="field"><span class="lbl">거치 기간 (개월)</span><input id="dGrace" inputmode="numeric" value="' + esc(d['거치개월'] || '') + '"></label></div>' +
    '<div style="display:flex;flex-direction:column;gap:8px"><span class="lbl">상환 방식</span><div class="kinds" style="grid-template-columns:repeat(3,1fr)">' +
    ['원리금균등', '원금균등', '만기일시'].map(function (w) { return '<button class="' + (d['상환방식'] === w ? 'on' : '') + '" data-a="dWay" data-v="' + w + '">' + w.replace('균등', ' 균등').replace('만기일시', '만기 일시') + '</button>'; }).join('') + '</div></div>' +
    '<label class="field"><span class="lbl">매월 상환일</span><input id="dDay" inputmode="numeric" value="' + esc(d['상환일'] || '') + '" placeholder="예: 19"></label>' +
    (preview.total ? '<div class="infobox"><div><span>' + (num(d['거치개월']) ? '거치 끝난 뒤 ' : '') + '예상 납입액</span><span style="font-weight:700">' + won(preview.total) + '</span></div><div><span>그중 이자</span><span>' + won(preview.interest) + '</span></div></div>' : '') +

    '<button class="primary" data-a="saveDebt" ' + (sh.busy ? 'disabled' : '') + '>' + (sh.busy ? '저장하는 중' : '부채 저장') + '</button>' +
    (d.id ? '<button class="textbtn" data-a="delRow" data-t="부채" data-v="' + esc(d.id) + '">이 부채 삭제</button>' : '');
}
function balSheet(sh) {
  var a = assetById(sh.id);
  return '<h2 style="margin:0;font-size:19px;font-weight:800">' + esc(a ? a['이름'] : '') + ' 잔액</h2>' +
    '<label class="field"><span class="lbl">새 잔액</span><input id="fBal" inputmode="numeric" value="' + esc(sh.draft['현재잔액'] ? fmt(sh.draft['현재잔액']) : '') + '"></label>' +
    '<div class="quick"><button data-a="addBal" data-v="50000">+5만</button><button data-a="addBal" data-v="100000">+10만</button><button data-a="addBal" data-v="1000000">+100만</button><button data-a="addBal" data-v="0">지우기</button></div>' +
    '<button class="primary" data-a="saveBal" ' + (sh.busy ? 'disabled' : '') + '>' + (sh.busy ? '저장하는 중' : '저장') + '</button>';
}

/* =========================== 분석 탭 =========================== */
function addDays(date, n) { var d = new Date(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)); d.setDate(d.getDate() + n); return ymd(d); }
function periodRange(period, off) {
  var r = {};
  if (period === 'day') {
    var d = addDays(TODAY, off); r.start = r.end = d; r.text = dotted(d);
    r.title = off === 0 ? '오늘 돈의 흐름' : off === -1 ? '어제 돈의 흐름' : (+d.slice(5, 7)) + '월 ' + (+d.slice(8, 10)) + '일 돈의 흐름';
  } else if (period === 'week') {
    var mon = addDays(TODAY, -((dow(TODAY) + 6) % 7) + off * 7);
    r.start = mon; r.end = addDays(mon, 6); r.text = md(r.start) + ' ~ ' + md(r.end);
    r.title = off === 0 ? '이번 주 돈의 흐름' : off === -1 ? '지난주 돈의 흐름' : md(mon) + ' 주간 돈의 흐름';
  } else if (period === 'month') {
    var ym = shiftYM(TODAY.slice(0, 7), off); r.start = ym + '-01'; r.end = ym + '-' + p2(daysIn(ym)); r.text = ym.replace('-', '.');
    r.title = off === 0 ? '이번 달 돈의 흐름' : off === -1 ? '지난달 돈의 흐름' : (+ym.slice(5)) + '월 돈의 흐름';
  } else {
    var y = +TODAY.slice(0, 4) + off; r.start = y + '-01-01'; r.end = y + '-12-31'; r.text = y + '년';
    r.title = off === 0 ? '올해 돈의 흐름' : off === -1 ? '작년 돈의 흐름' : y + '년 돈의 흐름';
  }
  return r;
}
function catOf(t, byId) {
  if (t.type === '취소' && t.link && byId[t.link]) return byId[t.link].type === '확인 필요' ? '확인 필요' : byId[t.link].cat;
  if (t.type === '확인 필요') return '확인 필요';
  return t.cat || '기타';
}
function fixedCats() {
  var s = {}; table('고정항목').forEach(function (f) { if (f['구분'] === '지출' && f['카테고리']) s[f['카테고리']] = 1; });
  return s;
}
function analysisView() {
  var period = S.period || 'month', off = S.periodOff || 0;
  var R = periodRange(period, off);
  var tx = allTx(), byId = {}; tx.forEach(function (t) { byId[t.id] = t; });
  var inR = tx.filter(function (t) { return t.date >= R.start && t.date <= R.end; });
  var spendBy = {}, incomeBy = {}, saving = 0, fixed = 0, variable = 0, fx = fixedCats();
  inR.forEach(function (t) {
    var v = spendOf(t);
    if (v) { var c = catOf(t, byId); spendBy[c] = (spendBy[c] || 0) + v; if (fx[c]) fixed += v; else variable += v; }
    if (t.type === '수입') incomeBy[t.cat || '기타 수입'] = (incomeBy[t.cat || '기타 수입'] || 0) + t.amt;
    if (t.type === '저축') saving += t.amt;
  });
  var income = Object.keys(incomeBy).reduce(function (s, k) { return s + incomeBy[k]; }, 0);
  var spend = fixed + variable;
  var head = '<div class="pillwrap" id="pillwrap"><div class="pill" style="padding:0 4px 0 18px"><h1 style="margin:0;flex:1;min-width:0;font-size:16px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + R.title + '</h1>' +
    '<button class="iconbtn" style="width:36px" aria-label="이전 기간" data-a="period" data-v="-1">' + ICON.left + '</button><span style="font-size:14px;font-weight:700;color:var(--ink2);white-space:nowrap">' + R.text + '</span>' +
    '<button class="iconbtn" style="width:36px" aria-label="다음 기간" data-a="period" data-v="1">' + ICON.right + '</button></div>' +
    '<div class="pill" role="tablist" aria-label="기간 단위" style="height:auto;display:grid;grid-template-columns:repeat(4,1fr);gap:4px;padding:4px;border-radius:24px">' +
    [['day', '일간'], ['week', '주간'], ['month', '월간'], ['year', '연간']].map(function (p) {
      var on = period === p[0];
      return '<button role="tab" aria-selected="' + on + '" data-a="periodKind" data-v="' + p[0] + '" style="height:36px;border:0;border-radius:18px;font-size:14px;background:' + (on ? 'var(--bg)' : 'transparent') + ';color:' + (on ? 'var(--ink)' : 'var(--sub)') + ';font-weight:' + (on ? 700 : 500) + ';box-shadow:' + (on ? '0 1px 3px rgba(25,31,40,.12)' : 'none') + '">' + p[1] + '</button>';
    }).join('') + '</div></div>';
  var h = head + '<div class="view" style="padding-top:calc(var(--safe-t) + 152px);gap:14px">' + statusBanner();
  var fym = R.end.slice(0, 7) > TODAY.slice(0, 7) ? TODAY.slice(0, 7) : R.end.slice(0, 7);
  var fixList = activeFixed(fym), fixTot = fixList.reduce(function (q, f) { return q + (f['주기'] === '매년' ? num(f['금액']) / 12 : num(f['금액'])); }, 0);
  var savBy = {}; inR.forEach(function (t) { if (t.type === '저축') { var a = assetById(t.assetId); var n = a ? a['이름'] : '기타'; savBy[n] = (savBy[n] || 0) + t.amt; } });
  var savNames = Object.keys(savBy).sort(function (a, b) { return savBy[b] - savBy[a]; });
  h += '<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">' +
    miniCard((+fym.slice(5)) + '월 고정지출', won(Math.round(fixTot)), fixList.length + '건 · 눌러서 관리', 'goFixed', '') +
    miniCard(R.title.replace(' 돈의 흐름', ' 저축'), won(saving), savNames.length ? savNames.join(', ') : '\'자산으로\' 연결한 돈이 없어요', 'goSaving', R.end.slice(0, 7), '#0F7B55') + '</div>';
  // 돈의 흐름
  h += '<section class="card" style="padding:18px 16px 14px;display:flex;flex-direction:column;gap:10px"><div class="row" style="justify-content:space-between;align-items:baseline;padding:0 4px"><span style="font-size:13px;color:var(--mute)">수입원 → 배분 → 상세</span><span style="font-size:15px;font-weight:800">총수입 ' + won(income) + '</span></div>' +
    (income + spend + saving > 0 ? sankey(incomeBy, income, fixed, variable, saving, spendBy, fx) : '<p class="empty">이 기간에는 기록이 없어요</p>') +
    '<p style="margin:0;padding:10px 12px;border-radius:12px;background:#F8F9FA;font-size:12px;color:var(--sub);line-height:1.5">수입보다 많이 쓴 기간에는 부족한 만큼이 \'더 쓴 돈\'으로 수입원에 함께 표시돼요. 고정은 설정의 고정 지출에 있는 카테고리예요.</p></section>';
  // 카테고리별
  var cats = Object.keys(spendBy).filter(function (k) { return spendBy[k] > 0; }).sort(function (a, b) { return spendBy[b] - spendBy[a]; });
  h += '<section class="card" style="padding:18px 20px 10px;display:flex;flex-direction:column;gap:4px"><div class="row" style="justify-content:space-between;align-items:baseline;padding-bottom:6px"><h2 class="h2">카테고리별 지출</h2><span style="font-size:13px;color:var(--mute)">총 지출 ' + won(spend) + '</span></div>';
  if (!cats.length) h += '<p class="empty">지출 기록이 없어요</p>';
  cats.forEach(function (c, i) {
    var v = spendBy[c], pct = spend ? Math.round(v / spend * 100) : 0, w = Math.round(v / spendBy[cats[0]] * 100);
    h += '<div class="row" style="gap:12px;padding:8px 0"><span class="ico" aria-hidden="true" style="background:' + catBg(c) + '">' + catEmoji(c) + '</span><div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:6px"><div class="row" style="justify-content:space-between;align-items:baseline"><span style="font-size:15px;font-weight:500">' + esc(c) + ' <span style="font-size:12px;color:var(--mute)">' + pct + '%</span></span><span style="font-size:15px;font-weight:700">' + won(v) + '</span></div>' +
      '<div class="bar" style="height:6px"><i style="width:' + w + '%;background:' + (i === 0 ? '#3268F0' : '#9DB7F5') + '"></i></div></div></div>';
  });
  h += '</section>';
  // 월별 흐름
  var endYm = R.end.slice(0, 7) > TODAY.slice(0, 7) ? TODAY.slice(0, 7) : R.end.slice(0, 7), months = [];
  for (var i = 5; i >= 0; i--) {
    var ym = shiftYM(endYm, -i);
    months.push({ ym: ym, v: tx.filter(function (t) { return t.ym === ym; }).reduce(function (s, t) { return s + spendOf(t); }, 0) });
  }
  var mmax = Math.max.apply(null, months.map(function (m) { return m.v; }).concat([1]));
  h += '<section class="card" style="padding:18px 20px 16px;display:flex;flex-direction:column;gap:14px"><div class="row" style="justify-content:space-between;align-items:baseline"><h2 class="h2">월별 지출 흐름</h2><span style="font-size:13px;color:var(--mute)">최근 6개월</span></div>' +
    '<div role="img" aria-label="최근 6개월 월별 지출" style="display:grid;grid-template-columns:repeat(6,1fr);gap:14px;align-items:end;height:140px">' +
    months.map(function (m, i) {
      var last = i === 5;
      return '<div style="display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:4px;height:140px"><span style="font-size:11px;font-weight:700;white-space:nowrap">' + (last || m.v === mmax ? compact(m.v) : '') + '</span><div style="width:100%;height:' + Math.max(2, Math.round(m.v / mmax * 110)) + 'px;background:' + (last ? '#3268F0' : '#D1D6DB') + ';border-radius:6px 6px 3px 3px"></div></div>';
    }).join('') + '</div><div style="display:grid;grid-template-columns:repeat(6,1fr);gap:14px;font-size:12px;text-align:center;margin-top:-6px">' +
    months.map(function (m, i) { return '<span style="color:' + (i === 5 ? 'var(--ink)' : 'var(--mute)') + ';font-weight:' + (i === 5 ? 700 : 500) + '">' + (+m.ym.slice(5)) + '월</span>'; }).join('') + '</div></section>';
  // 요일별
  var wsrc = (period === 'day' || period === 'week') ? tx.filter(function (t) { return t.ym === R.end.slice(0, 7); }) : inR;
  var wk = [0, 0, 0, 0, 0, 0, 0];   // 월~일
  wsrc.forEach(function (t) { var v = spendOf(t); if (v) wk[(dow(t.date) + 6) % 7] += v; });
  var wmax = Math.max.apply(null, wk.concat([0])), WN = ['월', '화', '수', '목', '금', '토', '일'];
  var top = wmax > 0 ? wk.indexOf(wmax) : -1;
  h += '<section class="card" style="padding:18px 20px 16px;display:flex;flex-direction:column;gap:14px"><div style="display:flex;flex-direction:column;gap:2px"><h2 class="h2">요일별 지출 패턴</h2><span style="font-size:13px;color:var(--mute)">' + (top >= 0 ? WN[top] + '요일에 가장 많이 써요' + (period === 'day' || period === 'week' ? ' (' + (+R.end.slice(5, 7)) + '월 기준)' : '') : '아직 기록이 적어요') + '</span></div>' +
    '<div role="img" aria-label="요일별 지출" style="display:grid;grid-template-columns:repeat(7,1fr);gap:10px;align-items:end;height:120px">' +
    wk.map(function (v, i) { return '<div title="' + WN[i] + ' ' + won(v) + '" style="height:' + (wmax ? Math.max(2, Math.round(v / wmax * 100)) : 2) + '%;background:' + (i === top ? '#3268F0' : '#C9D7FB') + ';border-radius:6px 6px 3px 3px"></div>'; }).join('') +
    '</div><div style="display:grid;grid-template-columns:repeat(7,1fr);gap:10px;font-size:12px;text-align:center;margin-top:-6px">' +
    WN.map(function (w, i) { return '<span style="color:' + (i === top ? '#1F4FC7' : i === 5 ? 'var(--sat)' : i === 6 ? 'var(--sun)' : 'var(--mute)') + ';font-weight:' + (i === top ? 700 : 500) + '">' + w + '</span>'; }).join('') + '</div></section>';
  return h + '</div>';
}
/** 수입원 → 전체 → 배분(고정·변동·저축·남은 돈) → 변동 상세 */
function sankey(incomeBy, income, fixed, variable, saving, spendBy, fx) {
  var out = fixed + variable + saving;
  var total = Math.max(income, out);
  var src = Object.keys(incomeBy).sort(function (a, b) { return incomeBy[b] - incomeBy[a]; }).map(function (k) { return { name: k, v: incomeBy[k], color: '#3268F0', fill: '#DCE6FD' }; });
  if (out > income) src.push({ name: '더 쓴 돈', v: out - income, color: '#ADB5BD', fill: '#F1F3F5' });
  var alloc = [];
  if (fixed) alloc.push({ name: '고정', v: fixed, color: '#868E96', fill: '#E9ECEF' });
  if (variable) alloc.push({ name: '변동', v: variable, color: '#E8590C', fill: '#FFE3D3', isVar: true });
  if (saving) alloc.push({ name: '저축', v: saving, color: '#C2255C', fill: '#FFDEEB' });
  if (income > out) alloc.push({ name: '남은 돈', v: income - out, color: '#0F8A5F', fill: '#D8F0E3' });
  var vc = Object.keys(spendBy).filter(function (k) { return !fx[k] && spendBy[k] > 0; }).sort(function (a, b) { return spendBy[b] - spendBy[a]; });
  var det = vc.slice(0, 3).map(function (k) { return { name: k, v: spendBy[k] }; });
  var rest = vc.slice(3).reduce(function (s, k) { return s + spendBy[k]; }, 0);
  if (rest > 0) det.push({ name: '그 외', v: rest });
  var detColors = ['#F08C4B', '#F59F66', '#F7B38A', '#FAC9AA'], detFill = ['#FFE8DA', '#FFEEE3', '#FFF3EB', '#FFF6F0'];
  det.forEach(function (d, i) { d.color = detColors[i]; d.fill = detFill[i]; });
  var TOP = 40, H = 270, GAP = 8;
  var gaps = Math.max(src.length, alloc.length) - 1;
  var s = (H - gaps * GAP) / total;
  function stack(list, y0, gap) { var y = y0; list.forEach(function (n) { n.h = Math.max(3, n.v * s); n.y = y; y += n.h + gap; }); }
  stack(src, TOP, GAP);
  var midTotalH = total * s, midY = TOP;
  stack(alloc, TOP, GAP);
  var vNode = alloc.filter(function (a) { return a.isVar; })[0];
  if (vNode) { var dh = det.reduce(function (q, d) { return q + Math.max(3, d.v * s); }, 0) + (det.length - 1) * 6; stack(det, Math.max(TOP, Math.min(vNode.y + vNode.h / 2 - dh / 2, TOP + H - dh)), 6); }
  function link(x1, a1, b1, x2, a2, b2, fill) { var xm = (x1 + x2) / 2; return '<path d="M' + x1 + ' ' + a1 + ' C' + xm + ' ' + a1 + ' ' + xm + ' ' + a2 + ' ' + x2 + ' ' + a2 + ' L' + x2 + ' ' + b2 + ' C' + xm + ' ' + b2 + ' ' + xm + ' ' + b1 + ' ' + x1 + ' ' + b1 + ' Z" fill="' + fill + '"/>'; }
  var X0 = 64, X1 = 116, X2 = 168, X3 = 222, W = 8;
  var svg = '<svg viewBox="0 0 318 ' + (TOP + H + 44) + '" width="100%" role="img" aria-label="수입에서 지출과 남은 돈으로 나뉘는 흐름">' +
    '<text x="40" y="22" text-anchor="middle" font-size="12" fill="#6B7684">수입원</text><text x="120" y="22" text-anchor="middle" font-size="12" fill="#6B7684">전체</text><text x="172" y="22" text-anchor="middle" font-size="12" fill="#6B7684">배분</text><text x="262" y="22" text-anchor="middle" font-size="12" fill="#6B7684">상세</text>';
  var cy = midY;
  src.forEach(function (n) { svg += link(X0 + W, n.y, n.y + n.h, X1, cy, cy + n.v * s, n.fill); cy += n.v * s; });
  cy = midY;
  alloc.forEach(function (n) { svg += link(X1 + W, cy, cy + n.v * s, X2, n.y, n.y + n.h, n.fill); cy += n.v * s; });
  if (vNode) { var vy = vNode.y; det.forEach(function (d) { var hh = d.v * s; svg += link(X2 + W, vy, vy + hh, X3, d.y, d.y + d.h, d.fill); vy += hh; }); }
  var ly0 = spread(src.map(function (n) { return n.y + n.h / 2; }), 30, TOP + 10, TOP + H);
  var ly2 = spread(alloc.map(function (n) { return n.y + n.h / 2; }), 30, TOP + 10, TOP + H);
  var ly3 = spread(det.map(function (n) { return n.y + n.h / 2; }), 30, TOP + 10, TOP + H + 20);
  src.forEach(function (n, i) { svg += '<rect x="' + X0 + '" y="' + n.y + '" width="' + W + '" height="' + n.h + '" rx="4" fill="' + n.color + '"/>' + label(58, ly0[i], 'end', n.name, n.v); });
  svg += '<rect x="' + X1 + '" y="' + midY + '" width="' + W + '" height="' + midTotalH + '" rx="4" fill="#1F4FC7"/>' + label(120, midY + midTotalH + 18, 'middle', income >= out ? '총수입' : '총지출', total);
  alloc.forEach(function (n, i) { svg += '<rect x="' + X2 + '" y="' + n.y + '" width="' + W + '" height="' + n.h + '" rx="4" fill="' + n.color + '"/>' + label(146, ly2[i], 'middle', n.name, n.v); });
  det.forEach(function (d, i) { svg += '<rect x="' + X3 + '" y="' + d.y + '" width="' + W + '" height="' + d.h + '" rx="4" fill="' + d.color + '"/>' + label(236, ly3[i], 'start', d.name, d.v); });
  return svg + '</svg>';
}
/** 라벨이 겹치지 않게 위아래 간격을 벌림 */
function spread(ys, gap, lo, hi) {
  var y = ys.slice();
  for (var i = 0; i < y.length; i++) { if (i === 0) y[i] = Math.max(y[i], lo); else y[i] = Math.max(y[i], y[i - 1] + gap); }
  for (var j = y.length - 1; j >= 0; j--) { if (j === y.length - 1) y[j] = Math.min(y[j], hi); else y[j] = Math.min(y[j], y[j + 1] - gap); }
  return y;
}
function label(x, y, anchor, name, v) {
  return '<text x="' + x + '" y="' + (y - 2) + '" text-anchor="' + anchor + '" font-size="12" fill="#191F28" font-weight="700">' + esc(name) + '</text><text x="' + x + '" y="' + (y + 12) + '" text-anchor="' + anchor + '" font-size="11" fill="#4E5968">' + compact(v) + '</text>';
}

/* =========================== 설정 탭 =========================== */
var EMOJIS = ['🍚', '🍜', '🍔', '🍕', '🍣', '🥗', '☕️', '🧋', '🍰', '🍺', '🚇', '🚌', '🚕', '🚗', '⛽️', '✈️', '🛍️', '👕', '👟', '💄', '🧺', '🧴', '🏠', '💡', '📱', '📺', '🎮', '🎬', '📚', '🎵', '🛡️', '🏥', '💊', '🐶', '🐱', '🎁', '💰', '💳', '💸', '🏦', '📈', '💬', '🧾', '✂️', '💅', '🏋️', '🎓', '👶', '❤️', '📦'];
var SET_ICON = {
  gift: '<rect x="3" y="8" width="18" height="13" rx="2"/><path d="M12 8v13M3 12h18"/><path d="M12 8c-2-4-6-4-6-1.5S9 8 12 8c3 0 6-.5 6-1.5S14 4 12 8z"/>',
  cat: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  inc: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M4 20h16"/>',
  exp: '<path d="m17 2 4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="m7 22-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  sav: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M12 9V8M7 19v2M17 19v2"/>',
  acct: '<path d="M3 10h18L12 4z"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M2.5 10h19M6 15h4"/>',
  goal: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>'
};
var SET_PAGES = { goal: '목표', cat: '카테고리', inc: '고정 수입', exp: '고정 지출', sav: '고정 저축', acct: '내 계좌', card: '내 카드', gift: '경조사 장부' };
function menuBtn(key, title, sub, blue, last) {
  return '<button data-a="setPage" data-v="' + key + '" style="border:0;border-bottom:' + (last ? '0' : '1px solid #F2F4F6') + ';background:transparent;text-align:left;padding:16px 18px;display:flex;align-items:center;gap:16px;width:100%">' +
    '<span style="width:36px;height:36px;flex-shrink:0;border-radius:12px;background:' + (blue ? '#E8EFFE' : 'var(--bg)') + ';color:' + (blue ? '#1F4FC7' : 'var(--sub)') + ';display:flex;align-items:center;justify-content:center"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + SET_ICON[key] + '</svg></span>' +
    '<span style="flex:1;display:flex;flex-direction:column;gap:3px"><span style="font-size:16px;font-weight:700">' + title + '</span><span style="font-size:13px;color:var(--mute)">' + sub + '</span></span>' +
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#8B95A1" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>';
}
/* ---------- 경조사 장부 ---------- */
var GIFT_EVENTS = ['결혼', '장례', '돌·백일', '생일', '출산', '집들이', '기타'];
var GIFT_CAT = { give: '경조사', take: '경조사 수입' };
/** 거래 탭에 같이 저장해요: 준 돈은 지출 '경조사', 받은 돈은 수입 '경조사 수입', 사람 이름은 가맹점, 행사는 메모의 '경조사:결혼' */
function giftEvent(t) { var m = String(t.memo || '').match(/(?:^|\/ )경조사:([^/]+?)(?: \/|$)/); return m ? m[1].trim() : '기타'; }
function giftTx() {
  return realTx().filter(function (t) { return (t.type === '지출' && t.cat === GIFT_CAT.give) || (t.type === '수입' && t.cat === GIFT_CAT.take); });
}
function giftPeople(q) {
  var by = {};
  giftTx().forEach(function (t) {
    var n = t.name.trim() || '(이름 없음)';
    var p = by[n] = by[n] || { name: n, give: 0, take: 0, nGive: 0, nTake: 0, list: [], last: '' };
    if (t.type === '지출') { p.give += t.amt; p.nGive++; } else { p.take += t.amt; p.nTake++; }
    p.list.push(t); if (t.when > p.last) p.last = t.when;
  });
  var needle = String(q || '').replace(/\s/g, '').toLowerCase();
  return Object.keys(by).map(function (k) { by[k].list.sort(function (a, b) { return a.when < b.when ? 1 : -1; }); return by[k]; })
    .filter(function (p) { return !needle || p.name.replace(/\s/g, '').toLowerCase().indexOf(needle) >= 0; })
    .sort(function (a, b) { return a.last < b.last ? 1 : -1; });
}
function giftList() {
  var people = giftPeople(S.giftQ);
  if (!people.length) return '<p class="empty">' + (S.giftQ ? '\'' + esc(S.giftQ) + '\'에 맞는 사람이 없어요' : '아직 기록이 없어요. 위 버튼으로 추가하거나, 내역에서 카테고리를 \'경조사\'로 바꾸면 여기에 모여요') + '</p>';
  return people.map(function (p) {
    var open = S.giftOpen && S.giftOpen[p.name], diff = p.take - p.give;
    var h = '<div style="border-top:1px solid #F2F4F6">' +
      '<button data-a="giftFold" data-v="' + esc(p.name) + '" aria-expanded="' + !!open + '" style="border:0;background:transparent;width:100%;display:flex;align-items:center;gap:12px;padding:14px 0;text-align:left">' +
      '<span style="flex:1;display:flex;flex-direction:column;gap:3px;min-width:0"><span style="font-size:16px;font-weight:700">' + esc(p.name) + '</span>' +
      '<span style="font-size:12px;color:var(--mute)">최근 ' + dotted(p.last.slice(0, 10)) + ' · ' + esc(giftEvent(p.list[0])) + '</span></span>' +
      '<span style="display:flex;flex-direction:column;align-items:flex-end;gap:3px;font-size:13px;white-space:nowrap">' +
      (p.nGive ? '<span>준 돈 <b>' + won(p.give) + '</b></span>' : '') + (p.nTake ? '<span style="color:var(--blue2)">받은 돈 <b>' + won(p.take) + '</b></span>' : '') +
      (p.nGive && p.nTake ? '<span style="color:var(--mute);font-size:12px">' + (diff === 0 ? '주고받은 금액이 같아요' : diff > 0 ? won(diff) + ' 더 받았어요' : won(-diff) + ' 더 줬어요') + '</span>' : '') +
      '</span></button>';
    if (open) h += '<div style="padding:0 0 10px">' + p.list.map(function (t) {
      return '<button data-a="openTx" data-v="' + esc(t.id) + '" style="border:0;background:var(--bg);border-radius:12px;width:100%;display:flex;align-items:center;gap:10px;padding:10px 12px;margin-top:6px;text-align:left">' +
        '<span style="font-size:13px;color:var(--sub);white-space:nowrap">' + dotted(t.date) + '</span>' +
        '<span style="flex:1;font-size:14px;font-weight:600">' + esc(giftEvent(t)) + (memoParts(t.memo).user ? '<span style="font-weight:400;color:var(--mute)"> · ' + esc(memoParts(t.memo).user) + '</span>' : '') + '</span>' +
        '<span style="font-size:14px;font-weight:700;white-space:nowrap;color:' + (t.type === '수입' ? 'var(--blue2)' : 'var(--ink)') + '">' + (t.type === '수입' ? '받음 +' : '줌 -') + won(t.amt) + '</span></button>';
    }).join('') + '</div>';
    return h + '</div>';
  }).join('');
}
function giftPage() {
  var y = TODAY.slice(0, 4), yr = giftTx().filter(function (t) { return t.date.slice(0, 4) === y; });
  var give = yr.filter(function (t) { return t.type === '지출'; }), take = yr.filter(function (t) { return t.type === '수입'; });
  var sum = function (l) { return l.reduce(function (s, t) { return s + t.amt; }, 0); };
  return '<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">' +
    miniCard(y + '년 준 돈', won(sum(give)), give.length + '건') + miniCard(y + '년 받은 돈', won(sum(take)), take.length + '건', null, null, 'var(--blue2)') + '</div>' +
    '<button class="primary" data-a="giftNew">+ 경조사 기록하기</button>' +
    '<section class="card" style="padding:14px 20px 6px;display:flex;flex-direction:column;gap:6px">' +
    '<label class="searchbar" style="margin:0"><span class="sr">이름 검색</span><input id="giftQ" type="search" placeholder="이름으로 찾기" value="' + esc(S.giftQ || '') + '" autocomplete="off"></label>' +
    '<div id="giftList">' + giftList() + '</div></section>';
}
function giftSheet(sh) {
  var d = sh.draft, accts = table('계좌카드').filter(function (a) { return a.id; });
  var names = giftPeople('').map(function (p) { return p.name; });
  return '<h2 style="margin:0;font-size:19px;font-weight:800">경조사 기록</h2>' +
    '<div class="kinds" role="radiogroup" aria-label="준 돈 또는 받은 돈" style="grid-template-columns:1fr 1fr">' +
    [['give', '내가 준 돈'], ['take', '내가 받은 돈']].map(function (k) { return '<button role="radio" class="' + (d.dir === k[0] ? 'on' : '') + '" aria-checked="' + (d.dir === k[0]) + '" data-a="giftDir" data-v="' + k[0] + '">' + k[1] + '</button>'; }).join('') + '</div>' +
    '<label class="field"><span class="lbl">누구</span><input id="jkName" list="jkNames" placeholder="예: 김민수 (회사 동기)" value="' + esc(d.name) + '" autocomplete="off"></label>' +
    '<datalist id="jkNames">' + names.map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>' +
    '<label class="field"><span class="lbl">행사</span><select id="jkEvent">' + GIFT_EVENTS.map(function (e) { return '<option' + (d.event === e ? ' selected' : '') + '>' + e + '</option>'; }).join('') + '</select></label>' +
    '<div class="two"><label class="field"><span class="lbl">금액</span><input id="jkAmt" inputmode="numeric" placeholder="0원" value="' + esc(d.amt ? fmt(d.amt) : '') + '"></label>' +
    '<label class="field"><span class="lbl">날짜</span><input id="jkDate" type="date" value="' + esc(d.date) + '"></label></div>' +
    '<label class="field"><span class="lbl">' + (d.dir === 'take' ? '받은 곳' : '보낸 곳') + '</span><select id="jkPay"><option value="">현금·기타</option>' + accts.map(function (a) { return '<option value="' + esc(a.id) + '"' + (d.payId === a.id ? ' selected' : '') + '>' + esc(a['이름']) + '</option>'; }).join('') + '</select></label>' +
    '<label class="field"><span class="lbl">메모 (선택)</span><input id="jkMemo" placeholder="예: 축의금 봉투 + 선물" value="' + esc(d.memo) + '"></label>' +
    '<button class="primary" data-a="giftSave">저장</button>';
}
function readGiftInputs() {
  var d = S.sheet && S.sheet.draft; if (!d) return;
  if (val('jkName') != null) d.name = val('jkName');
  if (val('jkEvent') != null) d.event = val('jkEvent');
  if (val('jkAmt') != null) d.amt = num(val('jkAmt'));
  if (val('jkDate') != null) d.date = val('jkDate');
  if (val('jkPay') != null) d.payId = val('jkPay');
  if (val('jkMemo') != null) d.memo = val('jkMemo');
}
function settingsView() {
  if (S.setPage) return settingsSub(S.setPage);
  var c = S.conf || {};
  var host = c.url ? c.url.replace(/^https:\/\//, '').slice(0, 30) + '…' : '';
  return '<div class="view">' + statusBanner() + '<h1 class="h1" style="padding:6px 4px 4px">설정</h1>' +
    '<section class="card" style="padding:4px 0">' + menuBtn('cat', '카테고리', '수입·지출 카테고리와 자동 분류 규칙') + menuBtn('inc', '고정 수입', '급여처럼 매달 들어오는 돈') + menuBtn('exp', '고정 지출', '통신비, 정기 구독처럼 매달 나가는 돈') + menuBtn('sav', '고정 저축', '적금처럼 매달 자동으로 모으는 돈') + menuBtn('goal', '목표', '모으고 싶은 금액과 목표 시점', false, true) + '</section>' +
    '<section class="card" style="padding:4px 0">' + menuBtn('gift', '경조사 장부', '누구에게 얼마를 주고받았는지 사람별로', false, true) + '</section>' +
    '<section class="card" style="padding:4px 0">' + menuBtn('acct', '내 계좌', '입출금 알림을 계좌별로 나눠 기록해요', true) + menuBtn('card', '내 카드', '결제 알림을 카드별 실적으로 모아요', true, true) + '</section>' +
    '<section class="card" style="display:flex;flex-direction:column;gap:12px"><h2 class="h2">연결</h2>' +
    (S.demo ? '<span style="font-size:14px;color:var(--sub)">지금은 견본 데이터로 보고 있어요.</span><button class="primary" data-a="exitDemo">내 시트와 연결하기</button>'
      : '<div class="infobox"><div><span>수신기</span><span style="text-align:right;word-break:break-all">' + esc(host) + '</span></div><div><span>마지막 동기화</span><span>' + esc(S.syncedAt ? dotted(S.syncedAt) + ' ' + S.syncedAt.slice(11, 16) : '-') + '</span></div>' +
        '<div><span>앱 버전</span><span>' + dotted(APP_VER) + '</span></div><div><span>수신기 버전</span><span>' + (S.ver == null ? '-' : S.ver >= RECV_VER ? esc(dotted(S.ver)) + ' · 최신' : '<b style="color:var(--warn)">' + (S.ver ? esc(dotted(S.ver)) + ' · ' : '') + '예전 버전</b>') + '</span></div></div>' +
        (S.ver != null && S.ver < RECV_VER ? '<p style="margin:0;font-size:13px;color:var(--warn);line-height:1.55">수신기가 예전 버전이에요. 새 Code.gs를 Apps Script에 붙여 넣고 [배포 관리 → 수정 → 새 버전]으로 배포하면 최신으로 바뀌어요. 주소와 비밀키는 그대로예요.</p>' : '') +
        '<button class="secondary" data-a="openConnect">연결 정보 고치기</button><button class="textbtn" data-a="disconnect">이 기기에서 연결 끊기</button>') +
    '</section></div>';
}
function settingsSub(key) {
  var h = '<div class="view">' + backBar(SET_PAGES[key], '설정');
  if (key === 'cat') h += catPage();
  else if (key === 'goal') h += goalPage();
  else if (key === 'inc' || key === 'exp' || key === 'sav') h += fixedPage({ inc: '수입', exp: '지출', sav: '저축' }[key]);
  else if (key === 'gift') h += giftPage();
  else h += acctPage(key === 'acct' ? '계좌' : '카드');
  return h + '</div>';
}
function catPage() {
  var h = '';
  [['지출', '지출 카테고리'], ['수입', '수입 카테고리']].forEach(function (g) {
    var list = categories(g[0]), open = S.catOpen && S.catOpen[g[0]];
    h += '<section class="card" style="padding:4px 20px">' +
      '<button data-a="catFold" data-v="' + g[0] + '" aria-expanded="' + !!open + '" style="border:0;background:transparent;width:100%;display:flex;align-items:center;gap:8px;padding:14px 0;text-align:left"><span style="font-size:15px;font-weight:700">' + g[1] + '</span><span style="font-size:12px;color:var(--mute)">' + list.length + '개 · ' + list.slice(0, 6).map(function (c) { return esc(c['이모지'] || ''); }).join('') + (list.length > 6 ? '…' : '') + '</span><span style="flex:1"></span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#B0B8C1" stroke-width="2" stroke-linecap="round" aria-hidden="true" style="transform:rotate(' + (open ? 270 : 90) + 'deg)"><path d="m9 6 6 6-6 6"/></svg></button>';
    if (!open) { h += '</section>'; return; }
    list.forEach(function (c) {
      h += '<button data-a="catEdit" data-v="' + esc(c['이름']) + '" style="width:100%;border:0;border-top:1px solid #F2F4F6;background:transparent;text-align:left;display:flex;align-items:center;gap:12px;padding:8px 0"><span class="ico" style="width:44px;height:44px;border-radius:22px;font-size:22px;background:' + catBg(c['이름']) + '" aria-hidden="true">' + esc(c['이모지'] || '💬') + '</span><span style="flex:1;font-size:15px">' + esc(c['이름']) + '</span><span style="font-size:12px;color:var(--mute)">수정</span></button>';
    });
    h += '<button data-a="catNew" data-v="' + g[0] + '" style="width:100%;height:44px;border:0;border-top:1px solid #F2F4F6;background:transparent;color:var(--blue);font-size:14px;font-weight:700;display:flex;align-items:center;gap:6px;padding:0">+ 카테고리 추가</button></section>';
  });
  var rules = table('분류규칙');
  var kw = {}; rules.forEach(function (r) { if (r['종류'] === '키워드' && r['패턴']) (kw[r['카테고리']] = kw[r['카테고리']] || []).push(String(r['패턴'])); });
  h += '<section class="card" style="padding:14px 20px 4px"><div style="display:flex;flex-direction:column;gap:2px;padding-bottom:6px"><h2 class="h2" style="font-size:15px">키워드 자동 분류</h2><span style="font-size:12px;color:var(--mute);line-height:1.5">가맹점 이름에 키워드가 들어 있으면 이 카테고리로 분류해요. 두 글자 이하는 이름의 앞이나 끝에 있을 때만 인식하고, 영문은 대소문자를 가리지 않아요.</span></div>';
  categories('지출').concat(categories('수입')).forEach(function (c) {
    var name = c['이름'], words = kw[name] || [], open = S.kwOpen && S.kwOpen[name], show = words;
    h += '<div style="display:flex;flex-direction:column;gap:8px;padding:4px 0;border-top:1px solid #F2F4F6"><button data-a="kwMore" data-v="' + esc(name) + '" aria-expanded="' + !!open + '" style="border:0;background:transparent;width:100%;display:flex;align-items:center;gap:8px;padding:10px 0;text-align:left"><span aria-hidden="true" style="font-size:18px">' + esc(c['이모지'] || '') + '</span><span style="font-size:15px;font-weight:700">' + esc(name) + '</span><span style="font-size:12px;color:var(--mute)">' + words.length + '개</span><span style="flex:1"></span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#B0B8C1" stroke-width="2" stroke-linecap="round" aria-hidden="true" style="transform:rotate(' + (open ? 270 : 90) + 'deg)"><path d="m9 6 6 6-6 6"/></svg></button>';
    if (!open) { h += '</div>'; return; }
    h += '<div style="display:flex;flex-wrap:wrap;gap:6px;padding-bottom:10px">' +
      show.map(function (w) { return '<span style="height:30px;padding:0 4px 0 10px;border-radius:15px;background:var(--bg);font-size:13px;display:flex;align-items:center;gap:2px">' + esc(w) + '<button aria-label="' + esc(w) + ' 키워드 지우기" data-a="delRule" data-k="키워드" data-v="' + esc(w) + '" style="width:24px;height:24px;border:0;background:transparent;color:var(--faint);padding:0;display:flex;align-items:center;justify-content:center"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></span>'; }).join('') +
      '<button data-a="kwNew" data-v="' + esc(name) + '" style="height:30px;padding:0 10px;border-radius:15px;border:1px dashed #B0B8C1;background:#fff;color:var(--blue);font-size:13px;font-weight:700">+ 키워드</button></div></div>';
  });
  h += '</section>';
  var shops = rules.filter(function (r) { return (r['종류'] === '가맹점' || r['종류'] === '자산연결') && r['패턴']; });
  h += '<section class="card" style="padding:14px 20px 4px"><div style="display:flex;flex-direction:column;gap:2px;padding-bottom:6px"><h2 class="h2" style="font-size:15px">가맹점 자동 분류</h2><span style="font-size:12px;color:var(--mute);line-height:1.5">내역에서 \'앞으로 항상\'을 체크하면 여기에 쌓여요. 키워드보다 먼저 적용돼요.</span></div>';
  if (!shops.length) h += '<p class="empty" style="border-top:1px solid #F2F4F6">아직 학습한 가맹점이 없어요</p>';
  shops.forEach(function (r) {
    var isAsset = r['종류'] === '자산연결', a = isAsset ? assetById(r['카테고리']) : null;
    var to = isAsset ? (a ? a['이름'] : r['카테고리']) : r['카테고리'];
    h += '<div class="row" style="gap:10px;padding:10px 0;border-top:1px solid #F2F4F6"><span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px"><span style="font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(r['패턴']) + '</span><span style="font-size:12px;color:var(--green)">→ ' + (isAsset ? '자산 ' : '') + esc(to) + '</span></span>' +
      '<button class="iconbtn" style="width:36px;height:36px;color:var(--faint)" aria-label="' + esc(r['패턴']) + ' 규칙 지우기" data-a="delRule" data-k="' + esc(r['종류']) + '" data-v="' + esc(r['패턴']) + '"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>';
  });
  return h + '</section>';
}
function fixedPage(kind) {
  var list = table('고정항목').filter(function (f) { return f.id && f['구분'] === kind; });
  var tot = list.reduce(function (s, f) { return s + (String(f['주기'] || '매월') === '매년' ? num(f['금액']) / 12 : num(f['금액'])); }, 0);
  var h = '<section class="card" style="padding:14px 20px 4px"><div class="row" style="justify-content:space-between;align-items:baseline;padding-bottom:8px"><span style="font-size:13px;color:var(--mute)">매달 ' + (kind === '수입' ? '들어오는 돈' : kind === '저축' ? '모으는 돈' : '나가는 돈') + '</span><span style="font-size:16px;font-weight:800">' + won(Math.round(tot)) + '</span></div>';
  list.forEach(function (f) {
    var pay = table('계좌카드').filter(function (c) { return c.id === f['결제수단ID']; })[0];
    var sub = [String(f['주기'] || '매월') + (num(f['결제일']) ? ' ' + num(f['결제일']) + '일' : ''), f['카테고리'], pay ? pay['이름'] : '', f['종료월'] ? '~' + String(f['종료월']).slice(0, 7).replace('-', '.') : ''].filter(Boolean).join(' · ');
    h += '<button data-a="fixedEdit" data-v="' + esc(f.id) + '" style="width:100%;border:0;border-top:1px solid #F2F4F6;background:transparent;text-align:left;display:flex;align-items:center;gap:12px;padding:11px 0"><span class="ico" aria-hidden="true" style="background:' + catBg(f['카테고리']) + '">' + (kind === '저축' ? '🐷' : catEmoji(f['카테고리'])) + '</span><span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px"><span style="font-size:15px">' + esc(f['이름']) + '</span><span style="font-size:12px;color:var(--mute)">' + esc(sub) + '</span></span><span style="font-size:15px;font-weight:700">' + (f['금액'] === '' ? '금액 미정' : won(num(f['금액']))) + '</span></button>';
  });
  if (!list.length) h += '<p class="empty" style="border-top:1px solid #F2F4F6">아직 없어요</p>';
  h += '<button data-a="fixedNew" data-v="' + kind + '" style="width:100%;height:44px;border:0;border-top:1px solid #F2F4F6;background:transparent;color:var(--blue);font-size:14px;font-weight:700;text-align:left;padding:0">+ 추가</button></section>';
  if (kind === '지출') h += installSection();
  return h;
}
function installSection() {
  var cur = monthIdx(TODAY.slice(0, 7));
  var list = realTx().filter(function (t) { return t.share != null && !t.fullCanceled; }).map(function (t) {
    var n = cur - monthIdx(t.ym) + 1; return { t: t, n: n, left: t.inst - n };
  }).filter(function (x) { return x.n >= 1 && x.left >= 0; });
  var monthly = list.reduce(function (q, x) { return q + (x.left === 0 ? x.t.amt - x.t.share * (x.t.inst - 1) : x.t.share); }, 0);
  var h = '<section class="card" style="padding:14px 20px 4px"><div class="row" style="justify-content:space-between;align-items:baseline;margin-bottom:4px"><h2 class="h2" style="font-size:15px">진행 중인 할부</h2><span style="font-size:13px;color:var(--mute)">' + (list.length ? '이번 달 ' + won(monthly) : '') + '</span></div>';
  if (!list.length) h += '<p class="empty" style="border-top:1px solid #F2F4F6">진행 중인 할부가 없어요</p>';
  list.forEach(function (x) {
    var per = x.t.share, rest = x.t.amt - per * x.n;
    h += '<button data-a="openTx" data-v="' + esc(x.t.id) + '" style="width:100%;border:0;border-top:1px solid #F2F4F6;background:transparent;text-align:left;display:flex;flex-direction:column;gap:8px;padding:12px 0"><span class="row" style="justify-content:space-between;gap:8px;width:100%"><span style="font-size:15px">' + esc(x.t.name) + '</span><span style="font-size:15px;font-weight:700">월 ' + won(per) + '</span></span>' +
      '<span class="bar" style="height:6px;width:100%"><i style="width:' + Math.round(x.n / x.t.inst * 100) + '%"></i></span><span style="font-size:12px;color:var(--mute)">' + esc(x.t.via || '결제 수단 없음') + ' · ' + x.n + '/' + x.t.inst + '회차 · 총 ' + won(x.t.amt) + ' · 남은 금액 ' + won(Math.max(0, rest)) + '</span></button>';
  });
  return h + '<button data-a="instNew" style="width:100%;height:44px;border:0;border-top:1px solid #F2F4F6;background:transparent;color:var(--blue);font-size:14px;font-weight:700;text-align:left;padding:0">+ 이미 긁어 둔 할부 추가</button></section>';
}
function instSheet(sh) {
  var d = sh.draft;
  var cards = table('계좌카드').filter(function (c) { return c.id && c['종류'] === '카드'; });
  return '<h2 style="margin:0;font-size:19px;font-weight:800">이미 긁어 둔 할부 추가</h2>' +
    '<p style="margin:-6px 0 0;font-size:13px;color:var(--sub);line-height:1.5">산 달부터 개월 수만큼 매달 지출에 나눠서 잡혀요. 카드사 앱의 할부 이용내역을 보고 넣으면 정확해요.</p>' +
    '<label class="field"><span class="lbl">어디서 샀나요</span><input id="iName" value="' + esc(d.name || '') + '" placeholder="예: 노트북"></label>' +
    '<div class="two"><label class="field"><span class="lbl">총 금액</span><input id="iTotal" inputmode="numeric" value="' + esc(d.total ? fmt(d.total) : '') + '"></label><label class="field"><span class="lbl">할부 개월</span><input id="iN" inputmode="numeric" value="' + esc(d.n || '') + '" placeholder="예: 6"></label></div>' +
    '<label class="field"><span class="lbl">산 날짜</span><input id="iDate" type="date" value="' + esc(d.date || '') + '"></label>' +
    '<label class="field"><span class="lbl">카드</span><select id="iCard"><option value="">선택 안 함</option>' + cards.map(function (c) { return '<option value="' + esc(c.id) + '"' + (d.card === c.id ? ' selected' : '') + '>' + esc(c['이름']) + '</option>'; }).join('') + '</select></label>' +
    catSelect('iCat', 'iCatPick', catList('지출'), d.cat) +
    '<label class="field"><span class="lbl">월 납부액 (선택 · 이자가 붙는 할부만)</span><input id="iMonthly" inputmode="numeric" value="' + esc(d.monthly ? fmt(d.monthly) : '') + '" placeholder="무이자면 비워 두세요"></label>' +
    '<div id="iPreview">' + instPreview(d) + '</div><button class="primary" data-a="saveInst">추가</button>';
}
/** 입력값이 바뀌면 이 부분만 다시 그려요 (입력칸은 그대로 둬서 키보드가 닫히지 않게) */
function instPreview(d) {
  var n = num(d.n), total = d.monthly ? num(d.monthly) * n : num(d.total);
  var k = d.date && n > 1 ? monthIdx(TODAY.slice(0, 7)) - monthIdx(d.date.slice(0, 7)) + 1 : 0;
  return n > 1 && total ? '<div class="infobox"><div><span>월 납부액</span><span style="font-weight:700">' + won(d.monthly ? num(d.monthly) : Math.floor(total / n)) + '</span></div><div><span>총 금액</span><span>' + won(total) + '</span></div>' +
    (k >= 1 && k <= n ? '<div><span>이번 달</span><span>' + k + '/' + n + '회차 · 남은 금액 ' + won(Math.max(0, total - Math.floor(total / n) * k)) + '</span></div>' : (k > n ? '<div><span>이번 달</span><span>이미 끝난 할부예요</span></div>' : '')) + '</div>' : '';
}
function acctPage(kind) {
  var list = table('계좌카드').filter(function (c) { return c.id && c['종류'] === kind; });
  var ym = TODAY.slice(0, 7), tx = allTx();
  var h = '<p style="margin:0;padding:0 4px;font-size:13px;color:var(--sub);line-height:1.5">' + (kind === '카드' ? '알림 앱과 카드 끝 4자리로 결제를 이 카드에 모아요. 이번 달 실적은 취소를 뺀 금액이에요.' : '알림 앱과 계좌 끝 4자리로 입출금을 나눠요. 연결 자산을 고르면 알림의 잔액으로 자산이 자동 갱신돼요.') + '</p><section class="card" style="padding:6px 20px">';
  list.forEach(function (c, i) {
    var sub = [c['끝4자리'] ? '끝 ' + c['끝4자리'] : '', c['알림앱'] ? c['알림앱'] + ' 알림' : '알림 앱 미지정', kind === '카드' && c['결제일'] ? '결제일 ' + c['결제일'] + '일' : '', kind === '계좌' && c['연결자산ID'] ? '자산 ' + ((assetById(c['연결자산ID']) || {})['이름'] || c['연결자산ID']) : ''].filter(Boolean).join(' · ');
    h += '<button data-a="acctEdit" data-v="' + esc(c.id) + '" style="width:100%;border:0;' + (i ? 'border-top:1px solid #F2F4F6;' : '') + 'background:transparent;text-align:left;display:flex;flex-direction:column;gap:8px;padding:14px 0"><span class="row" style="justify-content:space-between;width:100%;gap:8px"><span style="font-size:16px;font-weight:700">' + esc(c['이름']) + '</span>';
    if (kind === '카드') {
      var used = realTx().filter(function (t) { return t.ym === ym && (t.payId === c.id || (!t.payId && t.via === c['이름'])); }).reduce(function (s, t) { return s + fullSpend(t); }, 0);
      var goal = num(c['실적기준']);
      h += '<span style="font-size:15px;font-weight:700">' + won(used) + '</span></span><span style="font-size:12px;color:var(--mute)">' + esc(sub) + '</span>' +
        (goal ? '<span class="bar" style="width:100%;height:6px"><i style="width:' + Math.min(100, Math.round(used / goal * 100)) + '%;background:' + (used >= goal ? 'var(--green)' : 'var(--blue)') + '"></i></span><span style="font-size:12px;color:' + (used >= goal ? 'var(--green)' : 'var(--sub)') + '">' + (used >= goal ? '이번 달 실적 ' + won(goal) + ' 채웠어요' : '실적까지 ' + won(goal - used) + ' 남았어요') + '</span>' : '<span style="font-size:12px;color:var(--faint)">실적 기준을 넣으면 남은 금액을 알려줘요</span>');
    } else h += '</span><span style="font-size:12px;color:var(--mute)">' + esc(sub) + '</span>';
    h += '</button>';
  });
  if (!list.length) h += '<p class="empty">아직 없어요</p>';
  return h + '<button data-a="acctNew" data-v="' + kind + '" style="width:100%;height:44px;border:0;border-top:1px solid #F2F4F6;background:transparent;color:var(--blue);font-size:14px;font-weight:700;text-align:left;padding:0">+ ' + kind + ' 추가</button></section>';
}

function goalPage() {
  var nw = netWorth(), nowIdx = NOW.getFullYear() * 12 + NOW.getMonth() + 1;
  var list = table('목표').filter(function (g) { return g.id; });
  var h = '<p style="margin:0;padding:0 4px;font-size:13px;color:var(--sub);line-height:1.5">목표 금액과 시점을 정하면 홈에서 매달 얼마씩 모아야 하는지 계산해요.</p><section class="card" style="padding:6px 20px">';
  list.forEach(function (g, i) {
    var gm = String(g['목표월'] || '').slice(0, 7), left = gm ? (+gm.slice(0, 4) * 12 + +gm.slice(5, 7)) - nowIdx : 0;
    h += '<button data-a="goalEdit" data-v="' + esc(g.id) + '" style="width:100%;border:0;' + (i ? 'border-top:1px solid #F2F4F6;' : '') + 'background:transparent;text-align:left;display:flex;align-items:center;gap:12px;padding:14px 0"><span class="ico" aria-hidden="true" style="background:#E8EFFE">🎯</span><span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px"><span style="font-size:15px;font-weight:700">' + esc(g['이름']) + '</span><span style="font-size:12px;color:var(--mute)">' + (gm ? gm.replace('-', '.') + ' · ' + (left > 0 ? left + '개월 남음' : '기한 지남') + ' · ' : '') + esc(g['기준'] || '순자산') + ' 기준</span></span><span style="font-size:15px;font-weight:700;white-space:nowrap">' + won(num(g['목표금액'])) + '</span></button>';
  });
  if (!list.length) h += '<p class="empty">아직 목표가 없어요</p>';
  return h + '<button data-a="goalNew" style="width:100%;height:44px;border:0;border-top:1px solid #F2F4F6;background:transparent;color:var(--blue);font-size:14px;font-weight:700;text-align:left;padding:0">+ 목표 추가</button></section>';
}
function goalSheet(sh) {
  var d = sh.draft;
  return '<h2 style="margin:0;font-size:19px;font-weight:800">' + (d.id ? '목표 수정' : '목표 추가') + '</h2>' +
    '<label class="field"><span class="lbl">이름</span><input id="gName" value="' + esc(d['이름'] || '') + '" placeholder="예: 내 집 마련"></label>' +
    '<label class="field"><span class="lbl">목표 금액</span><input id="gAmt" inputmode="numeric" value="' + esc(d['목표금액'] ? fmt(d['목표금액']) : '') + '" placeholder="0원"></label>' +
    '<div class="quick"><button data-a="gAdd" data-v="1000000">+100만</button><button data-a="gAdd" data-v="10000000">+1000만</button><button data-a="gAdd" data-v="100000000">+1억</button><button data-a="gAdd" data-v="0">지우기</button></div>' +
    '<label class="field"><span class="lbl">목표 시점</span><input id="gMonth" type="month" value="' + esc(String(d['목표월'] || '').slice(0, 7)) + '"></label>' +
    '<div style="display:flex;flex-direction:column;gap:8px"><span class="lbl">무엇을 기준으로 볼까요?</span><div class="kinds" style="grid-template-columns:1fr 1fr">' +
    [['순자산', '순자산 (대출 뺀 금액)'], ['자산 합계', '자산 합계']].map(function (k) { var on = (d['기준'] || '순자산') === k[0]; return '<button class="' + (on ? 'on' : '') + '" data-a="gBase" data-v="' + k[0] + '">' + k[1] + '</button>'; }).join('') + '</div></div>' +
    '<label class="field"><span class="lbl">메모</span><input id="gMemo" value="' + esc(d['메모'] || '') + '"></label>' +
    '<button class="primary" data-a="saveGoal" ' + (sh.busy ? 'disabled' : '') + '>' + (sh.busy ? '저장하는 중' : '저장') + '</button>' +
    (d.id ? '<button class="textbtn" data-a="delRow" data-t="목표" data-v="' + esc(d.id) + '">이 목표 삭제</button>' : '');
}

/* ---------- 설정 입력 창 ---------- */
function catSheet(sh) {
  var d = sh.draft;
  return '<h2 style="margin:0;font-size:19px;font-weight:800">' + (sh.orig ? '카테고리 수정' : d['구분'] + ' 카테고리 추가') + '</h2>' +
    '<div class="row" style="gap:12px"><span class="ico" style="width:56px;height:56px;border-radius:28px;font-size:28px;background:' + catBg(d['이름']) + '" aria-hidden="true">' + esc(d['이모지'] || '💬') + '</span><label class="field" style="flex:1"><span class="lbl">이름</span><input id="cName" value="' + esc(d['이름'] || '') + '" placeholder="예: 의료"></label></div>' +
    '<div style="display:flex;flex-direction:column;gap:8px"><span class="lbl">아이콘</span><div style="display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:4px">' +
    EMOJIS.map(function (e) { return '<button data-a="cEmoji" data-v="' + e + '" aria-label="아이콘 ' + e + '" style="height:40px;padding:0;min-width:0;border-radius:10px;font-size:22px;border:' + (d['이모지'] === e ? '1.5px solid var(--blue)' : '0') + ';background:' + (d['이모지'] === e ? '#E8EFFE' : 'transparent') + '">' + e + '</button>'; }).join('') + '</div></div>' +
    (sh.orig ? '<span style="font-size:12px;color:var(--mute);line-height:1.5">이름을 바꾸면 지난 내역, 자동 분류 규칙, 고정 항목의 카테고리도 함께 바뀌어요.</span>' : '') +
    '<button class="primary" data-a="saveCat" ' + (sh.busy ? 'disabled' : '') + '>' + (sh.busy ? '저장하는 중' : '저장') + '</button>' +
    (sh.orig ? '<button class="textbtn" data-a="delRow" data-t="카테고리" data-v="' + esc(sh.orig) + '">이 카테고리 삭제</button>' : '');
}
function kwSheet(sh) {
  return '<h2 style="margin:0;font-size:19px;font-weight:800">' + catEmoji(sh.cat) + ' ' + esc(sh.cat) + ' 키워드 추가</h2>' +
    '<label class="field"><span class="lbl">키워드</span><input id="kwIn" placeholder="예: 스타벅스" autocomplete="off"></label>' +
    '<span style="font-size:12px;color:var(--mute);line-height:1.5">쉼표로 나눠 여러 개를 한 번에 넣을 수 있어요. 예: 이디야, 투썸</span>' +
    '<button class="primary" data-a="saveKw" ' + (sh.busy ? 'disabled' : '') + '>' + (sh.busy ? '저장하는 중' : '추가') + '</button>';
}
function fixedSheet(sh) {
  var d = sh.draft, kind = d['구분'];
  var accts = table('계좌카드').filter(function (c) { return c.id; });
  var choices = kind === '저축' ? assets().map(function (a) { return { name: a['이름'], icon: ASSET_EMOJI[a['종류']] || '📦' }; }) : categories(kind === '수입' ? '수입' : '지출').map(function (c) { return { name: c['이름'], icon: c['이모지'] }; });
  return '<h2 style="margin:0;font-size:19px;font-weight:800">고정 ' + kind + ' ' + (d.id ? '수정' : '추가') + '</h2>' +
    '<label class="field"><span class="lbl">이름</span><input id="xName" value="' + esc(d['이름'] || '') + '" placeholder="' + (kind === '수입' ? '예: 급여' : kind === '저축' ? '예: 청년미래적금 납입' : '예: 넷플릭스') + '"></label>' +
    '<label class="field"><span class="lbl">금액</span><input id="xAmt" inputmode="numeric" value="' + esc(d['금액'] !== '' && d['금액'] != null ? fmt(d['금액']) : '') + '" placeholder="' + (kind === '수입' ? '매달 달라지면 비워 둬도 돼요' : '0원') + '"></label>' +
    catSelect('xCatSel', 'xCat', choices, d['카테고리'], kind === '저축' ? '어느 자산으로' : '카테고리') +
    '<div class="two"><label class="field"><span class="lbl">주기</span><select id="xCycle"><option' + (d['주기'] !== '매년' ? ' selected' : '') + '>매월</option><option' + (d['주기'] === '매년' ? ' selected' : '') + '>매년</option></select></label><label class="field"><span class="lbl">' + (kind === '수입' ? '들어오는 날' : '결제일') + '</span><input id="xDay" inputmode="numeric" value="' + esc(d['결제일'] || '') + '" placeholder="예: 25"></label></div>' +
    '<div class="two"><label class="field"><span class="lbl">시작 월 (선택)</span><input id="xStart" type="month" value="' + esc(String(d['시작월'] || '').slice(0, 7)) + '"></label><label class="field"><span class="lbl">끝나는 월 (선택)</span><input id="xEnd" type="month" value="' + esc(String(d['종료월'] || '').slice(0, 7)) + '"></label></div>' +
    '<label class="field"><span class="lbl">' + (kind === '수입' ? '들어오는 계좌' : '결제 수단') + '</span><select id="xPay"><option value="">선택 안 함</option>' + accts.map(function (c) { return '<option value="' + esc(c.id) + '"' + (d['결제수단ID'] === c.id ? ' selected' : '') + '>' + esc(c['이름']) + '</option>'; }).join('') + '</select></label>' +
 (kind === '지출' ? '<label class="check"><input type="checkbox" id="xVary" ' + (isTrue(d['금액변동']) ? 'checked' : '') + '><span>매달 금액이 달라요 (관리비·공과금 등) · 찾기만 하면 금액이 달라도 \'나감\'으로 봐요</span></label>' : '') +
 (kind === '지출' ? '<label class="field"><span class="lbl">찾을 가맹점 이름 (선택)</span><input id="xKw" value="' + esc(d['가맹점키워드'] || '') + '" placeholder="예: SK텔레콤,에스케이텔레콤 · 비우면 카테고리와 금액으로"></label>' : '') +
    '<label class="field"><span class="lbl">메모</span><input id="xMemo" value="' + esc(d['메모'] || '') + '"></label>' +
    '<button class="primary" data-a="saveFixed" ' + (sh.busy ? 'disabled' : '') + '>' + (sh.busy ? '저장하는 중' : '저장') + '</button>' +
    (d.id ? '<button class="textbtn" data-a="delRow" data-t="고정항목" data-v="' + esc(d.id) + '">삭제</button>' : '');
}
function acctSheet(sh) {
  var d = sh.draft, kind = d['종류'];
  return '<h2 style="margin:0;font-size:19px;font-weight:800">' + (d.id ? kind + ' 수정' : kind + ' 추가') + '</h2>' +
    '<label class="field"><span class="lbl">이름</span><input id="yName" value="' + esc(d['이름'] || '') + '" placeholder="' + (kind === '카드' ? '예: 신한카드' : '예: 신한 입출금') + '"></label>' +
    '<div class="two"><label class="field"><span class="lbl">금융사</span><input id="yBank" value="' + esc(d['금융사'] || '') + '"></label><label class="field"><span class="lbl">끝 4자리</span><input id="yLast4" inputmode="numeric" maxlength="4" value="' + esc(d['끝4자리'] || '') + '"></label></div>' +
    '<label class="field"><span class="lbl">알림 앱 이름 (단축어에 고른 앱 이름과 똑같이)</span><input id="yApp" value="' + esc(d['알림앱'] || '') + '" placeholder="예: 신한 슈퍼SOL"></label>' +
    (kind === '카드' ? '<div class="two"><label class="field"><span class="lbl">결제일</span><input id="yPayDay" inputmode="numeric" value="' + esc(d['결제일'] || '') + '"></label><label class="field"><span class="lbl">월 실적 기준</span><input id="yGoal" inputmode="numeric" value="' + esc(d['실적기준'] ? fmt(d['실적기준']) : '') + '" placeholder="예: 300,000"></label></div>'
      : '<label class="field"><span class="lbl">연결 자산 (알림 잔액으로 자동 갱신)</span><select id="yAsset"><option value="">연결 안 함</option>' + assets().map(function (a) { return '<option value="' + esc(a.id) + '"' + (d['연결자산ID'] === a.id ? ' selected' : '') + '>' + esc(a['이름']) + '</option>'; }).join('') + '</select></label>') +
    '<label class="field"><span class="lbl">메모</span><input id="yMemo" value="' + esc(d['메모'] || '') + '"></label>' +
    '<button class="primary" data-a="saveAcct" ' + (sh.busy ? 'disabled' : '') + '>' + (sh.busy ? '저장하는 중' : '저장') + '</button>' +
    (d.id ? '<button class="textbtn" data-a="delRow" data-t="계좌카드" data-v="' + esc(d.id) + '">삭제</button>' : '');
}

/* =========================== 시트(아래에서 올라오는 창) =========================== */
function renderSheet() {
  var sh = S.sheet;
  if (!sh) { layer.innerHTML = ''; document.body.style.overflow = ''; return; }
  var F = { tx: txSheet, missing: missingSheet, alerts: alertsSheet, add: addSheet, connect: connectSheet, addPick: addPickSheet, goal: goalSheet, inst: instSheet, groups: groupsSheet, groupForm: groupFormSheet, assetForm: assetFormSheet, debtForm: debtFormSheet, bal: balSheet, cat: catSheet, kw: kwSheet, fixed: fixedSheet, acct: acctSheet, gift: giftSheet, fixedGap: fixedGapSheet, fixedMonth: fixedMonthSheet, fixedPick: fixedPickSheet };
  var inner = F[sh.kind] ? F[sh.kind](sh) : '';
  if (!inner) { S.sheet = null; layer.innerHTML = ''; return; }
  var keepScroll = layer.querySelector('.sheet');
  var top = keepScroll ? keepScroll.scrollTop : 0;
  var na = keepScroll ? ' noanim' : '';
  layer.innerHTML = '<div class="scrim' + na + '" data-a="closeSheet"></div><div class="sheet' + na + '" role="dialog" aria-modal="true">' + '<div class="grab"></div>' + inner + '</div>';
  document.body.style.overflow = 'hidden';
  var el = layer.querySelector('.sheet'); if (el && keepScroll) el.scrollTop = top;
}
var SYS_MEMO = /^(전액 취소|부분 취소( \(원결제 [\d,]+원\)| \(원결제를 못 찾았어요\))?|취소됨|부분 취소됨|원래 결제를 못 찾았어요|누락 의심: [\d,]+원|해석 규칙 없음: [\s\S]*|예상 금액이에요\.[\s\S]*|부채 잔액이 줄었어요|경조사:[^/]+|정산:t\d+|고정:[\w-]+(@\d{4}-\d\d)?|나중에 온 취소\(원문 \d+번\) [\d,]+원을 뺌|잔액:a_[\w-]+:[+-])$/;
/** 메모를 앱이 쓰는 표시(취소 연결 등)와 내가 쓴 메모로 나눠요 */
function memoParts(m) {
  var sys = [], user = [];
  String(m || '').split(' / ').forEach(function (p) { p = p.trim(); if (p) (SYS_MEMO.test(p) ? sys : user).push(p); });
  return { sys: sys, user: user.join(' / ') };
}
function keepMemo() {
  if (!S.sheet) return;
  var el = document.getElementById('txMemo'); if (el) S.sheet.memoDraft = el.value;
  if (S.sheet.edit) {
    var e = S.sheet.editDraft = S.sheet.editDraft || {};
    ['txName', 'txAmt', 'txInst', 'txDate', 'txTime', 'txPay'].forEach(function (id) { var x = document.getElementById(id); if (x) e[id] = x.value; });
  }
}
/** 카테고리 드롭다운. 고르면 data-a 동작으로 값이 넘어가요 */
function catSelect(id, act, list, cur, ph) {
  return '<label class="field"><span class="lbl">' + (ph || '카테고리') + '</span><select id="' + id + '" data-a="' + act + '"><option value="">' + (ph || '카테고리') + ' 고르기</option>' +
    list.map(function (c) { return '<option value="' + esc(c.name) + '"' + (cur === c.name ? ' selected' : '') + '>' + esc((c.icon ? c.icon + ' ' : '') + c.name) + '</option>'; }).join('') + '</select></label>';
}
function catList(kind) { return categories(kind).map(function (c) { return { name: c['이름'], icon: c['이모지'] }; }); }
/** 정산 후보: 받은 날 전 60일 안의 지출(일시불). 그럴듯한 순서로 정렬
 *  (이미 정산 중인 결제, 받은 돈의 배수에 가까운 금액, 가까운 날짜 우선, 받은 돈보다 작은 결제는 뒤로) */
function settleCands(t) {
  var from = ymd(new Date(new Date(t.date + 'T00:00:00').getTime() - 60 * 864e5));
  var base = new Date(t.date + 'T00:00:00').getTime();
  return realTx().filter(function (o) {
    return (o.type === '지출' || o.type === '확인 필요') && o.share == null && !o.fullCanceled && o.date <= t.date && o.date >= from;
  }).map(function (o) {
    var left = Math.max(0, o.amt - (o.cutAmt || 0) - (o.settledAmt || 0) + (t.settleOf === o.id ? t.amt : 0));
    var days = Math.round((base - new Date(o.date + 'T00:00:00').getTime()) / 864e5);
    var r = t.amt > 0 ? o.amt / t.amt : 0, n = Math.round(r);
    var sc = 0;
    if (t.settleOf === o.id) sc += 100;
    if (o.settlers && o.settlers.length) sc += 4;
    if (left < t.amt) sc -= 10;
    if (n >= 2 && Math.abs(r - n) <= 0.05 * n) sc += 3;
    sc += days <= 2 ? 3 : days <= 7 ? 2 : days <= 14 ? 1 : 0;
    return { o: o, sc: sc };
  }).sort(function (a, b) {
    return b.sc - a.sc || (a.o.when < b.o.when ? 1 : a.o.when > b.o.when ? -1 : 0);
  }).slice(0, 30).map(function (x) { return x.o; });
}
function kindOf(t) { return t.type === '정산' ? 'settle' : t.type === '저축' ? 'asset' : t.type === '이체' ? 'transfer' : t.type === '수입' ? 'income' : t.type === '지출' ? 'spend' : ''; }
function txSheet(sh) {
  var t = txById(sh.id);
  if (!t) return '';
  var d = sh.draft;
  var linked = t.link ? txById(t.link) : null;
  var isCancel = t.type === '취소';
  var h = '<div class="row" style="gap:12px"><span class="ico" style="width:48px;height:48px;border-radius:24px;font-size:24px;background:' + txBg(t) + '" aria-hidden="true">' + txIcon(t) + '</span><span style="flex:1;display:flex;flex-direction:column;gap:2px;min-width:0"><span style="font-size:17px;font-weight:700">' + esc(t.name || '(이름 없음)') + '</span><span style="font-size:13px;color:var(--mute)">' + esc(t.via || '직접 입력') + '</span></span>' +
    '<button data-a="txEdit" style="flex-shrink:0;height:34px;padding:0 12px;border-radius:17px;border:1px solid var(--line2);background:' + (sh.edit ? 'var(--ink)' : '#fff') + ';color:' + (sh.edit ? '#fff' : 'var(--ink2)') + ';font-size:13px;font-weight:700">' + (sh.edit ? '수정 중' : '내용 수정') + '</button></div>';
  if (sh.edit) {
    var e = sh.editDraft || {};
    var accts = table('계좌카드').filter(function (a) { return a.id; });
    var pay = e.txPay != null ? e.txPay : t.payId;
    h += '<label class="field"><span class="lbl">이름</span><input id="txName" value="' + esc(e.txName != null ? e.txName : t.name) + '"></label>' +
      '<div class="two"><label class="field"><span class="lbl">' + (t.inst > 1 ? '총 금액' : '금액') + '</span><input id="txAmt" inputmode="numeric" value="' + esc(e.txAmt != null ? e.txAmt : t.amt ? fmt(t.amt) : '') + '"></label><label class="field"><span class="lbl">할부 (개월)</span><input id="txInst" inputmode="numeric" placeholder="일시불" value="' + esc(e.txInst != null ? e.txInst : (t.inst > 1 ? t.inst : '')) + '"></label></div>' +
      '<div class="two"><label class="field"><span class="lbl">날짜</span><input id="txDate" type="date" value="' + esc(e.txDate || t.date) + '"></label><label class="field"><span class="lbl">시각</span><input id="txTime" type="time" value="' + esc(e.txTime || t.time) + '"></label></div>' +
      '<label class="field"><span class="lbl">결제 수단</span><select id="txPay"><option value="">현금·기타</option>' + accts.map(function (a) { return '<option value="' + esc(a.id) + '"' + (pay === a.id ? ' selected' : '') + '>' + esc(a['이름']) + '</option>'; }).join('') + '</select></label>';
  } else h += '<div style="font-size:28px;font-weight:800">' + (t.share != null ? '-' + won(t.amt) : amtText(t)) + '</div>' +
    '<div style="font-size:14px;color:var(--sub);margin-top:-8px">' + dotted(t.date) + ' (' + WK[dow(t.date)] + ') ' + t.time +
    (t.inst > 1 ? ' · ' + t.inst + '개월 할부 (월 ' + won(t.share != null ? t.share : Math.floor(t.amt / t.inst)) + ')' : '') +
    (linked ? ' · ' + (isCancel ? md(linked.date) + ' 결제의 취소' : md(linked.date) + '에 취소됨') : '') +
    (t.fixedOf ? (function () { var f = table('고정항목').filter(function (x) { return x.id === t.fixedOf; })[0]; return f ? ' · 고정 지출 \'' + esc(f['이름']) + '\'' : ''; })() : '') + '</div>';
  if (!sh.edit && t.settlers && t.settlers.length) h += '<div style="background:#EAF6F0;border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:6px;font-size:13px;color:#0F7B55"><b>정산 받은 돈 ' + won(t.settledAmt) + ' · 내 몫 ' + won(Math.max(0, t.amt - (t.cutAmt || 0) - t.settledAmt)) + '</b>' +
    t.settlers.map(function (x) { return '<span>' + md(x.date) + ' ' + esc(x.name || '(이름 없음)') + ' +' + won(x.amt) + '</span>'; }).join('') + '</div>';
  h += '<label class="field"><span class="lbl">메모</span><input id="txMemo" value="' + esc(sh.memoDraft != null ? sh.memoDraft : memoParts(t.memo).user) + '" placeholder="메모를 남겨 두세요" autocomplete="off"></label>';
  if (!isCancel) {
    var kinds = t.type === '수입' || t.type === '정산' ? [['income', '수입'], ['settle', '정산 받은 돈'], ['transfer', '단순 이체']]
      : t.type === '확인 필요' ? [['spend', '지출'], ['income', '수입'], ['settle', '정산 받은 돈'], ['asset', '자산으로'], ['transfer', '단순 이체']]
      : t.type === '이체' ? [['spend', '지출'], ['asset', '자산으로'], ['settle', '정산 받은 돈'], ['transfer', '단순 이체']]
      : [['spend', '지출'], ['asset', '자산으로'], ['transfer', '단순 이체']];
    h += '<div style="display:flex;flex-direction:column;gap:8px"><span class="lbl">' + (t.type === '수입' ? '어떤 돈이 들어왔나요?' : '이 돈은 어디로 갔나요?') + '</span><div class="kinds" role="radiogroup" aria-label="거래 종류" style="grid-template-columns:repeat(' + (kinds.length >= 4 ? 2 : kinds.length) + ',1fr)">' +
      kinds.map(function (k) { return '<button role="radio" class="' + (d.kind === k[0] ? 'on' : '') + '" aria-checked="' + (d.kind === k[0]) + '" data-a="dKind" data-v="' + k[0] + '">' + k[1] + '</button>'; }).join('') + '</div></div>';
    if (d.kind === 'spend' || d.kind === 'income') {
      var cats = categories(d.kind === 'spend' ? '지출' : '수입');
      h += '<div style="display:flex;flex-direction:column;gap:8px">' + catSelect('txCat', 'dCat', catList(d.kind === 'spend' ? '지출' : '수입'), d.cat) +
        '<label class="check"><input type="checkbox" data-a="dLearn" ' + (d.learn ? 'checked' : '') + '><span>\'' + esc(t.name) + '\'은(는) 앞으로 항상 ' + esc(d.cat || '이 카테고리') + '(으)로 분류</span></label></div>';
    }
    if (d.kind === 'settle') {
      var cands = settleCands(t), cur = d.settleId;
      h += '<div style="display:flex;flex-direction:column;gap:8px"><span class="lbl">어느 결제를 나눠 낸 돈인가요?</span>' +
        '<p style="margin:0;font-size:13px;color:var(--sub);line-height:1.5">고른 결제에서 ' + won(t.amt) + '을 빼서 내 몫만 지출로 남겨요. 수입에는 안 들어가요.</p>' +
        (cands.length ? cands.filter(function (o, i) { return sh.settleAll || i < 5 || o.id === cur; }).map(function (o) {
          var on = cur === o.id, left = Math.max(0, o.amt - (o.cutAmt || 0) - (o.settledAmt || 0) + (t.settleOf === o.id ? t.amt : 0));
          return '<button class="assetbtn' + (on ? ' on' : '') + '" role="radio" aria-checked="' + on + '" data-a="dSettle" data-v="' + esc(o.id) + '"><span aria-hidden="true" style="font-size:20px">' + txIcon(o) + '</span><span style="flex:1;display:flex;flex-direction:column;gap:2px;min-width:0"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(o.name || '(이름 없음)') + '</span><span style="font-size:12px;color:var(--mute)">' + md(o.date) + ' · ' + won(o.amt) + (left !== o.amt ? ' · 남은 내 몫 ' + won(left) : '') + '</span></span><span style="font-size:12px;color:var(--green);font-weight:700;white-space:nowrap">' + (on ? '→ ' + won(Math.max(0, left - t.amt)) : '') + '</span></button>';
        }).join('') + (!sh.settleAll && cands.length > 5 ? '<button class="assetbtn" data-a="dSettleMore" style="justify-content:center;color:var(--sub);font-weight:700">다른 결제 더 보기 (' + (cands.length - 5 - (cands.slice(5).some(function (o) { return o.id === cur; }) ? 1 : 0)) + '건)</button>' : '') : '<p class="empty">이 날짜 전 60일 안에 지출이 없어요</p>') + '</div>';
    }
    if (d.kind === 'asset') {
      var list = assets();
      h += '<div style="display:flex;flex-direction:column;gap:8px"><span class="lbl">어느 자산으로 옮겼나요?</span>' +
        (list.length ? list.map(function (a) {
          var on = d.assetId === a.id;
          return '<button class="assetbtn' + (on ? ' on' : '') + '" role="radio" aria-checked="' + on + '" data-a="dAsset" data-v="' + esc(a.id) + '"><span aria-hidden="true" style="font-size:20px">' + (ASSET_EMOJI[a['종류']] || '📦') + '</span><span style="flex:1">' + esc(a['이름']) + '</span><span style="font-size:12px;color:var(--blue2);font-weight:700">' + (on ? '+' + won(t.amt) : '') + '</span></button>';
        }).join('') : '<p class="empty">자산 탭에 자산이 아직 없어요</p>') +
        '<label class="check"><input type="checkbox" data-a="dLearn" ' + (d.learn ? 'checked' : '') + '><span>같은 출금 내용은 다음부터 이 자산으로 자동 연결</span></label></div>';
    }
  }
  var ready = isCancel || !d.kind || (d.kind === 'transfer') || (d.kind === 'settle' && d.settleId) || ((d.kind === 'spend' || d.kind === 'income') && d.cat) || (d.kind === 'asset' && d.assetId);
  h += '<button class="primary" data-a="saveTx" ' + (ready ? '' : 'disabled') + '>저장</button>';
  h += '<button class="textbtn" data-a="delTx">이 내역 삭제</button>';
  return h;
}
/** 카드 누적금액으로 빠진 결제 찾기. 알림과 알림 사이 구간마다 따로 계산해요 (달이 바뀌는 구간도 이어서).
 *  구간 차이 = (이번 누적 − 앞 누적) − 이번 결제(취소 알림이면 + 취소액). 직접 넣은 결제(누적 없음)는
 *  금액이 비슷한(±10%·1,000원) 열흘 안의 빈 구간에 먼저 맞추고(카드 앱 날짜가 승인일과 달라도 되게), 없으면 자기 시각이 든 구간에서 빼요.
 *  누적금액이 없는 취소는 카드에 언제 반영됐는지 알 수 없어서 경고를 만드는 데 쓰지 않아요 (취소 알림이 다음 날 오는 매출취소 등).
 *  남은 차이가 0보다 큰 구간만 돌려줘요(덜 오른 건 할인·취소라 무시). 빠진 결제를 직접 추가하면 경고가 사라져요. */
var GAP_TYPES = { '지출': 1, '확인 필요': 1, '이체': 1, '저축': 1 };   // 카드로 긁은 건 이체·저축으로 바꿔도 카드 사용액
function cardGaps() {
  var since = checkMonths()[0], start = shiftYM(since, -1), tx = realTx(), out = [];
  var own = function (t) { return t.type === '취소' ? -t.amt : GAP_TYPES[t.type] ? t.amt : 0; };
  table('계좌카드').filter(function (c) { return c.id && c['종류'] === '카드'; }).forEach(function (c) {
    var mine = tx.filter(function (t) { return t.payId === c.id || (!t.payId && t.via === c['이름']); })
      .sort(function (a, b) { return a.when < b.when ? -1 : a.when > b.when ? 1 : 0; });
    // 같은 분에 온 알림은 순서가 뒤바뀔 수 있어서 한 묶음으로 봐요
    var marks = [];
    mine.forEach(function (t) {
      if (t.cum == null) return;
      var m = marks[marks.length - 1];
      if (m && m.when === t.when) { m.list.push(t); m.own += own(t); } else marks.push({ when: t.when, ym: t.ym, list: [t], own: own(t) });
    });
    var first = 0; marks.forEach(function (m, i) { if (m.ym < start) first = i; });
    marks = marks.slice(first);
    if (marks.length < 2) return;
    marks[0].to = marks[0].list[marks[0].list.length - 1];
    var segs = [];
    for (var i = 1; i < marks.length; i++) {
      var p = marks[i - 1], q = marks[i], left = function (t) { return t.cum - p.to.cum - q.own; };
      q.to = q.list.reduce(function (a, t) { return Math.abs(left(t)) <= Math.abs(left(a)) ? t : a; });
      segs.push({ from: p.to, to: q.to, raw: left(q.to), back: 0, manual: [] });
    }
    var inSeg = function (t) { return segs.filter(function (g) { return t.when > g.from.when && t.when <= g.to.when; })[0]; };
    mine.forEach(function (t) { var g = t.cum == null && t.type === '취소' && inSeg(t); if (g) g.back += t.amt; });
    mine.filter(function (t) { return t.cum == null && addDays(t.date, 10) >= marks[0].to.date && GAP_TYPES[t.type]; }).forEach(function (t) {
      var home = inSeg(t), tol = Math.max(1000, t.amt * 0.1), miss = function (g) { return Math.min(Math.abs(g.raw - t.amt), Math.abs(g.raw + g.back - t.amt)); };
      var fits = segs.filter(function (g) { return g.raw > 0 && miss(g) <= tol && addDays(t.date, 10) >= g.from.date && addDays(t.date, -10) <= g.to.date; });
      var g = fits.indexOf(home) >= 0 ? home : fits.sort(function (x, y) { return miss(x) - miss(y); })[0] || home;
      if (g) { g.raw -= t.amt; g.manual.push(t); }
    });
    segs.forEach(function (g) {
      if (g.raw <= 0 || g.to.ym < since) return;
      out.push({ id: c.id, name: c['이름'], gap: g.raw, back: g.back, from: g.from, to: g.to, manual: g.manual, rec: (g.to.cum - g.from.cum) - g.raw,
        key: c.id + '|' + g.to.ym + '|' + g.to.id + '|' + g.raw });
    });
  });
  return out;
}
function missingSheet(sh) {
  var g = cardGaps().filter(function (x) { return x.key === sh.id; })[0];
  if (!g) return '<h2 style="margin:0;font-size:19px;font-weight:800">빠진 거래가 없어요</h2><p style="margin:0;font-size:14px;color:var(--sub)">기록한 결제가 카드 누적금액과 맞아요.</p>';
  return '<h2 style="margin:0;font-size:19px;font-weight:800">빠진 결제가 있는 것 같아요</h2>' +
    '<p style="margin:0;font-size:14px;color:var(--sub);line-height:1.55">두 알림 사이에 카드 누적금액이 기록한 결제보다 더 올랐어요. 알림이 오지 않는 자동결제(통신비·구독 등)이거나, 휴대폰이 꺼져 있던 동안 알림이 빠졌을 수 있어요. 카드 앱에서 이 시간대 결제를 찾아보세요.</p>' +
    '<div class="infobox"><div><span>카드</span><span style="font-weight:700">' + esc(g.name) + '</span></div>' +
    '<div><span>' + md(g.from.date) + ' ' + g.from.time + ' ' + esc(g.from.name) + '</span><span>누적 ' + won(g.from.cum) + '</span></div>' +
    '<div><span>' + md(g.to.date) + ' ' + g.to.time + ' ' + esc(g.to.name) + '</span><span>누적 ' + won(g.to.cum) + '</span></div>' +
    '<div><span>그 사이 기록한 결제</span><span>' + won(g.rec) + '</span></div>' +
    (g.back ? '<div><span>그 사이 취소</span><span>' + won(g.back) + ' (카드에 반영된 때를 몰라 빼지 않았어요)</span></div>' : '') +
    '<div style="padding-top:8px;border-top:1px solid var(--line)"><span style="font-weight:700;color:var(--ink)">빠진 금액</span><span style="font-weight:800;color:var(--red)">' + won(g.gap) + '</span></div></div>' +
    '<button class="primary" data-a="addMissing" data-v="' + esc(g.key) + '">빠진 결제 추가</button>' +
    '<button class="secondary" data-a="dismissMissing" data-v="' + esc(g.key) + '">확인했어요, 다시 안 띄우기</button>';
}
/** 수신기가 받았지만 가계부에 적지 못한 알림 중 아직 확인하지 않은 것 */
function openAlerts() { return S.alerts.filter(function (a) { return S.dismissed.indexOf('raw|' + a.id) < 0; }); }
/** 왜 못 적었는지 쉬운 말로, 그리고 무엇을 하면 되는지. act: add 직접 입력 · go 내역 보기 (수신기가 아직 다시 해 보는 중이면 두 번 적힐 수 있어서 직접 입력을 권하지 않아요) */
function alertWhy(a) {
  var w = String(a.why || '');
  if (/거래는 적었는데/.test(w)) return { text: '내역에는 적었는데 자산 잔액을 맞추다 멈췄어요. 자산 탭에서 잔액이 맞는지 봐 주세요.' };
  if (/^대기/.test(w) && dayGap(a.at.slice(0, 10), TODAY) <= 3) return { text: '받아 두고 아직 정리하지 못했어요. 앱을 열 때마다 다시 해 봐요.' };
  if (/^못 읽음/.test(w)) {
    w = w.replace(/^못 읽음:? */, '');
    if (/취소/.test(w)) return { text: w + '예요. 취소된 결제가 내역에 있으면 그 결제를 눌러 지워 주세요.', act: 'go' };
    if (/자동납부/.test(w)) return { text: w + '예요. 나간 돈은 없으니 카드나 통장을 확인해 주세요.' };
    return { text: w, act: 'add' };
  }
  return { text: '여러 번 해 봤지만 적지 못했어요. 쓴 돈이면 직접 넣어 주세요.', act: 'add' };
}
function alertBox(a) { return '<div style="font-size:13px;color:var(--ink2);white-space:pre-wrap;word-break:break-word;background:var(--bg);border-radius:10px;padding:10px 12px;line-height:1.5">' + esc(a.text || '(내용 없음)') + '</div>'; }
function alertsSheet() {
  var list = openAlerts();
  if (!list.length) return '<h2 style="margin:0;font-size:19px;font-weight:800">못 읽은 알림이 없어요</h2>';
  return '<h2 style="margin:0;font-size:19px;font-weight:800">못 읽은 알림 ' + list.length + '건</h2>' +
    '<p style="margin:0;font-size:14px;color:var(--sub);line-height:1.55">받기는 했지만 내역에 적지 못한 알림이에요. 기록할 돈이면 직접 입력하고, 아니면 확인했어요를 눌러 주세요.</p>' +
    list.slice(0, 20).map(function (a) {
      var w = alertWhy(a);
      return '<div style="border:1px solid var(--line2);border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:10px">' +
        '<div class="row" style="justify-content:space-between;gap:8px"><b style="font-size:14px">' + esc(a.app || '알림') + '</b><span style="font-size:12px;color:var(--mute);white-space:nowrap">' + md(a.at) + ' ' + esc(a.at.slice(11, 16)) + '</span></div>' + alertBox(a) +
        '<span style="font-size:12px;color:var(--warn);line-height:1.5">' + esc(w.text) + '</span>' +
        '<div style="display:grid;grid-template-columns:' + (w.act ? '1fr 1fr' : '1fr') + ';gap:8px">' + (w.act ? '<button class="primary" style="height:44px;font-size:14px" data-a="' + (w.act === 'go' ? 'alertGo' : 'alertAdd') + '" data-v="' + esc(a.id) + '">' + (w.act === 'go' ? '내역 보기' : '직접 입력') + '</button>' : '') +
        '<button class="secondary" style="height:44px;font-size:14px" data-a="alertOk" data-v="' + esc(a.id) + '">확인했어요</button></div></div>';
    }).join('') + (list.length > 20 ? '<p class="empty">' + (list.length - 20) + '건 더 있어요. 위에서부터 확인하면 이어서 보여요</p>' : '');
}
function addSheet(sh) {
  var d = sh.draft, from = S.alerts.filter(function (a) { return a.id === sh.alertId; })[0];
  var accts = table('계좌카드').filter(function (a) { return a.id; });
  var cats = categories(d.type === '수입' ? '수입' : '지출');
  return '<h2 style="margin:0;font-size:19px;font-weight:800">직접 입력</h2>' + (from ? alertBox(from) : '') +
    '<div class="kinds" role="radiogroup" aria-label="종류" style="grid-template-columns:1fr 1fr">' +
    [['지출', '지출'], ['수입', '수입']].map(function (k) { return '<button role="radio" class="' + (d.type === k[0] ? 'on' : '') + '" aria-checked="' + (d.type === k[0]) + '" data-a="aType" data-v="' + k[0] + '">' + k[1] + '</button>'; }).join('') + '</div>' +
    '<label class="field"><span class="lbl">금액</span><input id="aAmt" inputmode="numeric" placeholder="0원" value="' + esc(d.amt ? fmt(d.amt) : '') + '"></label>' +
    '<label class="field"><span class="lbl">' + (d.type === '수입' ? '어디서 받았나요' : '어디에 썼나요') + '</span><input id="aName" placeholder="' + (d.type === '수입' ? '예: 용돈' : '예: 붕어빵') + '" value="' + esc(d.name) + '"></label>' +
    catSelect('aCatSel', 'aCat', catList(d.type === '수입' ? '수입' : '지출'), d.cat) +
    '<div class="two"><label class="field"><span class="lbl">날짜</span><input id="aDate" type="date" value="' + esc(d.date) + '"></label><label class="field"><span class="lbl">시각</span><input id="aTime" type="time" value="' + esc(d.time) + '"></label></div>' +
    '<label class="field"><span class="lbl">결제 수단</span><select id="aPay"><option value="">현금·기타</option>' + accts.map(function (a) { return '<option value="' + esc(a.id) + '"' + (d.payId === a.id ? ' selected' : '') + '>' + esc(a['이름']) + '</option>'; }).join('') + '</select></label>' +
    '<button class="primary" data-a="saveAdd" ' + (sh.busy ? 'disabled' : '') + '>' + (sh.busy ? '저장하는 중' : '저장') + '</button>';
}
function connectSheet() {
  var c = S.conf || {};
  return '<h2 style="margin:0;font-size:19px;font-weight:800">연결 정보</h2>' +
    '<label class="field"><span class="lbl">수신기 주소</span><input id="cfUrl" type="url" autocomplete="off" value="' + esc(c.url || '') + '"></label>' +
    '<label class="field"><span class="lbl">비밀키</span><input id="cfKey" type="password" autocomplete="off" value="' + esc(c.key || '') + '"></label>' +
    '<span id="cfMsg" style="font-size:13px;color:var(--red);min-height:18px"></span>' +
    '<button class="primary" data-a="saveConnect">저장하고 연결</button>';
}

/* =========================== 동작 =========================== */
var toastTimer;
function toast(msg) {
  var old = document.querySelector('.toast'); if (old) old.remove();
  var el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); el.textContent = msg;
  document.body.appendChild(el);
  clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.remove(); }, 2600);
}
function readAddInputs() {
  var d = S.sheet && S.sheet.draft; if (!d) return;
  var g = function (id) { var el = document.getElementById(id); return el ? el.value : null; };
  if (g('aAmt') != null) d.amt = num(g('aAmt'));
  if (g('aName') != null) d.name = g('aName');
  if (g('aDate') != null) d.date = g('aDate');
  if (g('aTime') != null) d.time = g('aTime');
  if (g('aPay') != null) d.payId = g('aPay');
}
function connect() {
  var url = (document.getElementById('cfUrl').value || '').trim();
  var key = (document.getElementById('cfKey').value || '').trim();
  var msg = document.getElementById('cfMsg');
  if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) { msg.textContent = '주소는 https://script.google.com/ 으로 시작해야 해요'; return; }
  if (!key) { msg.textContent = '비밀키를 넣어 주세요'; return; }
  msg.style.color = 'var(--sub)'; msg.textContent = '연결 확인 중…';
  var prev = { conf: S.conf, demo: S.demo };
  S.conf = { url: url, key: key }; S.demo = false;
  api('ping').then(function (r) {
    LS.set('gb.conf', S.conf); S.data = null; S.sheet = null; S.error = ''; S.stuck = '';
    var left = OUT.filter(function (j) { return j.to !== url; });   // 예전 주소로 못 보낸 저장
    if (left.length) {
      if (confirm('예전 연결에서 못 보낸 변경이 ' + left.length + '건 있어요. 지금 연결한 시트로 보낼까요? 취소를 누르면 버려요.')) left.forEach(function (j) { j.to = url; });
      else OUT = OUT.filter(function (j) { return j.to === url; });
    }
    OUT.forEach(function (j) { j.again = 1; }); saveOut();
    toast(r && r.ownerNames === 0 ? '연결됐어요. 수신기에 내 이름(OWNER_NAMES)이 비어 있어요' : '연결됐어요'); load();
  }).catch(function (e) {
    S.conf = prev.conf; S.demo = prev.demo;
    msg.style.color = 'var(--red)'; msg.textContent = '연결하지 못했어요: ' + (e.message || e) + (e.kind === 'net' ? ' · 수신기 주소와 인터넷을 확인해 주세요' : '');
  });
}
/** 확인한 안내는 다시 띄우지 않아요 (이 휴대폰에만 기억) */
function dismiss(key) { S.dismissed = S.dismissed.filter(function (k) { return k !== key; }).concat([key]).slice(-500); LS.set('gb.dismissed', S.dismissed); }
var ACT = {
  tab: function (v) { S.tab = v; S.sheet = null; S.page = null; S.setPage = null; S.pickerOpen = false; window.scrollTo(0, 0); render(); },
  reload: function () { NOW = new Date(); TODAY = ymd(NOW); load(); },
  demo: function () { S.demo = true; S.data = demoData(); S.alerts = []; render(); },
  exitDemo: function () { S.demo = false; S.data = null; if (S.conf) { readCache(); load(); } else render(); },
  saveConnect: connect,
  openConnect: function () { S.sheet = { kind: 'connect' }; renderSheet(); },
  disconnect: function () {
    var n = waiting().length;
    if (!confirm((n ? '아직 시트에 못 보낸 변경 ' + n + '건이 사라져요. ' : '') + '이 휴대폰에서 연결 정보를 지울까요? 시트의 데이터는 그대로예요.')) return;
    LS.del('gb.conf'); LS.del('gb.cache'); LS.del('gb.failed'); OUT = []; saveOut(); S.conf = null; S.data = null; S.stuck = ''; S.failed = []; render();
  },
  sendNow: function () { retryN = 0; toast('시트에 보내는 중이에요'); if (waiting().length && !waiting()[0].again) pump(); else load(true); },
  failedOk: function () { S.failed = []; LS.del('gb.failed'); render(); },
  goAlert: function () { S.tab = 'ledger'; S.filter = 'alert'; S.sel = 0; window.scrollTo(0, 0); render(); },
  openMissing: function (v) { S.sheet = { kind: 'missing', id: v }; renderSheet(); },
  openFixedMonth: function () { S.sheet = { kind: 'fixedMonth' }; renderSheet(); },
  openFixedGap: function (v) { S.sheet = { kind: 'fixedGap', id: v }; renderSheet(); },
  fixedPick: function (v) {   // v: 항목id 또는 항목id|2026-12
    var id = v.split('|')[0], ym = v.split('|')[1] || TODAY.slice(0, 7), sel = {};
    allTx().forEach(function (t) { if (t.fixedOf === id && (t.fixedYm || t.ym) === ym && spendOf(t) > 0 && t.date <= TODAY) sel[t.origId || t.id] = true; });
    S.sheet = { kind: 'fixedPick', id: id, ym: ym, sel: sel, prev: Object.assign({}, sel), all: false, learn: false }; renderSheet();
  },
  fxPickTog: function (v) { var s = S.sheet.sel; if (s[v]) delete s[v]; else s[v] = true; renderSheet(); },
  fxPickMore: function () { S.sheet.all = true; renderSheet(); },
  fxPickLearn: function (v, el) { S.sheet.learn = el.checked; },
  fxPickSave: function () {
    var sh = S.sheet, f = table('고정항목').filter(function (x) { return x.id === sh.id; })[0];
    if (!f) return;
    var ids = Object.keys(Object.assign({}, sh.prev, sh.sel)), n = 0, names = [];
    ids.forEach(function (id) {
      var t = txById(id); if (!t) return;
      if (!!sh.sel[id] === !!sh.prev[id] && (!sh.sel[id] || t.fixedOf === f.id)) return;
      var mp = memoParts(t.memo), sys = mp.sys.filter(function (p) { return !/^고정:/.test(p); });
      if (sh.sel[id]) { sys.push('고정:' + f.id + (t.ym === sh.ym || t.inst > 1 ? '' : '@' + sh.ym)); if (t.name && names.indexOf(t.name) < 0) names.push(t.name); }
      var memo = sys.concat(mp.user ? [mp.user] : []).join(' / ');
      if (memo !== String(t.memo || '')) { commit('updateTx', { id: id, set: { '메모': memo } }, ''); n++; }
    });
    if (sh.learn) {
      var norm = function (v) { return String(v || '').replace(/\s/g, '').toLowerCase(); };
      var kw = String(f['가맹점키워드'] || '').split(',').map(function (k) { return k.trim(); }).filter(Boolean);
      Object.keys(sh.sel).forEach(function (id) { var t = txById(id); if (t && t.name && !kw.some(function (k) { return norm(t.name).indexOf(norm(k)) >= 0; })) kw.push(t.name); });
      commit('saveRow', { table: '고정항목', row: { id: f.id, '가맹점키워드': kw.join(',') } }, '');
    }
    S.sheet = null; render();
    toast(n || sh.learn ? '저장했어요' + (sh.learn ? ' · 다음 달부터 이 이름으로 찾아요' : '') : '바뀐 게 없어요');
  },
  dismissMissing: function (v) { dismiss(v); S.sheet = null; render(); },
  openAlerts: function () { S.sheet = { kind: 'alerts' }; renderSheet(); },
  alertOk: function (v) { dismiss('raw|' + v); if (!openAlerts().length) S.sheet = null; render(); },
  alertGo: function (v) { var a = S.alerts.filter(function (x) { return x.id === v; })[0]; S.sheet = null; ACT.goLedger('spend'); if (a) { S.ym = a.at.slice(0, 7); render(); } },
  alertAdd: function (v) {
    var a = S.alerts.filter(function (x) { return x.id === v; })[0]; if (!a) return;
    var won1 = /(\d[\d,]*)\s*원/.exec(a.text.replace(/(잔액|누적|한도|가능)[^\d\n]{0,8}[\d,]+\s*원/g, '')), pays = table('계좌카드').filter(function (c) { return c.id && c['알림앱'] === a.app; });
    S.sheet = { kind: 'add', alertId: v, draft: { type: '지출', amt: won1 ? num(won1[1]) : 0, name: '', cat: '', date: a.at.slice(0, 10), time: a.at.slice(11, 16), payId: pays.length === 1 ? pays[0].id : '' } }; renderSheet();
  },
  addMissing: function (v) {
    var g = cardGaps().filter(function (x) { return x.key === v; })[0];
    S.sheet = { kind: 'add', draft: { type: '지출', amt: g ? g.gap : 0, name: '', cat: '', date: g ? g.to.date : TODAY, time: g ? g.to.time : '12:00', payId: g ? g.id : '' } }; renderSheet();
  },
  openAdd: function () { var n = new Date(); S.sheet = { kind: 'add', draft: { type: '지출', amt: 0, name: '', cat: '', date: TODAY, time: p2(n.getHours()) + ':' + p2(n.getMinutes()), payId: '' } }; renderSheet(); },
  closeSheet: function () { S.sheet = null; renderSheet(); },
  openTx: function (v) {
    v = String(v).split('#')[0];
    var t = txById(v); if (!t) return;
    var kind = kindOf(t);
    S.sheet = { kind: 'tx', id: v, draft: { kind: kind, cat: kind === 'spend' || kind === 'income' ? t.cat : '', assetId: t.assetId, settleId: t.settleOf || '', learn: false }, edit: t.type === '확인 필요' && !t.amt };   // 금액을 모르는 해외 결제는 금액 칸부터
    renderSheet();
  },
  dKind: function (v) { keepMemo(); var d = S.sheet.draft; if (d.kind !== v) { d.kind = v; d.cat = ''; } renderSheet(); },
  dCat: function (v) { keepMemo(); S.sheet.draft.cat = v; renderSheet(); },
  dAsset: function (v) { keepMemo(); S.sheet.draft.assetId = v; renderSheet(); },
  dSettle: function (v) { keepMemo(); S.sheet.draft.settleId = v; renderSheet(); },
  dSettleMore: function () { keepMemo(); S.sheet.settleAll = true; renderSheet(); },
  dLearn: function (v, el) { S.sheet.draft.learn = el.checked; },
  txEdit: function () { keepMemo(); S.sheet.edit = !S.sheet.edit; renderSheet(); },
  saveTx: function () {
    var sh = S.sheet, d = sh.draft, t = txById(sh.id);
    var type = { spend: '지출', income: '수입', asset: '저축', transfer: '이체', settle: '정산' }[d.kind];
    var set = { '유형': type };
    if (d.kind === 'spend' || d.kind === 'income') set['카테고리'] = d.cat;
    if (d.kind === 'settle') set['카테고리'] = '정산';
    if (d.kind === 'asset') set['자산ID'] = d.assetId;
    if (d.kind === 'asset' && !(t.type === '저축' && t.assetId === d.assetId)) {
      var twin = realTx().filter(function (x) { return x.id !== t.id && x.type === '저축' && x.assetId === d.assetId && x.amt === t.amt && Math.abs(new Date(x.when.replace(' ', 'T')) - new Date(t.when.replace(' ', 'T'))) <= 36e5; })[0];
      if (twin && !confirm(md(twin.date) + ' ' + twin.time + '에 같은 금액 ' + won(t.amt) + '이 이미 이 자산에 더해져 있어요. 한 번 더 더할까요?')) return;
    }
    var learn = d.learn && d.kind !== 'transfer' && d.kind !== 'settle' && !!t.name;
    var memoEl = document.getElementById('txMemo');
    var mp = memoParts(t.memo), um = memoEl ? memoEl.value.trim() : mp.user;
    var sys = mp.sys.filter(function (x) { return !/^정산:/.test(x); });
    if (d.kind === 'settle' && d.settleId) sys.push('정산:' + d.settleId);
    var newMemo = sys.concat(um ? [um] : []).join(' / ');
    if (newMemo !== String(t.memo || '')) set['메모'] = newMemo;
    if (!d.kind) { delete set['유형']; learn = false; }
    if (sh.edit) {
      keepMemo();
      var e = sh.editDraft || {}, nm = (e.txName != null ? e.txName : t.name).trim(), am = num(e.txAmt != null ? e.txAmt : t.amt);
      var wh = (e.txDate || t.date) + ' ' + (e.txTime || t.time), py = e.txPay != null ? e.txPay : t.payId;
      if (!am) return toast('금액을 넣어 주세요');
      if (nm !== t.name) set['가맹점'] = nm;
      if (am !== t.amt) set['금액'] = am;
      if (wh !== t.when) set['거래일시'] = wh;
      var ni = num(e.txInst != null ? e.txInst : t.inst); ni = ni > 1 ? ni : 0;
      if (ni !== (t.inst > 1 ? t.inst : 0)) set['할부개월'] = ni || '';
      if (py !== t.payId) { set['결제수단ID'] = py; var pa = table('계좌카드').filter(function (c) { return c.id === py; })[0]; set['결제수단명'] = pa ? pa['이름'] : ''; }
    }
    if (!d.kind && Object.keys(set).length === 0) { S.sheet = null; return render(); }
    finish('updateTx', { id: sh.id, set: set, learn: learn }, '저장했어요');
  },
  delTx: function () {
    var id = S.sheet.id;
    if (!confirm('이 내역을 지울까요? 시트에는 \'삭제됨\'으로 남아서 나중에 되돌릴 수 있어요.')) return;
    finish('deleteTx', { id: id }, '삭제했어요');
  },
  aType: function (v) { readAddInputs(); var d = S.sheet.draft; if (d.type !== v) { d.type = v; d.cat = ''; } renderSheet(); },
  aCat: function (v) { readAddInputs(); S.sheet.draft.cat = v; renderSheet(); },
  saveAdd: function () {
    readAddInputs();
    var sh = S.sheet, d = sh.draft;
    if (!d.amt) return toast('금액을 넣어 주세요');
    if (!d.cat) return toast('카테고리를 골라 주세요');
    if (sh.alertId) dismiss('raw|' + sh.alertId);
    finish('addTx', { tx: { '거래일시': d.date + ' ' + (d.time || '00:00'), '유형': d.type, '금액': d.amt, '가맹점': d.name || d.cat, '카테고리': d.cat, '결제수단ID': d.payId } }, '추가했어요');
  },
  month: function (v) { S.ym = shiftYM(S.ym, +v); S.sel = 0; render(); },
  picker: function () { S.pickerOpen = !S.pickerOpen; S.pickYear = +S.ym.slice(0, 4); render(); },
  pickYear: function (v) { S.pickYear += +v; render(); },
  pickMonth: function (v) { S.ym = v; S.pickerOpen = false; S.sel = 0; render(); },
  search: function () { S.searchOpen = !S.searchOpen; S.q = ''; render(); if (S.searchOpen) { var i = document.getElementById('q'); if (i) i.focus(); } },
  filter: function (v) { S.filter = v; render(); },
  sort: function (v) { if (S.sortKey === v) S.sortDir = S.sortDir === 'desc' ? 'asc' : 'desc'; else { S.sortKey = v; S.sortDir = 'desc'; } render(); },
  day: function (v) { S.sel = S.sel === +v ? 0 : +v; render(); }
};
/* =========================== 자산·분석·설정 동작 =========================== */
function val(id) { var el = document.getElementById(id); return el ? el.value : null; }
function chk(id) { var el = document.getElementById(id); return el ? el.checked : false; }
function nextSort(name) { return table(name).reduce(function (m, r) { return Math.max(m, num(r['정렬'])); }, 0) + 1; }
function linkedAcct(assetId) { var c = table('계좌카드').filter(function (x) { return x['연결자산ID'] === assetId; })[0]; return c ? c.id : ''; }
function busy(on) {
  if (!S.sheet) return;
  S.sheet.busy = on;
  var keep = {};   // 다시 그려도 입력하던 값은 그대로 두기
  Array.prototype.forEach.call(layer.querySelectorAll('.sheet input[id], .sheet select[id], .sheet textarea[id]'), function (el) { keep[el.id] = el.type === 'checkbox' ? el.checked : el.value; });
  renderSheet();
  Object.keys(keep).forEach(function (id) { var el = document.getElementById(id); if (!el) return; if (el.type === 'checkbox') el.checked = keep[id]; else el.value = keep[id]; });
}
function done(msg) { toast(msg); S.sheet = null; return load(true); }
function fail(e) { busy(false); toast('저장하지 못했어요: ' + (e && e.message ? e.message : e)); }
function readAssetInputs() {
  var d = S.sheet && S.sheet.draft; if (!d) return;
  if (val('fName') != null) d['이름'] = val('fName');
  if (val('fMemo') != null) d['메모'] = val('fMemo');
  if (val('fBal') != null) d['현재잔액'] = num(val('fBal'));
  if (val('fLink') != null) d.link = val('fLink');
  if (val('fGroup') != null) d['그룹'] = val('fGroup').trim();
  if (document.getElementById('fHide')) d['숨김'] = chk('fHide');
}
function readInst() {
  var d = S.sheet && S.sheet.draft; if (!d) return;
  if (val('iName') != null) d.name = val('iName');
  if (val('iTotal') != null) d.total = num(val('iTotal'));
  if (val('iN') != null) d.n = val('iN');
  if (val('iDate') != null) d.date = val('iDate');
  if (val('iCard') != null) d.card = val('iCard');
  if (val('iMonthly') != null) d.monthly = num(val('iMonthly'));
}
function readGoalInputs() {
  var d = S.sheet && S.sheet.draft; if (!d) return;
  if (val('gName') != null) d['이름'] = val('gName');
  if (val('gAmt') != null) d['목표금액'] = num(val('gAmt'));
  if (val('gMonth') != null) d['목표월'] = val('gMonth');
  if (val('gMemo') != null) d['메모'] = val('gMemo');
}
function readDebtInputs() {
  var d = S.sheet && S.sheet.draft; if (!d) return;
  var map = { dName: '이름', dStart: '시작일', dEnd: '종료일', dRate: '금리', dGrace: '거치개월', dDay: '상환일' };
  Object.keys(map).forEach(function (k) { if (val(k) != null) d[map[k]] = val(k).trim(); });
  if (val('dAmt') != null) d['원금'] = num(val('dAmt'));
  if (val('dBal') != null) d['현재잔액'] = val('dBal') === '' ? '' : num(val('dBal'));
  d['지출자동반영'] = false;
}
function readFixedInputs() {
  var d = S.sheet && S.sheet.draft; if (!d) return;
  var map = { xName: '이름', xCycle: '주기', xDay: '결제일', xStart: '시작월', xEnd: '종료월', xPay: '결제수단ID', xMemo: '메모', xKw: '가맹점키워드' };
  Object.keys(map).forEach(function (k) { if (val(k) != null) d[map[k]] = val(k).trim(); });
  if (val('xAmt') != null) d['금액'] = val('xAmt') === '' ? '' : num(val('xAmt'));
  var vx = document.getElementById('xVary'); if (vx) d['금액변동'] = vx.checked;
}
Object.assign(ACT, {
  goLedger: function (v) {
    S.tab = 'ledger'; S.ym = TODAY.slice(0, 7); S.q = ''; S.searchOpen = false; S.pickerOpen = false; S.page = null; S.setPage = null;
    S.filter = v === 'today' ? 'all' : v; S.sel = v === 'today' ? +TODAY.slice(8, 10) : 0;
    window.scrollTo(0, 0); render();
  },
  goFixed: function () { S.tab = 'settings'; S.setPage = 'exp'; S.page = null; window.scrollTo(0, 0); render(); },
  goSaving: function (v) { S.tab = 'ledger'; S.ym = v || TODAY.slice(0, 7); S.filter = 'saving'; S.sel = 0; S.q = ''; S.searchOpen = false; window.scrollTo(0, 0); render(); },
  goGoals: function () { S.tab = 'settings'; S.setPage = 'goal'; S.page = null; window.scrollTo(0, 0); render(); },
  grpToggle: function (v) { S.grpOpen = S.grpOpen || {}; S.grpOpen[v] = !S.grpOpen[v]; render(); },
  aMode: function (v) { readAssetInputs(); S.sheet.draft['갱신방식'] = v === '내역' ? '자동-내역' : '수기'; renderSheet(); },
  openGroups: function () { S.sheet = { kind: 'groups' }; renderSheet(); },
  editGroup: function (v) {
    S.sheet = { kind: 'groupForm', orig: v, draft: { name: v, ids: assets().filter(function (a) { return v && String(a['그룹'] || '').trim() === v; }).map(function (a) { return a.id; }) } };
    layer.innerHTML = ''; renderSheet();
  },
  grpPick: function (v) {
    var d = S.sheet.draft, el = document.getElementById('grpName'); if (el) d.name = el.value;
    var i = d.ids.indexOf(v); if (i >= 0) d.ids.splice(i, 1); else d.ids.push(v);
    renderSheet();
  },
  saveGroup: function () {
    var sh = S.sheet, d = sh.draft, name = (document.getElementById('grpName').value || '').trim();
    if (!name) return toast('그룹 이름을 넣어 주세요');
    if (!d.ids.length) return toast('묶을 자산을 하나 이상 골라 주세요');
    var n = 0;
    assets().forEach(function (a) {
      var cur = String(a['그룹'] || '').trim(), want = d.ids.indexOf(a.id) >= 0 ? name : (cur === sh.orig && sh.orig ? '' : cur);
      if (want !== cur) { commit('saveRow', { table: '자산', row: { id: a.id, '그룹': want } }); n++; }
    });
    S.grpOpen = S.grpOpen || {}; S.grpOpen[name] = true;
    toast(n ? '\'' + name + '\' 그룹을 저장했어요' : '바뀐 게 없어요');
    S.sheet = null; render();
  },
  delGroup: function () {
    var sh = S.sheet;
    if (!confirm('\'' + sh.orig + '\' 그룹을 풀까요? 자산은 그대로 남아요.')) return;
    assets().forEach(function (a) { if (String(a['그룹'] || '').trim() === sh.orig) commit('saveRow', { table: '자산', row: { id: a.id, '그룹': '' } }); });
    toast('그룹을 풀었어요'); S.sheet = null; render();
  },
  pickGroup: function (v) { readAssetInputs(); S.sheet.draft['그룹'] = v; renderSheet(); },
  goalEdit: function (v) { var g = table('목표').filter(function (x) { return x.id === v; })[0]; S.sheet = { kind: 'goal', draft: Object.assign({}, g) }; renderSheet(); },
  goalNew: function () { S.sheet = { kind: 'goal', draft: { '기준': '순자산' } }; renderSheet(); },
  gAdd: function (v) { readGoalInputs(); var d = S.sheet.draft; d['목표금액'] = +v ? num(d['목표금액']) + +v : 0; renderSheet(); },
  gBase: function (v) { readGoalInputs(); S.sheet.draft['기준'] = v; renderSheet(); },
  saveGoal: function () {
    readGoalInputs();
    var d = S.sheet.draft;
    if (!String(d['이름'] || '').trim()) return toast('이름을 넣어 주세요');
    if (!num(d['목표금액'])) return toast('목표 금액을 넣어 주세요');
    var row = { '이름': d['이름'].trim(), '목표금액': num(d['목표금액']), '목표월': d['목표월'] || '', '기준': d['기준'] || '순자산', '메모': d['메모'] || '' };
    if (d.id) row.id = d.id;
    finish('saveRow', { table: '목표', row: row }, '저장했어요');
  },
  seg: function (v, el) { S[el.getAttribute('data-k')] = v; render(); },
  back: function () { if (S.page) S.page = null; else S.setPage = null; window.scrollTo(0, 0); render(); },
  openBulk: function () { S.page = { kind: 'bulk', vals: {} }; window.scrollTo(0, 0); render(); },
  openAsset: function (v) { S.page = { kind: 'asset', id: v }; window.scrollTo(0, 0); render(); },
  openDebt: function (v) { S.page = { kind: 'debt', id: v }; window.scrollTo(0, 0); render(); },
  addPick: function () { S.sheet = { kind: 'addPick' }; renderSheet(); },
  newAsset: function () { S.sheet = { kind: 'assetForm', draft: {} }; layer.innerHTML = ''; renderSheet(); },
  newDebt: function () { S.sheet = { kind: 'debtForm', draft: { '상환방식': '원리금균등' } }; layer.innerHTML = ''; renderSheet(); },
  giftNew: function () { S.sheet = { kind: 'gift', draft: { dir: 'give', name: '', event: '결혼', amt: 0, date: TODAY, payId: '', memo: '' } }; renderSheet(); },
  giftDir: function (v) { readGiftInputs(); S.sheet.draft.dir = v; renderSheet(); },
  giftFold: function (v) { S.giftOpen = S.giftOpen || {}; S.giftOpen[v] = !S.giftOpen[v]; var el = document.getElementById('giftList'); if (el) el.innerHTML = giftList(); else render(); },
  giftSave: function () {
    readGiftInputs();
    var d = S.sheet.draft, name = String(d.name || '').trim();
    if (!name) return toast('누구인지 넣어 주세요');
    if (!d.amt) return toast('금액을 넣어 주세요');
    if (!d.date) return toast('날짜를 골라 주세요');
    var cat = GIFT_CAT[d.dir], kind = d.dir === 'take' ? '수입' : '지출';
    if (!categories().some(function (c) { return c['이름'] === cat; }))   // 처음 쓸 때 카테고리를 만들어 둬요
      commit('saveRow', { table: '카테고리', row: { '이름': cat, '구분': kind, '이모지': d.dir === 'take' ? '💐' : '💌', '정렬': nextSort('카테고리') } });
    var memo = '경조사:' + d.event + (String(d.memo || '').trim() ? ' / ' + d.memo.trim() : '');
    S.giftOpen = S.giftOpen || {}; S.giftOpen[name] = true;
    finish('addTx', { tx: { '거래일시': d.date + ' 12:00', '유형': kind, '금액': d.amt, '가맹점': name, '카테고리': cat, '결제수단ID': d.payId, '메모': memo } }, '기록했어요');
  },
  aKind: function (v) { readAssetInputs(); var d = S.sheet.draft; d['종류'] = v; if (!d.id) d['갱신방식'] = MANUAL_KINDS.indexOf(v) >= 0 || v === '기타' ? '수기' : '자동-내역'; renderSheet(); },
  addBal: function (v) {
    var d = S.sheet.draft; if (S.sheet.kind === 'assetForm') readAssetInputs(); else d['현재잔액'] = num(val('fBal'));
    d['현재잔액'] = +v ? num(d['현재잔액']) + +v : 0; renderSheet();
  },
  editAsset: function (v) { var a = assetById(v); S.sheet = { kind: 'assetForm', draft: Object.assign({}, a, { link: linkedAcct(v) }), prevLink: linkedAcct(v) }; renderSheet(); },
  saveAsset: function () {
    readAssetInputs();
    var sh = S.sheet, d = sh.draft;
    if (!String(d['이름'] || '').trim()) return toast('이름을 넣어 주세요');
    var row = { '이름': d['이름'].trim(), '종류': d['종류'], '메모': d['메모'] || '', '숨김': !!d['숨김'], '그룹': d['그룹'] || '' };
    if (d.id) row.id = d.id;
    else { row['현재잔액'] = num(d['현재잔액']); row['갱신방식'] = '수기'; row['유동성'] = d['종류'] === '연금' ? '비유동' : '유동'; row['정렬'] = nextSort('자산'); }
    row['갱신방식'] = d.link ? (d['갱신방식'] === '자동-계산' ? '자동-계산' : '자동-알림') : (/내역/.test(String(d['갱신방식'] || '')) ? '자동-내역' : '수기');
    commit('saveRow', { table: '자산', row: row }, '저장했어요');
    if (sh.prevLink && sh.prevLink !== d.link) commit('saveRow', { table: '계좌카드', row: { id: sh.prevLink, '연결자산ID': '' } });
    if (d.link && d.link !== sh.prevLink) commit('saveRow', { table: '계좌카드', row: { id: d.link, '연결자산ID': row.id } });
    S.sheet = null; render();
  },
  editBal: function (v) { var a = assetById(v); S.sheet = { kind: 'bal', id: v, draft: { '현재잔액': a ? num(a['현재잔액']) : 0 } }; renderSheet(); },
  saveBal: function () {
    var sh = S.sheet; var b = val('fBal');
    if (b === '') return toast('잔액을 넣어 주세요');
    finish('saveRow', { table: '자산', row: { id: sh.id, '현재잔액': num(b) } }, '잔액을 바꿨어요');
  },
  saveBulk: function () {
    var items = [];
    Array.prototype.forEach.call(document.querySelectorAll('.bulkIn'), function (el) { if (el.value.trim() !== '') items.push({ id: el.getAttribute('data-id'), '현재잔액': num(el.value) }); });
    if (!items.length) return toast('바뀐 잔액을 하나 이상 넣어 주세요');
    commit('bulkAssets', { items: items }, items.length + '개 자산을 업데이트했어요');
    S.page = null; window.scrollTo(0, 0); render();
  },
  editDebt: function (v) { var d = table('부채').filter(function (x) { return x.id === v; })[0]; S.sheet = { kind: 'debtForm', draft: Object.assign({}, d) }; renderSheet(); },
  dWay: function (v) { readDebtInputs(); S.sheet.draft['상환방식'] = v; renderSheet(); },
  saveDebt: function () {
    readDebtInputs();
    var d = S.sheet.draft;
    if (!String(d['이름'] || '').trim()) return toast('이름을 넣어 주세요');
    if (!d['원금']) return toast('대출 금액을 넣어 주세요');
    var row = { '이름': d['이름'].trim(), '원금': d['원금'], '금리': d['금리'] === '' ? '' : Number(d['금리']), '시작일': d['시작일'] || '', '종료일': d['종료일'] || '', '거치개월': d['거치개월'] === '' ? '' : num(d['거치개월']), '상환방식': d['상환방식'] || '', '상환일': d['상환일'] === '' ? '' : num(d['상환일']), '지출자동반영': !!d['지출자동반영'] };
    if (d.id) { row.id = d.id; row['현재잔액'] = d['현재잔액'] === '' ? d['원금'] : d['현재잔액']; } else row['현재잔액'] = d['원금'];
    finish('saveRow', { table: '부채', row: row }, '저장했어요');
  },
  delRow: function (v, el) {
    var t = el.getAttribute('data-t');
    if (!confirm('정말 삭제할까요? 시트에서도 지워져요.')) return;
    var key = t === '카테고리' ? { '이름': v } : { id: v };
    if (t === '자산' || t === '부채') S.page = null;
    finish('deleteRow', { table: t, match: key }, '삭제했어요');
  },
  period: function (v) { S.periodOff = (S.periodOff || 0) + +v; render(); },
  periodKind: function (v) { S.period = v; S.periodOff = 0; render(); },
  setPage: function (v) { S.setPage = v; window.scrollTo(0, 0); render(); },
  catEdit: function (v) { var c = table('카테고리').filter(function (x) { return x['이름'] === v; })[0]; S.sheet = { kind: 'cat', orig: v, draft: Object.assign({}, c) }; renderSheet(); },
  catNew: function (v) { S.sheet = { kind: 'cat', orig: '', draft: { '구분': v, '이모지': '💬', '정렬': nextSort('카테고리') } }; renderSheet(); },
  cEmoji: function (v) { var d = S.sheet.draft; if (val('cName') != null) d['이름'] = val('cName'); d['이모지'] = v; renderSheet(); },
  saveCat: function () {
    var sh = S.sheet, d = sh.draft; d['이름'] = (val('cName') || '').trim();
    if (!d['이름']) return toast('이름을 넣어 주세요');
    if (['이체', '저축', '취소', '확인 필요'].indexOf(d['이름']) >= 0) return toast('\'' + d['이름'] + '\'은(는) 앱에서 따로 쓰는 이름이라 쓸 수 없어요');
    if (d['이름'] !== sh.orig && table('카테고리').some(function (c) { return c['이름'] === d['이름']; })) return toast('같은 이름의 카테고리가 이미 있어요');
    var p = { table: '카테고리', row: { '이름': d['이름'], '구분': d['구분'], '이모지': d['이모지'], '정렬': num(d['정렬']) || nextSort('카테고리') } };
    if (sh.orig) p.match = { '이름': sh.orig };
    finish('saveRow', p, '저장했어요');
  },
  delRule: function (v, el) {
    var k = el.getAttribute('data-k');
    if (!confirm('\'' + v + '\' 규칙을 지울까요?')) return;
    commit('deleteRow', { table: '분류규칙', match: { '종류': k, '패턴': v } }, '지웠어요'); render();
  },
  instNew: function () { S.sheet = { kind: 'inst', draft: {} }; renderSheet(); },
  iCatPick: function (v) { readInst(); S.sheet.draft.cat = v; },
  saveInst: function () {
    readInst();
    var d = S.sheet.draft, n = num(d.n), total = d.monthly ? num(d.monthly) * n : num(d.total);
    if (!String(d.name || '').trim()) return toast('어디서 샀는지 넣어 주세요');
    if (n < 2) return toast('할부 개월은 2개월 이상이어야 해요');
    if (!total) return toast('총 금액을 넣어 주세요');
    if (!d.date) return toast('산 날짜를 넣어 주세요');
    if (!d.cat) return toast('카테고리를 골라 주세요');
    finish('addTx', { tx: { '거래일시': d.date + ' 12:00', '유형': '지출', '금액': total, '가맹점': d.name.trim(), '카테고리': d.cat, '결제수단ID': d.card || '', '할부개월': n, '메모': '이전 할부 직접 입력' } }, '할부를 추가했어요');
  },
  catFold: function (v) { S.catOpen = S.catOpen || {}; S.catOpen[v] = !S.catOpen[v]; render(); },
  kwMore: function (v) { S.kwOpen = S.kwOpen || {}; S.kwOpen[v] = !S.kwOpen[v]; render(); },
  kwNew: function (v) { S.sheet = { kind: 'kw', cat: v }; renderSheet(); var i = document.getElementById('kwIn'); if (i) i.focus(); },
  saveKw: function () {
    var sh = S.sheet;
    var words = (val('kwIn') || '').split(',').map(function (w) { return w.trim(); }).filter(Boolean);
    if (!words.length) return toast('키워드를 넣어 주세요');
    words.forEach(function (w, i) { commit('saveRow', { table: '분류규칙', row: { '종류': '키워드', '패턴': w, '카테고리': sh.cat, '메모': '앱에서 추가' } }, i === words.length - 1 ? words.length + '개 추가했어요 · 다음 알림부터 적용돼요' : ''); });
    S.sheet = null; render();
  },
  fixedEdit: function (v) { var f = table('고정항목').filter(function (x) { return x.id === v; })[0]; S.sheet = { kind: 'fixed', draft: Object.assign({}, f) }; renderSheet(); },
  fixedNew: function (v) { S.sheet = { kind: 'fixed', draft: { '구분': v, '주기': '매월', '금액': '' } }; renderSheet(); },
  xCat: function (v) { readFixedInputs(); S.sheet.draft['카테고리'] = v; renderSheet(); },
  saveFixed: function () {
    readFixedInputs();
    var d = S.sheet.draft;
    if (!String(d['이름'] || '').trim()) return toast('이름을 넣어 주세요');
    var row = { '구분': d['구분'], '이름': d['이름'].trim(), '카테고리': d['카테고리'] || '', '금액': d['금액'], '주기': d['주기'] || '매월', '결제일': d['결제일'] === '' ? '' : num(d['결제일']), '시작월': d['시작월'] || '', '종료월': d['종료월'] || '', '결제수단ID': d['결제수단ID'] || '', '메모': d['메모'] || '' };
    if (d['구분'] === '지출') { row['가맹점키워드'] = d['가맹점키워드'] || ''; row['금액변동'] = isTrue(d['금액변동']) ? true : ''; }
    if (d.id) row.id = d.id;
    finish('saveRow', { table: '고정항목', row: row }, '저장했어요');
  },
  acctEdit: function (v) { var c = table('계좌카드').filter(function (x) { return x.id === v; })[0]; S.sheet = { kind: 'acct', draft: Object.assign({}, c) }; renderSheet(); },
  acctNew: function (v) { S.sheet = { kind: 'acct', draft: { '종류': v } }; renderSheet(); },
  saveAcct: function () {
    var d = S.sheet.draft;
    var row = { '종류': d['종류'], '이름': (val('yName') || '').trim(), '금융사': (val('yBank') || '').trim(), '끝4자리': (val('yLast4') || '').trim(), '알림앱': (val('yApp') || '').trim(), '메모': (val('yMemo') || '').trim() };
    if (!row['이름']) return toast('이름을 넣어 주세요');
    if (row['끝4자리'] && !/^\d{4}$/.test(row['끝4자리'])) return toast('끝 4자리는 숫자 4개로 넣어 주세요');
    if (d['종류'] === '카드') { row['결제일'] = val('yPayDay') === '' ? '' : num(val('yPayDay')); row['실적기준'] = val('yGoal') === '' ? '' : num(val('yGoal')); }
    else row['연결자산ID'] = val('yAsset') || '';
    if (d.id) row.id = d.id;
    finish('saveRow', { table: '계좌카드', row: row }, '저장했어요');
  }
});

document.addEventListener('click', function (e) {
  var el = e.target.closest('[data-a]');
  if (!el || el.tagName === 'INPUT' || el.tagName === 'SELECT') return;
  var fn = ACT[el.getAttribute('data-a')];
  if (fn) { e.preventDefault(); fn(el.getAttribute('data-v'), el); }
});
document.addEventListener('change', function (e) {
  var el = e.target;
  if (el.tagName === 'INPUT' && el.type === 'checkbox' && el.getAttribute('data-a')) ACT[el.getAttribute('data-a')](null, el);
  if (el.tagName === 'SELECT' && el.getAttribute('data-a') && ACT[el.getAttribute('data-a')]) ACT[el.getAttribute('data-a')](el.value, el);
  if (['iTotal', 'iN', 'iDate', 'iMonthly', 'iCard'].indexOf(el.id) >= 0 && S.sheet && S.sheet.kind === 'inst') { readInst(); var pv = document.getElementById('iPreview'); if (pv) pv.innerHTML = instPreview(S.sheet.draft); }
});
document.addEventListener('input', function (e) {
  if (e.target.id === 'giftQ') { S.giftQ = e.target.value; var gl = document.getElementById('giftList'); if (gl) gl.innerHTML = giftList(); }
  if (e.target.id === 'q') {
    S.q = e.target.value;
    var main = document.getElementById('ledgerMain');
    if (main) main.innerHTML = ledgerBody(ledgerData());
  }
  if (['aAmt', 'fBal', 'dAmt', 'dBal', 'xAmt', 'yGoal', 'gAmt', 'txAmt', 'iTotal', 'iMonthly', 'jkAmt'].indexOf(e.target.id) >= 0 || e.target.classList.contains('bulkIn')) {
    var n = num(e.target.value); e.target.value = e.target.value.trim() === '' ? '' : fmt(n);
    if (e.target.classList.contains('bulkIn') && S.page) S.page.vals[e.target.getAttribute('data-id')] = e.target.value === '' ? 0 : n;
  }
});
/* 시트를 아래로 끌어서 닫기 */
(function () {
  var st = null;
  layer.addEventListener('touchstart', function (e) {
    var sh = e.target.closest('.sheet');
    if (!sh || e.touches.length > 1) return;
    if (sh.scrollTop > 0 && !e.target.closest('.grab')) return;
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    st = { y: e.touches[0].clientY, t: Date.now(), sh: sh, dy: 0, scrim: layer.querySelector('.scrim') };
  }, { passive: true });
  layer.addEventListener('touchmove', function (e) {
    if (!st) return;
    var dy = e.touches[0].clientY - st.y;
    if (dy <= 0) { if (st.dy > 0) st.sh.style.transform = 'translate(-50%,0)'; st.dy = 0; return; }
    if (st.sh.scrollTop > 0 && st.dy === 0) { st = null; return; }
    e.preventDefault();
    st.dy = dy;
    st.sh.style.transition = 'none';
    st.sh.style.transform = 'translate(-50%,' + dy + 'px)';
    if (st.scrim) st.scrim.style.opacity = String(Math.max(0.15, 1 - dy / 500));
  }, { passive: false });
  function end() {
    if (!st) return;
    var s = st; st = null;
    var v = s.dy / Math.max(1, Date.now() - s.t);
    if (s.dy > 110 || (s.dy > 40 && v > 0.5)) {
      s.sh.style.transition = 'transform .18s ease-in';
      s.sh.style.transform = 'translate(-50%,100%)';
      setTimeout(function () { S.sheet = null; renderSheet(); }, 170);
    } else if (s.dy > 0) {
      s.sh.style.transition = 'transform .2s ease-out';
      s.sh.style.transform = 'translate(-50%,0)';
      if (s.scrim) s.scrim.style.opacity = '';
    }
  }
  layer.addEventListener('touchend', end);
  layer.addEventListener('touchcancel', end);
})();
/* 맨 위에서 화면을 아래로 당기면 새로고침 (입력창이 열려 있을 때는 동작 안 함) */
(function () {
  var ind = document.createElement('div'); ind.id = 'ptr'; ind.setAttribute('aria-hidden', 'true'); ind.innerHTML = ICON.refresh;
  document.body.appendChild(ind);
  var st = null, LIMIT = 70;
  function place(d, rot) { ind.style.transform = 'translate(-50%,' + (d - 70) + 'px) rotate(' + rot + 'deg)'; }
  function hide() { ind.classList.add('back'); place(0, 0); setTimeout(function () { ind.className = ''; ind.style.transform = ''; }, 220); }
  document.addEventListener('touchstart', function (e) {
    st = null;
    if (S.sheet || (!S.conf && !S.demo) || e.touches.length > 1 || window.scrollY > 0 || ind.classList.contains('busy')) return;
    if (e.target.closest('.sheet, .picker, input, select, textarea')) return;
    st = { y: e.touches[0].clientY, d: 0 };
  }, { passive: true });
  document.addEventListener('touchmove', function (e) {
    if (!st) return;
    var dy = e.touches[0].clientY - st.y;
    if (dy <= 0 || window.scrollY > 0) { if (st.d) hide(); st = null; return; }
    e.preventDefault();   // 사파리가 화면을 통째로 끌어내리지 않게
    st.d = Math.min(dy * 0.5, LIMIT + 30);
    ind.className = 'on' + (st.d >= LIMIT ? ' ready' : '');
    place(st.d, st.d * 4);
  }, { passive: false });
  function end() {
    if (!st) return;
    var go = st.d >= LIMIT; st = null;
    if (!go) return hide();
    ind.className = 'on ready busy back'; place(LIMIT, 0);
    NOW = new Date(); TODAY = ymd(NOW);
    var started = Date.now();
    Promise.resolve(load(true)).then(function () {
      setTimeout(hide, Math.max(0, 500 - (Date.now() - started)));   // 너무 빨리 사라지면 됐는지 모르니 최소 0.5초
    });
  }
  document.addEventListener('touchend', end);
  document.addEventListener('touchcancel', end);
})();
/* 두 손가락 확대 막기 */
['gesturestart', 'gesturechange'].forEach(function (n) { document.addEventListener(n, function (e) { e.preventDefault(); }, { passive: false }); });
document.addEventListener('touchmove', function (e) { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
/* 아이폰에서 키보드가 닫힌 뒤 화면과 터치 위치가 어긋나는 문제 보정 */
document.addEventListener('focusout', function (e) {
  if (!/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
  setTimeout(function () {
    var a = document.activeElement;
    if (a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) return;
    if (S.late) render(true);
    window.scrollTo(window.scrollX, window.scrollY);
    var sh = document.querySelector('.sheet'); if (sh) sh.scrollTop = sh.scrollTop;
  }, 80);
});
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && S.sheet) { S.sheet = null; renderSheet(); } });
document.addEventListener('visibilitychange', function () {
  if (document.visibilityState !== 'visible' || !S.conf || S.demo) return;
  retryN = 0;
  if (S.sheet) return pump();
  NOW = new Date(); TODAY = ymd(NOW); load(true);
});

/* =========================== 시작 =========================== */
(function start() {
  if (S.conf) {
    readCache(); render(); load(true);
  } else render();
})();
