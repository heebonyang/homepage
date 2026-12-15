"use client";
import { useEffect, useState } from "react";

// Day 100 앱(Firebase 프로젝트 nonalcohol-f1fe7)이 홈페이지용으로 따로 남기는 공개 요약만 읽음
//   public/day100 : { restDates: ["YYYY-MM-DD", ...] }  — 쉼표 찍은 날짜만 (이유·금주 기록은 없음)
// 오늘이 쉼표 날이면 LIVE 카운트다운이 오늘 방송을 건너뜀
const DOC_URL =
  "https://firestore.googleapis.com/v1/projects/nonalcohol-f1fe7/databases/(default)/documents/public/day100?key=AIzaSyCE7iN5FD2d8HegeNx0BQt6Af935k4_yjI";
// 관리자 방문 통계의 Day 번호용
export const DAY100_START = "2026-12-14";
export const DAY100_DAYS = 100;

export type Day100 = { restToday: boolean };

type FsValue = { stringValue?: string; arrayValue?: { values?: FsValue[] } };
const kstYmd = (ms: number) => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);

function parse(json: { fields?: Record<string, FsValue> }, now: number): Day100 {
  const today = kstYmd(now);
  const restToday = (json.fields?.restDates?.arrayValue?.values ?? []).some((v) => v.stringValue === today);
  return { restToday };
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
