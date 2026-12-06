// Shared logic for the design variants (v1/v2/v3): saju counting, data loading,
// element→industry mapping, picks, HTML helpers and the share card.
import { calculateSaju } from "../vendor/ssaju.mjs";

export const $ = id => document.getElementById(id);
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const EL = { 甲: "목", 乙: "목", 丙: "화", 丁: "화", 戊: "토", 己: "토", 庚: "금", 辛: "금", 壬: "수", 癸: "수", 子: "수", 丑: "토", 寅: "목", 卯: "목", 辰: "토", 巳: "화", 午: "화", 未: "토", 申: "금", 酉: "금", 戌: "토", 亥: "수" };
export const ELS = [
  { k: "목", h: "木", cls: "wood", en: "Wood", pl: "목성", why: "나무처럼 자라고 뻗는 기운. 생명을 살리고 키우고 가르치는 일.", words: "의약·바이오, 교육·출판, 종이·목재·가구, 섬유·의류" },
  { k: "화", h: "火", cls: "fire", en: "Fire", pl: "화성", why: "불처럼 밝히고 퍼지는 기운. 빛·열·전기와 알리는 일.", words: "반도체·전자, 전기·전지·케이블, IT·통신·방송, 화학·석유·가스, 광고·오락" },
  { k: "토", h: "土", cls: "earth", en: "Earth", pl: "토성", why: "땅처럼 받치고 지키는 기운. 터를 짓고 먹을 것을 내고 믿음을 맡는 일.", words: "건설·부동산, 시멘트·유리, 식품, 보험, 지주·컨설팅" },
  { k: "금", h: "金", cls: "metal", en: "Metal", pl: "금성", why: "쇠처럼 단단하고 가르는 기운. 금속·기계를 다루고 돈을 맺고 끊는 일.", words: "철강·금속, 기계·자동차·조선·항공기, 방산·정밀기기, 은행·증권·금융" },
  { k: "수", h: "水", cls: "water", en: "Water", pl: "수성", why: "물처럼 흐르고 옮기는 기운. 사람과 물건을 나르고 사고파는 일.", words: "해운·항공·운송·여행, 음료·주류·수산, 도소매·중개, 임대·서비스" }
];
export const E = Object.fromEntries(ELS.map(e => [e.k, e]));
// Order matters: the first rule that matches a KRX-DESC 업종 wins.
const RULES = [
  ["토", /비금속|시멘트|석회|요업|유리|건설|건물|토목|공사|기반조성|시설물|건축|부동산/],
  ["금", /금속|철강|비철|주조|기계|자동차|선박|항공기|우주선|운송장비|무기|총포|정밀기기|측정|의료용 기기|금융|은행|저축|증권|신탁|집합투자|경비|경호/],
  ["화", /반도체|전자|전기|절연선|케이블|전선|전동기|발전기|전지|조명|전구|통신|방송|영상|음향|오디오|영화|컴퓨터|소프트웨어|정보|인터넷|자료처리|호스팅|광고|화학|플라스틱|고무|석유|연료|가스|증기|냉·온수|가정용 기기|가전|오락|유원지|스포츠|연구개발/],
  ["목", /의약|의료용품|바이오|교육|출판|인쇄|서적|종이|펄프|판지|목재|나무|제재|가구|섬유|직물|방적|봉제|의복|신발|가죽|담배 제조|비료|농약|악기/],
  ["토", /식품|식료품|곡물|전분|빵|과자|떡|유지|낙농|도축|육류|사료|농·축산물|보험|연금|회사 본부|경영 컨설팅|엔지니어링/],
  ["수", /운송|해운|해상|항공 여객|물류|화물|여행|숙박|음료|알코올|얼음|수산|어로|어업|도매|소매|중개|판매|임대|서비스/]
];
export const classify = ind => { if (!ind) return null; for (const [k, re] of RULES) if (re.test(ind)) return k; return null; };
export const MIN_RS = 80;
export const PK = [["hour", "시"], ["day", "일"], ["month", "월"], ["year", "연"]];
export const josa = (w, a, b) => (w.charCodeAt(w.length - 1) - 0xac00) % 28 ? a : b;
export const kdate = iso => { const [y, m, d] = iso.split("-").map(Number); return `${y}년 ${m}월 ${d}일`; };
const KEY = "ohaeng-rs-form-v1";
const SAMPLE = { name: "", cal: "solar", leap: false, y: 2001, m: 11, d: 3, time: "14:20", notime: false };

