"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { trackOrderOpen, trackVisit } from "../analytics";
import { useAlbumStock } from "../LimitedStock";
import { INSTAGRAM_URL, MUSIC_PROFILE, YOUTUBE_URL } from "../music";
import { recordClick } from "../linkClicks";
import { useSiteSettings } from "../siteSettings";
import { BRIDGE_SVG } from "./bridge";
import Concert from "./Concert";
import Live from "./Live";
import LiveReplays from "./LiveReplays";
import { DAY100_DAYS, useDay100 } from "./day100";
import LiveLetter from "./LiveLetter";
import Lounge from "./Lounge";
import OrderForm from "./OrderForm";
import { DEFAULT_PAGE, imageSrc, usePage } from "./pageContent";
import "./home.css";

// 홈페이지 한 장 (예전 0집 페이지 heebonmd.web.app 와 합침)
// 광안대교 밤 그림 + 유튜브 라이브 카운트다운 → 양희본 0집(구매) → 음원 사이트 로고 → 공연(좌석 예매) → 방명록 → 문의
// 문구는 관리자 '홈페이지 문구', 주문·예매는 '0집 주문'·'공연 예매'에서 관리.
export default function HomePage() {
  const loaded = usePage();
  const page = loaded ?? DEFAULT_PAGE;
  const stock = useAlbumStock();
  const day100 = useDay100();   // Day 100 앱 기록 (DAY 번호 · 라이브 횟수 · 쉬는 날 · 다시보기)
  const showDay = day100 && day100.day >= 1 && day100.day <= DAY100_DAYS;
  const artistLinks = (useSiteSettings()?.musicLinks ?? []).filter((l) => l.url);
  const soldOut = stock !== null && stock.stock <= 0;
  const [ordering, setOrdering] = useState(false);
  const [ticketing, setTicketing] = useState(false);

  // 유입 분석: 홈 방문 한 번 (관리자 '유입 분석')
  useEffect(() => {
    trackVisit("home");
  }, []);

  // 예전 주소(#order, #ticket)로 들어오면 해당 구역을 펼침
  useEffect(() => {
    if (!loaded) return;
    if (location.hash === "#order" && !soldOut) {
      setOrdering(true);
      trackOrderOpen();
    }
    if (location.hash === "#ticket" && loaded.concert.ticketOpen) setTicketing(true);
    if (location.hash) setTimeout(() => document.querySelector(location.hash)?.scrollIntoView({ behavior: "smooth", block: "start" }), 300);
  }, [loaded, soldOut]);

  const openOrder = () => {
    setOrdering(true);
    trackOrderOpen();
    setTimeout(() => document.getElementById("order")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };
  const closeOrder = () => {
    setOrdering(false);
    document.getElementById("buyBtn")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  const email = page.links.email || MUSIC_PROFILE.email;

  return (
    <div className={`hb${loaded ? "" : " loading"}`} style={{ ["--accent" as string]: page.accent || "#15489E" }}>
      <div className="top">
        <header className="topbar wrap">
          {/* 이름 세 글자가 가장 먼저 보이게: 이름 + 유튜브·인스타 */}
          <div className="brand-block">
            <div className="brand-row">
          <Link
            className="brand"
            href="/"
            aria-label="양희본 HEEBON YANG, 처음으로"
            onClick={(e) => {
              e.preventDefault();
              history.replaceState(null, "", "/");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <span className="ko">양희본</span>
            <span className="en">Heebon Yang</span>
          </Link>
          <span className="sns">
            <a href={YOUTUBE_URL} target="_blank" rel="noopener" aria-label="YouTube에서 보기" title="YouTube" className="yt">
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
                <rect x="2" y="5" width="20" height="14" rx="4" fill="currentColor" />
                <path d="M10 9l5 3-5 3z" fill="#0D1230" />
              </svg>
            </a>
            <a href={INSTAGRAM_URL} target="_blank" rel="noopener" aria-label="Instagram에서 보기" title="Instagram" className="ig">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                <rect x="3" y="3" width="18" height="18" rx="5" />
                <circle cx="12" cy="12" r="4" />
                <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
              </svg>
            </a>
          </span>
            </div>
          </div>
        </header>
        <div className="bridge" dangerouslySetInnerHTML={{ __html: BRIDGE_SVG }} />
        {/* 유튜브 로고를 누르면 바로 채널로. 매일 밤 10시 세로 라이브, 방송 시간에는 ON AIR */}
        <div className="liveline">
          <div className="wrap">
            {/* LIVE + 현위치 (광안리에서 하는 라이브) */}
            <div className="live-head">
              <span className="kicker">LIVE</span>
              <span className="here">
                <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden>
                  <path d="M12 2.5a7 7 0 0 0-7 7c0 5.2 7 12 7 12s7-6.8 7-12a7 7 0 0 0-7-7z" fill="currentColor" />
                  <circle cx="12" cy="9.5" r="2.6" fill="#0D1230" />
                </svg>
                부산 광안리
              </span>
              {showDay && (
                <span className="dayline">
                  <b className="serif">DAY {day100.day}</b>
                  <small>/ {DAY100_DAYS}</small>
                  {day100.liveCount > 0 && <em>라이브 {day100.liveCount}회</em>}
                </span>
              )}
            </div>
            {/* 저장된 문구를 불러오기 전에는 처음 값(예전 문구)이 잠깐 보이지 않게 숨겨 둠 (.hb.loading [data-cms]) */}
            <div data-cms className="live-cms">
              <Live live={page.live} restToday={!!day100?.restToday} />
            </div>
            <LiveLetter />
            {day100 && <LiveReplays replays={day100.replays} />}
          </div>
        </div>
      </div>

      <section id="album" className="album">
        <div className="wrap sec-head">
          <div className="kicker">CD</div>
        </div>
        <div className="wrap grid2">
          <div className="cover" data-cms style={page.album.coverImage ? { border: "none" } : undefined}>
            {page.album.coverImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={imageSrc(page.album.coverImage)} alt={`${page.album.title} 자켓`} />
            ) : (
              "[0집 자켓 이미지]"
            )}
          </div>
          <div className="col" data-cms>
            {/* 자켓에 이미 이름이 있어 화면에서는 숨기고, 검색·화면 읽기용으로만 둠 */}
            <h1 className="sr-only">
              {page.hero.title} {page.hero.titleAccent}
            </h1>
            {page.hero.lead && <p className="lead serif pre">{page.hero.lead}</p>}
            {page.album.description && <p className="desc">{page.album.description}</p>}
            {page.album.tracklist && <div className="tracks pre">{page.album.tracklist}</div>}
            {page.album.hiddenTrack && <div className="hidden-track">{page.album.hiddenTrack}</div>}
            {/* 모든 CD에 사인 (관리자 '홈페이지 문구 > 0집'에서 문구 수정) */}
            {page.album.signNote && (
              <div className="signnote">
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z" />
                  <path d="M14.5 5.5l3 3" />
                  <path d="M13 21c2-1.6 4.2-1.6 6 0" />
                </svg>
                <span>
                  <b className="serif">{page.album.signNote}</b>
                  {page.album.signDetail && <small>{page.album.signDetail}</small>}
                </span>
              </div>
            )}
            <div className="buy">
              <span className="price">{page.album.price}</span>
              {!soldOut && !ordering && (
                <button type="button" className="btn" id="buyBtn" onClick={openOrder}>
                  {page.album.buyButton}
                </button>
              )}
            </div>
            {soldOut && <p className="desc">준비한 음반이 모두 판매됐어요. 사랑해 주셔서 고맙습니다.</p>}
          </div>
        </div>
      </section>

      {ordering && !soldOut && (
        <section id="order" className="order" aria-label="주문서">
          <div className="wrap">
            <OrderForm page={page} stock={stock?.stock ?? null} onClose={closeOrder} />
          </div>
        </section>
      )}

      {artistLinks.length > 0 && (
        <section className="listen" aria-label="음원 사이트">
          <div className="wrap">
            <div className="kicker">STREAMING</div>
            {/* 대부분은 자기 앱에서 검색해서 들으니, 검색어를 알려 주고 로고는 작게 한 줄로 */}
            <p className="listen-lead serif">
              어디서든 <b>&lsquo;양희본&rsquo;</b>을 검색하세요.
            </p>
                <ul className="artist-links" aria-label="아티스트 페이지">
                  {artistLinks.map((l) => (
                    <li key={l.url}>
                      <a href={l.url} target="_blank" rel="noopener" aria-label={`${l.name} 아티스트 페이지`} title={l.name} onClick={() => recordClick(l.name)}>
                        {l.logo ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={l.logo} alt={l.name} />
                        ) : (
                          <span>{l.name}</span>
                        )}
                      </a>
                    </li>
                  ))}
                </ul>
          </div>
        </section>
      )}

      <div className="deep">
        <div data-cms>
          <Concert page={page} open={ticketing} setOpen={setTicketing} />
        </div>
        <Lounge />
        <footer>
          <div className="wrap foot">
            <div className="foot-lights" aria-hidden />
            <div className="contact" data-cms>
              <span className="home-k">CONTACT</span>
              <span className="contact-t">공연 · 협업 문의</span>
              <a href={`mailto:${email}`}>{email}</a>
            </div>
            <div className="foot-bottom">
              <span className="credit">Designed &amp; built with Claude</span>
            </div>
          </div>
        </footer>
      </div>

    </div>
  );
}
