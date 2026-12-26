// Opens a HEIC photo, which most phones take and few browsers can show. It runs
// in the background, because that takes seconds. It gets the file's bytes and
// answers with an ImageBitmap. vendor/libheif.js is 3 MB, so it is only loaded here.
importScripts("../vendor/libheif.js");

const BIG_ENOUGH = 240;
const MAX_TRANSFORMS = 8;

// How an item is turned and mirrored, as text to compare.
function orientation(heif, context, item) {
  const list = heif._malloc(4 * MAX_TRANSFORMS);
  const count = heif._heif_item_get_transformation_properties(context, item, list, MAX_TRANSFORMS);
  const properties = [...heif.HEAPU32.subarray(list >> 2, (list >> 2) + count)];
  heif._free(list);
  return properties.map((id) => [heif._heif_item_get_property_transform_rotation_ccw(context, item, id), heif._heif_item_get_property_transform_mirror(context, item, id)].join()).join(" ");
}

// Phones store a small copy inside the file. It is enough for a profile photo and
// needs a fraction of the time and memory. Some lie on their side, so those are skipped.
function smallCopy(heif, decoder, photo) {
  const handle = photo.handle.$$.ptr;
  const context = decoder.decoder.$$.ptr;
  const found = heif._malloc(4);
  const count = heif._heif_image_handle_get_list_of_thumbnail_IDs(handle, found, 1);
  const id = heif.HEAPU32[found >> 2];
  heif._free(found);
  if (!count) return null;
  const copy = heif.heif_js_context_get_image_handle(decoder.decoder, id);
  if (!copy || copy.code) return null;
  const small = new photo.constructor(copy);
  const upright = orientation(heif, context, id) === orientation(heif, context, heif._heif_image_handle_get_item_id(handle));
  return upright && Math.min(small.get_width(), small.get_height()) >= BIG_ENOUGH ? small : null;
}

function draw(image) {
  const picture = new ImageData(image.get_width(), image.get_height());
  return new Promise((resolve, reject) => image.display(picture, (done) => (done ? resolve(createImageBitmap(picture)) : reject(new Error("The photo couldn't be decoded.")))));
}

self.onmessage = async ({ data }) => {
  try {
    const heif = libheif();
    const decoder = new heif.HeifDecoder();
    const photos = decoder.decode(new Uint8Array(data));
    const photo = photos.find((candidate) => candidate.is_primary()) ?? photos[0];
    if (!photo) throw new Error("There is no photo in the file.");
    const small = smallCopy(heif, decoder, photo);
    const bitmap = await (small ? draw(small).catch(() => draw(photo)) : draw(photo));
    self.postMessage({ bitmap }, [bitmap]);
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
