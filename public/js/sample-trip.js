// The made-up trip on the sample client portal (/sample-trip/). It follows the
// "London and Paris in 8 days" plan on the home page. The travellers, stays and
// confirmation codes are invented, and the page says so. June 12, 2027 is a Saturday.
//   bookings: status is "confirmed" or "waiting"
//   checklist: done sets what is ticked when the page opens
export const sampleTrip = {
  title: "London and Paris",
  dates: "June 12 to 19, 2027",
  travellers: "Two travellers",
  photo: { file: "img/london/london-westminster-aerial", width: 1600, height: 961, alt: "", position: "50% 40%" },

  days: [
    { day: 1, date: "Sat, June 12", place: "London", items: [
      { time: "10:15", text: "Land at Heathrow. The Elizabeth line reaches the centre in about 30 minutes." },
      { time: "15:00", text: "Check in at Covent Garden" },
      { time: "18:30", text: "Early dinner nearby, then an easy night" },
    ] },
    { day: 2, date: "Sun, June 13", place: "London", items: [
      { time: "10:00", text: "Columbia Road flower market and Shoreditch" },
      { time: "14:00", text: "South Bank walk, from the London Eye to Tate Modern" },
    ] },
    { day: 3, date: "Mon, June 14", place: "London", items: [
      { time: "10:00", text: "The V&A, then the Natural History Museum" },
      { time: "19:30", text: "A West End show" },
    ] },
    { day: 4, date: "Tue, June 15", place: "London", items: [
      { time: "10:00", text: "Kew Gardens, with tickets booked" },
      { time: "17:00", text: "Packing time. The train is in the morning." },
    ] },
    { day: 5, date: "Wed, June 16", place: "Eurostar to Paris", items: [
      { time: "10:30", text: "St Pancras to Gare du Nord, 2 hours 20 minutes. Paris is an hour ahead." },
      { time: "15:00", text: "Check in at Le Marais" },
    ] },
    { day: 6, date: "Thu, June 17", place: "Paris", items: [
      { time: "09:00", text: "The Louvre, with timed entry" },
      { time: "20:30", text: "Evening on the Seine" },
    ] },
    { day: 7, date: "Fri, June 18", place: "Paris", items: [
      { time: "10:00", text: "Place des Vosges and a slow morning in Le Marais" },
      { time: "19:30", text: "Last dinner, waiting on a table" },
    ] },
    { day: 8, date: "Sat, June 19", place: "Fly home", items: [
      { time: "09:30", text: "Car to Charles de Gaulle" },
      { time: "13:10", text: "Flight home" },
    ] },
  ],

  bookings: [
    { what: "Flight to London Heathrow", when: "June 11, overnight", code: "SAMPLE-101", status: "confirmed" },
    { what: "Hotel in Covent Garden, 4 nights", when: "June 12 to 16", code: "SAMPLE-102", status: "confirmed", note: "Free to cancel until June 5" },
    { what: "West End show, 2 seats", when: "June 14, 19:30", code: "SAMPLE-103", status: "confirmed" },
    { what: "Eurostar to Paris", when: "June 16, 10:30", code: "SAMPLE-104", status: "confirmed" },
    { what: "Hotel in Le Marais, 3 nights", when: "June 16 to 19", code: "SAMPLE-105", status: "confirmed", note: "Free to cancel until June 9" },
    { what: "Louvre, timed entry", when: "June 17, 09:00", code: "SAMPLE-106", status: "confirmed" },
    { what: "Dinner in Le Marais", when: "June 18, 19:30", status: "waiting", note: "On the waiting list" },
    { what: "Flight home from Paris", when: "June 19, 13:10", code: "SAMPLE-107", status: "confirmed" },
  ],

  checklist: [
    { text: "Check both passports are valid for the whole trip", done: true },
    { text: "Apply for the UK travel authorisation (ETA) on gov.uk", done: true },
    { text: "Check whether France needs an ETIAS yet", done: false },
    { text: "Tell your bank you are travelling", done: false },
    { text: "Pack a UK adapter and a European one", done: false },
  ],

  messages: [
    { from: "Traveller", when: "June 2", text: "Could we slow down the last day in Paris?" },
    { from: "Your advisor", when: "June 2", text: "Done. Friday morning is now just Le Marais, and I moved nothing else." },
    { from: "Your advisor", when: "June 4", text: "The Friday dinner is full. You are on the waiting list, and I'll suggest a second place if it hasn't opened by the 10th." },
  ],
};
