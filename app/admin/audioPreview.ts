"use client";
// 올린 음원에서 start 초부터 1분을 잘라 MP3(128kbps)로 다시 만듦. 앞뒤는 살짝 페이드
export const PREVIEW_SEC = 60;
export async function makePreview(file: File, start: number): Promise<Blob> {
  const { Mp3Encoder } = await import("@breezystack/lamejs");
  const rate = 44100;
  const ctx = new OfflineAudioContext(2, rate, rate);
  const buf = await ctx.decodeAudioData(await file.arrayBuffer());
  const from = Math.min(Math.floor(start * rate), Math.max(0, buf.length - rate));
  const len = Math.min(PREVIEW_SEC * rate, buf.length - from);
  const chan = (c: number) => buf.getChannelData(Math.min(c, buf.numberOfChannels - 1)).subarray(from, from + len);
  const L = chan(0);
  const R = chan(1);
  const fadeIn = rate * 0.4;
  const fadeOut = rate * 2.5;
  const toPcm = (x: Float32Array) => {
    const out = new Int16Array(len);
    for (let i = 0; i < len; i++) {
      const g = Math.min(1, i / fadeIn, (len - i) / fadeOut);
      const v = Math.max(-1, Math.min(1, x[i] * g));
      out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
    }
    return out;
  };
  const l = toPcm(L);
  const r = toPcm(R);
  const enc = new Mp3Encoder(2, rate, 128);
  const parts: Uint8Array[] = [];
  for (let i = 0; i < len; i += 1152 * 20) {
    for (let j = i; j < Math.min(len, i + 1152 * 20); j += 1152) {
      const m = enc.encodeBuffer(l.subarray(j, j + 1152), r.subarray(j, j + 1152));
      if (m.length) parts.push(new Uint8Array(m));
    }
    await new Promise((res) => setTimeout(res, 0)); // 화면 멈추지 않게
  }
  const end = enc.flush();
  if (end.length) parts.push(new Uint8Array(end));
  return new Blob(parts as Uint8Array<ArrayBuffer>[], { type: "audio/mpeg" });
}

export const parseTime = (s: string) => {
  const m = s.trim().match(/^(\d+)(?::(\d{1,2}))?$/);
  if (!m) return NaN;
  return m[2] === undefined ? Number(m[1]) : Number(m[1]) * 60 + Number(m[2]);
};

