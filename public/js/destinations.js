// Destination guides. One entry per city; the key is the URL slug
// (destinations/<key>/). tools/build-guides.mjs writes one page per entry,
// and the guide components render everything below.
//
// The admin page can change most of this. Its changes are in guide-edits.js and win over
// what is written here, so look there first when an edit here doesn't show.
//
// seasons: 12 values, January first. 2 = best, 1 = good, 0 = off-season.
// accent / accentInk: the city's colour and the text colour that reads on it.
// Photos (all optional; see js/lib/photo.js for the file naming):
//   scenes:    2+ photos for a full-bleed slideshow header (London)
//   photo:     one photo beside a colour header (New York)
//   neither:   a typographic header in the city's colour
//   cardPhoto: the image on the city's destination card
//   dayTrips:  places outside the city, each with a pair of photos
//   gallery:   captioned photos for a "From our trip" mosaic (Valencia)
//
// budget: average spend per person per day.
//   dollars:  in US dollars, for US readers
//   currency: what people pay with there. The page works out the local amount
//             with js/lib/currency.js; leave it out where that is US dollars
//
// "Before you go" facts are for US passport holders and were checked in
// November 2026. Entry rules change: re-check them before publishing.

export const regions = [
  { key: "europe", name: "Europe" },
  { key: "caribbean", name: "Caribbean" },
  { key: "us", name: "United States" },
];

