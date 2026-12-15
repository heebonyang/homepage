import type { MetadataRoute } from "next";

// https://heebonyang.com/robots.txt — 관리자 페이지만 검색에서 뺌
export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin"] },
    sitemap: "https://heebonyang.com/sitemap.xml",
    host: "https://heebonyang.com",
  };
}
