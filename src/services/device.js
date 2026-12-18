import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";
import { Geolocation } from "@capacitor/geolocation";
import { Share } from "@capacitor/share";
import { Clipboard } from "@capacitor/clipboard";
import { Filesystem, Directory } from "@capacitor/filesystem";
import {
  Files,
  native,
  b64,
  from64,
  sha,
  storeFile,
} from "../database/store.js";
import { uid } from "../domain/visit.js";
export async function gps() {
  try {
    const p = await Geolocation.getCurrentPosition({
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 0,
    });
    return {
      status: "Berhasil",
      lat: p.coords.latitude,
      lng: p.coords.longitude,
      accuracy: p.coords.accuracy,
      time: new Date(p.timestamp).toISOString(),
      source: "Lokasi perangkat",
    };
  } catch (e) {
    return {
      status:
        /denied|0003|permission/i.test(e.message + e.code) || e.code === 1
          ? "Izin ditolak"
          : /time|0010/i.test(e.message + e.code) || e.code === 3
            ? "Timeout"
            : "Tidak aktif atau tidak tersedia",
    };
  }
}
async function jpeg(img, max) {
  const c = document.createElement("canvas"),
    scale = Math.min(1, max / Math.max(img.width, img.height));
  c.width = Math.max(1, Math.round(img.width * scale));
  c.height = Math.max(1, Math.round(img.height * scale));
  const ctx = c.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise((resolve) =>
    c.toBlob(resolve, "image/jpeg", 0.8),
  );
  if (!blob) throw Error("Gambar tidak dapat dikompresi");
  return new Uint8Array(await new Response(blob).arrayBuffer());
}
export async function compress(blob, signature = false) {
  const img = await createImageBitmap(blob, { imageOrientation: "from-image" });
  try {
    const folder = signature ? "signatures" : "photos";
    const bytes = await jpeg(img, signature ? 700 : 1600),
      path = folder + "/" + uid() + ".jpeg";
    await storeFile(path, bytes);
    if (signature) return path;
    const thumb = "photos/" + uid() + ".jpeg";
    await storeFile(thumb, await jpeg(img, 240));
    return { path, thumb, hash: await sha(bytes), size: bytes.length };
  } finally {
    img.close();
  }
}
export async function camera(origin) {
  return Camera.getPhoto({
    source: origin === "Kamera" ? CameraSource.Camera : CameraSource.Photos,
    resultType: CameraResultType.Uri,
    quality: 90,
    width: 1800,
    correctOrientation: true,
    saveToGallery: false,
  });
}
export async function importPhoto(v, ctx, source) {
  if (v.photos.some((p) => p.id === ctx.id)) return;
  const media = await compress(
    source instanceof Blob
      ? source
      : await (await fetch(source.webPath)).blob(),
  );
  v.photos.push({
    ...ctx,
    ...media,
    category: "Tampak depan",
    include: true,
    imported: new Date().toISOString(),
  });
}
export async function copyText(string) {
  if (native) return Clipboard.write({ string });
  return navigator.clipboard.writeText(string);
}
const directory = Directory.Cache;
export async function stageExport(name, parts) {
  const path = "exports/" + uid() + "-" + name;
  let first = true;
  for await (const bytes of parts) {
    for (let i = 0; i < bytes.length; i += 393216) {
      const opts = {
        directory,
        path,
        data: b64(bytes.subarray(i, i + 393216)),
        recursive: true,
      };
      if (first) await Filesystem.writeFile(opts);
      else await Filesystem.appendFile(opts);
      first = false;
    }
  }
  return path;
}
export async function output(name, parts, share = false, staged) {
  const pdf = name.endsWith(".pdf");
  if (native) {
    const path = staged || (await stageExport(name, parts));
    if (share) {
      const { uri } = await Filesystem.getUri({ path, directory });
      return Share.share({ title: name, files: [uri] });
    }
    await Files.saveAs({ path, name, pdf });
    return true;
  }
  const chunks = [];
  for await (const part of parts) chunks.push(part);
  const blob = new Blob(chunks, {
    type: pdf ? "application/pdf" : "application/octet-stream",
  });
  const a = document.createElement("a");
  a.download = name;
  a.href = URL.createObjectURL(blob);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return false;
}
export async function openBackup() {
  const { path, size } = await Files.openBackup();
  return {
    size,
    slice: (offset, end) => ({
      arrayBuffer: async () => {
        const parts = [];
        while (offset < end) {
          const length = Math.min(end - offset, 393216);
          const { data } = await Filesystem.readFile({
            directory,
            path,
            offset,
            length,
          });
          const part = from64(data);
          if (!part.length || part.length > length)
            throw Error("Gagal membaca cadangan");
          parts.push(part);
          offset += part.length;
        }
        return new Response(new Blob(parts)).arrayBuffer();
      },
    }),
  };
}
