// Turns a photo into the three WebP sizes a guide needs, in the browser, and sends them.
// Drawing it again leaves out the location and camera details stored in the original.
import { callAccount } from "./account-api.js";
import { PHOTO_SIZES } from "./guide-fields.js";
import { openPhoto } from "./profile-photo.js";

const MOST_BYTES = 1_150_000; // a little under what the server takes, once it is base64
const SMALLEST = 960;

const encode = (canvas, quality) => new Promise((resolve) => canvas.toBlob(resolve, "image/webp", quality));

async function resized(image, width) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = Math.round((image.height * width) / image.width);
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.82, 0.7, 0.55]) {
    const blob = await encode(canvas, quality);
    if (blob?.type !== "image/webp") throw new Error("This browser can't make the photo files. Use Chrome, Edge or Firefox for this.");
    if (blob.size <= MOST_BYTES) return { blob, height: canvas.height };
  }
  throw new Error("That photo is too large. Crop it, or pick another one.");
}

async function base64(blob) {
  const url = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("That photo couldn't be read."));
    reader.readAsDataURL(blob);
  });
  return url.slice(url.indexOf(",") + 1);
}

// Returns what a guide's photo entry needs, and an address to show it with.
export async function sendGuidePhoto(guide, original) {
  const image = await openPhoto(original);
  if (image.width < SMALLEST) throw new Error(`That photo is too small. It has to be at least ${SMALLEST} pixels wide.`);
  const name = [...crypto.getRandomValues(new Uint8Array(5))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const file = `img/${guide}/${guide}-${name}`;
  let largest;
  for (const size of PHOTO_SIZES) {
    const width = Math.min(size, image.width);
    const { blob, height } = await resized(image, width);
    await callAccount(`/admin/guides/photo?file=${file}&size=${size}`, new Blob([await base64(blob)], { type: "text/plain" }));
    largest = { width, height, blob };
  }
  image.close?.();
  return { file, width: largest.width, height: largest.height, preview: URL.createObjectURL(largest.blob) };
}
