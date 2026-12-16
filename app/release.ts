"use client";
import { Bytes, collection, doc, getDoc, getDocs, type Firestore } from "firebase/firestore/lite";

// 곡 홍보 (관리자 '곡 홍보' 탭 → settings/release). 홈페이지 음원 칸 맨 위 카드.
// 미리듣기 음원은 1분짜리 MP3 로 잘라서 releaseAudio/0, 1, … 에 나눠 저장 (Firestore 문서 하나 1MB 제한)
export type Release = {
  label: string;
  title: string;
  url: string;
  cover: string; // 자켓 (data:image/jpeg, 최대 800px)
  previewChunks: number; // releaseAudio 조각 수 (0 이면 미리듣기 없음)
  previewStart: number; // 원곡에서 몇 초부터 잘랐는지 (관리자 표시용)
  previewFile: string; // 올린 원본 파일 이름 (관리자 표시용)
  previewVer: number; // 바뀔 때마다 새 숫자 (홈페이지가 옛 조각과 섞지 않도록)
};

export const RELEASE_DOC = ["settings", "release"] as const;
export const AUDIO_COL = "releaseAudio";
export const CHUNK_BYTES = 600_000;

export const DEFAULT_RELEASE: Release = {
  label: "NEW",
  title: "Day 3",
  url: "https://linksalad.net/VNrVeEeJzf",
  cover: "",
  previewChunks: 0,
  previewStart: 0,
  previewFile: "",
  previewVer: 0,
};

export async function loadRelease(db: Firestore): Promise<Release> {
  const snap = await getDoc(doc(db, ...RELEASE_DOC));
  return { ...DEFAULT_RELEASE, ...(snap.data() as Partial<Release> | undefined) };
}

// 조각을 모아 MP3 Blob 으로. 조각 수가 안 맞으면(저장 중 등) null
export async function loadPreviewBlob(db: Firestore, r: Release): Promise<Blob | null> {
  if (!r.previewChunks) return null;
  const snap = await getDocs(collection(db, AUDIO_COL));
  const parts = snap.docs
    .map((d) => ({ i: Number(d.id), v: d.data().v as number, data: d.data().data as Bytes }))
    .filter((p) => p.v === r.previewVer && p.i < r.previewChunks)
    .sort((a, b) => a.i - b.i);
  if (parts.length !== r.previewChunks) return null;
  return new Blob(
    parts.map((p) => p.data.toUint8Array() as Uint8Array<ArrayBuffer>),
    { type: "audio/mpeg" },
  );
}

export const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