/* ---------- form ---------- */
function initForm() {
  for (let i = 1; i <= 12; i++) $("f-m").insertAdjacentHTML("beforeend", `<option value="${i}">${i}월</option>`);
  for (let i = 1; i <= 31; i++) $("f-d").insertAdjacentHTML("beforeend", `<option value="${i}">${i}일</option>`);
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY)); } catch {}
  const v = { ...SAMPLE, ...(s || {}) };
  $("f-name").value = v.name; $(v.cal === "lunar" ? "f-lunar" : "f-solar").checked = true; $("f-leap").checked = !!v.leap;
  $("f-y").value = v.y; $("f-m").value = v.m; $("f-d").value = v.d; $("f-time").value = v.time; $("f-notime").checked = !!v.notime;
  return !s;
}
const read = () => ({
  name: $("f-name").value.trim(), cal: $("f-lunar").checked ? "lunar" : "solar", leap: $("f-leap").checked,
  y: +$("f-y").value, m: +$("f-m").value, d: +$("f-d").value, time: $("f-time").value || "12:00", notime: $("f-notime").checked
});

export function compute(v) {
  if (!Number.isInteger(v.y) || v.y < 1900 || v.y > 2099) return { error: "1900년부터 2099년 사이의 연도를 넣어 주세요." };
  const [hh, mm] = v.time.split(":").map(Number);
  let r;
  try { r = calculateSaju({ year: v.y, month: v.m, day: v.d, hour: v.notime ? 12 : hh, minute: v.notime ? 0 : mm, calendar: v.cal, leap: v.cal === "lunar" && v.leap, timezone: "Asia/Seoul" }); }
  catch (e) { return { error: `계산할 수 없는 날짜예요: ${e.message}` }; }
  const cnt = { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 };
  for (const [k] of PK) { if (k === "hour" && v.notime) continue; const p = r.pillarDetails[k]; cnt[p.element.stem]++; cnt[p.element.branch]++; }
  const min = Math.min(...Object.values(cnt));
  const lack = ELS.filter(e => cnt[e.k] === min).map(e => e.k);
  return { v, r, cnt, lack, min, total: v.notime ? 6 : 8 };
}

/* ---------- data ---------- */
async function loadData(url = "data/stocks.json") {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const d = await res.json();
  d.byEl = Object.fromEntries(ELS.map(e => [e.k, {}]));
  const un = new Set();
  for (const s of d.stocks) {
    s.el = classify(s.i);
    if (!s.el) { if (s.i) un.add(s.i); continue; }
    const m = d.byEl[s.el][s.i] ||= { all: 0, strong: 0 };
    m.all++; if (s.rs > MIN_RS) m.strong++;
  }
  d.unmapped = [...un];
  d.n80 = d.stocks.filter(s => s.rs > MIN_RS).length;
  return d;
}

export function picks(DATA, last) {
  if (!DATA || !last) return { groups: [], top3: [], extra: [] };
  const strong = DATA.stocks.filter(s => s.rs > MIN_RS && s.el);
  const targets = [...last.lack], extra = [];
  if (!strong.some(s => targets.includes(s.el))) {
    const order = ELS.map(e => e.k).sort((a, b) => last.cnt[a] - last.cnt[b]);
    const next = order.find(k => !targets.includes(k) && strong.some(s => s.el === k));
    if (next) { extra.push(next); targets.push(next); }
  }
  const groups = targets.map(k => ({ k, list: strong.filter(s => s.el === k).sort((a, b) => b.rs - a.rs || a.n.localeCompare(b.n, "ko")) }));
  const top3 = groups.flatMap(g => g.list).sort((a, b) => b.rs - a.rs).slice(0, 3);
  return { groups, top3, extra };
}

/* ---------- small HTML helpers (pages style the classes) ---------- */
export const chg = s => s.d > 0 ? `<span class="up">▲${s.d}</span>` : s.d < 0 ? `<span class="dn">▼${-s.d}</span>` : `<span class="eq">–</span>`;
export const chartUrl = (DATA, s) => `${DATA.rs.site}charts/kospi/${encodeURIComponent(s.c)}.html`;
export const lackNames = last => last.lack.map(k => `${k}(${E[k].h})`).join("·");
export const lackSentence = last => `${lackNames(last)}${josa(last.lack.at(-1), "이", "가")} ${last.min === 0 ? `${last.total}글자 중 하나도 없어요.` : `${last.total}글자 중 ${last.min}개로 가장 적어요.`}`;
export function pillarsHTML(last) {
  return PK.map(([k, lb]) => {
    if (k === "hour" && last.v.notime) return `<div class="pl"><span class="plh">${lb}주</span><div class="ch unk">?</div><div class="ch unk">?</div></div>`;
    const p = last.r.pillarDetails[k];
    return `<div class="pl"><span class="plh">${lb}주</span><div class="ch ${E[EL[p.stem]].cls}">${esc(p.stem)}</div><div class="ch ${E[EL[p.branch]].cls}">${esc(p.branch)}</div></div>`;
  }).join("");
}
export function industriesHTML(DATA, k) {
  const inds = Object.entries(DATA.byEl[k]).sort((a, b) => b[1].strong - a[1].strong || b[1].all - a[1].all);
  return { n: inds.length, strong: inds.reduce((t, [, x]) => t + x.strong, 0), list: `<ul>${inds.map(([n, x]) => `<li>${esc(n)} <em>${x.strong}/${x.all}</em></li>`).join("")}</ul>` };
}
export const extraNote = (extra, k) => extra.includes(k) ? "부족한 오행의 업종에 해당 종목이 없어, 다음으로 적은 기운으로 대신했어요." : "";

