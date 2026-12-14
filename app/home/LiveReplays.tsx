"use client";
import { useState } from "react";
import type { Replay } from "./day100";

// LIVE 칸 맨 아래: 세로 라이브 다시보기 (Day 100 앱에 붙인 링크, 최근 것부터). 홈페이지에는 Day 번호 없이 날짜만
const SHOW = 6;

export default function LiveReplays({ replays }: { replays: Replay[] }) {
  const [all, setAll] = useState(false);
  if (!replays.length) return null;
  const list = all ? replays : replays.slice(0, SHOW);
  return (
    <div className="replays">
      <div className="replays-head">
        <span className="replays-title">다시보기</span>
        <span className="replays-count">{replays.length}편</span>
      </div>
      <ul className="replays-list">
        {list.map((r) => (
          <li key={r.date}>
            <a href={r.url} target="_blank" rel="noopener" aria-label={`${Number(r.date.slice(5, 7))}월 ${Number(r.date.slice(8))}일 세로 라이브 다시보기`}>
              <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden>
                <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
              </svg>
              <b className="serif">
                {Number(r.date.slice(5, 7))}.{Number(r.date.slice(8))}
              </b>
            </a>
          </li>
        ))}
      </ul>
      {replays.length > SHOW && (
        <button type="button" className="replays-more" onClick={() => setAll(!all)}>
          {all ? "접기" : `전체 ${replays.length}편 보기`}
        </button>
      )}
    </div>
  );
}
