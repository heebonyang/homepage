"use client";
import { useEffect, useRef, useState } from "react";
import { Bytes, collection, deleteDoc, doc, getDocs, setDoc, writeBatch } from "firebase/firestore/lite";
import type { FirebaseServices } from "../firebase";
import { AUDIO_COL, CHUNK_BYTES, loadPreviewBlob, loadRelease, mmss, RELEASE_DOC, type Release } from "../release";
import { resizeCover } from "./AlbumPageEditor";

// 곡 홍보: 홈페이지 음원 칸 맨 위 카드 (제목 · 링크 · 자켓 · 1분 미리듣기)
const PREVIEW_SEC = 60;
const inputClass = "w-full rounded-lg border border-stone-300 bg-white px-3 py-2 focus:outline-none focus:border-stone-900";

// 올린 음원에서 start 초부터 1분을 잘라 MP3(128kbps)로 다시 만듦. 앞뒤는 살짝 페이드
async function makePreview(file: File, start: number): Promise<Blob> {
  const { Mp3Encoder } = await import("@breezystack/lamejs");
  const rate = 44100;
  const ctx = new OfflineAudioContext(2, rate, rate);
  const buf = await ctx.decodeAudioData(await file.arrayBuffer());
  const from = Math.min(Math.floor(start * rate), Math.max(0, buf.length - rate));
  const len = Math.min(PREVIEW_SEC * rate, buf.length - from);
  const chan = (c: number) => buf.getChannelData(Math.min(c, buf.numberOfChannels - 1)).subarray(from, from + len);
  const L = chan(0);
  const R = chan(1);
  const fadeIn = rate * 0.4;
  const fadeOut = rate * 2.5;
  const toPcm = (x: Float32Array) => {
    const out = new Int16Array(len);
    for (let i = 0; i < len; i++) {
      const g = Math.min(1, i / fadeIn, (len - i) / fadeOut);
      const v = Math.max(-1, Math.min(1, x[i] * g));
      out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
    }
    return out;
  };
  const l = toPcm(L);
  const r = toPcm(R);
  const enc = new Mp3Encoder(2, rate, 128);
  const parts: Uint8Array[] = [];
  for (let i = 0; i < len; i += 1152 * 20) {
    for (let j = i; j < Math.min(len, i + 1152 * 20); j += 1152) {
      const m = enc.encodeBuffer(l.subarray(j, j + 1152), r.subarray(j, j + 1152));
      if (m.length) parts.push(new Uint8Array(m));
    }
    await new Promise((res) => setTimeout(res, 0)); // 화면 멈추지 않게
  }
  const end = enc.flush();
  if (end.length) parts.push(new Uint8Array(end));
  return new Blob(parts as Uint8Array<ArrayBuffer>[], { type: "audio/mpeg" });
}

const parseTime = (s: string) => {
  const m = s.trim().match(/^(\d+)(?::(\d{1,2}))?$/);
  if (!m) return NaN;
  return m[2] === undefined ? Number(m[1]) : Number(m[1]) * 60 + Number(m[2]);
};

