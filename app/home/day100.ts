"use client";
import { useEffect, useState } from "react";

// Day 100 앱(nonalcohol-f1fe7.web.app, Firebase 프로젝트 nonalcohol-f1fe7)의 기록을 읽기만 함
//   challenge/main : { records: [{date, sober: "O" | "X"}], lives: { "YYYY-MM-DD": { url } } }
// 홈페이지에는 라이브 이야기만 보여 줌: DAY 번호 · 라이브 횟수 · 오늘 쉬는 날인지 · 다시보기 링크
// (금주 기록 자체는 보여 주지 않음. 쉼표 찍은 날 = "오늘은 쉬어 가요")
const DOC_URL =
  "https://firestore.googleapis.com/v1/projects/nonalcohol-f1fe7/databases/(default)/documents/challenge/main?key=AIzaSyCE7iN5FD2d8HegeNx0BQt6Af935k4_yjI";
export const DAY100_START = "2026-12-14";
export const DAY100_DAYS = 100;

export type Replay = { date: string; day: number; url: string };
export type Day100 = { day: number; liveCount: number; restToday: boolean; replays: Replay[] };

type FsValue = { stringValue?: string; mapValue?: { fields?: Record<string, FsValue> }; arrayValue?: { values?: FsValue[] } };
const str = (v?: FsValue) => v?.stringValue ?? "";
const fields = (v?: FsValue) => v?.mapValue?.fields ?? {};

const DAY_MS = 86400000;
const kstYmd = (ms: number) => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
const dayOf = (ymd: string) => Math.round((Date.parse(ymd) - Date.parse(DAY100_START)) / DAY_MS) + 1;
const endYmd = new Date(Date.parse(DAY100_START) + (DAY100_DAYS - 1) * DAY_MS).toISOString().slice(0, 10);

function parse(json: { fields?: Record<string, FsValue> }, now: number): Day100 {
  const f = json.fields ?? {};
  const today = kstYmd(now);
  const restToday = (f.records?.arrayValue?.values ?? []).some((r) => {
    const x = fields(r);
    return str(x.date) === today && str(x.sober) === "X";
  });
  const lives = fields(f.lives);
  const dates = Object.keys(lives).filter((d) => d >= DAY100_START && d <= endYmd).sort();
  const replays = dates
    .map((d) => ({ date: d, day: dayOf(d), url: str(fields(lives[d]).url) }))
    .filter((r) => /^https?:\/\//.test(r.url))
    .reverse();
  return { day: dayOf(today), liveCount: dates.length, restToday, replays };
}

// 처음 한 번 + 1분마다 + 화면으로 돌아올 때 새로 읽음. 못 읽으면 null (홈페이지는 원래대로 보임)
export function useDay100(): Day100 | null {
  const [data, setData] = useState<Day100 | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch(DOC_URL, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((j) => alive && setData(parse(j, Date.now())))
        .catch(() => {});
    load();
    const t = setInterval(load, 60000);
    const onVis = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);
  return data;
}
