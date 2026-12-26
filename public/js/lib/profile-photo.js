// Turns any photo into a small square JPEG in the browser. Drawing it again
// leaves out the location and camera details stored in the original.
const SIZE = 256;

export async function squarePhoto(file) {
  let image;
  try {
    image = await createImageBitmap(file);
  } catch {
    throw new Error("That file couldn't be opened as a photo. Try a JPEG or PNG.");
  }
  const side = Math.min(image.width, image.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff"; // behind transparent pictures
  context.fillRect(0, 0, SIZE, SIZE);
  context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  image.close();
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("That photo couldn't be prepared."))), "image/jpeg", 0.85));
}
