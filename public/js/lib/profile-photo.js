// Turns any photo into a small square JPEG in the browser. Drawing it again
// leaves out the location and camera details stored in the original.
const SIZE = 256;

export async function squarePhoto(file) {
  let bytes;
  try {
    // Phones hand over photos from the cloud before they are downloaded, which can fail here.
    bytes = await file.arrayBuffer();
  } catch {
    throw new Error("Your phone couldn't hand over that photo. If it is stored in the cloud, download it first, or pick another one.");
  }
  const photo = new Blob([bytes], { type: file.type });
  let image;
  try {
    // A phone can run out of memory unpacking a very large photo. An <img> can unpack it smaller.
    image = await createImageBitmap(photo).catch(() => loadImage(photo));
  } catch {
    if (isHeic(bytes)) throw new Error("That photo is in the HEIC format, which this browser can't open. Take a screenshot of it and pick that instead.");
    throw new Error("That file couldn't be opened as a photo. Try a JPEG or PNG.");
  }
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

// iPhones and some Android phones save photos this way. The file names its format near the start.
const isHeic = (bytes) => /^ftyp(hei|hev|mif1|msf1)/.test(String.fromCharCode(...new Uint8Array(bytes.slice(4, 12))));
