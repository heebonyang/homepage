import type { MetadataRoute } from "next";

// 검색엔진용 페이지 목록 (https://heebonyang.com/sitemap.xml). 관리자 페이지는 넣지 않음
export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: "https://heebonyang.com/", changeFrequency: "daily", priority: 1 },
    { url: "https://heebonyang.com/guest/", changeFrequency: "daily", priority: 0.6 },
  ];
}
