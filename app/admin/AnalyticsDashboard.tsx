"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { collection, getDocs } from "firebase/firestore/lite";
import type { FirebaseServices } from "../firebase";
import { CHANNELS, kstDay, normalizeCounts, SITE, type Channel } from "../analytics";
import { DAY100_DAYS, DAY100_START } from "../home/day100";

// 관리자 '유입 분석': 사이트 주소 하나(heebonyang.com) + 방문·주문 숫자 (stats, app/analytics.ts 참고)
// 유입 경로는 구분하지 않음 (기록은 예전처럼 채널별로 쌓이지만 화면에서는 모두 합쳐서 보여 줌)
type Counts = Record<string, number>;

const DAY_MS = 86400000;
const addDays = (ymd: string, n: number) => new Date(Date.parse(ymd) + n * DAY_MS).toISOString().slice(0, 10);
const dayNo = (ymd: string) => Math.round((Date.parse(ymd) - Date.parse(DAY100_START)) / DAY_MS) + 1;
const sumMetric = (c: Counts | undefined, m: string, ch?: Channel) =>
  !c ? 0 : ch ? c[`${m}_${ch}`] ?? 0 : CHANNELS.reduce((s, x) => s + (c[`${m}_${x}`] ?? 0), 0);
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 1000) / 10}%` : "–");
const md = (ymd: string) => `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8, 10))}`;


function Card({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-violet-200 bg-white p-4">
      <p className="text-sm text-stone-500">{label}</p>
      <p className="mt-1 text-3xl font-bold tabular-nums text-violet-900">{value}</p>
      {sub && <p className="mt-1 text-xs text-stone-500 tabular-nums">{sub}</p>}
    </div>
  );
}

// ── 사이트 주소 · QR ─────────────────────────────────────────────────
// 어디에 걸든 이 주소 하나. 예전에 걸어 둔 링크(꼬리표 붙은 주소·heebonyang.web.app)와 QR도 그대로 열리고 세짐
function SiteLink() {
  const url = SITE.replace(/\/$/, "");
  const [copied, setCopied] = useState(false);
  const [qr, setQr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    import("qrcode")
      .then((Q) => Q.toDataURL(url, { width: 1200, margin: 4, color: { dark: "#1E1B4B", light: "#FFFFFF" } }))
      .then((d) => alive && setQr(d));
    return () => {
      alive = false;
    };
  }, [url]);

  const copy = async () => {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <section className="grid min-w-0 gap-3 rounded-2xl border border-violet-200 bg-violet-50/60 p-4 sm:p-5">
      <h3 className="font-bold text-violet-900">사이트 주소</h3>
      <div className="flex flex-wrap items-center gap-3">
        {qr && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={qr} alt="heebonyang.com QR 코드" className="h-24 w-24 rounded-lg border border-violet-100 bg-white" />
        )}
        <div className="grid min-w-0 flex-1 gap-2">
          <code className="w-fit break-all rounded-lg border border-violet-100 bg-white px-3 py-2 text-sm font-semibold text-violet-900 sm:text-base">{url.replace("https://", "")}</code>
          <div className="flex flex-wrap gap-2 text-sm">
            <button type="button" onClick={copy} className="rounded-full bg-violet-600 px-4 py-1.5 font-semibold text-white hover:bg-violet-700">
              {copied ? "복사했어요" : "주소 복사"}
            </button>
            {qr && (
              <a href={qr} download="heebonyang-qr.png" className="rounded-full border border-violet-300 px-4 py-1.5 font-semibold text-violet-700 hover:bg-violet-100">
                QR 이미지 받기
              </a>
            )}
          </div>
        </div>
      </div>
      <p className="text-xs text-stone-500">
        유튜브·인스타·틱톡·CD·공연 어디에 걸든 이 주소 하나만 쓰면 돼요. 예전에 걸어 둔 링크와 인쇄한 QR도 그대로 열리고 방문자로 세져요.
      </p>
    </section>
  );
}

// ── 대시보드 ─────────────────────────────────────────────────────────
export default function AnalyticsDashboard({ fb }: { fb: FirebaseServices }) {
  const [days, setDays] = useState<Record<string, Counts> | null>(null);
  // Day 1 부터 들어온 실제 CD 주문 (취소 제외): 날짜별 { 주문 수, 장수 }
  const [orders, setOrders] = useState<Record<string, { n: number; qty: number }>>({});
  const [error, setError] = useState("");

  const reload = useCallback(() => {
    Promise.all([getDocs(collection(fb.db, "stats")), getDocs(collection(fb.db, "orders"))])
      .then(([s, o]) => {
        setDays(Object.fromEntries(s.docs.map((d) => [d.id, normalizeCounts(d.data() as Counts)])));
        const byDay: Record<string, { n: number; qty: number }> = {};
        for (const d of o.docs) {
          const x = d.data() as { status?: string; qty?: number; createdAt?: { toMillis?: () => number } };
          const ms = x.createdAt?.toMillis?.();
          if (!ms || x.status === "canceled") continue;
          const day = kstDay(ms);
          if (day < DAY100_START) continue;
          byDay[day] ??= { n: 0, qty: 0 };
          byDay[day].n += 1;
          byDay[day].qty += Number(x.qty) || 1;
        }
        setOrders(byDay);
      })
      .catch(() => setError("불러오지 못했어요. 관리자 계정으로 로그인했는지 확인해 주세요."));
  }, [fb]);
  useEffect(reload, [reload]);

  const today = kstDay();

  // Day 1 … 100 그래프: 그날 방문자(u) 와 '튄 날'(직전 7일 평균의 1.5배 이상, 5명 이상)
  const trend = useMemo(() => {
    const rows = Array.from({ length: DAY100_DAYS }, (_, i) => {
      const d = addDays(DAY100_START, i);
      return { d, n: i + 1, u: sumMetric(days?.[d], "u"), s: orders[d]?.n ?? 0, future: d > today };
    });
    return rows.map((r, i) => {
      const prev = rows.slice(Math.max(0, i - 7), i).filter((x) => !x.future);
      const avg = prev.length ? prev.reduce((a, x) => a + x.u, 0) / prev.length : 0;
      return { ...r, avg, spike: !r.future && r.u >= 5 && prev.length >= 3 && r.u >= avg * 1.5 };
    });
  }, [days, orders, today]);
  const maxU = Math.max(1, ...trend.map((r) => r.u));

  if (error) return <p className="mt-8 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>;
  if (!days) return <p className="mt-8 text-stone-400">불러오는 중…</p>;

  // 방문자 총합은 보지 않음: 오늘 방문자 · Day 1 부터 CD 주문 · 주문 ÷ 방문자
  const live = trend.filter((r) => !r.future);
  const visitors = live.reduce((a, r) => a + r.u, 0);
  const orderN = Object.values(orders).reduce((a, o) => a + o.n, 0);
  const orderQty = Object.values(orders).reduce((a, o) => a + o.qty, 0);
  return (
    <div className="mt-8 grid min-w-0 gap-6 [&>*]:min-w-0">
      <div className="flex items-center justify-between">
        <p className="text-sm text-stone-500">
          오늘 {dayNo(today) >= 1 && dayNo(today) <= DAY100_DAYS ? `Day ${dayNo(today)}` : md(today)}
        </p>
        <button type="button" onClick={reload} className="text-sm text-violet-700 hover:underline">
          새로고침
        </button>
      </div>

      <SiteLink />

      {/* 요약: 오늘 방문자 · CD 주문 · 전환율 */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <Card label="오늘 방문자" value={(days[today] ? sumMetric(days[today], "u") : 0).toLocaleString()} />
        <Card label="CD 주문" value={orderN.toLocaleString()} sub={orderQty ? `${orderQty.toLocaleString()}장 · Day 1부터` : "Day 1부터"} />
        <Card label="주문 전환율" value={pct(orderN, visitors)} sub="주문 ÷ 방문자" />
      </div>
      <p className="-mt-4 text-right text-xs text-stone-400">누적 방문자 {visitors.toLocaleString()}명 · Day 1부터</p>

      {/* Day 1 … 100 */}
      <section className="rounded-2xl border border-violet-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-bold text-violet-900">날짜별 방문자 · Day 1 → 100</h3>
          <span className="text-xs text-stone-500">
            <span className="inline-block h-2 w-2 rounded-sm align-middle" style={{ background: "#F59E0B" }} /> 튄 날 (직전 7일 평균의 1.5배↑)
          </span>
        </div>
        <div className="mt-4">
          <div className="flex h-40 items-end gap-px sm:gap-[2px]" role="img" aria-label="Day 1부터 100까지 날짜별 방문자 막대 그래프">
            {trend.map((r) => (
              <div
                key={r.d}
                title={`Day ${r.n} · ${md(r.d)} — 방문자 ${r.u}${r.s ? ` · 주문 ${r.s}` : ""}${r.spike ? " · 튄 날" : ""}`}
                className="flex-1 rounded-t-sm"
                style={{
                  height: r.future ? "3px" : `${Math.max(r.u ? 4 : 2, (r.u / maxU) * 100)}%`,
                  background: r.future ? "#EDE9FE" : r.spike ? "#F59E0B" : r.d === today ? "#5B3BE6" : "#A78BFA",
                }}
              />
            ))}
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-stone-400 tabular-nums">
            {[1, 25, 50, 75, 100].map((n) => (
              <span key={n}>Day {n}</span>
            ))}
          </div>
        </div>
        {trend.some((r) => r.spike) && (
          <p className="mt-3 text-sm text-stone-600">
            튄 날:{" "}
            {trend
              .filter((r) => r.spike)
              .map((r) => `Day ${r.n}(${md(r.d)}) ${r.u}명`)
              .join(" · ")}
          </p>
        )}
      </section>

      <p className="text-xs text-stone-500">개인정보 없이 숫자만 모아요. 본인(관리자) 방문은 빼고 세요.</p>
    </div>
  );
}
