"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bytes, collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, where, writeBatch } from "firebase/firestore/lite";
import type { FirebaseServices } from "../firebase";
import {
  CHUNK_BYTES,
  DISC_AUDIO,
  DISC_COL,
  DISC_TYPES,
  discLabels,
  dotDate,
  emptyDisc,
  loadDiscPreview,
  loadDiscs,
  mmss,
  TYPE_LABEL,
  type Disc,
} from "../discography";
import { AUDIO_COL, RELEASE_DOC } from "../release";
import { resizeCover } from "./AlbumPageEditor";
import { makePreview, parseTime } from "./audioPreview";

// 디스코그래피: 정규 / EP / 디지털 싱글. 번호(○번째)는 발매일 순서로 자동
const inputClass = "w-full rounded-lg border border-stone-300 bg-white px-3 py-2 focus:outline-none focus:border-stone-900";
const errText = (err: unknown) =>
  (err as { code?: string })?.code === "permission-denied"
    ? "이 계정에는 저장 권한이 없어요. 관리자 구글 계정으로 로그인했는지 확인해 주세요."
    : "저장하지 못했어요. 잠시 후 다시 시도해 주세요.";

// 예전 '곡 홍보'(settings/release)에 넣어 둔 신곡을 디스코그래피 첫 항목으로 옮김 (비어 있을 때 한 번)
async function migrateRelease(fb: FirebaseServices) {
  const r = (await getDoc(doc(fb.db, ...RELEASE_DOC))).data();
  if (!r?.title && !r?.url) return false;
  const ref = doc(collection(fb.db, DISC_COL));
  let previewChunks = 0;
  const ver = Date.now();
  if (r.previewChunks) {
    const parts = (await getDocs(collection(fb.db, AUDIO_COL))).docs
      .map((d) => ({ i: Number(d.id), ...(d.data() as { v: number; data: Bytes }) }))
      .filter((p) => p.v === r.previewVer && p.i < r.previewChunks);
    if (parts.length === r.previewChunks) {
      const batch = writeBatch(fb.db);
      for (const p of parts) batch.set(doc(fb.db, DISC_AUDIO, `${ref.id}_${p.i}`), { item: ref.id, i: p.i, v: ver, data: p.data });
      await batch.commit();
      previewChunks = parts.length;
    }
  }
  await setDoc(ref, {
    ...emptyDisc(),
    type: "single",
    title: r.title ?? "",
    date: "2026-12-16",
    url: r.url ?? "",
    cover: r.cover ?? "",
    previewChunks,
    previewVer: previewChunks ? ver : 0,
    previewStart: r.previewStart ?? 0,
    previewFile: r.previewFile ?? "",
  });
  return true;
}