export default function ReleaseManager({ fb }: { fb: FirebaseServices }) {
  const [draft, setDraft] = useState<Release | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileUrl, setFileUrl] = useState("");
  const [start, setStart] = useState("0:00");
  const [preview, setPreview] = useState<Blob | null>(null); // 새로 만든(아직 저장 전) 미리듣기
  const [previewUrl, setPreviewUrl] = useState("");
  const [busy, setBusy] = useState("");
  const [status, setStatus] = useState<"idle" | "saved" | "error">("idle");
  const [error, setError] = useState("");
  const orig = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    loadRelease(fb.db)
      .then(async (r) => {
        setDraft(r);
        setStart(mmss(r.previewStart));
        const b = await loadPreviewBlob(fb.db, r).catch(() => null);
        if (b) setPreviewUrl(URL.createObjectURL(b));
      })
      .catch(() => setError("불러오지 못했어요. 새로고침해 주세요."));
  }, [fb]);

  if (!draft) return <p className="mt-8 text-stone-400">{error || "불러오는 중…"}</p>;
  const set = (p: Partial<Release>) => {
    setDraft({ ...draft, ...p });
    setStatus("idle");
  };

  const pickFile = (f: File | undefined) => {
    if (!f) return;
    if (fileUrl) URL.revokeObjectURL(fileUrl);
    setFile(f);
    setFileUrl(URL.createObjectURL(f));
    setPreview(null);
    setStatus("idle");
  };

  const build = async () => {
    if (!file) return;
    const s = parseTime(start);
    if (!Number.isFinite(s) || s < 0) return setError("시작 지점을 1:05 처럼 적어 주세요."), setStatus("error");
    setBusy("1분 미리듣기를 만드는 중…");
    setError("");
    try {
      const b = await makePreview(file, s);
      setPreview(b);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(URL.createObjectURL(b));
      setStatus("idle");
    } catch {
      setError("이 파일은 읽지 못했어요. mp3 · m4a · wav 파일로 다시 올려 주세요.");
      setStatus("error");
    } finally {
      setBusy("");
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("저장하는 중…");
    setError("");
    try {
      let next = draft;
      if (preview && file) {
        const bytes = new Uint8Array(await preview.arrayBuffer());
        const ver = Date.now();
        const n = Math.ceil(bytes.length / CHUNK_BYTES);
        const batch = writeBatch(fb.db);
        for (let i = 0; i < n; i++) {
          batch.set(doc(fb.db, AUDIO_COL, String(i)), { v: ver, data: Bytes.fromUint8Array(bytes.subarray(i * CHUNK_BYTES, (i + 1) * CHUNK_BYTES)) });
        }
        await batch.commit();
        next = { ...draft, previewChunks: n, previewVer: ver, previewStart: parseTime(start), previewFile: file.name };
      }
      await setDoc(doc(fb.db, ...RELEASE_DOC), next);
      // 남은 옛 조각 정리
      if (next.previewChunks !== draft.previewChunks || next.previewVer !== draft.previewVer) {
        const all = await getDocs(collection(fb.db, AUDIO_COL));
        await Promise.all(all.docs.filter((d) => Number(d.id) >= next.previewChunks || d.data().v !== next.previewVer).map((d) => deleteDoc(d.ref)));
      }
      setDraft(next);
      setPreview(null);
      setFile(null);
      setStatus("saved");
    } catch (err) {
      const code = (err as { code?: string })?.code;
      setError(code === "permission-denied" ? "이 계정에는 저장 권한이 없어요. 관리자 구글 계정으로 로그인했는지 확인해 주세요." : "저장하지 못했어요. 잠시 후 다시 시도해 주세요.");
      setStatus("error");
    } finally {
      setBusy("");
    }
  };

  const removePreview = () => {
    set({ previewChunks: 0, previewFile: "", previewStart: 0 });
    setPreview(null);
    setFile(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl("");
  };

  return (
    <form onSubmit={save} className="mt-8 grid gap-6 max-w-2xl">
      <p className="text-sm text-stone-500">
        홈페이지 음원 칸 맨 위에 크게 보이는 신곡 카드예요. 자켓을 누르면 1분 미리듣기가 나와요. 듣기 링크를 비우면 카드가 숨겨져요.
      </p>

      <section className="grid gap-4 rounded-2xl border border-stone-200 bg-white p-5">
        <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
          <label className="grid gap-1.5">
            <span className="text-sm text-stone-600">작은 표시</span>
            <input className={inputClass} value={draft.label} onChange={(e) => set({ label: e.target.value })} placeholder="NEW" />
          </label>
          <label className="grid gap-1.5">
            <span className="text-sm text-stone-600">곡 제목</span>
            <input className={inputClass} value={draft.title} onChange={(e) => set({ title: e.target.value })} />
          </label>
        </div>
        <label className="grid gap-1.5">
          <span className="text-sm text-stone-600">
            전곡 듣기 링크 <span className="text-stone-400">링크샐러드 등 https://…</span>
          </span>
          <input className={inputClass} type="url" value={draft.url} onChange={(e) => set({ url: e.target.value })} />
        </label>
      </section>

      <section className="grid gap-3 rounded-2xl border border-stone-200 bg-white p-5">
        <h3 className="font-bold text-stone-900">자켓</h3>
        <div className="flex flex-wrap items-center gap-4">
          {draft.cover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={draft.cover} alt="자켓 미리보기" className="h-28 w-28 rounded-lg border border-stone-200 object-cover" />
          ) : (
            <div className="grid h-28 w-28 place-items-center rounded-lg border border-dashed border-stone-300 text-xs text-stone-400">자켓 없음</div>
          )}
          <div className="grid gap-2">
            <input
              type="file"
              accept="image/*"
              className="text-sm"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) set({ cover: await resizeCover(f).catch(() => draft.cover) });
              }}
            />
            {draft.cover && (
              <button type="button" className="justify-self-start text-sm text-stone-500 underline" onClick={() => set({ cover: "" })}>
                자켓 빼기
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="grid gap-3 rounded-2xl border border-stone-200 bg-white p-5">
        <h3 className="font-bold text-stone-900">1분 미리듣기</h3>
        <p className="text-sm text-stone-500">음원 파일을 올리고 시작 지점을 정하면, 그 부분 1분만 잘라서 저장해요. 원본 전체는 올라가지 않아요.</p>

        {previewUrl && !preview && (
          <div className="grid gap-1 rounded-lg bg-stone-50 p-3">
            <span className="text-sm text-stone-600">
              지금 홈페이지 미리듣기 · {draft.previewFile || "음원"} {mmss(draft.previewStart)}부터
            </span>
            <audio controls src={previewUrl} className="w-full" />
            <button type="button" className="justify-self-start text-sm text-stone-500 underline" onClick={removePreview}>
              미리듣기 빼기
            </button>
          </div>
        )}

        <input type="file" accept="audio/*,.mp3,.m4a,.wav,.aac,.flac" className="text-sm" onChange={(e) => pickFile(e.target.files?.[0])} />

        {file && (
          <div className="grid gap-3">
            <audio ref={orig} controls src={fileUrl} className="w-full" />
            <div className="flex flex-wrap items-end gap-3">
              <label className="grid gap-1.5">
                <span className="text-sm text-stone-600">시작 지점</span>
                <input className={`${inputClass} w-28 tabular-nums`} value={start} onChange={(e) => setStart(e.target.value)} placeholder="1:05" />
              </label>
              <button type="button" className="rounded-full border border-stone-300 px-4 py-2 text-sm" onClick={() => orig.current && setStart(mmss(orig.current.currentTime))}>
                지금 재생 위치로
              </button>
              <button type="button" disabled={!!busy} className="rounded-full bg-stone-900 px-4 py-2 text-sm text-white disabled:opacity-50" onClick={build}>
                1분 잘라 들어보기
              </button>
            </div>
            {preview && previewUrl && (
              <div className="grid gap-1 rounded-lg bg-violet-50 p-3">
                <span className="text-sm text-violet-900">새 미리듣기 ({start}부터 1분) · 아래 저장을 눌러야 홈페이지에 반영돼요</span>
                <audio controls src={previewUrl} className="w-full" />
              </div>
            )}
          </div>
        )}
      </section>

      <div className="flex items-center gap-4">
        <button type="submit" disabled={!!busy} className="rounded-full bg-stone-900 px-6 py-2.5 font-medium text-white disabled:opacity-50">
          저장
        </button>
        {busy && <span className="text-sm text-stone-500">{busy}</span>}
        {!busy && status === "saved" && <span className="text-sm text-green-700">저장했어요. 홈페이지를 새로고침하면 보여요.</span>}
        {!busy && error && <span className="text-sm text-red-700">{error}</span>}
      </div>
    </form>
  );
}
