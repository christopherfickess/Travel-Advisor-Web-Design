// The scenic photos behind the page headers and dark bands. To change one,
// add the photo at three widths (see "Photos" in the README), point the entry
// at it, and run `npm run build`. How each one crops is set in css/style.css
// under "photo backdrops".
//   tall: the band is taller than it is wide on phones, so the photo is
//         enlarged to cover it and needs a bigger file there.
//   credit: the photographer; all of these are free to use under the
//         Unsplash License (https://unsplash.com/license).
const UNSPLASH = "https://unsplash.com/photos/";

export const backdrops = {
  // Kirkjufell, Iceland
  home: { file: "img/scenic/iceland-kirkjufell", width: 1600, height: 1242, tall: true, credit: "Ben Karpinski", source: `${UNSPLASH}MoVuFANQimI` },
  // The Dolomites near Tre Cime di Lavaredo, Italy
  how: { file: "img/scenic/dolomites-sunset", width: 1600, height: 909, tall: true, credit: "Wolfgang Moritzer", source: `${UNSPLASH}pn_Pp9P8P2U` },
  // The Milky Way over a mountain lake, Switzerland
  quote: { file: "img/scenic/switzerland-milky-way", width: 1600, height: 1066, credit: "Pascal Debrunner", source: `${UNSPLASH}HUYPJupBvwE` },
  // Maasai Mara National Reserve, Kenya
  contact: { file: "img/scenic/kenya-maasai-mara", width: 1600, height: 1065, tall: true, credit: "Catherine Merlin", source: `${UNSPLASH}Q4QXdCCbVzI` },
  // Lake Pukaki and Mount Cook, New Zealand
  destinations: { file: "img/scenic/new-zealand-lake-pukaki", width: 1600, height: 1068, credit: "Casey Horner", source: `${UNSPLASH}O_wC7v1Jh8A` },
  // Tre Cime di Lavaredo, Italy
  "field-notes": { file: "img/scenic/dolomites-tre-cime", width: 1600, height: 1066, credit: "Alan Jiang", source: `${UNSPLASH}B1BJic29dD0` },
  // The road to Mount Cook, New Zealand
  packing: { file: "img/scenic/new-zealand-mount-cook-road", width: 1600, height: 1344, credit: "Yoal Desurmont", source: `${UNSPLASH}S9OCBwRFV_k` },
};
