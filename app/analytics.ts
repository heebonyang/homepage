"use client";
import { doc, increment, setDoc, type Firestore } from "firebase/firestore/lite";
import { getFirebase } from "./firebase";

// ── 유입 분석 (관리자 '유입 분석') ─────────────────────────────────────
// 방문마다 문서를 쌓지 않고, 날짜별 문서 하나에 숫자만 +1 (무료 요금제 안에서, 익명으로)
//   stats/<YYYY-MM-DD>      : v_<채널> 방문 · u_<채널> 그날 처음 온 방문자 · o_<채널> 주문서 열기 · s_<채널> 주문 제출
//                            p_home · p_guest 들어온 페이지
//   statsCamp/<꼬리표>      : 같은 숫자를 링크 꼬리표(utm_campaign: day-1 … day-100, profile, cd, concert)별로
// 저장하는 것: 숫자뿐. IP·기기·계정 같은 개인정보는 저장하지 않음.
// 브라우저에는 '오늘 이미 셌음' 표시와 마지막으로 들어온 채널(30일)만 남김 → 다음에 직접 들어와 주문해도 그 채널 전환으로 잡힘.
// 관리자(본인)가 로그인했던 브라우저와 자동 프로그램은 세지 않음.

export const CHANNELS = ["youtube", "chzzk", "instagram", "tiktok", "offline", "search", "direct", "other"] as const;
export type Channel = (typeof CHANNELS)[number];
export const CHANNEL_LABELS: Record<Channel, string> = {
  youtube: "유튜브",
  chzzk: "치지직",
  instagram: "인스타",
  tiktok: "틱톡",
  offline: "오프라인",
  search: "검색",
  direct: "직접",
  other: "기타",
};
export const METRICS = ["v", "u", "o", "s"] as const;
export type Metric = (typeof METRICS)[number];
export const PAGES = ["home", "guest"] as const;
export type Page = (typeof PAGES)[number];

// 꼬리표: 라이브 회차 day-1 … day-100, 인스타·틱톡 프로필 profile, 오프라인 cd · concert
export const CAMPAIGN_RE = /^(day-(100|[1-9][0-9]?)|profile|cd|concert)$/;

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

// utm_source → 채널 (링크 만들기에서 쓰는 값 그대로)
const SOURCE_TO_CHANNEL: Record<string, Channel> = {
  youtube: "youtube",
  chzzk: "chzzk",
  instagram: "instagram",
  insta: "instagram",
  ig: "instagram",
  tiktok: "tiktok",
  offline: "offline",
  qr: "offline",
};

// 링크에 꼬리표가 없으면 어디서 왔는지(referrer)로 나눔
function fromReferrer(ref: string): Channel | null {
  let host = "";
  try {
    host = new URL(ref).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
  if (!host || host === location.hostname) return null; // 사이트 안에서 이동 → 채널 아님
  if (/(^|\.)youtube\.com$|(^|\.)youtu\.be$/.test(host)) return "youtube";
  if (/chzzk\.naver\.com$/.test(host)) return "chzzk";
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
  const campRaw = (qs.get("utm_campaign") || "").toLowerCase();
  const camp = CAMPAIGN_RE.test(campRaw) ? campRaw : "";
  let fresh: Attr | null = null;
  if (src) fresh = { ch: SOURCE_TO_CHANNEL[src] ?? "other", camp, t: Date.now() };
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
  try {
    const saved = JSON.parse(ls?.getItem(ATTR_KEY) || "null") as Attr | null;
    if (saved && CHANNELS.includes(saved.ch) && Date.now() - saved.t < ATTR_DAYS * 86400000) return saved;
  } catch {}
  return { ch: "direct", camp: "", t: Date.now() };
}

// 저장된 채널만 읽음 (주문서 열기·제출 때)
function savedAttr(): Attr {
  try {
    const saved = JSON.parse(store("local")?.getItem(ATTR_KEY) || "null") as Attr | null;
    if (saved && CHANNELS.includes(saved.ch) && Date.now() - saved.t < ATTR_DAYS * 86400000) return saved;
  } catch {}
  return { ch: "direct", camp: "", t: 0 };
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
export type LinkKind = "youtube" | "chzzk" | "instagram" | "tiktok" | "offline-cd" | "offline-concert";
export const LINK_KINDS: { kind: LinkKind; label: string; source: string; medium: string; perDay: boolean; fixedCamp?: string }[] = [
  { kind: "youtube", label: "유튜브 (라이브 설명·고정 댓글)", source: "youtube", medium: "live", perDay: true },
  { kind: "chzzk", label: "치지직 (방송 공지·채팅)", source: "chzzk", medium: "live", perDay: true },
  { kind: "instagram", label: "인스타 프로필 링크", source: "instagram", medium: "profile", perDay: false, fixedCamp: "profile" },
  { kind: "tiktok", label: "틱톡 프로필 링크", source: "tiktok", medium: "profile", perDay: false, fixedCamp: "profile" },
  { kind: "offline-cd", label: "오프라인 · CD 속 QR", source: "offline", medium: "qr", perDay: false, fixedCamp: "cd" },
  { kind: "offline-concert", label: "오프라인 · 공연장 QR", source: "offline", medium: "qr", perDay: false, fixedCamp: "concert" },
];

export function buildLink(kind: LinkKind, day: number | null) {
  const k = LINK_KINDS.find((x) => x.kind === kind)!;
  const camp = k.perDay ? (day ? `day-${day}` : "") : (k.fixedCamp ?? "");
  const qs = new URLSearchParams({ utm_source: k.source, utm_medium: k.medium });
  if (camp) qs.set("utm_campaign", camp);
  return `${SITE}?${qs.toString()}`;
}