/* ---------- share ---------- */
function fit(x, text, max, size, weight, family) {
  let s = size;
  do { x.font = `${weight} ${s}px ${family}`; s -= 2; } while (x.measureText(text).width > max && s > 16);
}
function rr(x, X, Y, W, H, r) { x.beginPath(); x.roundRect ? x.roundRect(X, Y, W, H, r) : x.rect(X, Y, W, H); }
// T: { bg, ink, mute, line, col:{목..}, pale:{목..}, on:{목..}, head, body, headW, frame, radius, band, footer }
export async function drawCard(cv, st, T) {
  const { last, DATA, top3 } = st; if (!last) return;
  try { await Promise.all([document.fonts.load(`${T.headW} 80px ${T.head}`), document.fonts.load(`400 26px ${T.body}`), document.fonts.load(`700 40px ${T.body}`)]); } catch {}
  const x = cv.getContext("2d"), W = 1080, H = 1350, P = 80;
  const { v, cnt, lack } = last, k0 = lack[0];
  x.clearRect(0, 0, W, H); x.fillStyle = T.outer || T.bg; x.fillRect(0, 0, W, H);
  if (T.frame) { x.fillStyle = T.bg; rr(x, 24, 24, W - 48, H - 48, T.radius); x.fill(); x.lineWidth = T.frame; x.strokeStyle = "#000"; x.stroke(); }
  // header band in the missing element's colour
  const bandH = 540;
  if (T.band === "pale") { x.fillStyle = T.pale[k0]; T.frame ? (rr(x, 24 + T.frame / 2, 24 + T.frame / 2, W - 48 - T.frame, bandH - 24, Math.max(0, T.radius - 6)), x.fill()) : x.fillRect(0, 0, W, bandH); }
  if (T.band === "rule") { x.fillStyle = T.col[k0]; x.fillRect(P, 70, W - P * 2, 8); }
  x.textAlign = "left"; x.fillStyle = T.mute; x.font = `400 28px ${T.body}`;
  x.fillText(T.kicker || "오행 채움 카드", P, 150);
  x.fillStyle = T.ink; fit(x, `${v.name || "나"}의 부족한 오행`, W - P * 2, 64, T.headW, T.head); x.fillText(`${v.name || "나"}의 부족한 오행`, P, 236);
  // big hanja
  x.fillStyle = T.col[k0]; x.font = `${T.headW} 210px ${T.head}`; const hz = lack.map(k => E[k].h).join("");
  x.fillText(hz, P - 8, 450);
  const hw = x.measureText(hz).width;
  x.fillStyle = T.ink; x.font = `700 40px ${T.body}`; x.fillText(lack.join("·"), P + hw + 24, 392);
  x.fillStyle = T.mute; x.font = `400 26px ${T.body}`; x.fillText(last.min === 0 ? `${last.total}글자 중 0개` : `${last.total}글자 중 ${last.min}개`, P + hw + 24, 436);
  // five small counts
  const cw = (W - P * 2) / 5;
  ELS.forEach((e, i) => {
    const cx = P + i * cw;
    x.fillStyle = cnt[e.k] ? T.col[e.k] : "transparent"; x.strokeStyle = T.col[e.k]; x.lineWidth = 3;
    x.beginPath(); x.arc(cx + 18, 494, 14, 0, Math.PI * 2); cnt[e.k] ? x.fill() : (x.setLineDash([5, 5]), x.stroke(), x.setLineDash([]));
    x.fillStyle = T.ink; x.font = `700 28px ${T.body}`; x.fillText(`${e.h} ${cnt[e.k]}`, cx + 42, 504);
  });
  // top 3
  x.fillStyle = T.ink; x.font = `${T.headW} 42px ${T.head}`; x.fillText("채워 줄 강한 종목 TOP 3", P, 630);
  x.fillStyle = T.mute; x.font = `400 24px ${T.body}`;
  x.fillText(DATA ? `코스피 상대강도(RS) ${DATA.rs.date.replace(/-/g, ".")} 기준` : "점수 데이터를 불러오지 못했어요", P, 672);
  for (let i = 0; i < 3; i++) {
    const s = top3[i], y = 700 + i * 150;
    x.fillStyle = T.line; x.fillRect(P, y + 146, W - P * 2, 2);
    x.fillStyle = T.mute; x.font = `700 34px ${T.body}`; x.fillText(String(i + 1), P, y + 86);
    if (!s) { x.font = `400 30px ${T.body}`; x.fillText("해당 종목 없음", P + 60, y + 86); continue; }
    x.fillStyle = T.col[s.el]; x.fillRect(P + 46, y + 40, 6, 70);
    x.fillStyle = T.ink; fit(x, s.n, 600, 50, 700, T.body); x.fillText(s.n, P + 72, y + 80);
    x.fillStyle = T.mute; fit(x, `${E[s.el].h} ${s.i}`, 600, 26, 400, T.body); x.fillText(`${E[s.el].h} ${s.i}`, P + 72, y + 120);
    x.textAlign = "right"; x.fillStyle = T.ink; x.font = `700 84px ${T.num || T.body}`; x.fillText(String(s.rs), W - P, y + 104);
    x.fillStyle = T.mute; x.font = `700 20px ${T.body}`; x.fillText("RS", W - P, y + 36); x.textAlign = "left";
  }
  if (T.footer) { x.fillStyle = T.footer; T.frame ? (rr(x, 24 + T.frame / 2, H - 170, W - 48 - T.frame, 146 - T.frame / 2, [0, 0, Math.max(0, T.radius - 6), Math.max(0, T.radius - 6)]), x.fill()) : x.fillRect(0, H - 150, W, 150); }
  x.fillStyle = T.footer ? T.footerInk : T.mute; x.font = `400 24px ${T.body}`;
  x.fillText("사주는 재미로 보는 거예요 · 종목은 투자 권유가 아닙니다", P, H - 92);
  x.font = `400 21px ${T.body}`; x.fillText("점수: 달리나음의 코스피 상대 강도 · 업종: FinanceDataReader KRX-DESC", P, H - 56);
}
function bindShare(st) {
  const msg = $("shareMsg");
  $("save")?.addEventListener("click", () => {
    try {
      $("cv").toBlob(b => {
        if (!b) { msg.textContent = "그림을 만들지 못했어요."; return; }
        const a = document.createElement("a"), u = URL.createObjectURL(b);
        a.href = u; a.download = `오행채움카드-${st.last?.v.name || "나"}.png`; document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(u), 4000);
        msg.textContent = "그림 파일을 저장했어요. 휴대폰에서는 다운로드 폴더나 사진첩을 확인해 보세요.";
      }, "image/png");
    } catch { msg.textContent = "이 브라우저에서는 저장할 수 없어요. 카드를 길게 눌러 저장해 보세요."; }
  });
  $("copy")?.addEventListener("click", async () => {
    let loc = location; try { if (window.top !== window && window.top.location.href) loc = window.top.location; } catch {}
    const url = loc.href.split("#")[0].split("?")[0];
    try { await navigator.clipboard.writeText(url); msg.textContent = `링크를 복사했어요: ${url}`; }
    catch { msg.textContent = `복사가 막혀 있어요. 이 주소를 직접 복사해 주세요: ${url}`; }
  });
}

