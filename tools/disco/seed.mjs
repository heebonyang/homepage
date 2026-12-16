// 디스코그래피 처음 채우기 (검색으로 찾은 발매 정보). 같은 제목이 이미 있으면 건너뜀 → 여러 번 돌려도 안전
// Day 3 은 예전 '곡 홍보'(settings/release)의 자켓 · 링크 · 미리듣기를 그대로 옮김
import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

initializeApp({ credential: applicationDefault(), projectId: "heebonyang" });
const db = getFirestore();

const base = { url: "", cover: "", tracks: "", credits: "", previewChunks: 0, previewVer: 0, previewStart: 0, previewFile: "" };
const items = [
  { type: "single", title: "맑은 태양", date: "2023-05-09", credits: "Bon & J1 (본 앤 제이원)" },
  { type: "single", title: "사랑은", date: "2023-08-05" },
  { type: "single", title: "If I get you", date: "2023-11-08" },
  { type: "ep", title: "언젠가", date: "2023-11-25" },
  { type: "ep", title: "흐름", date: "2024-08-22" },
  { type: "single", title: "마음 속엔 남아있겠지", date: "2025-02-05" },
];

const norm = (s) => String(s ?? "").replace(/\s+/g, "").toLowerCase();
const existing = new Map((await db.collection("discography").get()).docs.map((d) => [norm(d.data().title), d.id]));

for (const it of items) {
  if (existing.has(norm(it.title))) {
    console.log("skip (exists):", it.title);
    continue;
  }
  await db.collection("discography").add({ ...base, ...it });
  console.log("added:", it.type, it.date, it.title);
}

if (!existing.has(norm("Day 3"))) {
  const r = (await db.doc("settings/release").get()).data() ?? {};
  const ref = db.collection("discography").doc();
  let previewChunks = 0;
  const ver = Date.now();
  if (r.previewChunks) {
    const parts = (await db.collection("releaseAudio").get()).docs
      .map((d) => ({ i: Number(d.id), ...d.data() }))
      .filter((p) => p.v === r.previewVer && p.i < r.previewChunks);
    if (parts.length === r.previewChunks) {
      for (const p of parts) await db.doc(`discAudio/${ref.id}_${p.i}`).set({ item: ref.id, i: p.i, v: ver, data: p.data });
      previewChunks = parts.length;
    }
  }
  await ref.set({
    ...base,
    type: "single",
    title: r.title || "Day 3",
    date: "2026-12-16",
    url: r.url || "https://linksalad.net/VNrVeEeJzf",
    cover: r.cover || "",
    previewChunks,
    previewVer: previewChunks ? ver : 0,
    previewStart: r.previewStart || 0,
    previewFile: r.previewFile || "",
  });
  console.log("added: single 2026-12-16 Day 3 (cover:", !!r.cover, "preview chunks:", previewChunks, ")");
} else console.log("skip (exists): Day 3");

const all = (await db.collection("discography").get()).docs.map((d) => d.data()).sort((a, b) => a.date.localeCompare(b.date));
console.log("now:", all.map((d) => `${d.date} ${d.type} ${d.title}`).join(" | "));
