"use client";
import { Bytes, collection, getDocs, query, where, type Firestore } from "firebase/firestore/lite";

// 디스코그래피 (관리자 '디스코그래피' 탭 → discography/{id}). 홈페이지 음원 칸.
// 미리듣기는 1분 MP3 를 discAudio 에 조각으로 저장 (Firestore 문서 하나 1MB 제한)
export type DiscType = "album" | "ep" | "single";
export const DISC_TYPES: DiscType[] = ["album", "ep", "single"];
export const TYPE_LABEL: Record<DiscType, string> = { album: "정규", ep: "EP", single: "디지털 싱글" };
const TYPE_FULL: Record<DiscType, string> = { album: "정규 앨범", ep: "EP", single: "디지털 싱글" };

export type Disc = {
  id: string;
  type: DiscType;
  title: string;
  date: string; // 발매일 YYYY-MM-DD (번호 매기는 기준)
  url: string; // 전곡 듣기 링크
  cover: string; // data:image/jpeg (최대 800px)
  tracks: string; // 수록곡 (한 줄에 한 곡)
  credits: string; // 크레딧 (자유롭게)
  previewChunks: number;
  previewVer: number;
  previewStart: number;
  previewFile: string;
};

export const DISC_COL = "discography";
export const DISC_AUDIO = "discAudio";
export const CHUNK_BYTES = 600_000;

export const emptyDisc = (): Omit<Disc, "id"> => ({
  type: "single",
  title: "",
  date: "",
  url: "",
  cover: "",
  tracks: "",
  credits: "",
  previewChunks: 0,
  previewVer: 0,
  previewStart: 0,
  previewFile: "",
});

export async function loadDiscs(db: Firestore): Promise<Disc[]> {
  const snap = await getDocs(collection(db, DISC_COL));
  return sortDiscs(snap.docs.map((d) => ({ ...emptyDisc(), ...(d.data() as Partial<Disc>), id: d.id })));
}

// 최신 발매가 먼저 (날짜 없는 건 맨 뒤)
export const sortDiscs = (ds: Disc[]) => [...ds].sort((a, b) => (b.date || "0").localeCompare(a.date || "0") || a.title.localeCompare(b.title));

// 한국어 서수: 1 첫, 2 두, … 10 열, 11 열한, 20 스무, 21 스물한 …
export function ordinalKo(n: number) {
  if (n === 1) return "첫";
  if (n === 20) return "스무";
  const ones = ["", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉"];
  const tens = ["", "열", "스물", "서른", "마흔", "쉰", "예순", "일흔", "여든", "아흔"];
  return n < 100 ? tens[Math.floor(n / 10)] + ones[n % 10] : String(n);
}

// 종류별로 발매일 순서대로 번호: "다섯 번째 디지털 싱글"
export function discLabels(ds: Disc[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const t of DISC_TYPES) {
    ds.filter((d) => d.type === t)
      .sort((a, b) => (a.date || "9").localeCompare(b.date || "9"))
      .forEach((d, i) => (out[d.id] = `${ordinalKo(i + 1)} 번째 ${TYPE_FULL[t]}`));
  }
  return out;
}

export const dotDate = (d: string) => (d ? d.replaceAll("-", ". ") : "");

export async function loadDiscPreview(db: Firestore, d: Disc): Promise<Blob | null> {
  if (!d.previewChunks) return null;
  const snap = await getDocs(query(collection(db, DISC_AUDIO), where("item", "==", d.id)));
  const parts = snap.docs
    .map((x) => x.data() as { i: number; v: number; data: Bytes })
    .filter((p) => p.v === d.previewVer && p.i < d.previewChunks)
    .sort((a, b) => a.i - b.i);
  if (parts.length !== d.previewChunks) return null;
  return new Blob(
    parts.map((p) => p.data.toUint8Array() as Uint8Array<ArrayBuffer>),
    { type: "audio/mpeg" },
  );
}

export const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
