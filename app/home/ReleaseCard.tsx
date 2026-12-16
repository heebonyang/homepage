"use client";
import { useEffect, useRef, useState } from "react";
import { getFirebase } from "../firebase";
import { recordClick } from "../linkClicks";
import { DEFAULT_RELEASE, loadPreviewBlob, loadRelease, type Release } from "../release";

// 음원 칸 맨 위 신곡 카드. 자켓을 누르면 1분 미리듣기, 나머지를 누르면 전곡 듣기 링크
export default function ReleaseCard() {
  const [r, setR] = useState<Release | null>(null);
  const [src, setSrc] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "playing" | "paused">("idle");
  const [prog, setProg] = useState(0);
  const audio = useRef<HTMLAudioElement | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const want = useRef(false);
  const fetching = useRef(false);

  useEffect(() => {
    getFirebase()
      .then((fb) => (fb ? loadRelease(fb.db) : DEFAULT_RELEASE))
      .catch(() => DEFAULT_RELEASE)
      .then(setR);
  }, []);

  const fetchAudio = async () => {
    if (fetching.current || !r?.previewChunks) return;
    fetching.current = true;
    const fb = await getFirebase();
    const b = fb ? await loadPreviewBlob(fb.db, r).catch(() => null) : null;
    if (!b) {
      fetching.current = false;
      setState("idle");
      return;
    }
    const url = URL.createObjectURL(b);
    setSrc(url);
    if (want.current) {
      audio.current!.src = url;
      audio.current!.play().catch(() => setState("paused")); // iOS 가 막으면 한 번 더 누르면 재생
    }
  };

  // 카드가 화면 가까이 오면 미리 받아 둠 (누르자마자 재생되도록)
  useEffect(() => {
    if (!r?.previewChunks || !box.current) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && (io.disconnect(), fetchAudio()), { rootMargin: "300px" });
    io.observe(box.current);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r]);

  if (!r || !/^https:\/\//.test(r.url)) return null;
  const hasPreview = r.previewChunks > 0;

  const toggle = () => {
    const a = audio.current!;
    if (state === "playing") return a.pause();
    if (state === "idle") recordClick("신곡 미리듣기");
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

  return (
    <div className="release grid2" ref={box}>
      <button
        type="button"
        className={`cover release-cover${r.cover ? "" : " nocover"}`}
        onClick={hasPreview ? toggle : undefined}
        disabled={!hasPreview}
        aria-label={hasPreview ? (state === "playing" ? "미리듣기 멈춤" : `${r.title} 1분 미리듣기`) : `${r.title} 자켓`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {r.cover ? <img src={r.cover} alt="" /> : !hasPreview && <span>[자켓 이미지]</span>}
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
        {r.label && <span className="release-k">{r.label}</span>}
        <h3 className="release-t serif">{r.title || "신곡"}</h3>
        {hasPreview && <p className="release-hint">자켓을 누르면 1분 미리 들을 수 있어요.</p>}
        <div>
          <a className="btn" href={r.url} target="_blank" rel="noopener" onClick={() => recordClick("신곡")}>
            전곡 듣기
          </a>
        </div>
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
