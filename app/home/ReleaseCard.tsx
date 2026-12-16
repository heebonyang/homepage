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

  const R = 22;
  const C = 2 * Math.PI * R;

  return (
    <div className="release" ref={box}>
      {(r.cover || hasPreview) && (
        <button
          type="button"
          className={`release-cover${r.cover ? "" : " nocover"}`}
          onClick={hasPreview ? toggle : undefined}
          disabled={!hasPreview}
          aria-label={hasPreview ? (state === "playing" ? "미리듣기 멈춤" : `${r.title} 1분 미리듣기`) : `${r.title} 자켓`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {r.cover && <img src={r.cover} alt="" />}
          {hasPreview && (
            <span className={`release-play ${state}`} aria-hidden>
              <svg viewBox="0 0 52 52" width="52" height="52">
                <circle cx="26" cy="26" r={R} fill="rgba(0,0,0,.45)" />
                {state !== "idle" && (
                  <circle cx="26" cy="26" r={R} fill="none" stroke="#fff" strokeWidth="3" strokeDasharray={C} strokeDashoffset={C * (1 - prog)} transform="rotate(-90 26 26)" />
                )}
                {state === "playing" ? (
                  <g fill="#fff">
                    <rect x="19" y="17" width="5" height="18" rx="1" />
                    <rect x="28" y="17" width="5" height="18" rx="1" />
                  </g>
                ) : state === "loading" ? (
                  <circle cx="26" cy="26" r="4" fill="#fff" className="release-dot" />
                ) : (
                  <path d="M21 16.5v19l15-9.5z" fill="#fff" />
                )}
              </svg>
            </span>
          )}
        </button>
      )}
      <a className="release-body" href={r.url} target="_blank" rel="noopener" onClick={() => recordClick("신곡")}>
        <span className="release-top">
          {r.label && <span className="release-k">{r.label}</span>}
          {hasPreview && <span className="release-hint">{state === "idle" ? "자켓을 눌러 1분 미리듣기" : "1분 미리듣기"}</span>}
        </span>
        <span className="release-t serif">{r.title || "신곡 듣기"}</span>
        <span className="release-go">전곡 듣기 →</span>
      </a>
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
