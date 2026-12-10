"use client";
import { useState } from "react";

// 프리즘(PRISM) 웹 위젯에 붙여 넣을 세로 라이브 현황표 주소
// 현황표 자체는 Day 100 앱(nonalcohol-f1fe7)의 overlay.html. 홈페이지 주소(/overlay…)는 그리로 넘겨 줌 (firebase.json redirects)
const SITE = "https://heebonyang.web.app";
const LINKS = [
  { path: "/overlay", name: "기본", desc: "어두운 반투명 카드 · 밝은 화면 위에서도 잘 보여요" },
  { path: "/overlay-light", name: "밝은 카드", desc: "밤 바다처럼 어두운 화면 위에 잘 어울려요" },
  { path: "/overlay-bare", name: "글자만", desc: "배경 없이 글자와 그림자만" },
];

export default function LiveOverlayLinks() {
  const [copied, setCopied] = useState("");
  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(url);
      setTimeout(() => setCopied((c) => (c === url ? "" : c)), 2000);
    } catch {
      prompt("이 주소를 복사하세요", url);
    }
  };
  return (
    <section className="mt-8 rounded-2xl border border-stone-200 bg-white p-5">
      <h2 className="font-bold text-stone-900">세로 라이브 현황표 (프리즘)</h2>
      <p className="mt-1 text-sm text-stone-500">
        프리즘 › 위젯 › 웹 위젯에 주소를 붙여 넣으면 방송 화면에 <b className="text-stone-700">DAY · 금주 · 쉼표 · 라이브 횟수</b>가 떠요. 한 번 넣어 두면 매일 저절로 바뀌어요.
      </p>
      <ul className="mt-4 grid gap-2">
        {LINKS.map((l) => {
          const url = SITE + l.path;
          return (
            <li key={l.path} className="flex items-center gap-3 rounded-xl border border-stone-200 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-stone-900">{l.name}</p>
                <p className="text-xs text-stone-500">{l.desc}</p>
                <p className="mt-1 text-xs text-stone-400 break-all">{url}</p>
              </div>
              <a href={url} target="_blank" rel="noopener" className="shrink-0 text-sm text-stone-500 hover:text-stone-900">
                미리보기
              </a>
              <button type="button" onClick={() => copy(url)} className="shrink-0 rounded-full bg-stone-900 px-4 py-1.5 text-sm text-white">
                {copied === url ? "복사됨 ✓" : "복사"}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-stone-400">현황표에는 금주·쉼표 숫자도 나와요. 방송에서 빼고 싶으면 말해 주세요.</p>
    </section>
  );
}
