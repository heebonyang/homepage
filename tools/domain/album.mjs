// 0집 소개 문구(settings/albumPage 의 album·hero) 읽기만 — 검토용
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { readFileSync } from "node:fs";
const sa = JSON.parse(readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, "utf8"));
initializeApp({ credential: cert(sa), projectId: sa.project_id });
const d = (await getFirestore().doc("settings/albumPage").get()).data() ?? {};
console.log(JSON.stringify({ hero: d.hero, album: { ...d.album, coverImage: d.album?.coverImage ? "(이미지)" : "" } }, null, 2));
