import { createHash } from "node:crypto";
import sharp from "sharp";

const maxImageBytes = 2 * 1024 * 1024;

export function telegramAvatarUrl(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 2048 || !URL.canParse(value)) return;
  const url = new URL(value);
  if (url.protocol !== "https:" || url.port || url.username || url.password) return;
  const cdn = /^cdn\d*\.(?:telesco\.pe|telegram\.org)$/.test(url.hostname);
  const userpic = url.hostname === "t.me" && url.pathname.startsWith("/i/userpic/");
  if (cdn || userpic) return url.href;
}

export function profileAvatarPath(userId: string, url?: string) {
  const source = telegramAvatarUrl(url);
  if (!source) return;
  const version = createHash("sha256").update(userId).update("\0").update(source).digest("base64url");
  return `/api/profile/avatar?v=${version}`;
}

async function downloadAvatar(source: string): Promise<Buffer | undefined> {
  const signal = AbortSignal.timeout(6000);
  let url = source;
  for (let redirects = 0; redirects < 4; redirects++) {
    const response = await fetch(url, { signal, redirect: "manual" });
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      const location = response.headers.get("location");
      const next = location && telegramAvatarUrl(new URL(location, url).href);
      if (!next) return;
      url = next;
      continue;
    }
    if (!response.ok || !response.body || Number(response.headers.get("content-length")) > maxImageBytes ||
        !/^(?:image\/(?:jpe?g|png|webp|gif|avif)|application\/octet-stream)(?:\s*;|$)/i.test(response.headers.get("content-type") ?? "")) {
      await response.body?.cancel();
      return;
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > maxImageBytes) {
          await reader.cancel();
          return;
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const image = sharp(Buffer.concat(chunks, bytes), { limitInputPixels: 16_000_000 });
    const { format } = await image.metadata();
    if (!format || !["jpeg", "png", "webp", "gif", "heif"].includes(format)) return;
    return image.rotate().resize(192, 192, { fit: "cover" }).webp({ quality: 84 }).toBuffer();
  }
}

export function createAvatarLoader() {
  const cache = new Map<string, { expires: number; image: Promise<Buffer | undefined> }>();
  return (source: string) => {
    const cached = cache.get(source);
    if (cached && cached.expires > Date.now()) return cached.image;
    cache.delete(source);
    if (cache.size >= 128) cache.delete(cache.keys().next().value!);
    const entry = {
      expires: Date.now() + 30_000,
      image: downloadAvatar(source).catch(() => undefined).then((image) => {
        if (image) entry.expires = Date.now() + 60 * 60_000;
        return image;
      }),
    };
    cache.set(source, entry);
    return entry.image;
  };
}
