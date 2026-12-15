"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { collection, getDocs } from "firebase/firestore/lite";
import type { FirebaseServices } from "../firebase";
import { CHANNELS, kstDay, normalizeCounts, SITE, type Channel } from "../analytics";
import { DAY100_DAYS, DAY100_START } from "../home/day100";

// 관리자 '유입 분석': 사이트 주소 하나(heebonyang.com) + 방문·주문 숫자 (stats, app/analytics.ts 참고)
// 유입 경로는 구분하지 않음 (기록은 예전처럼 채널별로 쌓이지만 화면에서는 모두 합쳐서 보여 줌)
type Counts = Record<string, number>;
type Period = "today" | "week" | "all";
const PERIOD_LABELS: Record<Period, string> = { today: "오늘", week: "최근 7일", all: "100일 전체" };

const DAY_MS = 86400000;
const addDays = (ymd: string, n: number) => new Date(Date.parse(ymd) + n * DAY_MS).toISOString().slice(0, 10);
const dayNo = (ymd: string) => Math.round((Date.parse(ymd) - Date.parse(DAY100_START)) / DAY_MS) + 1;
const sumMetric = (c: Counts | undefined, m: string, ch?: Channel) =>
  !c ? 0 : ch ? c[`${m}_${ch}`] ?? 0 : CHANNELS.reduce((s, x) => s + (c[`${m}_${x}`] ?? 0), 0);
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 1000) / 10}%` : "–");
const md = (ymd: string) => `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8, 10))}`;

const VIOLET = "#7C5CFF";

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
  const [period, setPeriod] = useState<Period>("all");
  const [error, setError] = useState("");

  const reload = useCallback(() => {
    getDocs(collection(fb.db, "stats"))
      .then((s) => setDays(Object.fromEntries(s.docs.map((d) => [d.id, normalizeCounts(d.data() as Counts)]))))
      .catch(() => setError("불러오지 못했어요. 관리자 계정으로 로그인했는지 확인해 주세요."));
  }, [fb]);
  useEffect(reload, [reload]);

  const today = kstDay();
  const end = addDays(DAY100_START, DAY100_DAYS - 1);

  // 기간 안의 날짜들
  const range = useMemo(() => {
    if (period === "today") return [today];
    if (period === "week") return Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
    const last = today < end ? today : end;
    const out: string[] = [];
    for (let d = DAY100_START; d <= last; d = addDays(d, 1)) out.push(d);
    return out;
  }, [period, today, end]);

  const total = useMemo(() => {
    const t: Counts = {};
    for (const d of range) for (const [k, v] of Object.entries(days?.[d] ?? {})) t[k] = (t[k] ?? 0) + v;
    return t;
  }, [range, days]);

  // Day 1 … 100 그래프: 그날 방문자(u) 와 '튄 날'(직전 7일 평균의 1.5배 이상, 5명 이상)
  const trend = useMemo(() => {
    const rows = Array.from({ length: DAY100_DAYS }, (_, i) => {
      const d = addDays(DAY100_START, i);
      return { d, n: i + 1, u: sumMetric(days?.[d], "u"), s: sumMetric(days?.[d], "s"), future: d > today };
    });
    return rows.map((r, i) => {
      const prev = rows.slice(Math.max(0, i - 7), i).filter((x) => !x.future);
      const avg = prev.length ? prev.reduce((a, x) => a + x.u, 0) / prev.length : 0;
      return { ...r, avg, spike: !r.future && r.u >= 5 && prev.length >= 3 && r.u >= avg * 1.5 };
    });
  }, [days, today]);
  const maxU = Math.max(1, ...trend.map((r) => r.u));

  if (error) return <p className="mt-8 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>;
  if (!days) return <p className="mt-8 text-stone-400">불러오는 중…</p>;

  const sumDays = (ds: string[]) => ds.reduce((a, d) => a + sumMetric(days[d], "u"), 0);
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const allDays = trend.filter((r) => !r.future).map((r) => r.d);
  const preStart = Object.keys(days).filter((d) => d < DAY100_START);

  const vis = sumMetric(total, "u");
  const sent = sumMetric(total, "s");
  return (
    <div className="mt-8 grid min-w-0 gap-6 [&>*]:min-w-0">
      <div className="flex items-center justify-between">
        <p className="text-sm text-stone-500">
          Day 1 = {md(DAY100_START)} · 오늘 {dayNo(today) >= 1 && dayNo(today) <= DAY100_DAYS ? `Day ${dayNo(today)}` : md(today)}
        </p>
        <button type="button" onClick={reload} className="text-sm text-violet-700 hover:underline">
          새로고침
        </button>
      </div>

      <SiteLink />

      {/* 요약 */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <Card label="오늘 방문자" value={sumDays([today]).toLocaleString()} />
        <Card label="최근 7일" value={sumDays(week).toLocaleString()} />
        <Card
          label="100일 전체"
          value={sumDays(allDays).toLocaleString()}
          sub={preStart.length ? `시작 전 ${sumDays(preStart).toLocaleString()}명 따로` : undefined}
        />
      </div>

      {/* 기간 고르기 */}
      <div role="tablist" className="flex w-fit gap-1 rounded-full border border-violet-200 bg-white p-1 text-sm">
        {(Object.keys(PERIOD_LABELS) as Period[]).map((p) => (
          <button
            key={p}
            role="tab"
            aria-selected={period === p}
            onClick={() => setPeriod(p)}
            className={`rounded-full px-4 py-1.5 ${period === p ? "bg-violet-600 text-white" : "text-stone-500 hover:text-stone-900"}`}
          >
            {PERIOD_LABELS[p]}
          </button>
        ))}
      </div>

      {/* 퍼널 */}
      <section className="rounded-2xl border border-violet-200 bg-white p-4 sm:p-5">
        <h3 className="font-bold text-violet-900">방문 → 주문</h3>
        <div className="mt-4 grid gap-2">
          {[
            { label: "방문자", n: vis, w: 1 },
            { label: "주문", n: sent, w: vis ? sent / vis : 0 },
          ].map((r, i) => (
            <div key={r.label} className="grid grid-cols-[7.5em_1fr_auto] items-center gap-3 text-sm">
              <span className="text-stone-600">{r.label}</span>
              <span className="h-6 rounded-md bg-violet-100">
                <span className="block h-full rounded-md" style={{ width: `${Math.max(r.n ? 2 : 0, r.w * 100)}%`, background: VIOLET, opacity: 1 - i * 0.35 }} />
              </span>
              <span className="w-24 text-right tabular-nums">
                <b>{r.n.toLocaleString()}</b>
                {i > 0 && <span className="ml-1 text-xs text-stone-500">{pct(r.n, vis)}</span>}
              </span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-stone-500">전환율 = 주문 ÷ 방문자. 방문자는 한 사람을 하루에 한 번만 세요.</p>
      </section>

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

      <p className="text-xs text-stone-500">
        개인정보 없이 숫자만 모아요. 어디서 들어왔는지는 나누지 않고 모두 합쳐서 세요. 관리자로 로그인했던 브라우저와 자동 프로그램 방문은 빼요.
      </p>
    </div>
  );
}
