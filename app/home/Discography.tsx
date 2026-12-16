"use client";
import { useEffect, useRef, useState } from "react";
import { getFirebase } from "../firebase";
import { recordClick } from "../linkClicks";
import { DISC_TYPES, discLabels, dotDate, emptyDisc, loadDiscPreview, loadDiscs, TYPE_LABEL, type Disc } from "../discography";
import { loadRelease } from "../release";

// 음원 칸 디스코그래피: 맨 위에 최신 발매(또는 고른 발매)를 크게, 아래에 전체 자켓 목록
const NEW_DAYS = 30;
const kstToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86400e3;

export default function Discography() {
  const [discs, setDiscs] = useState<Disc[] | null>(null);
  const [sel, setSel] = useState("");
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    getFirebase()
      .then(async (fb) => {
        if (!fb) return [];
        const ds = await loadDiscs(fb.db);
        if (ds.length) return ds;
        // 관리자에서 디스코그래피로 옮기기 전: 예전 '곡 홍보' 값을 그대로 보여 줌
        const r = await loadRelease(fb.db);
        return r.title ? [{ ...emptyDisc(), id: "release", type: "single" as const, title: r.title, url: r.url, cover: r.cover, date: "2026-12-16" }] : [];
      })
      .catch(() => [])
      .then((ds) => {
        setDiscs(ds);
        setSel(ds[0]?.id ?? "");
      });
  }, []);

  if (!discs?.length) return null;
  const labels = discLabels(discs);
  const cur = discs.find((d) => d.id === sel) ?? discs[0];
  const isNew = cur.id === discs[0].id && !!cur.date && daysBetween(cur.date, kstToday()) <= NEW_DAYS;

  return (
    <div className="disco">
      <div ref={top} className="disco-top">
        <Featured key={cur.id} d={cur} label={labels[cur.id]} isNew={isNew} />
      </div>
      {discs.length > 1 && (
        <div className="disco-all">
          <div className="kicker">DISCOGRAPHY</div>
          {DISC_TYPES.filter((t) => discs.some((d) => d.type === t)).map((t) => (
            <section key={t} className="disco-group">
              <h4 className="disco-h">{TYPE_LABEL[t]}</h4>
              <ul className="disco-grid">
                {discs
                  .filter((d) => d.type === t)
                  .map((d) => (
                    <li key={d.id}>
                      <button
                        type="button"
                        className={`disco-item${d.id === cur.id ? " on" : ""}`}
                        aria-current={d.id === cur.id}
                        onClick={() => {
                          setSel(d.id);
                          top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                        }}
                      >
                        <span className="disco-thumb">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {d.cover && <img src={d.cover} alt="" loading="lazy" />}
                        </span>
                        <span className="disco-name">{d.title}</span>
                        <span className="disco-meta">{dotDate(d.date)}</span>
                      </button>
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function Featured({ d, label, isNew }: { d: Disc; label: string; isNew: boolean }) {
  const [src, setSrc] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "playing" | "paused">("idle");
  const [prog, setProg] = useState(0);
  const audio = useRef<HTMLAudioElement | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const want = useRef(false);
  const fetching = useRef(false);
  const hasPreview = d.previewChunks > 0;

  const fetchAudio = async () => {
    if (fetching.current || !hasPreview) return;
    fetching.current = true;
    const fb = await getFirebase();
    const b = fb ? await loadDiscPreview(fb.db, d).catch(() => null) : null;
    if (!b) {
      fetching.current = false;
      setState("idle");
      return;
    }
    const url = URL.createObjectURL(b);
    setSrc(url);
    if (want.current && audio.current) {
      audio.current.src = url;
      audio.current.play().catch(() => setState("paused")); // iOS 가 막으면 한 번 더 누르면 재생
    }
  };

  // 화면 가까이 오면 미리 받아 둠 (누르자마자 재생되도록)
  useEffect(() => {
    if (!hasPreview || !box.current) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && (io.disconnect(), fetchAudio()), { rootMargin: "300px" });
    io.observe(box.current);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggle = () => {
    const a = audio.current!;
    if (state === "playing") return a.pause();
    if (state === "idle") recordClick(`미리듣기 ${d.title}`);
    if (src) {
      if (a.src !== src) a.src = src;
      if (a.ended) a.currentTime = 0;
      a.play().catch(() => setState("paused"));
    } else {
      want.current = true;
      setState("loading");
      fetchAudio();
    }
  };

  const R = 34;
  const C = 2 * Math.PI * R;
  const hasMore = !!(d.tracks.trim() || d.credits.trim());

  return (
    <div className="release grid2" ref={box}>
      <button
        type="button"
        className={`cover release-cover${d.cover ? "" : " nocover"}`}
        onClick={hasPreview ? toggle : undefined}
        disabled={!hasPreview}
        aria-label={hasPreview ? (state === "playing" ? "미리듣기 멈춤" : `${d.title} 1분 미리듣기`) : `${d.title} 자켓`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {d.cover && <img src={d.cover} alt="" />}
        {hasPreview && (
          <span className={`release-play ${state}`} aria-hidden>
            <svg viewBox="0 0 80 80" width="80" height="80">
              <circle cx="40" cy="40" r={R} fill="rgba(0,0,0,.45)" />
              {state !== "idle" && (
                <circle cx="40" cy="40" r={R} fill="none" stroke="#fff" strokeWidth="3.5" strokeDasharray={C} strokeDashoffset={C * (1 - prog)} transform="rotate(-90 40 40)" />
              )}
              {state === "playing" ? (
                <g fill="#fff">
                  <rect x="30" y="27" width="7" height="26" rx="1.5" />
                  <rect x="43" y="27" width="7" height="26" rx="1.5" />
                </g>
              ) : state === "loading" ? (
                <circle cx="40" cy="40" r="6" fill="#fff" className="release-dot" />
              ) : (
                <path d="M33 25v30l23-15z" fill="#fff" />
              )}
            </svg>
          </span>
        )}
      </button>
      <div className="col">
        <span className="release-k">
          {isNew && <b>NEW</b>}
          {label}
        </span>
        <h3 className="release-t serif">{d.title}</h3>
        {d.date && <p className="release-date">{dotDate(d.date)}</p>}
        {hasPreview && <p className="release-hint">자켓을 누르면 1분 미리 들을 수 있어요.</p>}
        {/^https:\/\//.test(d.url) && (
          <div>
            <a className="btn" href={d.url} target="_blank" rel="noopener" onClick={() => recordClick(`전곡 ${d.title}`)}>
              전곡 듣기
            </a>
          </div>
        )}
        {hasMore && (
          <details className="release-more">
            <summary>수록곡 · 크레딧</summary>
            {d.tracks.trim() && <p className="pre release-tracks">{d.tracks.trim()}</p>}
            {d.credits.trim() && <p className="pre release-credits">{d.credits.trim()}</p>}
          </details>
        )}
      </div>
      <audio
        ref={audio}
        preload="none"
        onPlay={() => setState("playing")}
        onPause={() => setState((s) => (s === "loading" ? s : "paused"))}
        onEnded={() => {
          setState("idle");
          setProg(0);
        }}
        onTimeUpdate={(e) => {
          const a = e.currentTarget;
          setProg(a.duration ? a.currentTime / a.duration : 0);
        }}
      />
    </div>
  );
}
