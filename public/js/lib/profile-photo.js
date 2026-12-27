// Turns any photo into a small square JPEG in the browser. Drawing it again
// leaves out the location and camera details stored in the original.
const SIZE = 256;

// Opens a photo from any phone or computer as something a canvas can draw. Also used for the guides' photos.
export async function openPhoto(file) {
  let bytes;
  try {
    // Phones hand over photos from the cloud before they are downloaded, which can fail here.
    bytes = await file.arrayBuffer();
  } catch {
    throw new Error("Your phone couldn't hand over that photo. If it is stored in the cloud, download it first, or pick another one.");
  }
  const photo = new Blob([bytes], { type: file.type });
  try {
    // A phone can run out of memory unpacking a very large photo. An <img> can unpack it smaller.
    return await createImageBitmap(photo).catch(() => loadImage(photo));
  } catch {
    if (!isHeic(bytes)) throw new Error("That file couldn't be opened as a photo. Try a JPEG or PNG.");
    return openHeic(bytes);
  }
}

export async function squarePhoto(file) {
  const image = await openPhoto(file);
  const { width, height } = image;
  const side = Math.min(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff"; // behind transparent pictures
  context.fillRect(0, 0, SIZE, SIZE);
  context.drawImage(image, (width - side) / 2, (height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  image.close?.();
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("That photo couldn't be prepared."))), "image/jpeg", 0.85));
}

async function loadImage(photo) {
  const image = new Image();
  image.src = URL.createObjectURL(photo);
  try {
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(image.src);
  }
}

// Safari opens these by itself. For other browsers see heic-worker.js.
function openHeic(bytes) {
  const worker = new Worker(new URL("heic-worker.js", import.meta.url));
  return new Promise((resolve, reject) => {
    const fail = () => reject(new Error("That photo couldn't be converted on this device. Take a screenshot of it and pick that instead."));
    worker.onmessage = ({ data }) => (data.bitmap ? resolve(data.bitmap) : fail());
    worker.onerror = fail;
    worker.postMessage(bytes, [bytes]);
  }).finally(() => worker.terminate());
}

// iPhones and some Android phones save photos this way. The file names its format near the start.
const isHeic = (bytes) => /^ftyp(hei|hev|mif1|msf1)/.test(String.fromCharCode(...new Uint8Array(bytes.slice(4, 12))));