/* ---------- boot ---------- */
// render(st) gets { last, DATA, dataError, groups, top3, extra } and fills the page; card(st) redraws the share card.
export function boot({ render, card }) {
  const st = { last: null, DATA: null, dataError: null, groups: [], top3: [], extra: [] };
  const draw = () => { Object.assign(st, picks(st.DATA, st.last)); render(st); if (card && st.last) card(st); };
  const run = sample => {
    const v = read();
    $("f-leap").disabled = v.cal !== "lunar"; $("f-time").disabled = v.notime;
    const res = compute(v);
    const msg = $("msg");
    if (res.error) { msg.innerHTML = `<span class="err">${esc(res.error)}</span>`; return; }
    if (!sample) try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {}
    msg.textContent = sample ? "예시로 2001년 11월 3일 오후 2시 20분생을 보여 드리고 있어요. 칸을 바꾸면 바로 다시 계산돼요."
      : v.notime ? "태어난 시간을 모르면 시주를 빼고 여섯 글자로 셉니다." : "";
    st.last = res; draw();
  };
  const sample = initForm();
  $("f").addEventListener("input", () => run(false));
  $("f").addEventListener("change", () => run(false));
  $("f").addEventListener("submit", ev => { ev.preventDefault(); run(false); });
  bindShare(st);
  run(sample);
  loadData().then(d => { st.DATA = d; draw(); }).catch(e => { st.dataError = e.message; draw(); });
  return st;
}
