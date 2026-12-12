"use client";
import { doc, increment, setDoc, type Firestore } from "firebase/firestore/lite";
import { getFirebase } from "./firebase";

// ── 유입 분석 (관리자 '유입 분석') ─────────────────────────────────────
// 방문마다 문서를 쌓지 않고, 날짜별 문서 하나에 숫자만 +1 (무료 요금제 안에서, 익명으로)
//   stats/<YYYY-MM-DD>      : v_<채널> 방문 · u_<채널> 그날 처음 온 방문자 · o_<채널> 주문서 열기 · s_<채널> 주문 제출
//                            p_home · p_guest 들어온 페이지
//   statsCamp/<꼬리표>      : 같은 숫자를 세로 라이브 회차(utm_campaign: day-1 … day-100)별로
// 저장하는 것: 숫자뿐. IP·기기·계정 같은 개인정보는 저장하지 않음.
// 브라우저에는 '오늘 이미 셌음' 표시와 마지막으로 들어온 채널(30일)만 남김 → 다음에 직접 들어와 주문해도 그 채널 전환으로 잡힘.
// 관리자(본인)가 로그인했던 브라우저와 자동 프로그램은 세지 않음.

// 채널: 유튜브 세로 라이브 / 쇼츠(유튜브 쇼츠 · 인스타 릴스 · 틱톡) / 오프라인 QR / 그 밖
export const CHANNELS = ["live", "ytshorts", "instagram", "tiktok", "offline", "ytother", "search", "direct", "other"] as const;
export type Channel = (typeof CHANNELS)[number];
export const CHANNEL_LABELS: Record<Channel, string> = {
  live: "유튜브 세로 라이브",
  ytshorts: "유튜브 쇼츠",
  instagram: "인스타",
  tiktok: "틱톡",
  offline: "오프라인 QR",
  ytother: "유튜브 (꼬리표 없음)",
  search: "검색",
  direct: "직접",
  other: "기타",
};
// 대시보드 네 묶음
export const GROUPS: { id: string; label: string; channels: Channel[] }[] = [
  { id: "live", label: "라이브", channels: ["live"] },
  { id: "shorts", label: "쇼츠", channels: ["ytshorts", "instagram", "tiktok"] },
  { id: "offline", label: "오프라인", channels: ["offline"] },
  { id: "direct", label: "직접 방문 · 기타", channels: ["direct", "search", "ytother", "other"] },
];
// 예전 구성(12/12 이전)에서 쌓인 칸 이름 → 지금 채널. 예전 'youtube'는 라이브 링크, 치지직도 라이브
// (instagram · tiktok · offline 은 이름이 같아서 그대로 합쳐짐)
export const LEGACY_CHANNELS: Record<string, Channel> = { youtube: "live", chzzk: "live" };
// 저장된 숫자 { "u_youtube": 3, … } 를 지금 채널 이름으로 바꿔 더함
export function normalizeCounts(c: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(c)) {
    const m = /^([vuos])_(.+)$/.exec(k);
    const key = m && LEGACY_CHANNELS[m[2]] ? `${m[1]}_${LEGACY_CHANNELS[m[2]]}` : k;
    out[key] = (out[key] ?? 0) + (typeof v === "number" ? v : 0);
  }
  return out;
}
export const METRICS = ["v", "u", "o", "s"] as const;
export type Metric = (typeof METRICS)[number];
export const PAGES = ["home", "guest"] as const;
export type Page = (typeof PAGES)[number];

// 꼬리표: 세로 라이브 회차 day-1 … day-100
export const CAMPAIGN_RE = /^day-(100|[1-9][0-9]?)$/;

const KST = 9 * 3600000;
export const kstDay = (ms = Date.now()) => new Date(ms + KST).toISOString().slice(0, 10);