export default function DiscographyManager({ fb }: { fb: FirebaseServices }) {
  const [discs, setDiscs] = useState<Disc[] | null>(null);
  const [editing, setEditing] = useState<Disc | null>(null);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    try {
      let ds = await loadDiscs(fb.db);
      if (!ds.length && (await migrateRelease(fb).catch(() => false))) ds = await loadDiscs(fb.db);
      setDiscs(ds);
    } catch {
      setError("불러오지 못했어요. 새로고침해 주세요.");
    }
  }, [fb]);
  useEffect(() => {
    reload();
  }, [reload]);

  if (error) return <p className="mt-8 text-red-700">{error}</p>;
  if (!discs) return <p className="mt-8 text-stone-400">불러오는 중…</p>;
  if (editing)
    return (
      <DiscEditor
        fb={fb}
        disc={editing}
        others={discs.filter((d) => d.id !== editing.id)}
        onDone={() => {
          setEditing(null);
          reload();
        }}
      />
    );

  const labels = discLabels(discs);
  return (
    <div className="mt-8 grid max-w-2xl gap-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-stone-500">홈페이지 음원 칸에 보여요. ‘○번째’는 종류별 발매일 순서로 자동으로 붙어요.</p>
        <button type="button" className="rounded-full bg-stone-900 px-5 py-2 text-sm font-medium text-white" onClick={() => setEditing({ ...emptyDisc(), id: "" })}>
          + 새 발매
        </button>
      </div>
      {DISC_TYPES.map((t) => {
        const list = discs.filter((d) => d.type === t);
        return (
          <section key={t} className="grid gap-2">
            <h3 className="text-sm font-bold text-stone-900">
              {TYPE_LABEL[t]} <span className="font-normal text-stone-400">{list.length}</span>
            </h3>
            {list.length === 0 ? (
              <p className="text-sm text-stone-400">아직 없어요.</p>
            ) : (
              <ul className="divide-y divide-stone-100 rounded-2xl border border-stone-200 bg-white">
                {list.map((d) => (
                  <li key={d.id}>
                    <button type="button" onClick={() => setEditing(d)} className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-stone-50">
                      {d.cover ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={d.cover} alt="" className="h-14 w-14 flex-none rounded object-cover" />
                      ) : (
                        <span className="h-14 w-14 flex-none rounded border border-dashed border-stone-300" />
                      )}
                      <span className="grid min-w-0 flex-1">
                        <span className="text-xs text-stone-500">{labels[d.id]}</span>
                        <span className="truncate font-medium text-stone-900">{d.title || "(제목 없음)"}</span>
                        <span className="text-xs text-stone-400">
                          {dotDate(d.date) || "발매일 없음"}
                          {d.previewChunks ? " · 미리듣기 있음" : ""}
                        </span>
                      </span>
                      <span className="text-sm text-stone-400">수정</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

function DiscEditor({ fb, disc, others, onDone }: { fb: FirebaseServices; disc: Disc; others: Disc[]; onDone: () => void }) {
  const [d, setD] = useState<Disc>(disc);
  const [file, setFile] = useState<File | null>(null);
  const [fileUrl, setFileUrl] = useState("");
  const [start, setStart] = useState(mmss(disc.previewStart));
  const [preview, setPreview] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const orig = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    if (disc.id && disc.previewChunks)
      loadDiscPreview(fb.db, disc)
        .then((b) => b && setPreviewUrl(URL.createObjectURL(b)))
        .catch(() => {});
  }, [fb, disc]);

  const set = (p: Partial<Disc>) => setD({ ...d, ...p });
  const label = d.date ? discLabels([...others, { ...d, id: "__me" }])["__me"] : "";

  const pickFile = (f: File | undefined) => {
    if (!f) return;
    if (fileUrl) URL.revokeObjectURL(fileUrl);
    setFile(f);
    setFileUrl(URL.createObjectURL(f));
    setPreview(null);
  };

  const build = async () => {
    if (!file) return;
    const s = parseTime(start);
    if (!Number.isFinite(s) || s < 0) return setError("시작 지점을 1:05 처럼 적어 주세요.");
    setBusy("1분 미리듣기를 만드는 중…");
    setError("");
    try {
      const b = await makePreview(file, s);
      setPreview(b);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(URL.createObjectURL(b));
    } catch {
      setError("이 파일은 읽지 못했어요. mp3 · m4a · wav 파일로 다시 올려 주세요.");
    } finally {
      setBusy("");
    }
  };

  const removeAudio = async (id: string, keepVer?: number) => {
    const snap = await getDocs(query(collection(fb.db, DISC_AUDIO), where("item", "==", id)));
    await Promise.all(snap.docs.filter((x) => x.data().v !== keepVer).map((x) => deleteDoc(x.ref)));
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!d.title.trim()) return setError("제목을 적어 주세요.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return setError("발매일을 골라 주세요. 번호를 매기는 기준이에요.");
    if (d.url && !/^https:\/\//.test(d.url)) return setError("링크는 https:// 로 시작해야 해요.");
    setBusy("저장하는 중…");
    setError("");
    try {
      const ref = d.id ? doc(fb.db, DISC_COL, d.id) : doc(collection(fb.db, DISC_COL));
      let next: Disc = { ...d, id: ref.id, title: d.title.trim() };
      if (preview && file) {
        const bytes = new Uint8Array(await preview.arrayBuffer());
        const ver = Date.now();
        const n = Math.ceil(bytes.length / CHUNK_BYTES);
        const batch = writeBatch(fb.db);
        for (let i = 0; i < n; i++)
          batch.set(doc(fb.db, DISC_AUDIO, `${ref.id}_${i}`), { item: ref.id, i, v: ver, data: Bytes.fromUint8Array(bytes.subarray(i * CHUNK_BYTES, (i + 1) * CHUNK_BYTES)) });
        await batch.commit();
        next = { ...next, previewChunks: n, previewVer: ver, previewStart: parseTime(start), previewFile: file.name };
      }
      const { id: _id, ...data } = next;
      void _id;
      await setDoc(ref, data);
      if (next.previewVer !== disc.previewVer || !next.previewChunks) await removeAudio(ref.id, next.previewChunks ? next.previewVer : undefined);
      onDone();
    } catch (err) {
      setError(errText(err));
      setBusy("");
    }
  };

  const remove = async () => {
    if (!confirm(`'${d.title || "이 발매"}'를 지울까요? 되돌릴 수 없어요.`)) return;
    setBusy("지우는 중…");
    try {
      await removeAudio(d.id);
      await deleteDoc(doc(fb.db, DISC_COL, d.id));
      onDone();
    } catch (err) {
      setError(errText(err));
      setBusy("");
    }
  };

  return (
    <form onSubmit={save} className="mt-8 grid max-w-2xl gap-6">
      <div className="flex items-center justify-between">
        <button type="button" onClick={onDone} className="text-sm text-stone-500 hover:text-stone-900">
          ← 목록
        </button>
        {label && <span className="text-sm text-stone-500">홈페이지 표시: {label}</span>}
      </div>

      <section className="grid gap-4 rounded-2xl border border-stone-200 bg-white p-5">
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="종류">
          {DISC_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={d.type === t}
              onClick={() => set({ type: t })}
              className={`rounded-full px-4 py-1.5 text-sm ${d.type === t ? "bg-stone-900 text-white" : "border border-stone-300 text-stone-600"}`}
            >
              {TYPE_LABEL[t]}
            </button>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
          <label className="grid gap-1.5">
            <span className="text-sm text-stone-600">제목</span>
            <input className={inputClass} value={d.title} onChange={(e) => set({ title: e.target.value })} />
          </label>
          <label className="grid gap-1.5">
            <span className="text-sm text-stone-600">발매일</span>
            <input className={inputClass} type="date" value={d.date} onChange={(e) => set({ date: e.target.value })} />
          </label>
        </div>
        <label className="grid gap-1.5">
          <span className="text-sm text-stone-600">
            전곡 듣기 링크 <span className="text-stone-400">링크샐러드 등 https://… · 비우면 버튼 숨김</span>
          </span>
          <input className={inputClass} type="url" value={d.url} onChange={(e) => set({ url: e.target.value })} />
        </label>
      </section>

      <section className="grid gap-3 rounded-2xl border border-stone-200 bg-white p-5">
        <h3 className="font-bold text-stone-900">자켓</h3>
        <div className="flex flex-wrap items-center gap-4">
          {d.cover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={d.cover} alt="자켓 미리보기" className="h-28 w-28 rounded-lg border border-stone-200 object-cover" />
          ) : (
            <div className="grid h-28 w-28 place-items-center rounded-lg border border-dashed border-stone-300 text-xs text-stone-400">자켓 없음</div>
          )}
          <input
            type="file"
            accept="image/*"
            className="text-sm"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) set({ cover: await resizeCover(f).catch(() => d.cover) });
            }}
          />
        </div>
      </section>

      <section className="grid gap-4 rounded-2xl border border-stone-200 bg-white p-5">
        <label className="grid gap-1.5">
          <span className="text-sm text-stone-600">
            수록곡 <span className="text-stone-400">한 줄에 한 곡 · 싱글이면 비워도 돼요</span>
          </span>
          <textarea className={`${inputClass} resize-y`} rows={4} value={d.tracks} onChange={(e) => set({ tracks: e.target.value })} />
        </label>
        <label className="grid gap-1.5">
          <span className="text-sm text-stone-600">크레딧</span>
          <textarea
            className={`${inputClass} resize-y`}
            rows={6}
            placeholder={"작사 양희본\n작곡 양희본\n편곡 …\n믹스 …\n마스터링 …"}
            value={d.credits}
            onChange={(e) => set({ credits: e.target.value })}
          />
        </label>
      </section>

      <section className="grid gap-3 rounded-2xl border border-stone-200 bg-white p-5">
        <h3 className="font-bold text-stone-900">1분 미리듣기</h3>
        <p className="text-sm text-stone-500">음원 파일을 올리고 시작 지점을 정하면 그 부분 1분만 잘라서 저장해요. 원본 전체는 올라가지 않아요.</p>
        {previewUrl && !preview && d.previewChunks > 0 && (
          <div className="grid gap-1 rounded-lg bg-stone-50 p-3">
            <span className="text-sm text-stone-600">
              지금 미리듣기 · {d.previewFile || "음원"} {mmss(d.previewStart)}부터
            </span>
            <audio controls src={previewUrl} className="w-full" />
            <button type="button" className="justify-self-start text-sm text-stone-500 underline" onClick={() => set({ previewChunks: 0, previewFile: "", previewStart: 0 })}>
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
                <input className="w-24 rounded-lg border border-stone-300 bg-white px-3 py-2 tabular-nums" value={start} onChange={(e) => setStart(e.target.value)} placeholder="1:05" />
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
                <span className="text-sm text-violet-900">새 미리듣기 ({start}부터 1분) · 저장해야 홈페이지에 반영돼요</span>
                <audio controls src={previewUrl} className="w-full" />
              </div>
            )}
          </div>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={!!busy} className="rounded-full bg-stone-900 px-6 py-2.5 font-medium text-white disabled:opacity-50">
          저장
        </button>
        {d.id && (
          <button type="button" disabled={!!busy} onClick={remove} className="text-sm text-red-600 hover:underline">
            지우기
          </button>
        )}
        {busy && <span className="text-sm text-stone-500">{busy}</span>}
        {!busy && error && <span className="text-sm text-red-700">{error}</span>}
      </div>
    </form>
  );
}
