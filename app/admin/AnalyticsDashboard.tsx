"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { collection, getDocs } from "firebase/firestore/lite";
import type { FirebaseServices } from "../firebase";
import { buildLink, CHANNEL_LABELS, CHANNELS, GROUPS, kstDay, LINK_KINDS, normalizeCounts, type Channel, type LinkKind } from "../analytics";
import { DAY100_DAYS, DAY100_START } from "../home/day100";

// 관리자 '유입 분석': 채널별 추적 링크 만들기 + 방문·주문 숫자 (stats · statsCamp, app/analytics.ts 참고)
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
const CH_COLORS: Record<Channel, string> = {
  live: "#FF4D4D",
  ytshorts: "#FF8A3D",
  instagram: "#D6409F",
  tiktok: "#1F2937",
  offline: "#F59E0B",
  ytother: "#FCA5A5",
  search: "#3B82F6",
  direct: "#7C5CFF",
  other: "#A8A29E",
};
const GROUP_COLORS: Record<string, string> = { live: "#FF4D4D", shorts: "#D6409F", offline: "#F59E0B", direct: "#7C5CFF" };

function Card({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-violet-200 bg-white p-4">
      <p className="text-sm text-stone-500">{label}</p>
      <p className="mt-1 text-3xl font-bold tabular-nums text-violet-900">{value}</p>
      {sub && <p className="mt-1 text-xs text-stone-500 tabular-nums">{sub}</p>}
    </div>
  );
}

// ── 링크 만들기 ──────────────────────────────────────────────────────
function LinkMaker() {
  const today = dayNo(kstDay());
  const [kind, setKind] = useState<LinkKind>("live");
  const [day, setDay] = useState(Math.min(DAY100_DAYS, Math.max(1, today)));
  const [copied, setCopied] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const k = LINK_KINDS.find((x) => x.kind === kind)!;
  const url = buildLink(kind, k.perDay ? day : null);
  const isQr = kind === "offline";

  useEffect(() => {
    setCopied(false);
    setQr(null);
    if (!isQr) return;
    let alive = true;
    import("qrcode").then((Q) => Q.toDataURL(url, { width: 600, margin: 2, color: { dark: "#1E1B4B", light: "#FFFFFF" } })).then((d) => alive && setQr(d));
    return () => {
      alive = false;
    };
  }, [url, isQr]);

  const copy = async () => {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <section className="grid min-w-0 gap-3 rounded-2xl border border-violet-200 bg-violet-50/60 p-4 sm:p-5">
      <h3 className="font-bold text-violet-900">링크 만들기</h3>
      <div className="flex flex-wrap gap-2">
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as LinkKind)}
          className="min-w-0 flex-1 rounded-lg border border-violet-200 bg-white px-3 py-2 text-sm"
          aria-label="어디에 걸 링크인지"
        >
          {LINK_KINDS.map((x) => (
            <option key={x.kind} value={x.kind}>
              {x.label}
            </option>
          ))}
        </select>
        {k.perDay && (
          <label className="flex items-center gap-2 rounded-lg border border-violet-200 bg-white px-3 text-sm">
            Day
            <input
              type="number"
              min={1}
              max={DAY100_DAYS}
              value={day}
              onChange={(e) => setDay(Math.min(DAY100_DAYS, Math.max(1, Number(e.target.value) || 1)))}
              className="w-16 py-2 tabular-nums focus:outline-none"
              aria-label="라이브 회차"
            />
          </label>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 break-all rounded-lg bg-white px-3 py-2 text-xs text-stone-700 border border-violet-100">{url}</code>
        <button type="button" onClick={copy} className="rounded-full bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700">
          {copied ? "복사했어요" : "복사"}
        </button>
      </div>
      {isQr && qr && (
        <div className="flex items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="QR 코드" className="h-28 w-28 rounded-lg border border-violet-100 bg-white" />
          <a href={qr} download="heebonyang-qr.png" className="text-sm font-semibold text-violet-700 underline">
            QR 이미지 받기 (PNG)
          </a>
        </div>
      )}
      <p className="text-xs text-stone-500">
        걸 곳: {k.where}.{" "}
        {k.perDay
          ? "라이브마다 그날 Day 번호로 링크를 새로 만들어 걸어 주세요. 어느 회차가 사람을 데려왔는지 따로 셀 수 있어요."
          : isQr
            ? "CD에 넣든 공연에서 보여 주든 직접 건네든, 이 QR 하나만 쓰면 돼요."
            : "한 번 걸어 두면 계속 써요."}
      </p>
    </section>
  );
}