const ATTR_KEY = "hb_src"; // { ch, camp, t }
const ATTR_DAYS = 30;
const SEEN_KEY = "hb_seen"; // 그날 처음 온 방문자 표시 (날짜)
const OPEN_KEY = "hb_open"; // 그날 주문서를 처음 연 표시 (날짜)
export const ADMIN_KEY = "hb_admin"; // 관리자로 로그인했던 브라우저

function store(kind: "local" | "session") {
  try {
    return kind === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

// utm_source · utm_medium → 채널 (링크 만들기에서 쓰는 값 그대로)
function fromUtm(src: string, medium: string): Channel {
  if (src === "youtube") return medium === "live" ? "live" : medium === "shorts" ? "ytshorts" : "ytother";
  if (src === "instagram" || src === "insta" || src === "ig") return "instagram";
  if (src === "tiktok") return "tiktok";
  if (src === "offline" || src === "qr") return "offline";
  return "other";
}

// 링크에 꼬리표가 없으면 어디서 왔는지(referrer)로 나눔
function fromReferrer(ref: string): Channel | null {
  let host = "";
  try {
    host = new URL(ref).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
  if (!host || host === location.hostname) return null; // 사이트 안에서 이동 → 채널 아님
  if (/(^|\.)youtube\.com$|(^|\.)youtu\.be$/.test(host)) return "ytother"; // 라이브인지 쇼츠인지 알 수 없음
  if (/(^|\.)instagram\.com$/.test(host)) return "instagram";
  if (/(^|\.)tiktok\.com$/.test(host)) return "tiktok";
  if (/(^|\.)(google\.[a-z.]+|search\.naver\.com|daum\.net|bing\.com)$/.test(host) || host === "m.search.naver.com") return "search";
  return "other";
}

function isBot() {
  try {
    return navigator.webdriver === true && !/[?&]hb_test=1/.test(location.search);
  } catch {
    return false;
  }
}

function excluded() {
  return store("local")?.getItem(ADMIN_KEY) === "1" || isBot();
}

type Attr = { ch: Channel; camp: string; t: number };

// 이번 방문의 채널·꼬리표: 링크 꼬리표 > 바깥 referrer > 30일 안에 기억해 둔 채널 > 직접
function attribution(): Attr {
  const ls = store("local");
  const qs = new URLSearchParams(location.search);
  const src = (qs.get("utm_source") || "").toLowerCase();
  const medium = (qs.get("utm_medium") || "").toLowerCase();
  const campRaw = (qs.get("utm_campaign") || "").toLowerCase();
  const camp = CAMPAIGN_RE.test(campRaw) ? campRaw : "";
  let fresh: Attr | null = null;
  if (src) fresh = { ch: fromUtm(src, medium), camp: fromUtm(src, medium) === "live" ? camp : "", t: Date.now() };
  else {
    const ch = fromReferrer(document.referrer);
    if (ch) fresh = { ch, camp: "", t: Date.now() };
  }
  if (fresh) {
    try {
      ls?.setItem(ATTR_KEY, JSON.stringify(fresh));
    } catch {}
    return fresh;
  }
  return readSaved() ?? { ch: "direct", camp: "", t: Date.now() };
}

// 30일 안에 기억해 둔 채널 (예전 구성 이름은 지금 이름으로)
function readSaved(): Attr | null {
  try {
    const saved = JSON.parse(store("local")?.getItem(ATTR_KEY) || "null") as { ch: string; camp: string; t: number } | null;
    if (!saved || Date.now() - saved.t >= ATTR_DAYS * 86400000) return null;
    const ch = (LEGACY_CHANNELS[saved.ch] ?? saved.ch) as Channel;
    if (!CHANNELS.includes(ch)) return null;
    return { ch, camp: ch === "live" && CAMPAIGN_RE.test(saved.camp) ? saved.camp : "", t: saved.t };
  } catch {
    return null;
  }
}

// 저장된 채널만 읽음 (주문서 열기·제출 때)
function savedAttr(): Attr {
  return readSaved() ?? { ch: "direct", camp: "", t: 0 };
}

async function bump(db: Firestore, a: Attr, metrics: Metric[], page?: Page) {
  const day: Record<string, ReturnType<typeof increment>> = {};
  for (const m of metrics) day[`${m}_${a.ch}`] = increment(1);
  if (page) day[`p_${page}`] = increment(1);
  const writes = [setDoc(doc(db, "stats", kstDay()), day, { merge: true })];
  if (a.camp) {
    const camp: Record<string, ReturnType<typeof increment>> = {};
    for (const m of metrics) camp[`${m}_${a.ch}`] = increment(1);
    writes.push(setDoc(doc(db, "statsCamp", a.camp), camp, { merge: true }));
  }
  await Promise.all(writes);
}

// 페이지에 들어올 때 한 번 (같은 탭에서 다시 그려져도 한 번만)
export function trackVisit(page: Page) {
  if (typeof window === "undefined" || excluded()) return;
  const ss = store("session");
  const once = `hb_v_${page}`;
  if (ss?.getItem(once)) return;
  ss?.setItem(once, "1");
  const a = attribution();
  const ls = store("local");
  const today = kstDay();
  const first = ls?.getItem(SEEN_KEY) !== today;
  if (first) ls?.setItem(SEEN_KEY, today);
  getFirebase()
    .then((fb) => fb && bump(fb.db, a, first ? ["v", "u"] : ["v"], page))
    .catch(() => {});
}

// 주문서를 펼쳤을 때 (하루 한 번)
export function trackOrderOpen() {
  if (typeof window === "undefined" || excluded()) return;
  const ls = store("local");
  const today = kstDay();
  if (ls?.getItem(OPEN_KEY) === today) return;
  ls?.setItem(OPEN_KEY, today);
  getFirebase()
    .then((fb) => fb && bump(fb.db, savedAttr(), ["o"]))
    .catch(() => {});
}

// 주문을 넣었을 때
export function trackOrderSubmit() {
  if (typeof window === "undefined" || excluded()) return;
  getFirebase()
    .then((fb) => fb && bump(fb.db, savedAttr(), ["s"]))
    .catch(() => {});
}

// ── 링크 만들기 (관리자) ─────────────────────────────────────────────
export const SITE = "https://heebonyang.web.app/";
export type LinkKind = "live" | "ytshorts" | "instagram" | "tiktok" | "offline";
export const LINK_KINDS: { kind: LinkKind; label: string; source: string; medium: string; perDay: boolean; where: string }[] = [
  { kind: "live", label: "유튜브 세로 라이브 (Day N)", source: "youtube", medium: "live", perDay: true, where: "라이브 설명란 · 고정 댓글" },
  { kind: "ytshorts", label: "유튜브 쇼츠", source: "youtube", medium: "shorts", perDay: false, where: "쇼츠 설명란 · 고정 댓글 · 채널 정보 링크" },
  { kind: "instagram", label: "인스타 (릴스 · 프로필 링크)", source: "instagram", medium: "shorts", perDay: false, where: "인스타 프로필 링크" },
  { kind: "tiktok", label: "틱톡 (영상 · 프로필 링크)", source: "tiktok", medium: "shorts", perDay: false, where: "틱톡 프로필 링크" },
  { kind: "offline", label: "오프라인 QR", source: "offline", medium: "qr", perDay: false, where: "CD · 공연 · 직접 건네는 QR 하나로" },
];

export function buildLink(kind: LinkKind, day: number | null) {
  const k = LINK_KINDS.find((x) => x.kind === kind)!;
  const camp = k.perDay && day ? `day-${day}` : "";
  const qs = new URLSearchParams({ utm_source: k.source, utm_medium: k.medium });
  if (camp) qs.set("utm_campaign", camp);
  return `${SITE}?${qs.toString()}`;
}
