// Copies the HEIC photo converter (libheif, LGPL-3.0) into the site, unchanged and with its licence.
// It isn't committed: package.json holds the version, and every build copies it again.
import { copyFileSync, mkdirSync } from "node:fs";

mkdirSync("public/js/vendor", { recursive: true });
copyFileSync("node_modules/libheif-js/libheif/libheif.js", "public/js/vendor/libheif.js");
copyFileSync("node_modules/libheif-js/libheif/LICENSE", "public/js/vendor/libheif-LICENSE.txt");
console.log("copy-vendor: copied libheif");