// ── 대시보드 ─────────────────────────────────────────────────────────
export default function AnalyticsDashboard({ fb }: { fb: FirebaseServices }) {
  const [days, setDays] = useState<Record<string, Counts> | null>(null);
  const [camps, setCamps] = useState<Record<string, Counts>>({});
  const [period, setPeriod] = useState<Period>("all");
  const [error, setError] = useState("");

  const reload = useCallback(() => {
    Promise.all([getDocs(collection(fb.db, "stats")), getDocs(collection(fb.db, "statsCamp"))])
      .then(([s, c]) => {
        setDays(Object.fromEntries(s.docs.map((d) => [d.id, normalizeCounts(d.data() as Counts)])));
        setCamps(Object.fromEntries(c.docs.filter((d) => d.id.startsWith("day-")).map((d) => [d.id, normalizeCounts(d.data() as Counts)])));
      })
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
  const opened = sumMetric(total, "o");
  const sent = sumMetric(total, "s");
  const row = (chs: Channel[]) => ({
    u: chs.reduce((a, ch) => a + sumMetric(total, "u", ch), 0),
    o: chs.reduce((a, ch) => a + sumMetric(total, "o", ch), 0),
    s: chs.reduce((a, ch) => a + sumMetric(total, "s", ch), 0),
  });
  const groupRows = GROUPS.map((g) => ({ ...g, ...row(g.channels), subs: g.channels.map((ch) => ({ ch, ...row([ch]) })) }));
  const maxG = Math.max(1, ...groupRows.map((r) => r.u));

  const campRows = Object.entries(camps)
    .map(([id, c]) => {
      const n = /^day-(\d+)$/.exec(id)?.[1];
      const next = n ? trend[Number(n)] : undefined; // 라이브 다음 날
      return { id, n: n ? Number(n) : null, u: sumMetric(c, "u"), o: sumMetric(c, "o"), s: sumMetric(c, "s"), next };
    })
    .sort((a, b) => (a.n ?? 1000) - (b.n ?? 1000) || a.id.localeCompare(b.id));
  const campLabel = (id: string) => `Day ${id.slice(4)}`;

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

      <LinkMaker />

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
        <h3 className="font-bold text-violet-900">방문 → 주문서 → 주문</h3>
        <div className="mt-4 grid gap-2">
          {[
            { label: "방문자", n: vis, w: 1 },
            { label: "CD 주문서 열기", n: opened, w: vis ? opened / vis : 0 },
            { label: "주문 제출", n: sent, w: vis ? sent / vis : 0 },
          ].map((r, i) => (
            <div key={r.label} className="grid grid-cols-[7.5em_1fr_auto] items-center gap-3 text-sm">
              <span className="text-stone-600">{r.label}</span>
              <span className="h-6 rounded-md bg-violet-100">
                <span className="block h-full rounded-md" style={{ width: `${Math.max(r.n ? 2 : 0, r.w * 100)}%`, background: VIOLET, opacity: 1 - i * 0.25 }} />
              </span>
              <span className="w-24 text-right tabular-nums">
                <b>{r.n.toLocaleString()}</b>
                {i > 0 && <span className="ml-1 text-xs text-stone-500">{pct(r.n, vis)}</span>}
              </span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-stone-500">방문자는 하루에 한 번만 세요. 주문서·주문은 그 사람이 마지막으로 들어온 채널(30일)로 잡혀요.</p>
      </section>

      {/* 네 묶음: 라이브 / 쇼츠 / 오프라인 / 직접 방문 · 기타 */}
      <section className="rounded-2xl border border-violet-200 bg-white p-4 sm:p-5">
        <h3 className="font-bold text-violet-900">어디서 왔나 · 전환율</h3>
        <ul className="mt-4 grid gap-4">
          {groupRows.map((g) => (
            <li key={g.id} className="grid gap-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm">
                <span className="font-bold" style={{ color: GROUP_COLORS[g.id] }}>
                  {g.label}
                </span>
                <span className="tabular-nums text-stone-600">
                  방문 <b className="text-stone-900">{g.u}</b> · 주문서 {g.o} · 주문 {g.s} · 전환 <b className="text-violet-700">{pct(g.s, g.u)}</b>
                </span>
              </div>
              <span className="h-3 rounded-full bg-stone-100">
                <span className="block h-full rounded-full" style={{ width: `${(g.u / maxG) * 100}%`, background: GROUP_COLORS[g.id] }} />
              </span>
              {g.subs.length > 1 && (g.id === "shorts" || g.u > 0) && (
                <ul className="mt-1 grid gap-1 border-l-2 pl-3" style={{ borderColor: GROUP_COLORS[g.id] + "55" }}>
                  {g.subs.map((r) => (
                    <li key={r.ch} className="grid grid-cols-[minmax(0,7.5em)_1fr_auto] items-center gap-2 text-xs">
                      <span className="truncate text-stone-600">{CHANNEL_LABELS[r.ch]}</span>
                      <span className="h-2 rounded-full bg-stone-100">
                        <span className="block h-full rounded-full" style={{ width: `${(r.u / maxG) * 100}%`, background: CH_COLORS[r.ch] }} />
                      </span>
                      <span className="tabular-nums text-stone-500">
                        {r.u} · 주문 {r.s} · {pct(r.s, r.u)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-stone-500">꼬리표 없이 유튜브에서 넘어온 방문은 라이브인지 쇼츠인지 알 수 없어서 &lsquo;직접 방문 · 기타&rsquo;에 따로 세요.</p>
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

      {/* 회차·링크별 */}
      <section className="rounded-2xl border border-violet-200 bg-white p-4 sm:p-5">
        <h3 className="font-bold text-violet-900">세로 라이브 회차별</h3>
        <p className="mt-1 text-xs text-stone-500">그 회차 라이브 링크로 들어온 방문자와 주문, 그리고 라이브 다음 날 전체 방문자가 평소보다 얼마나 늘었는지예요.</p>
        {campRows.length === 0 ? (
          <p className="mt-3 text-sm text-stone-500">아직 라이브 링크로 들어온 방문이 없어요.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[420px] text-sm tabular-nums">
              <thead>
                <tr className="text-left text-xs text-stone-500">
                  <th className="py-1 font-normal">회차</th>
                  <th className="py-1 text-right font-normal">방문자</th>
                  <th className="py-1 text-right font-normal">주문서</th>
                  <th className="py-1 text-right font-normal">주문</th>
                  <th className="py-1 text-right font-normal">다음 날</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {campRows.map((r) => {
                  const nx = r.next && !r.next.future ? r.next : undefined;
                  const lift = nx && nx.avg ? Math.round((nx.u / nx.avg - 1) * 100) : null;
                  return (
                    <tr key={r.id}>
                      <td className="py-1.5 font-medium text-stone-800">{campLabel(r.id)}</td>
                      <td className="py-1.5 text-right">{r.u}</td>
                      <td className="py-1.5 text-right">{r.o}</td>
                      <td className="py-1.5 text-right">{r.s}</td>
                      <td className={`py-1.5 text-right ${nx?.spike ? "font-bold text-amber-600" : "text-stone-500"}`}>
                        {nx ? `${nx.u}명${lift !== null ? ` (${lift >= 0 ? "▲" : "▼"}${Math.abs(lift)}%)` : ""}` : "–"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="text-xs text-stone-500">
        개인정보 없이 숫자만 모아요. 관리자로 로그인했던 브라우저와 자동 프로그램 방문은 빼고 세요.
      </p>
    </div>
  );
}
