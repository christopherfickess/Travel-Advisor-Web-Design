// The photos behind the page headers and dark bands. All of them are from our
// own trips, to places this site has guides for, so they back up "planned by a
// person who has been there". To change one, point the entry at another photo
// (see "Photos" in the README) and run `npm run build`. How each one crops is
// set in css/style.css under "photo backdrops".
//   tall: the band is taller than it is wide on phones, so the photo is
//         enlarged to cover it and needs a bigger file there.
export const backdrops = {
  home: { file: "img/nassau/nassau-beach", width: 1600, height: 1146, tall: true },
  how: { file: "img/antigua/antigua-sunset-clouds", width: 1600, height: 646, tall: true },
  quote: { file: "img/curacao/curacao-sunset", width: 1600, height: 646 },
  contact: { file: "img/new-york/nyc-central-park", width: 1600, height: 844, tall: true },
  destinations: { file: "img/antigua/antigua-turquoise-beach", width: 1600, height: 646 },
  "field-notes": { file: "img/valencia/valencia-arts-sciences", width: 1600, height: 739 },
  packing: { file: "img/curacao/curacao-willemstad", width: 1600, height: 646 },
};
