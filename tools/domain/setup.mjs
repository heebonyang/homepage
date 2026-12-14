// heebonyang.com 을 Firebase Hosting(heebonyang 사이트)에 연결 — GitHub Actions 'Custom domain' 에서 실행
//  1) heebonyang.com 커스텀 도메인 추가, www.heebonyang.com 은 heebonyang.com 으로 넘김
//  2) 가비아 DNS 에 넣어야 할 값(requiredDnsUpdates)과 연결 상태를 출력
//  3) 관리자 구글 로그인이 새 주소에서도 되도록 Authentication 승인된 도메인에 추가 (권한이 없으면 안내만)
// 여러 번 돌려도 안전 (이미 있으면 상태만 보여 줌)
import { GoogleAuth } from "google-auth-library";

const PROJECT = "heebonyang";
const SITE = "heebonyang";
const APEX = "heebonyang.com";
const WWW = "www.heebonyang.com";

const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform", "https://www.googleapis.com/auth/firebase"] });
const client = await auth.getClient();
const call = async (method, url, body) => {
  const r = await client.request({ method, url, data: body, validateStatus: () => true });
  return { status: r.status, data: r.data };
};
const H = `https://firebasehosting.googleapis.com/v1beta1/projects/${PROJECT}/sites/${SITE}/customDomains`;

async function ensure(id, body) {
  const got = await call("GET", `${H}/${id}`);
  if (got.status === 200 && !got.data?.deleteTime) return console.log(`- ${id}: 이미 등록돼 있어요`);
  const made = await call("POST", `${H}?customDomainId=${id}`, body);
  if (made.status === 200) return console.log(`- ${id}: 새로 등록했어요`);
  // 지움 대기 중이라 새로 만들 수 없으면 되살림 (인증서 발급은 다시 시도됨)
  if (got.data?.deleteTime) {
    const u = await call("POST", `${H}/${id}:undelete`, {});
    return console.log(`- ${id}: 되살림 ${u.status === 200 ? "완료" : `실패 (${u.status}) ${JSON.stringify(u.data).slice(0, 300)}`}`);
  }
  console.log(`- ${id}: 등록 실패 (${made.status}) ${JSON.stringify(made.data).slice(0, 300)}`);
}

// RESET=1: 인증서 발급이 멈췄을 때, 도메인을 지웠다가 다시 추가해서 처음부터 다시 시작 (가비아 DNS 값은 그대로)
if (process.env.RESET === "1") {
  console.log("== 0. 지웠다가 다시 추가");
  for (const id of [WWW, APEX]) {
    const del = await call("DELETE", `${H}/${id}`);
    console.log(`- ${id}: 지우기 ${del.status === 200 ? "요청함" : `(${del.status}) ${JSON.stringify(del.data).slice(0, 200)}`}`);
    for (let i = 0; i < 24; i++) {
      const g = await call("GET", `${H}/${id}`);
      if (g.status === 404 || g.data?.deleteTime) break;
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

console.log("== 1. 커스텀 도메인 등록");
await ensure(APEX, {});
await ensure(WWW, { redirectTarget: APEX });

// 등록 직후에는 DNS 안내가 늦게 채워지기도 해서 잠깐 기다렸다가 읽음
await new Promise((r) => setTimeout(r, 15000));
console.log("\n== 2. 가비아 DNS 에 넣을 값 · 연결 상태");
for (const id of [APEX, WWW]) {
  const { status, data } = await call("GET", `${H}/${id}`);
  if (status !== 200) {
    console.log(`- ${id}: 읽지 못함 (${status}) ${JSON.stringify(data).slice(0, 300)}`);
    continue;
  }
  console.log(`\n[${id}] hostState=${data.hostState} ownershipState=${data.ownershipState} cert=${data.cert?.state ?? "-"}`);
  const req = data.requiredDnsUpdates?.desired ?? [];
  const cur = data.requiredDnsUpdates?.discovered ?? [];
  for (const set of req) for (const rec of set.records ?? []) console.log(`  넣을 값: ${set.domainName}  ${rec.type}  ${rec.rdata}  (${rec.requiredAction ?? "ADD"})`);
  for (const set of cur) for (const rec of set.records ?? []) console.log(`  지금 DNS: ${set.domainName}  ${rec.type}  ${rec.rdata}`);
  for (const iss of data.issues ?? []) console.log(`  안내: ${iss.message ?? JSON.stringify(iss)}`);
  console.log(`  cert 전체: ${JSON.stringify(data.cert ?? {})}`);
}

console.log("\n== 3. 관리자 로그인 승인된 도메인");
const cfgUrl = `https://identitytoolkit.googleapis.com/admin/v2/projects/${PROJECT}/config`;
const cfg = await call("GET", cfgUrl);
if (cfg.status !== 200) console.log(`- 설정을 읽을 권한이 없어요 (${cfg.status}). Firebase 콘솔에서 직접 추가해 주세요.`);
else {
  const list = cfg.data.authorizedDomains ?? [];
  const want = [APEX, WWW].filter((d) => !list.includes(d));
  if (!want.length) console.log(`- 이미 들어 있어요: ${list.join(", ")}`);
  else {
    const up = await call("PATCH", `${cfgUrl}?updateMask=authorizedDomains`, { authorizedDomains: [...list, ...want] });
    console.log(up.status === 200 ? `- 추가했어요: ${want.join(", ")}` : `- 추가하지 못했어요 (${up.status}). Firebase 콘솔에서 직접 추가해 주세요.`);
  }
}