export const destinations = {
  london: {
    name: "London",
    country: "United Kingdom",
    region: "europe",
    accent: "#233d8f",
    accentInk: "#ffffff",
    coords: "51.51° N, 0.13° W",
    currency: "Pound sterling",
    budget: { dollars: 241, currency: "GBP" },
    summary: "A city you can plan around a single neighbourhood a day, with world-class museums that cost nothing to enter.",
    intro:
      "London rewards picking a base and walking. Most of the big museums are free, the parks run into each other, and a day can go from a market breakfast to a West End show without a taxi.",
    seasons: [0, 0, 1, 1, 2, 2, 2, 2, 2, 1, 0, 1],
    seasonNote: "May to September has the longest days and the most outdoor life. December has markets and lights but gets dark before 4 pm.",
    neighbourhoods: [
      { name: "South Bank", note: "Riverside walk from the London Eye to Tower Bridge, Tate Modern, Borough Market." },
      { name: "Covent Garden & Soho", note: "Theatres, late dinners, and the best base for a first visit." },
      { name: "Shoreditch", note: "Street art, Columbia Road flower market on Sundays, small restaurants." },
      { name: "Kensington", note: "The V&A, the Natural History Museum, and Hyde Park on the doorstep." },
    ],
    gettingAround: [
      { term: "Tube and buses", text: "Tap a contactless card or phone at the gates; daily fares cap automatically, so there's no need for an Oyster card." },
      { term: "From Heathrow", text: "The Elizabeth line reaches central London in about 30 minutes; the Piccadilly line is slower and cheaper." },
      { term: "On foot", text: "Many stops are closer than the Tube map suggests. Covent Garden to Leicester Square is a four-minute walk." },
    ],
    scenes: [
      {
        file: "img/london/london-westminster-aerial",
        width: 1600,
        height: 961,
        alt: "The Houses of Parliament and Big Ben beside the Thames, seen from the London Eye",
        label: "From the London Eye",
        position: "50% 60%",
      },
      {
        file: "img/london/london-regent-street",
        width: 1600,
        height: 2133,
        alt: "Union flags strung across Regent Street above a line of black cabs",
        label: "Regent Street",
        position: "50% 42%",
      },
      {
        file: "img/london/london-westminster-bridge",
        width: 1600,
        height: 1728,
        alt: "Big Ben and Parliament from Westminster Bridge on a clear day",
        label: "Westminster Bridge",
        position: "50% 38%",
      },
    ],
    cardPhoto: {
      file: "img/london/london-thames",
      width: 1600,
      height: 1273,
      alt: "Parliament, Big Ben and Westminster Bridge across the Thames",
      position: "50% 35%",
    },
    dayTrips: [
      {
        name: "Kew Gardens",
        where: "About 40 minutes on the District line from Westminster, or 30 minutes by train from Waterloo to Kew Bridge.",
        text: "The Royal Botanic Gardens are a UNESCO World Heritage Site in south-west London. Walk through the Victorian Palm House's rainforest, then find the giant Amazon waterlilies, at their biggest in summer. Allow most of a day and book tickets online.",
        photos: [
          {
            file: "img/london/kew-waterlily-house",
            width: 1600,
            height: 1481,
            alt: "Giant waterlily pads with red rims floating in a glasshouse pond at Kew",
            position: "50% 55%",
          },
          {
            file: "img/london/kew-palm-house",
            width: 1321,
            height: 2576,
            alt: "Banana plants under the white iron arches of Kew's Palm House",
            position: "50% 40%",
          },
        ],
      },
    ],
    itinerary: {
      title: "London in 4 days",
      label: "A sample plan",
      footnote: "Add a Eurostar day trip to Paris, 2 hours 20 minutes each way.",
      stops: [
        { days: "Day 1", place: "Westminster", note: "Abbey, Parliament, a walk through St James's Park" },
        { days: "Day 2", place: "South Bank", note: "Borough Market lunch, Tate Modern, Globe Theatre" },
        { days: "Day 3", place: "Kensington", note: "V&A in the morning, Hyde Park, dinner in Notting Hill" },
        { days: "Day 4", place: "East London", note: "Columbia Road, Brick Lane, a show in the evening" },
      ],
    },
    basics: [
      { term: "Entry", text: "US citizens need a UK Electronic Travel Authorisation (ETA), £20, applied for on gov.uk/eta or the official app before flying." },
      { term: "Money", text: "Pound sterling (GBP). Cards and phone payments are accepted almost everywhere." },
      { term: "Power", text: "Type G plugs, 230 V. Bring a UK adapter." },
      { term: "Airports", text: "Heathrow (LHR) for most US flights; Gatwick (LGW) for some." },
    ],
  },

  paris: {
    name: "Paris",
    country: "France",
    region: "europe",
    accent: "#7a2e4a",
    accentInk: "#ffffff",
    coords: "48.86° N, 2.35° E",
    currency: "Euro",
    budget: { dollars: 250, currency: "EUR" },
    summary: "Best taken slowly: one museum a day, long lunches, and evenings along the Seine.",
    intro:
      "Paris is compact enough to cross on foot in an afternoon, and most of what makes it good happens between the landmarks. Plan one big sight a day and leave the rest to wandering and long lunches.",
    seasons: [0, 0, 1, 2, 2, 2, 1, 1, 2, 2, 0, 1],
    seasonNote: "April to June and September to October are the sweet spots. August is hot and many small restaurants close for the summer holidays.",
    neighbourhoods: [
      { name: "Le Marais", note: "Medieval streets, Place des Vosges, falafel on Rue des Rosiers." },
      { name: "Saint-Germain", note: "Cafés, bookshops, and the Luxembourg Gardens." },
      { name: "Montmartre", note: "Sacré-Cœur views; go early before the day crowds." },
      { name: "Canal Saint-Martin", note: "Locals' Paris: picnics on the canal, wine bars, small bistros." },
    ],
    gettingAround: [
      { term: "Métro and RER", text: "Buy tickets in the Île-de-France Mobilités app or load a Navigo Easy card at any station." },
      { term: "From Charles de Gaulle", text: "RER B to central Paris takes about 35 minutes; a taxi has a fixed fare to each bank of the Seine." },
      { term: "On foot", text: "The centre is small. The Louvre to Notre-Dame is a 15-minute walk." },
    ],
    scenes: [
      { file: "img/paris/paris-eiffel-up", width: 1600, height: 2133, alt: "The Eiffel Tower seen from directly beneath, against a blue sky with green leaves in the corner", label: "Eiffel Tower", position: "50% 28%" },
      { file: "img/paris/paris-pont-alexandre", width: 1600, height: 2133, alt: "The gilded winged horses on the pillars of Pont Alexandre III, glowing in evening light above the Seine", label: "Pont Alexandre III", position: "50% 30%" },
      { file: "img/paris/paris-notre-dame-night", width: 1600, height: 1200, alt: "The twin towers and rose window of Notre-Dame, floodlit against the night sky", label: "Notre-Dame at night", position: "50% 40%" },
      { file: "img/paris/paris-eiffel-view", width: 1600, height: 604, alt: "A wide view over rooftops and the bend of the Seine from the Eiffel Tower's viewing level", label: "From the Eiffel Tower", position: "50% 62%" },
    ],
    cardPhoto: { file: "img/paris/paris-eiffel-terrace", width: 1600, height: 2133, alt: "The Eiffel Tower framed by trees beyond the black-and-white café chairs of a rooftop terrace", position: "50% 38%" },
    gallery: [
      { file: "img/paris/paris-champ-de-mars", width: 1600, height: 2133, alt: "The Champ de Mars from the Eiffel Tower, with tree-lined lawns running to the École Militaire", caption: "From the Eiffel Tower, the Champ de Mars runs to the École Militaire" },
      { file: "img/paris/paris-arc-de-triomphe", width: 1600, height: 1881, alt: "The Arc de Triomphe with a huge tricolour flag hanging beneath the arch", caption: "The Arc de Triomphe" },
      { file: "img/paris/paris-pantheon", width: 1600, height: 1136, alt: "The columned front of the Panthéon glowing gold in evening sun", caption: "The Panthéon at golden hour" },
      { file: "img/paris/paris-louvre-pyramid-inverted", width: 1600, height: 1200, alt: "The inverted glass pyramid in the Louvre's underground entrance hall, seen from below", caption: "The inverted pyramid beneath the Louvre" },
      { file: "img/paris/paris-place-des-victoires", width: 1600, height: 2133, alt: "A bronze statue of Louis XIV on a rearing horse in front of a cream Haussmann building with a zinc roof", caption: "Louis XIV on horseback in Place des Victoires" },
      { file: "img/paris/paris-palais-royal", width: 1600, height: 2133, alt: "A gravel path between two walls of clipped trees leading to the Palais-Royal at dusk", caption: "The clipped limes of the Palais-Royal garden, quiet at dusk" },
      { file: "img/paris/paris-sacre-coeur", width: 1600, height: 1524, alt: "The white domes of Sacré-Cœur against a deep blue sky, framed by leaves", caption: "Sacré-Cœur, best reached early before the day crowds" },
      { file: "img/paris/paris-montmartre-mural", width: 1600, height: 2133, alt: "A large black-and-white portrait of an elderly woman with a gold halo painted on a Montmartre wall, with bikes parked below", caption: "Street art on a Montmartre side street" },
      { file: "img/paris/paris-wallace-fountain", width: 1600, height: 2133, alt: "A dark green cast-iron Wallace drinking fountain with four figures on a cobbled square", caption: "A Wallace drinking fountain on Place Émile Goudeau" },
      { file: "img/paris/paris-estrapade-fountain", width: 1310, height: 2212, alt: "A fountain with a green iron column in a cobbled square lined with cream apartment buildings", caption: "Place de l'Estrapade, a short walk from the Panthéon" },
      { file: "img/paris/paris-croque-monsieur", width: 1600, height: 2133, alt: "A cheese-topped croque monsieur with frites and a small green salad on a white plate", caption: "Croque monsieur, frites, and salad" },
      { file: "img/paris/paris-catacombs-skulls", width: 1600, height: 2133, alt: "A wall of stacked skulls and leg bones in the Paris catacombs", caption: "The catacombs: skulls and bones stacked into the walls" },
      { file: "img/paris/paris-catacombs-cross", width: 1600, height: 2133, alt: "A white cross set into a curved wall of stacked bones, with a row of skulls above", caption: "A white cross set into the ossuary wall" },
      { file: "img/paris/versailles-garden-window", width: 1500, height: 1905, alt: "Clipped hedges, cone-shaped trees and a round pool in the Versailles gardens, seen through a palace window", caption: "The Versailles parterres from a palace window" },
    ],
    dayTrips: [
      {
        name: "Palace of Versailles",
        where: "Take the RER C to Versailles Château Rive Gauche, then walk about 10 minutes. The palace is closed on Mondays.",
        text: "Louis XIV's palace and gardens are the classic day out of Paris. Inside, follow the state rooms, whose painted and gilded ceilings are the highlight, to the Hall of Mirrors; outside, the gardens run for kilometres past fountains and clipped hedges. Book a timed palace ticket online, go early, and leave the afternoon for the gardens. Check the official site for fountain show days.",
        photos: [
          { file: "img/paris/versailles-latona-fountain", width: 1600, height: 1200, alt: "The gilded Latona Fountain in the Versailles gardens, with the Grand Canal stretching away beyond", position: "50% 55%" },
          { file: "img/paris/versailles-ceiling", width: 1600, height: 1892, alt: "A painted and gilded ceiling in the Palace of Versailles showing figures among clouds", position: "50% 45%" },
        ],
      },
    ],
    itinerary: {
      title: "Paris in 4 days",
      label: "A sample plan",
      footnote: "Book the Louvre, the Eiffel Tower summit, and the catacombs online; all use timed entry. Versailles makes a full extra day.",
      stops: [
        { days: "Day 1", place: "Île de la Cité", note: "Notre-Dame, Sainte-Chapelle, dinner in the Latin Quarter" },
        { days: "Day 2", place: "Louvre", note: "Morning entry, Tuileries, the Seine at sunset" },
        { days: "Day 3", place: "Le Marais", note: "Picasso Museum, Place des Vosges, wine bar evening" },
        { days: "Day 4", place: "Montmartre", note: "Sacré-Cœur at opening, Musée d'Orsay in the afternoon" },
      ],
    },
    basics: [
      { term: "Entry", text: "Visa-free for up to 90 days in any 180 in the Schengen area. Fingerprints and a photo are taken at the border under the EU Entry/Exit System. The €20 ETIAS authorisation is due to start in late 2026; check travel-europe.europa.eu before booking." },
      { term: "Money", text: "Euro (EUR). Cards are widely accepted; keep a few euros for markets." },
      { term: "Power", text: "Type C and E plugs, 230 V." },
      { term: "Catacombs", text: "Entry is by timed slot booked online, with no walk-up tickets, and the site is closed on Mondays. Expect 131 steps down and 112 back up; it isn't suited to anyone with limited mobility or claustrophobia." },
      { term: "Airports", text: "Charles de Gaulle (CDG) for most US flights; Orly (ORY) for some." },
    ],
  },

  barcelona: {
    name: "Barcelona",
    country: "Spain",
    region: "europe",
    accent: "#a63a28",
    accentInk: "#ffffff",
    coords: "41.39° N, 2.17° E",
    currency: "Euro",
    budget: { dollars: 169, currency: "EUR" },
    summary: "Gaudí in the morning, the beach in the afternoon, and dinner that starts after 9.",
    intro:
      "Barcelona packs Gaudí, the Gothic Quarter, and a city beach into one walkable grid. Book the headline sights ahead, then match the local rhythm: late lunch, later dinner.",
    seasons: [0, 0, 1, 1, 2, 2, 1, 1, 2, 2, 0, 0],
    seasonNote: "May, June, September, and October are warm without the peak crowds. July and August are hot and very busy.",
    neighbourhoods: [
      { name: "Gothic Quarter & El Born", note: "Narrow medieval lanes, the Picasso Museum, Santa Maria del Mar." },
      { name: "Eixample", note: "Gaudí's Casa Batlló and La Pedrera along the wide grid streets." },
      { name: "Gràcia", note: "Small squares, neighbourhood bars, a village feel." },
      { name: "Barceloneta", note: "The city beach and seafood restaurants." },
    ],
    gettingAround: [
      { term: "Metro", text: "A T-casual card covers 10 rides on the metro, buses, and trams." },
      { term: "From the airport", text: "The Aerobús runs to Plaça de Catalunya in about 35 minutes; metro line L9 Sud is the cheaper option." },
      { term: "Watch out", text: "Pickpocketing is common on Las Ramblas and the metro. Keep phones out of back pockets." },
    ],
    scenes: [
      { file: "img/barcelona/barcelona-cathedral", width: 1600, height: 739, alt: "The Gothic facade and spires of Barcelona Cathedral under a grey sky, with red umbrellas below", label: "Barcelona Cathedral", position: "50% 40%" },
      { file: "img/barcelona/barcelona-sagrada-familia", width: 1190, height: 2300, alt: "The Passion facade of the Sagrada Família, with angled stone columns below the spires", label: "Sagrada Família", position: "50% 30%" },
      { file: "img/barcelona/barcelona-arc-de-triomf", width: 1190, height: 2300, alt: "The red-brick Arc de Triomf at the end of a wide promenade", label: "Arc de Triomf", position: "50% 38%" },
    ],
    cardPhoto: { file: "img/barcelona/barcelona-sagrada-familia", width: 1190, height: 2300, alt: "The spires of the Sagrada Família", position: "50% 25%" },
    gallery: [
      { file: "img/barcelona/barcelona-placa-reial", width: 1190, height: 2576, alt: "Placa Reial's iron fountain and tall palms on a rainy day", caption: "Plaça Reial after the rain" },
      { file: "img/barcelona/barcelona-courtyard", width: 1190, height: 2576, alt: "A stone courtyard with a fountain, arches and hanging vines in the Gothic Quarter", caption: "A Gothic Quarter courtyard, a few steps off the busy lanes" },
      { file: "img/barcelona/barcelona-el-born-street", width: 1190, height: 2576, alt: "A narrow street of tall stone buildings with iron balconies", caption: "El Born's balconied streets" },
      { file: "img/barcelona/barcelona-gothic-rain", width: 1190, height: 2576, alt: "A wet, lamp-lit Gothic Quarter lane lined with small shops", caption: "Rain brings out the Gothic Quarter's best light" },
      { file: "img/barcelona/barcelona-cathedral-lane", width: 1190, height: 2576, alt: "A narrow lane beside the cathedral's carved stone wall, paving shining with rain", caption: "The lane along the cathedral's side" },
      { file: "img/barcelona/barcelona-customs-house", width: 1190, height: 2276, alt: "The ornate old customs house by the port, with lion statues at the Columbus monument", caption: "The old customs house at the bottom of La Rambla" },
      { file: "img/barcelona/barcelona-shaded-street", width: 1190, height: 2576, alt: "Trees arching over a cobbled street with café tables", caption: "Shaded streets and café terraces" },
      { file: "img/barcelona/barcelona-tree-square", width: 1190, height: 2576, alt: "A tree-lined pedestrian square with palms", caption: "Plane trees and palms in a city square" },
      { file: "img/barcelona/barcelona-train-wine", width: 1190, height: 2200, alt: "A small bottle of Spanish red wine and a glass on a train table", caption: "Ribera del Duero on the train from Barcelona to Valencia" },
    ],
    itinerary: {
      title: "Barcelona in 5 days",
      label: "A sample plan",
      footnote: "Sagrada Família and Park Güell need timed tickets; book weeks ahead in summer. Pair this with the Valencia guide for a week in Spain.",
      stops: [
        { days: "Day 1", place: "Gothic Quarter", note: "Cathedral, El Born, tapas crawl in the evening" },
        { days: "Day 2", place: "Sagrada Família", note: "Morning slot, then Casa Batlló on Passeig de Gràcia" },
        { days: "Day 3", place: "Montjuïc", note: "Cable car, Miró Foundation, sunset from the castle" },
        { days: "Day 4", place: "Barceloneta", note: "Beach morning, Park Güell late afternoon" },
        { days: "Day 5", place: "Train to Valencia", note: "About 3 hours by high-speed train; continue with the Valencia guide" },
      ],
    },
    basics: [
      { term: "Entry", text: "Schengen rules: visa-free for up to 90 days in any 180, biometrics at the border, and ETIAS due in late 2026. Check travel-europe.europa.eu before booking." },
      { term: "Money", text: "Euro (EUR). Cards accepted nearly everywhere." },
      { term: "Language", text: "Catalan and Spanish; English is common in tourist areas." },
      { term: "Power", text: "Type C and F plugs, 230 V." },
    ],
  },

  valencia: {
    name: "Valencia",
    country: "Spain",
    region: "europe",
    accent: "#b8530d",
    accentInk: "#ffffff",
    coords: "39.47° N, 0.38° W",
    currency: "Euro",
    budget: { dollars: 163, currency: "EUR" },
    summary: "Spain's third city, home of paella, with a 9 km park where a river used to run.",
    intro:
      "Valencia is easier-going than Barcelona and just as good on food. The old riverbed is now a long park that links the old town to the futuristic City of Arts and Sciences, and the beach is a tram ride away.",
    seasons: [1, 1, 2, 2, 2, 2, 1, 1, 2, 2, 1, 1],
    seasonNote: "Mild most of the year. Las Fallas (15 to 19 March) fills the city with giant sculptures and fireworks; book early or avoid it.",
    neighbourhoods: [
      { name: "Ciutat Vella", note: "The cathedral, the Silk Exchange, and the Central Market." },
      { name: "Ruzafa", note: "The city's best small restaurants and cafés." },
      { name: "El Cabanyal", note: "Tiled fishermen's houses by the beach." },
      { name: "Turia Gardens", note: "Run, cycle, or walk the old riverbed end to end." },
    ],
    gettingAround: [
      { term: "Metro and tram", text: "Metrovalencia lines 3 and 5 connect the airport to the centre in about 25 minutes." },
      { term: "By bike", text: "Flat and full of bike lanes. Valenbisi city bikes or a rental cover most trips." },
      { term: "To the beach", text: "Tram or bus from the centre to Malvarrosa in about 20 minutes." },
    ],
    scenes: [
      { file: "img/valencia/valencia-arts-sciences", width: 1600, height: 739, alt: "L'Hemisfèric and the Palau de les Arts reflected in the pools of the City of Arts and Sciences", label: "City of Arts and Sciences", position: "50% 55%" },
      { file: "img/valencia/valencia-plaza-reina", width: 1600, height: 739, alt: "Palm trees and crowds in Plaza de la Reina on a sunny afternoon", label: "Plaza de la Reina", position: "50% 45%" },
      { file: "img/valencia/valencia-old-town-night", width: 1600, height: 739, alt: "An ornate old-town facade with iron balconies, lit up at night", label: "The old town at night", position: "50% 35%" },
    ],
    cardPhoto: { file: "img/valencia/valencia-palau-arts", width: 1190, height: 2276, alt: "The Palau de les Arts opera house above a reflecting pool", position: "50% 52%" },
    gallery: [
      { file: "img/valencia/valencia-science-museum", width: 1600, height: 739, alt: "The white ribbed Science Museum beside a long turquoise pool", caption: "The Science Museum's skeleton of white ribs" },
      { file: "img/valencia/valencia-paella", width: 1190, height: 1850, alt: "A seafood paella with two large prawns in a black pan", caption: "Seafood paella, ordered at lunch the way locals do" },
      { file: "img/valencia/valencia-micalet", width: 1190, height: 2276, alt: "The octagonal Micalet bell tower against a deep blue sky", caption: "El Micalet, the cathedral's bell tower" },
      { file: "img/valencia/valencia-mercado-colon", width: 1190, height: 2576, alt: "The iron and glass roof of Mercado de Colón over cafés on two levels", caption: "Mercado de Colón, a modernist market turned café hall" },
      { file: "img/valencia/valencia-plaza-ayuntamiento", width: 1600, height: 739, alt: "Plaza del Ayuntamiento lined with grand buildings and palms", caption: "Plaza del Ayuntamiento, the city's main square" },
      { file: "img/valencia/valencia-ficus", width: 1190, height: 2576, alt: "The buttressed roots of a giant fig tree on a city street", caption: "Giant fig trees shade the city's squares" },
      { file: "img/valencia/valencia-parade", width: 1190, height: 2100, alt: "Costumed marchers in a palm-lined street packed with spectators", caption: "A festival parade through the centre" },
      { file: "img/valencia/valencia-pedestrian-street", width: 1190, height: 2576, alt: "A quiet pedestrian street paved in dark stone between pale buildings", caption: "Pedestrian streets off the main squares" },
      { file: "img/valencia/valencia-street-night", width: 1190, height: 2576, alt: "A lamp-lit old-town street at night", caption: "The old town after dinner" },
      { file: "img/valencia/valencia-rice-dish", width: 1556, height: 810, alt: "A golden rice dish with prawns in a wide iron pan", caption: "Paella is only the start: the city has dozens of rice dishes" },
    ],
    itinerary: {
      title: "Valencia in 3 days",
      label: "A sample plan",
      footnote: "Have paella at lunch, the way Valencians do, and try it in El Palmar by the lagoon.",
      stops: [
        { days: "Day 1", place: "Old town", note: "Central Market, Silk Exchange, the cathedral's tower" },
        { days: "Day 2", place: "Turia Gardens", note: "Bike the old riverbed to the City of Arts and Sciences" },
        { days: "Day 3", place: "Albufera", note: "Paella in El Palmar, a sunset boat on the lagoon" },
      ],
    },
    basics: [
      { term: "Entry", text: "Schengen rules: visa-free for up to 90 days in any 180, biometrics at the border, and ETIAS due in late 2026. Check travel-europe.europa.eu before booking." },
      { term: "Money", text: "Euro (EUR)." },
      { term: "Language", text: "Spanish and Valencian." },
      { term: "Getting there", text: "Valencia Airport (VLC), usually via Madrid or another European hub, or 3 hours by high-speed train from Barcelona." },
    ],
  },

  curacao: {
    name: "Curaçao",
    country: "Dutch Caribbean",
    region: "caribbean",
    accent: "#1a9fb3",
    accentInk: "#14262e",
    coords: "12.17° N, 68.98° W",
    currency: "Caribbean guilder; US dollars accepted",
    budget: { dollars: 332, currency: "XCG" },
    summary: "Pastel Dutch waterfronts, small coves, and some of the Caribbean's easiest shore diving.",
    intro:
      "Curaçao sits south of the hurricane belt, so it's dependable most of the year. Willemstad's colourful waterfront is the postcard, but the reason to stay a week is the string of small beaches and reefs along the west coast.",
    seasons: [2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1],
    seasonNote: "Warm and dry year-round, and rarely touched by hurricanes. October to December brings short showers; January to April is peak season.",
    neighbourhoods: [
      { name: "Punda & Otrobanda", note: "Willemstad's two waterfront districts, joined by the floating Queen Emma Bridge." },
      { name: "Pietermaai", note: "Restored mansions turned into restaurants and small hotels." },
      { name: "Westpunt", note: "Quiet coves like Grote Knip and Playa Lagun, plus Christoffel Park." },
      { name: "Jan Thiel", note: "Beach clubs and the busiest stretch of the south coast." },
    ],
    gettingAround: [
      { term: "Rent a car", text: "The beaches are spread out and buses are infrequent. Driving is on the right." },
      { term: "From the airport", text: "Hato (CUR) is about 20 minutes from Willemstad." },
      { term: "Diving", text: "Many reefs start a few metres from shore, so you can dive without a boat." },
    ],
    scenes: [
      { file: "img/curacao/curacao-willemstad", width: 1600, height: 646, alt: "Willemstad's pastel Dutch waterfront at dusk, with the lit arches of the Queen Emma pontoon bridge on the right", label: "Willemstad at dusk", position: "50% 60%" },
      { file: "img/curacao/curacao-sunset", width: 1600, height: 646, alt: "The sun setting over calm water beside a wooden pier and a palm tree", label: "Sunset from the water", position: "50% 55%" },
      { file: "img/curacao/curacao-sea-view", width: 1600, height: 646, alt: "Bright turquoise water over a reef, seen through trees from the cliff above", label: "Over the reef", position: "50% 60%" },
      { file: "img/curacao/curacao-pier", width: 1600, height: 646, alt: "A long wooden jetty running out to sea under heavy grey clouds, with thatched palapas beside it", label: "The jetty", position: "50% 55%" },
    ],
    cardPhoto: { file: "img/curacao/curacao-willemstad", width: 1600, height: 646, alt: "Willemstad's pastel waterfront beside the Queen Emma Bridge", position: "45% 70%" },
    gallery: [
      { file: "img/curacao/curacao-dolphins", width: 1600, height: 1067, alt: "Two bottlenose dolphins leaping together above a rocky lagoon", caption: "Two dolphins leaping at once" },
      { file: "img/curacao/curacao-palapas", width: 1600, height: 646, alt: "Two thatched palapas and white loungers facing a calm bay with a breakwater", caption: "Palapas and loungers on a sheltered beach" },
      { file: "img/curacao/curacao-hotel-pool", width: 1600, height: 646, alt: "A dark-tiled pool with shaded daybeds under sea-grape trees", caption: "A pool tucked under sea-grape trees" },
      { file: "img/curacao/curacao-villa-pool", width: 1600, height: 646, alt: "A small private plunge pool on a timber deck, surrounded by palms and lit at dusk", caption: "A private plunge pool at dusk" },
      { file: "img/curacao/curacao-carpaccio", width: 1190, height: 2400, alt: "Thin slices of beef carpaccio with rocket, pine nuts and shaved cheese", caption: "Beef carpaccio with rocket and pine nuts" },
      { file: "img/curacao/curacao-shrimp", width: 1190, height: 2400, alt: "Prawns in a creamy orange sauce with a slice of sesame bread", caption: "Prawns in a creamy sauce on a terrace" },
    ],
    itinerary: {
      title: "Curaçao in 6 days",
      label: "A sample plan",
      footnote: "Split the stay: three nights in Willemstad, three near the west-coast beaches.",
      stops: [
        { days: "Days 1–2", place: "Willemstad", note: "Punda, the floating bridge, dinner in Pietermaai" },
        { days: "Day 3", place: "Christoffel Park", note: "Hike the island's high point early, before the heat" },
        { days: "Days 4–5", place: "West coast", note: "Grote Knip, Playa Lagun, snorkel with turtles at Playa Piskado" },
        { days: "Day 6", place: "Fly home", note: "Last swim at Cas Abao on the way to the airport" },
      ],
    },
    basics: [
      { term: "Entry", text: "Every traveller, children included, completes a Digital Immigration Card at dicardcuracao.com before each trip." },
      { term: "Money", text: "Caribbean guilder (XCG), which replaced the Antillean guilder in 2025. US dollars and cards are widely accepted." },
      { term: "Language", text: "Papiamentu, Dutch, English, and Spanish are all spoken." },
      { term: "Power", text: "127 V with US-style Type A and B plugs; some places have 220 V European sockets." },
    ],
  },

  antigua: {
    name: "Antigua",
    country: "Antigua and Barbuda",
    region: "caribbean",
    accent: "#b8324f",
    accentInk: "#ffffff",
    coords: "17.07° N, 61.80° W",
    currency: "EC dollar; US dollars accepted",
    budget: { dollars: 406, currency: "XCD" },
    summary: "An island known for having a beach for every day of the year, and a Georgian dockyard where sailors still tie up.",
    intro:
      "Antigua is about the water: calm west-coast beaches, Atlantic-side bays, and English Harbour, where Nelson's Dockyard is still a working marina. Pick a beach base and plan a few days out on the water.",
    seasons: [2, 2, 2, 2, 1, 1, 1, 0, 0, 0, 1, 2],
    seasonNote: "December to April is dry and breezy. Hurricane season runs June to November, with August to October the riskiest.",
    neighbourhoods: [
      { name: "English Harbour", note: "Nelson's Dockyard, a UNESCO site, and Shirley Heights for the Sunday sunset party." },
      { name: "Dickenson Bay", note: "Calm water and the island's busiest beach strip." },
      { name: "Jolly Harbour", note: "A marina, a long beach, and easy access to the south-west coast." },
      { name: "St John's", note: "The capital: the cathedral, markets, and the cruise pier." },
    ],
    gettingAround: [
      { term: "Taxis", text: "Fares are fixed by destination; confirm the price before you get in." },
      { term: "Driving", text: "Driving is on the left, and renters buy a local temporary permit." },
      { term: "Barbuda", text: "A ferry or short flight reaches Barbuda's pink-sand beaches for a day trip." },
    ],
    scenes: [
      { file: "img/antigua/antigua-sunset-bay", width: 1600, height: 646, alt: "The sun setting over a bay with a catamaran at anchor, seen over bougainvillea and rooftops", label: "Sunset over the bay", position: "50% 55%" },
      { file: "img/antigua/antigua-turquoise-beach", width: 1600, height: 646, alt: "A curve of pale sand beside turquoise water, with a catamaran and floating lounge platforms", label: "Turquoise shallows", position: "50% 55%" },
      { file: "img/antigua/antigua-beach-restaurant", width: 1600, height: 646, alt: "A beachfront restaurant terrace looking out over a blue bay dotted with sailboats", label: "Lunch above the bay", position: "50% 55%" },
      { file: "img/antigua/antigua-rooftops-sea", width: 1600, height: 646, alt: "Hillside rooftops and flowering terraces above a deep blue sea", label: "Above the beach", position: "50% 60%" },
    ],
    cardPhoto: { file: "img/antigua/antigua-turquoise-beach", width: 1600, height: 646, alt: "Pale sand and turquoise water on an Antigua beach", position: "50% 55%" },
    gallery: [
      { file: "img/antigua/antigua-clear-water", width: 1600, height: 540, alt: "Clear turquoise water over rocks and sand, with a floating platform in the distance", caption: "Clear shallows, a few steps from the sand" },
      { file: "img/antigua/antigua-hillside", width: 1600, height: 441, alt: "White hillside houses above a beach, with a yellow catamaran and a motorboat moored in turquoise water", caption: "Hillside villas above the bay, with the catamaran for a day sail" },
      { file: "img/antigua/antigua-sunset-clouds", width: 1600, height: 646, alt: "Dark clouds with a strip of orange light over calm sea, thatched roofs in the corner", caption: "Dusk after a passing shower" },
      { file: "img/antigua/antigua-seagull", width: 1190, height: 2400, alt: "A laughing gull perched on a railing above a long, empty beach with a green hill behind", caption: "A laughing gull keeping watch over the beach" },
      { file: "img/antigua/antigua-bougainvillea-path", width: 1190, height: 2400, alt: "A shaded concrete path lined with bright pink bougainvillea and red-leaved plants", caption: "Bougainvillea along a resort path" },
      { file: "img/antigua/antigua-beach-curve", width: 1190, height: 2400, alt: "A curve of sand and calm green water beneath a stormy sky, with a wooded headland beyond", caption: "A quiet beach under a passing storm" },
      { file: "img/antigua/antigua-headland", width: 1600, height: 646, alt: "A wooded headland of green-roofed cottages above a sandy beach, with a small floating bar on the bay", caption: "The headland across the bay" },
      { file: "img/antigua/antigua-garden-bay", width: 1190, height: 2400, alt: "A winding path and stepping stones across a lawn toward palms and a calm bay with hills beyond", caption: "Stepping stones down to the bay" },
      { file: "img/antigua/antigua-banana-house", width: 1190, height: 2400, alt: "A mint-green wooden house among banana plants and a red flamboyant tree, with hillside villas above", caption: "A mint-green house among banana plants" },
      { file: "img/antigua/antigua-eggs-benedict", width: 1600, height: 646, alt: "Two eggs Benedict on muffins with smoked salmon and hollandaise", caption: "Eggs Benedict with smoked salmon for breakfast" },
      { file: "img/antigua/antigua-lobster", width: 1190, height: 2400, alt: "Grilled lobster tail with a green papaya salad, peanuts and a lime wedge", caption: "Grilled lobster tail with green papaya salad" },
      { file: "img/antigua/antigua-ravioli", width: 1190, height: 2400, alt: "Ravioli in an orange sauce with foam and cherry tomatoes on a blue plate", caption: "Ravioli in a bisque-style sauce" },
      { file: "img/antigua/antigua-tartare", width: 1190, height: 2400, alt: "Tuna tartare topped with dots of cream and avocado purée on a dark bowl", caption: "Tuna tartare with avocado and cream" },
    ],
    itinerary: {
      title: "Antigua in 5 days",
      label: "A sample plan",
      footnote: "Time the trip to include a Sunday at Shirley Heights.",
      stops: [
        { days: "Day 1", place: "Dickenson Bay", note: "Land, swim, and settle in" },
        { days: "Day 2", place: "Catamaran day", note: "Sail round to Cades Reef and snorkel" },
        { days: "Day 3", place: "English Harbour", note: "Nelson's Dockyard, then Shirley Heights at sunset" },
        { days: "Day 4", place: "Barbuda", note: "Day trip to the pink sand and the frigate bird colony" },
        { days: "Day 5", place: "Half Moon Bay", note: "Atlantic-side beach before the flight" },
      ],
    },
    basics: [
      { term: "Entry", text: "Visa-free for US citizens. Complete the ArriveAntigua form within 72 hours of flying; your passport needs six months' validity." },
      { term: "Money", text: "Eastern Caribbean dollar (XCD), pegged to the US dollar. US dollars are widely accepted." },
      { term: "Power", text: "Type A and B plugs; supply is mostly 230 V, so check chargers are dual-voltage." },
      { term: "Airport", text: "V.C. Bird International (ANU), with direct flights from several US cities." },
    ],
  },

  "san-diego": {
    name: "San Diego",
    country: "California, USA",
    region: "us",
    accent: "#2468a6",
    accentInk: "#ffffff",
    coords: "32.72° N, 117.16° W",
    currency: "US dollar",
    budget: { dollars: 202 },
    summary: "Beach towns, Balboa Park, and tacos, with weather that rarely gets in the way.",
    intro:
      "San Diego is a string of distinct beach neighbourhoods tied to a compact downtown. The weather is mild all year; the trip is more about choosing between surf towns, the harbour, and day trips inland.",
    seasons: [1, 1, 2, 2, 1, 1, 2, 2, 2, 2, 1, 1],
    seasonNote: "Pleasant all year. May and June can be grey along the coast; September and October are warm and quieter.",
    neighbourhoods: [
      { name: "La Jolla", note: "Sea lions at the Cove, tide pools, and kayaking the caves." },
      { name: "Little Italy", note: "The best base downtown: walkable, with great restaurants." },
      { name: "North Park", note: "Breweries, coffee, and Balboa Park next door." },
      { name: "Coronado", note: "The Hotel del Coronado and a wide, calm beach." },
    ],
    gettingAround: [
      { term: "Trolley", text: "The trolley covers downtown, Old Town, and the border; pay with the PRONTO app or card." },
      { term: "From the airport", text: "San Diego International is about 10 minutes from downtown." },
      { term: "A car helps", text: "For La Jolla, the beach towns, and day trips, renting is easier than transit." },
    ],
    itinerary: {
      title: "San Diego in 4 days",
      label: "A sample plan",
      footnote: "Add a day inland: Julian for apple pie or the Anza-Borrego desert in spring.",
      stops: [
        { days: "Day 1", place: "Downtown", note: "Little Italy, the harbour, the USS Midway" },
        { days: "Day 2", place: "Balboa Park", note: "Museums and gardens, dinner in North Park" },
        { days: "Day 3", place: "La Jolla", note: "Kayak the sea caves, Torrey Pines at sunset" },
        { days: "Day 4", place: "Coronado", note: "Bike the island, beach afternoon" },
      ],
    },
    basics: [
      { term: "Getting there", text: "San Diego International (SAN). Domestic flights need a REAL ID or passport." },
      { term: "Weather", text: "Ocean water stays cool; bring a layer for evenings even in summer." },
      { term: "Mexico", text: "Tijuana is across the border by trolley. Bring a passport or passport card to return." },
    ],
    scenes: [
      { file: "img/san-diego/sd-sea-lions", width: 1600, height: 680, alt: "Sea lions, cormorants and a pelican resting on pale rocks above dark blue water", label: "Sea lions on the rocks", position: "50% 55%" },
      { file: "img/san-diego/sd-succulents", width: 1190, height: 2480, alt: "A tangle of curling aloe and a pale rosette succulent beside a garden pool", label: "A succulent garden", position: "50% 50%" },
    ],
    cardPhoto: { file: "img/san-diego/sd-sea-lions", width: 1600, height: 680, alt: "Sea lions and seabirds on the rocks", position: "50% 55%" },
    gallery: [
      { file: "img/san-diego/sd-cocktails", width: 1600, height: 575, alt: "Four colourful cocktails around a glowing pink crystal on a dark table", caption: "Four cocktails around a glowing crystal" },
    ],
  },

  "new-york": {
    name: "New York City",
    country: "New York, USA",
    region: "us",
    accent: "#f0c419",
    accentInk: "#14262e",
    coords: "40.71° N, 74.01° W",
    currency: "US dollar",
    budget: { dollars: 326 },
    summary: "Five boroughs, a subway that runs all night, and neighbourhoods worth a whole day each.",
    intro:
      "New York is best planned by neighbourhood, not by landmark. Group each day around one part of the city and you'll spend it walking and eating instead of crossing town on the subway.",
    seasons: [0, 0, 1, 2, 2, 2, 1, 1, 2, 2, 1, 1],
    seasonNote: "Late spring and autumn are ideal. July and August are humid. December has the holiday windows, the Rockefeller Center tree, and trees in Madison Square and Washington Square parks.",
    neighbourhoods: [
      { name: "Lower Manhattan", note: "The 9/11 Memorial, Battery Park, and the Staten Island Ferry." },
      { name: "West Village", note: "Tree-lined streets and some of the city's best small restaurants." },
      { name: "Upper West Side", note: "Central Park, the Natural History Museum, and a quieter base." },
      { name: "Williamsburg", note: "Brooklyn's waterfront, with skyline views from Domino Park." },
    ],
    gettingAround: [
      { term: "Subway", text: "Tap a contactless card or phone at OMNY readers; MetroCards are no longer sold. Fares cap after 12 rides in 7 days." },
      { term: "From the airports", text: "AirTrain from JFK to the subway or LIRR; from Newark, AirTrain to NJ Transit to Penn Station." },
      { term: "On foot", text: "Manhattan's grid makes walking easy; 20 north-south blocks are about a mile." },
    ],
    itinerary: {
      title: "New York in 4 days",
      label: "A sample plan",
      footnote: "Book Broadway and the observation decks in advance; same-day TKTS works for flexible plans.",
      stops: [
        { days: "Day 1", place: "Lower Manhattan", note: "9/11 Memorial, Brooklyn Bridge walk, DUMBO dinner" },
        { days: "Day 2", place: "Midtown", note: "MoMA, Rockefeller Center, a Broadway show" },
        { days: "Day 3", place: "Central Park", note: "The Met, the park end to end, Upper West Side" },
        { days: "Day 4", place: "Downtown", note: "High Line, Chelsea Market, West Village evening" },
      ],
    },
    basics: [
      { term: "Getting there", text: "JFK, LaGuardia (LGA), or Newark (EWR). Domestic flights need a REAL ID or passport." },
      { term: "Money", text: "Tipping of 18 to 20 percent is expected at restaurants and bars." },
      { term: "Timing", text: "Museums like the Met and MoMA are busiest on weekends; go on weekday mornings." },
      { term: "In winter", text: "Late November to early January is the holiday season: lit trees at Rockefeller Center and in the parks, decorated bars, and the biggest crowds. Book observation decks for dusk, and dress for the cold." },
    ],
    scenes: [
      { file: "img/new-york/nyc-midtown-night", width: 1600, height: 2133, alt: "Midtown Manhattan at night from above, with the lit spire of One Bryant Park and the ice rink glowing blue", label: "Midtown from above", position: "50% 35%" },
      { file: "img/new-york/nyc-chrysler", width: 1600, height: 1200, alt: "The lit crown of the Chrysler Building above the East River at night", label: "The Chrysler Building", position: "50% 45%" },
      { file: "img/new-york/nyc-empire-deck", width: 1600, height: 2133, alt: "The Empire State Building lit in red and green above the Midtown grid at night", label: "Empire State, lit for the holidays", position: "50% 40%" },
      { file: "img/new-york/nyc-rockefeller-tree", width: 1600, height: 1958, alt: "The Rockefeller Center Christmas tree covered in multicoloured lights between two towers", label: "Rockefeller Center", position: "50% 55%" },
      { file: "img/new-york/nyc-washington-arch", width: 1600, height: 1726, alt: "The floodlit Washington Square Arch framing a lit Christmas tree on a wet night", label: "Washington Square Arch", position: "50% 40%" },
    ],
    cardPhoto: { file: "img/new-york/nyc-midtown-night", width: 1600, height: 2133, alt: "Midtown Manhattan lit up at night", position: "50% 40%" },
    gallery: [
      { file: "img/new-york/nyc-empire-street", width: 1600, height: 2133, alt: "The top of the Empire State Building glowing red and green behind bare branches", caption: "The Empire State Building from a Chelsea street" },
      { file: "img/new-york/nyc-madison-tree", width: 1600, height: 2133, alt: "A small Christmas tree strung with warm lights in Madison Square Park at dusk", caption: "Madison Square Park's tree at dusk" },
      { file: "img/new-york/nyc-lit-passage", width: 1600, height: 2133, alt: "A brick passage with an iron gate and a tunnel of fairy lights leading to a courtyard", caption: "A tunnel of lights beside the High Line" },
      { file: "img/new-york/nyc-holiday-bar", width: 1600, height: 2133, alt: "A bar covered in Christmas decorations: a stag, glowing reindeer, red poinsettias and garlands", caption: "A bar done up for Christmas, every surface covered" },
      { file: "img/new-york/nyc-mirror-floor", width: 1600, height: 2133, alt: "Light beams in green and blue repeating endlessly in a mirrored ceiling and glass floor", caption: "The mirrored room at an observation deck" },
      { file: "img/new-york/nyc-butterbeer", width: 1190, height: 2455, alt: "A ceiling of hundreds of glowing amber bottles above a snack counter", caption: "Hundreds of lit bottles over a Harry Potter shop's snack bar" },
      { file: "img/new-york/nyc-owl-staircase", width: 1190, height: 2455, alt: "A bronze owl with spread wings on a stone column in the middle of a spiral staircase", caption: "The bronze owl at the heart of the Harry Potter store" },
      { file: "img/new-york/nyc-met-urn", width: 1600, height: 661, alt: "A carved marble ram's head among vines and grapes on a large urn", caption: "A marble ram's head at the Met" },
      { file: "img/new-york/nyc-central-park", width: 1600, height: 844, alt: "Autumn trees reflected in a leaf-covered pond in Central Park, with towers behind", caption: "The Pond in Central Park in autumn" },
    ],
  },
  "washington-dc": {
    name: "Washington, D.C.",
    country: "United States",
    region: "us",
    accent: "#2f6b4f",
    accentInk: "#ffffff",
    coords: "38.91° N, 77.04° W",
    currency: "US dollar",
    budget: { dollars: 198 },
    summary: "Monuments, free museums, and a Metro that makes it all easy to reach.",
    intro:
      "Washington is compact and easy to plan. The big sights line the National Mall, the Metro reaches almost everything else, and most of the museums cost nothing. Reserve the few that need tickets, and leave room to wander.",
    seasons: [0, 0, 1, 2, 2, 1, 0, 0, 2, 2, 1, 1],
    seasonNote: "Spring and autumn are best. The cherry blossoms bloom in late March or early April, but the peak shifts each year. July and August are hot and humid.",
    neighbourhoods: [
      { name: "National Mall", note: "The Lincoln Memorial, the Reflecting Pool, the Monument, and the Smithsonian museums." },
      { name: "Penn Quarter", note: "Ford's Theatre, restaurants, and Metro Center close by." },
      { name: "Capitol Hill", note: "The Capitol, the Library of Congress, and Eastern Market." },
      { name: "Georgetown", note: "Cobbled streets, canal-side walks, and shopping." },
    ],
    gettingAround: [
      { term: "Metro", text: "Tap a SmarTrip card or a contactless card at both the entry and exit gates, using the same payment each time. Weekday fares run from $2.25 to $6.75; evenings and weekends are cheaper." },
      { term: "From the airports", text: "Reagan National (DCA) has its own Metro station, and Dulles (IAD) is on the Silver Line." },
      { term: "On foot", text: "The Capitol to the Lincoln Memorial is about 2 miles. Walk part of it and take the Metro for the rest." },
    ],
    itinerary: {
      title: "Washington in 3 days",
      label: "A sample plan",
      footnote: "Most Smithsonian museums are free; Capitol tours are free but need booking ahead.",
      stops: [
        { days: "Day 1", place: "The Mall", note: "Lincoln Memorial at sunrise, the Reflecting Pool, the Monument" },
        { days: "Day 2", place: "Museums", note: "Natural History and the Smithsonian Castle, then Ford's Theatre" },
        { days: "Day 3", place: "Capitol Hill", note: "Capitol tour, then Georgetown in the evening" },
      ],
    },
    basics: [
      { term: "Getting there", text: "Reagan National (DCA), Dulles (IAD), or Baltimore (BWI). Domestic flights need a REAL ID or passport." },
      { term: "Washington Monument", text: "Everyone aged 2 and up needs a timed ticket. Reserve on recreation.gov for a $1 fee (released daily at 10 am, up to 30 days ahead), or try for free same-day tickets at the lodge on 15th Street from 8:45 am. It closes one day early in most months for maintenance." },
      { term: "Ford's Theatre", text: "A $5 timed ticket covers the museum, the theatre, and the Petersen House. Free same-day tickets are limited. The theatre can close for rehearsals or performances." },
    ],
    scenes: [
      { file: "img/washington-dc/dc-lincoln-memorial", width: 1600, height: 720, alt: "The columned front of the Lincoln Memorial under a blue sky", label: "Lincoln Memorial", position: "50% 50%" },
      { file: "img/washington-dc/dc-monument-from-steps", width: 1190, height: 2180, alt: "The Washington Monument and the Reflecting Pool seen from the Lincoln Memorial steps", label: "From the Lincoln steps", position: "50% 45%" },
      { file: "img/washington-dc/dc-capitol", width: 1190, height: 2300, alt: "The Capitol dome at the end of Pennsylvania Avenue", label: "The Capitol", position: "50% 40%" },
      { file: "img/washington-dc/dc-monument-base", width: 1190, height: 2250, alt: "The Washington Monument backlit by the sun, ringed by flags", label: "The Washington Monument", position: "50% 45%" },
      { file: "img/washington-dc/dc-smithsonian-castle", width: 1190, height: 2250, alt: "The red sandstone towers of the Smithsonian Castle", label: "The Smithsonian Castle", position: "50% 40%" },
    ],
    cardPhoto: { file: "img/washington-dc/dc-monument-from-steps", width: 1190, height: 2180, alt: "The Washington Monument from the Lincoln Memorial steps", position: "50% 45%" },
    gallery: [
      { file: "img/washington-dc/dc-reflecting-pool", width: 1190, height: 2300, alt: "The Reflecting Pool stretching toward the Washington Monument", caption: "The Reflecting Pool, looking toward the Monument" },
      { file: "img/washington-dc/dc-lincoln-from-pool", width: 1190, height: 2300, alt: "The Lincoln Memorial across the water from a low angle", caption: "The Lincoln Memorial across the Reflecting Pool" },
      { file: "img/washington-dc/dc-lincoln-statue", width: 1190, height: 2100, alt: "The seated marble statue of Abraham Lincoln", caption: "The seated statue inside the memorial" },
      { file: "img/washington-dc/dc-hotel-view", width: 1190, height: 2576, alt: "The Washington Monument seen from a high hotel window", caption: "The Monument from an upper floor" },
      { file: "img/washington-dc/dc-natural-history", width: 1600, height: 898, alt: "The columned entrance of the National Museum of Natural History", caption: "The National Museum of Natural History" },
      { file: "img/washington-dc/dc-fords-theatre", width: 1600, height: 739, alt: "The interior of Ford's Theatre with its balconies and flags", caption: "Inside Ford's Theatre" },
      { file: "img/washington-dc/dc-petersen-plaque", width: 1190, height: 1400, alt: "A plaque on the Petersen House reading Abraham Lincoln died in this house", caption: "The house across the street where Lincoln died" },
      { file: "img/washington-dc/dc-book-tower", width: 1020, height: 2576, alt: "A spiral staircase wrapped around a tall tower of books about Lincoln", caption: "A tower of books about Lincoln at Ford's Theatre Center" },
      { file: "img/washington-dc/dc-metro-vault", width: 1600, height: 739, alt: "A Metro station's long concrete vault with coffered ceiling", caption: "A Metro station's concrete vault" },
      { file: "img/washington-dc/dc-foggy-bottom", width: 1190, height: 1200, alt: "The Foggy Bottom-GWU Metro station sign with Orange, Silver and Blue line badges", caption: "Foggy Bottom-GWU, on the Orange, Silver and Blue lines" },
      { file: "img/washington-dc/dc-diamond", width: 1190, height: 2576, alt: "A large marquise-cut diamond set in a ring", caption: "A very large diamond on display" },
    ],
  },

  seattle: {
    name: "Seattle",
    country: "Washington, USA",
    region: "us",
    accent: "#1d6a72",
    accentInk: "#ffffff",
    coords: "47.61° N, 122.33° W",
    currency: "US dollar",
    budget: { dollars: 205 },
    summary: "Water on every side, a very good aquarium, and the Space Needle in the middle.",
    intro:
      "Seattle sits between Puget Sound and Lake Washington, and the best days use the water. Start at the waterfront and the market, ride the light rail between neighbourhoods, and save a clear evening for the view from the Needle.",
    seasons: [0, 0, 0, 1, 2, 2, 2, 2, 2, 1, 0, 0],
    seasonNote: "Summer is dry and bright, and the best time to go. Winters are grey and wet; spring and early autumn are mild and quieter.",
    neighbourhoods: [
      { name: "Waterfront", note: "The Seattle Aquarium, the piers, and views over Elliott Bay." },
      { name: "Pike Place", note: "The market, with food stalls, flowers, and a view of the harbour." },
      { name: "Seattle Center", note: "The Space Needle, the lawns around it, and a short monorail ride from Westlake." },
      { name: "Capitol Hill", note: "Cafes, bars, and bookshops, a stop or two from downtown by light rail." },
    ],
    gettingAround: [
      { term: "Light rail", text: "The Link 1 Line runs from the airport to Westlake in about 40 minutes, with trains every 8 to 15 minutes and a flat adult fare of $3. Service runs Monday to Saturday 5 am to 1 am and Sunday 6 am to midnight." },
      { term: "Paying", text: "Use an ORCA card, or tap a contactless card or phone wallet." },
      { term: "Monorail", text: "Westlake to Seattle Center takes about 3 minutes and costs $4 one way; ORCA works." },
    ],
    itinerary: {
      title: "Seattle in 3 days",
      label: "A sample plan",
      footnote: "Check ferry schedules before planning a day trip across the Sound.",
      stops: [
        { days: "Day 1", place: "Waterfront", note: "The aquarium, Pike Place Market, sunset on the piers" },
        { days: "Day 2", place: "Seattle Center", note: "Space Needle, then the lawns and museums nearby" },
        { days: "Day 3", place: "Neighbourhoods", note: "Capitol Hill by light rail, coffee and a bookshop" },
      ],
    },
    basics: [
      { term: "Getting there", text: "Seattle-Tacoma (SEA), connected to downtown by the Link light rail. Domestic flights need a REAL ID or passport." },
      { term: "Weather", text: "It changes quickly. Bring a light waterproof layer in any season." },
      { term: "Timing", text: "For the Space Needle and the waterfront, pick a clear day; the view is the point." },
    ],
    scenes: [
      { file: "img/seattle/seattle-sunset", width: 1190, height: 2420, alt: "Sunset over Puget Sound, with the sky turning orange behind a pier and distant hills", label: "Sunset on the Sound", position: "50% 60%" },
      { file: "img/seattle/seattle-space-needle", width: 1070, height: 2420, alt: "The Space Needle rising above trees and a lawn under a deep blue sky", label: "The Space Needle", position: "50% 25%" },
      { file: "img/seattle/seattle-fur-seal", width: 1600, height: 2133, alt: "A seal on a rock inside the aquarium, with ferries on Elliott Bay seen through the windows behind it", label: "A seal at the aquarium", position: "50% 40%" },
    ],
    cardPhoto: { file: "img/seattle/seattle-space-needle", width: 1070, height: 2420, alt: "The Space Needle above trees", position: "50% 25%" },
    gallery: [
      { file: "img/seattle/seattle-jellyfish", width: 1600, height: 1815, alt: "A pale moon jellyfish glowing purple in a dark tank", caption: "A moon jelly in its tank" },
    ],
  },
  nassau: {
    name: "Nassau",
    country: "The Bahamas",
    region: "caribbean",
    accent: "#0b7a86",
    accentInk: "#ffffff",
    coords: "25.05° N, 77.35° W",
    currency: "Bahamian dollar",
    summary: "Turquoise water, pink-sand beaches, and resort life an hour or so by air from Florida.",
    intro:
      "Nassau is the Bahamian capital, on New Providence island, joined by a bridge to Paradise Island and its resorts. Spend one day downtown on foot, then give the rest to the beach, the pool, and the water.",
    seasons: [2, 2, 2, 2, 1, 1, 1, 0, 0, 0, 1, 2],
    seasonNote: "December to April is the dry, mild season and the busiest. The Atlantic hurricane season runs June to November, with September and October the riskiest; prices drop, so buy travel insurance.",
    neighbourhoods: [
      { name: "Paradise Island", note: "Beach resorts, pools, and an aquarium-lined atrium, over the bridge from downtown." },
      { name: "Downtown Nassau", note: "Bay Street, the straw market, and the harbour front." },
      { name: "Cable Beach", note: "A long beach with hotels, restaurants, and a quieter feel." },
      { name: "Arawak Cay", note: "Known for the Fish Fry, a row of casual stands serving conch and fried fish." },
    ],
    gettingAround: [
      { term: "Taxis", text: "Plentiful at Lynden Pindling International Airport. Approximate fares for two people are $36 to downtown, $30 to Cable Beach, and $45 to Paradise Island plus the bridge toll. Tip about 15 percent, and ask whether the driver takes cards." },
      { term: "Jitneys", text: "Local buses cover downtown and Cable Beach for about $1.50 one way. Bring exact change." },
      { term: "Water taxi", text: "A boat links downtown and Paradise Island in about 10 minutes for roughly $7. Confirm the departure point and price before you go." },
      { term: "No ride-hailing", text: "There are no ride-sharing services, so book transfers or taxis ahead." },
    ],
    itinerary: {
      title: "Nassau in 4 days",
      label: "A sample plan",
      footnote: "All costs are approximate. Check fares and times locally before you travel.",
      stops: [
        { days: "Day 1", place: "Downtown", note: "Bay Street, the straw market, harbour views" },
        { days: "Day 2", place: "Paradise Island", note: "Beach morning, pool afternoon, a walk to the fountains at night" },
        { days: "Day 3", place: "Arawak Cay", note: "Fish Fry lunch, then Cable Beach" },
        { days: "Day 4", place: "Slow day", note: "Sunrise walk, a last swim, late checkout" },
      ],
    },
    basics: [
      { term: "Getting there", text: "Lynden Pindling International (NAS). US citizens need a valid US passport; you may be asked for proof of a return ticket and of funds." },
      { term: "Money", text: "The Bahamian dollar is pegged one-to-one to the US dollar, and US dollars are widely accepted." },
      { term: "On arrival", text: "Fill in an immigration form and keep the stub until you leave." },
      { term: "Other passports", text: "Some nationalities need a Bahamas visa, so check the Bahamian government's list before booking." },
    ],
    scenes: [
      { file: "img/nassau/nassau-lobby-fountain", width: 1600, height: 1146, alt: "A marble fountain on a wooden plinth in an open lobby, framed by palms and a strip of turquoise sea", label: "The view from the lobby", position: "50% 45%" },
      { file: "img/nassau/nassau-beach", width: 1600, height: 1146, alt: "Shallow turquoise water over pale sand under a sky of small white clouds", label: "The beach", position: "50% 50%" },
      { file: "img/nassau/nassau-pond-sunny", width: 1600, height: 1146, alt: "A clear green lagoon among rocks and palms, with a white egret on the rocks", label: "The lagoon garden", position: "50% 55%" },
      { file: "img/nassau/nassau-pool", width: 1600, height: 1146, alt: "Striped loungers beside a pool lined with tall palms under a blue sky", label: "By the pool", position: "50% 45%" },
      { file: "img/nassau/nassau-atrium", width: 1600, height: 1146, alt: "A grand arched atrium with potted palms above a wall of aquarium glass", label: "The atrium", position: "50% 40%" },
    ],
    cardPhoto: { file: "img/nassau/nassau-beach", width: 1600, height: 1146, alt: "Turquoise shallows on a pale beach", position: "50% 50%" },
    gallery: [
      { file: "img/nassau/nassau-sunset", width: 1600, height: 1146, alt: "Dusk over a curving beach, with the sky fading from blue to orange above the sea", caption: "Sunset from a high window" },
      { file: "img/nassau/nassau-night-fountains", width: 1600, height: 2054, alt: "A long series of lit fountain pools between palms and terracotta walls at night", caption: "The fountain walk at night" },
      { file: "img/nassau/nassau-pond-morning", width: 1600, height: 2054, alt: "A green lagoon edged with rock, seen between palm trunks in soft morning light", caption: "The lagoon in the morning" },
      { file: "img/nassau/nassau-pond-window", width: 1600, height: 2054, alt: "A lagoon seen through a window frame, with palms and flowering plants", caption: "The lagoon through the glass" },
      { file: "img/nassau/nassau-arcade-swings", width: 1600, height: 2054, alt: "A long stone arcade with wooden ceiling, lanterns and black swing seats", caption: "A shaded arcade with swing seats" },
      { file: "img/nassau/nassau-lounge", width: 1600, height: 1146, alt: "Purple sofas and low tables in an open-sided lounge facing a garden", caption: "An open-air lounge" },
      { file: "img/nassau/nassau-pond-chairs", width: 1600, height: 1146, alt: "Two carved dark chairs facing a lagoon with a waterfall behind rock and palms", caption: "Chairs facing the lagoon" },
      { file: "img/nassau/nassau-garden", width: 1600, height: 1146, alt: "Lush tropical planting with tall palm trunks beside a wooden walkway", caption: "The garden from the walkway" },
    ],
  },
};

// Display order on the index pages.
export const destinationOrder = ["london", "paris", "barcelona", "valencia", "curacao", "antigua", "san-diego", "new-york", "washington-dc", "seattle", "nassau"];
