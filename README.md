# Gredin Travel Advisor

A travel advisor's website: a home page, a destinations index, a guide for
each of eleven cities (London, Paris, Barcelona, Valencia, Curaçao, Antigua,
San Diego, New York City, Washington D.C., Seattle, Nassau), field notes and
a packing page. It is a design template, so the business is a placeholder.

It is plain HTML, CSS and JavaScript component classes, plus a small
Cloudflare Worker that emails the contact form and runs the demo customer
accounts. Two packages run in the Worker: `@simplewebauthn/server` checks
passkeys and `uqr` draws a QR code. The others in `package.json` are only for building, checking and deploying.

## Run it on your computer

Needs Node 22 (the exact version is in `.node-version`).

```bash
npm install
npm run dev        # builds, then serves the site at http://localhost:4489
npm run build      # rewrites the generated pages, sitemap.xml and robots.txt
npm test           # tests of the check scripts
npm run check:all  # everything the pull request checks run
npm run preview    # the site with its contact form and accounts, as Cloudflare runs it, at
                   # http://localhost:8787 (no real email, and a database of its own)
```

The browser checks need Chrome: run `npx playwright-core install chromium`
once, or set `CHROME_PATH` to a Chrome you already have.

## Deploying

Pick one of the two ways below. The pipeline is the easier one. Both need
`starlight-dogfood.me` to be in your Cloudflare account.

### With the pipeline (recommended)

`.github/workflows/deploy.yml` runs on every merge to `main`. It builds and
checks the site, creates the accounts database, turns on email sending for the
domain, registers your inbox, and deploys. The deploy creates the web address with its DNS record and
certificate. Setup only adds what is missing, so it is safe to run again.

1. **Create a Cloudflare API token.** Open [this link](https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=%5B%7B%22key%22%3A%22workers_scripts%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22workers_routes%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22dns%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22zone%22%2C%22type%22%3A%22read%22%7D%2C%7B%22key%22%3A%22account_settings%22%2C%22type%22%3A%22read%22%7D%5D&accountId=%2A&zoneId=all&name=Travel%20Advisor%20deploy),
   which fills in the first five permissions, and add the last six yourself.
   Under Zone Resources, choose only `starlight-dogfood.me`. If you saved the
   token you made for the portfolio's pipeline, you can use that one instead:
   add the permissions it lacks.

   | Scope | Permission | Access | Why |
   | --- | --- | --- | --- |
   | Account | Workers Scripts | Edit | Deploy the site |
   | Account | Account Settings | Read | Deploy the site |
   | Zone | Workers Routes | Edit | Connect the address |
   | Zone | DNS | Edit | Add DNS records |
   | Zone | Zone | Read | Find the domain |
   | Account | **Email Sending** | Edit | Turn on the contact form's sender |
   | Account | **Email Routing Addresses** | Edit | Register your inbox |
   | Account | **D1** | Edit | Create and update the accounts database |
   | Account | **Turnstile** | Edit | Create the bot check for sign-up (optional) |
   | Zone | **Email Routing Rules** | Edit | Bring answers to your replies back to the admin page (optional) |
   | Zone | **Zone Settings** | Edit | The same, unless you turn on Email Routing by hand (optional) |

   To add a permission to a token you already have, open
   [API Tokens](https://dash.cloudflare.com/profile/api-tokens), choose **...** >
   **Edit** beside it, and save. The token itself stays the same.

2. **Add the secrets** in [this repository's Actions secrets](https://github.com/christopherfickess/Travel-Advisor-Web-Design/settings/secrets/actions):
   - `CLOUDFLARE_API_TOKEN`: the token from step 1
   - `CONTACT_TO`: the inbox for contact form messages
   - `RESEND_API_KEY`: optional, for account emails. Add `mail.starlight-dogfood.me`
     under [Domains](https://resend.com/domains) in Resend, then make a key with
     sending access to that domain only. Fox & Fern and the portfolio share that
     domain, because the free plan allows three.
3. **Run it.** Merging to `main` starts it, or use **Run workflow** on the
   [Deploy page](https://github.com/christopherfickess/Travel-Advisor-Web-Design/actions/workflows/deploy.yml). If the inbox is new to
   Cloudflare, it gets an email with a link to click once. The portfolio's
   inbox is already confirmed.

To change a secret, update it in GitHub and run the pipeline again.

While this repository is private, the pipeline uses the GitHub account's
monthly Actions minutes and can't run when they are used up.

### Manually

Cloudflare builds and deploys the site instead of GitHub, which uses no GitHub
minutes. Do one or the other, so the site isn't deployed twice.

1. **Turn the pipeline off:** on the [Deploy page](https://github.com/christopherfickess/Travel-Advisor-Web-Design/actions/workflows/deploy.yml),
   open the **...** menu and choose **Disable workflow**.
2. **Email:** in Cloudflare under Compute > Email Service, turn on Email
   Sending for `starlight-dogfood.me`, and add your inbox under Email Routing >
   Destination Addresses. Skip this if the portfolio already uses both.
3. **Accounts database:** run `npx wrangler d1 create travel-advisor` once. The
   build's API token also needs Account > D1 > Edit.
4. **Connect this repository:** Workers & Pages > Create application > GitHub,
   then choose this repository.
   - Name: `travel-advisor` (it must match `name` in `wrangler.jsonc`)
   - Production branch: `main`
   - Build command: `npm run build && npm run check:fast`
   - Deploy command: `npm run deploy`
   - Builds for other branches: off
   - Build variable, type Secret: `CONTACT_TO`, your inbox, and `RESEND_API_KEY`

### Change the web address

Change `pattern` under `routes` in `wrangler.jsonc`, run `npm run build`, and
commit the result. The domain has to be in the same Cloudflare account.

## Structure

```
dist/                         what is published: public/ with the content written into each page (built, not in git)
public/                       the site's source
  index.html                  home: hero, how it works, destinations, contact form
  destinations/               all destinations, and one guide each (generated)
  field-notes/, packing/      notes and travel essentials         (generated)
  sample-trip/                demo of a client's private trip page (generated)
  account/                    customer accounts and their trips   (generated)
  admin/                      the admins' page                    (generated)
  privacy/                    what is collected, and why          (generated)
  security/                   how the site is protected           (generated)
  404.html                    shown for a wrong address           (generated)
  sitemap.xml, robots.txt     for search engines                  (generated)
  _headers                    security headers, and how long browsers keep photos and fonts
  css/style.css               tokens, layout, components, responsive rules
  js/backdrops.js             the photos behind headers and bands
  js/data.js                  site settings and home page content
  js/destinations.js          destination content (one entry per city)
  js/travel-info.js           advisories, hurricane season, airlines, shopping, packing
  js/sample-trip.js           the made-up trip on the demo page
  js/notes.js                 field notes
  js/testimonials.js          empty until there are real quotes; never invent them
  js/core.js                  Component base class, html`` escaping, link()
  js/lib/                     passkeys, account calls, Seasons, Photo, Slideshow, Lightbox and currency conversion
  js/components/              one class per UI piece
  js/main.js                  loads the content and registers the components
  fonts/, img/                self-hosted fonts (OFL) and images
worker/contact.js             server code: emails the contact form
worker/rates.js               server code: daily exchange rates
worker/account/               server code: customer accounts
worker/admin/                 server code: everything on the admin page
migrations/                   the accounts database, one file per change
wrangler.jsonc                Cloudflare settings: address, email sender, rate limit
.github/workflows/            deploy.yml deploys main, quality.yml checks pull requests, admins.yml and settings.yml serve the admin page
tools/
  setup-cloudflare.mjs        prepares the Cloudflare account before a deploy
  deploy.mjs                  the deploy command
  build-guides.mjs            writes the generated pages from the data
  build-seo.mjs               writes sitemap.xml and robots.txt
  copy-vendor.mjs             copies the HEIC converter into public/js/vendor/
  prerender.mjs               makes dist/ from public/
  photos/refine-photos.py     prepares new photos
  quality/, tests/            the checks
```

Paths below are inside `public/` unless they start with `tools/`.

Edit the data, not the generated HTML, then run `npm run build` and commit
the result. The pull request checks fail if the two don't match.

## Adding or editing a destination

1. Add an entry to `js/destinations.js` (copy an existing one; the key is
   the URL slug) and add the slug to `destinationOrder`.
2. Add its link preview image, `img/og/<slug>.jpg` (1200x630).
3. Run `npm run build`.

Each entry has its own colour (`accent`, plus `accentInk` for text on it,
which should have at least 4.5:1 contrast), a 12-month `seasons` rating,
neighbourhoods, transport tips, a sample itinerary, and "before you go"
basics. Photos are all optional, and decide which header a guide gets:

| Field | Effect | Example |
| --- | --- | --- |
| `scenes` | full-bleed photo slideshow header with a labelled scene index | London, Paris, Valencia, Barcelona |
| `photo` | one photo beside a colour header | New York |
| neither | typographic header in the city's colour | Curaçao, Antigua, San Diego |
| `cardPhoto` | photo on the city's destination card | London, Valencia, Barcelona |
| `gallery` | "From our trip" captioned photo mosaic | Paris, Valencia, Barcelona |
| `dayTrips` | "Worth the trip out": text beside a photo pair | London (Kew Gardens), Paris (Versailles) |

## Photos

Each photo is stored at three widths, `img/<city>/<name>-640.webp`,
`-960.webp` and `-1600.webp`, and referenced in the data by its base path
(`file: "img/london/london-thames"`) plus the largest file's real `width`
and `height`. `js/lib/photo.js` builds the responsive `srcset`; an
optional `position` ("50% 30%") sets how it crops.

The backgrounds on the home page, Destinations, Field notes and Travel
essentials are listed in `js/backdrops.js`. Like the backgrounds on the guides
and field notes, they are our own photos of places the site has guides for.
Only add photos that are ours or whose licence allows reuse.

The travel photos in the city folders are our own, refined with
`tools/photos/refine-photos.py`: haze and colour correction, crops
(for example to remove the phone's "Galaxy S24 Ultra" watermark), blurred
number plates, and all EXIF/GPS metadata stripped. Run it on new photos
with a small JSON file of crop/tone settings (usage is in the script).

The "before you go" facts are written for US passport holders and were
checked in November 2026. Entry rules change: re-check them (UK ETA, EU
EES/ETIAS, Curaçao DI card, ArriveAntigua) before relying on them.

## Components

Each is a class extending `Component` (which extends `HTMLElement`), used
as a custom tag that reads its content by path via `data-from`:

| Tag | Class | Renders |
| --- | --- | --- |
| `<gta-header>` | `SiteHeader` | brand, nav, CTA; `open()` / `close()` / `toggle()` for the phone menu; marks the current section |
| `<gta-footer>` | `SiteFooter` | footer and links |
| `<gta-itinerary>` | `ItineraryCard` | a sample plan drawn as a route (home hero and every guide) |
| `<gta-steps>` | `StepList` | numbered "How it works" steps that open with a tap; closed at first on phones |
| `<gta-destination>` | `DestinationCard` | one city card in its own colour |
| `<gta-destination-grid>` | `DestinationGrid` | all cards; `grouped` for region headings, `data-exclude` to skip one |
| `<gta-destination-picks>` | `DestinationPicks` | four cards on the home page (`homeDestinations` in `js/data.js`) and a link to all of them; a sideways swipe on phones |
| `<gta-guide>` | `GuidePage` | a full guide, composed of the components below; picks the header style from the data |
| `<gta-photo-hero>` | `PhotoHero` | full-bleed cross-fading photos with a scene index, using `Slideshow` and `Photo` |
| `<gta-gallery>` | `PhotoGallery` | "From our trip" mosaic; wide photos span two columns |
| `<gta-day-trips>` | `DayTrips` | places outside the city, text beside a photo pair |
| `<gta-seasons>` | `SeasonChart` | the 12-month "When to go" strip, using `Seasons` |
| `<gta-definitions>` | `DefinitionList` | term + description pairs (base class) |
| `<gta-places>` | `PlaceList` | neighbourhoods (extends `DefinitionList`) |
| `<gta-facts>` | `FactList` | "Before you go" (extends `DefinitionList`) |
| `<gta-included>` | `IncludedList` | what every booking covers (extends `DefinitionList`) |
| `<gta-about>` | `About` | about the business, beside our own photos. Has no advisor's name, portrait or story until there is a real one to add (`about` in `js/data.js`) |
| `<gta-fees-note>` | `FeesNote` | says the prices under "What you pay" are examples (`feesNote` in `js/data.js`). Set real fees and clear the note together |
| `<gta-portal>` | `ClientPortal` | the sample client page: days, bookings, checklist, messages. A demo, so nothing is saved or sent |
| `<gta-portal-preview>` | `PortalPreview` | two of its bookings, on the home page |
| `<gta-account>` | `AccountPage` | sign up, sign in, backup codes, profile photo, saved trips and past requests |
| `<gta-trip>` | `TripPage` | a trip an admin planned, as its client sees it. Draws the same page as `ClientPortal` |
| `<gta-admin>` | `AdminPage` | the admins' page, with one `admin-*.js` file for each kind of view |
| `<gta-save-trip>` | `SaveTrip` | the "Save this trip" button on a guide |
| `<gta-security>` | `SecuritySettings` | password, passkeys, signed-in devices, authenticator app, backup codes, data. Shares `AccountView` with `AccountPage` |

`ContactForm` is a plain class (not a custom element) that wraps the
static form; it sends it without leaving the page, offers call days from
tomorrow on, adds the visitor's time zone, and fills "Where to" from a guide's "Plan a trip to …" link
(`contact/?to=Paris`).

To add a component: create a class with a `static tag`, a `render(data)`
that returns an ``html`…` `` template, and optional `afterRender()` for
behaviour; then add it to the list in `main.js`.

Links and image paths in data are written relative to the site
(`"destinations/"`, `"img/x.webp"`); `link()` in `core.js` prefixes
`site.base` so they work from any page depth. Moving the template means
changing `site.base` in `data.js`.

## Customer accounts

Demo accounts only. Signing up asks for a username and an email address, and for
a new password twice. Name, phone, home city and airport are optional. The header
shows a person icon, or a profile photo once somebody adds one.

- **Password or passkey.** Either one signs in, and the security settings can add
  the other. One of them always stays.
- **Passwords** are 12 characters or more, and are stored as salted scrypt hashes
  (32 MB, about a quarter of a second each). The free plan gives a request 10 ms,
  so a Durable Object does the hashing (`worker/account/hasher.js`): those get 30
  seconds and are on the free plan too. After ten wrong passwords in 15 minutes a
  username has to wait, while passkeys and backup codes still work.
- **Passkeys.** The device checks the fingerprint, face or PIN and
  sends back a signature. The database holds only the public half of the key.
  A passkey only works on the web address it was made on, so changing the
  address means everyone needs a new one.
- **Emails** go through [Resend](https://resend.com) (`worker/account/emails.js`), because
  Cloudflare's free plan can't email customers. They confirm an address with a PIN, reset a
  forgotten password, and warn about new devices and changes to how an account is
  signed in to. Only a confirmed address can sign in or reset a password, and only
  one account can confirm it. PINs and links are stored as hashes. A PIN allows five tries in 30 minutes. Resend's free plan sends
  100 emails a day, so resets and alerts have a share that sign-ups can't use up.
  Without the `RESEND_API_KEY` secret no emails are sent and the rest keeps working.
- **Bots.** Signing up needs Cloudflare Turnstile (`worker/account/bot-check.js`), which
  is free and mostly invisible. The pipeline creates it. Without the Turnstile
  permission it warns, and sign-up works without the check. Only `/account/` may
  load it (see `public/_headers`). One network can ask for ten PINs and reset
  links a day, and try 40 wrong passwords in 15 minutes.
- **Mistakes** are shown under their own field (`public/js/lib/field-errors.js`). The
  server checks everything again, and names the field in its answer. A refused
  sign-in doesn't say whether the username or the password was wrong.
- **Profile photos** are optional. The page shrinks them to 256 pixels, which
  drops location details, and only their owner can load them. HEIC photos, which most
  phones take and Chrome can't open, are converted in the browser by libheif
  (LGPL-3.0). It is 3 MB, so it only loads for those photos.
- **Backup codes.** Ten at sign-up, each works once, stored as hashes. They also
  work when the email address is lost or was never confirmed.
- **Sessions.** A random token in an `HttpOnly` cookie, stored as a hash, for 30
  days. Changing how an account is signed in to needs a sign-in from the last
  ten minutes, or the page asks for the password or passkey again.
- **Authenticator app, optional.** When it is on, signing in asks for a six-digit
  code after the password or passkey: five tries, and no code works twice. A backup code
  skips it, because a lost phone usually takes the app with it. The app's secret
  is stored readable, which checking a code needs.
- **Your data.** The security settings can download it, and can delete the
  account and everything in it.
- **Trips and requests.** Guides can be saved with dates and notes. Planning
  calls asked for while signed in are listed, without the name, email or message.
  Both are the same on every device, and an edit from an old copy is refused
  instead of overwriting a newer one.
- **Cost.** The database is Cloudflare D1 on the free plan. Over the free daily
  limit, accounts stop until midnight UTC and nothing is charged. The rest of
  the site and the contact form keep working.

To change the database, add a file to `migrations/` with the next number. Never
edit one that has been deployed. `npm run accounts` tests all of it in a browser
with a pretend fingerprint reader.

## Admin page

`/admin/` is for the people who run the site. It lists contact form requests, plans
trips and shares them with clients, and changes the site's settings.

- **Who sees it.** Only admins. Everyone else gets the normal "page not found" at `/admin/`, and the
  account page shows an **Admin page** button to admins only.
- **Adding or removing an admin.** Create a normal account on the site first. Then open the
  [Admins workflow](https://github.com/christopherfickess/Travel-Advisor-Web-Design/actions/workflows/admins.yml), choose **Run workflow**, and type
  the username. Only people who can change this repository can run it, and nothing on the site itself can make an
  admin. The log is public, so it never shows the username.
- **Two steps.** An admin with a password also has to turn on the authenticator app. An admin who
  only uses passkeys is fine as is.
- **Requests** are kept for 12 months (`KEEP_FOR` in `worker/admin/requests.js`, and the
  privacy text in `js/data.js`). The email is still sent as before.
- **Replies from the admin page** go out through Resend and count toward its free 100 emails a day. The client's
  answer goes to `REPLY_ADDRESS` (`wrangler.jsonc`) with a key after a `+` that says which request it is about.
  Cloudflare's Email Routing hands it to `worker/conversation/`, which keeps it under the request and emails you
  that it came. Files aren't kept: the original email is forwarded to `CONTACT_TO`, and so is any answer that can't be saved.
  `worker/conversation/` is the same on the portfolio and Fox & Fern, except for `site.js`.
  - **In their account:** clients who were signed in when they sent the request also see the replies on their account page, under
    **Past requests**, and can answer there (20 answers a day at most). Those answers land in the same conversation. Reading and
    answering there works without Email Routing. Someone who removed the request from their account only gets the emails.
  - **Set up once:** `tools/setup-replies.mjs` does it after each deploy, with the two optional Zone permissions
    in the table above and `RESEND_API_KEY`. It turns on Email Routing for the domain, which adds MX records to it. After adding
    the permissions, run the [Deploy workflow](https://github.com/christopherfickess/Travel-Advisor-Web-Design/actions/workflows/deploy.yml) again.
    Until then **Reply by email** opens your own mail program.
  - **Without Zone Settings:** in the [dashboard](https://dash.cloudflare.com/?to=/:account/email-service/routing), choose
    **Onboard Domain** and the domain, then turn on **subaddressing** in its **Settings**. Once is enough for every site on the
    domain. Run the Deploy workflow again: it checks the domain's mail records and adds the rule. It can't check subaddressing.
    If the domain has another provider's MX records, Cloudflare stops with an error.
  - **All by hand:** in Compute > Email Service > Email Routing, turn it on for the domain, turn on subaddressing in its
    settings, and add a rule that sends `REPLY_ADDRESS` to this site's Worker. Then give the Worker a secret `REPLIES_ON` with the value `yes`.
- **Trips** start empty, or from a guide's sample plan. A trip belongs to the account that sent
  the request. Without one, it belongs to whoever confirms the client's email address. Clients only
  see it after **Share with the client**.
- **Overview** has the numbers, everything that needs someone (new requests, messages to answer, reminders due,
  calls in the next week, trips about to start, changes waiting for review), the next departures, and a list
  of first steps until each has been done once. **Calendar** has the calls, reminders and days of each trip.
- **Reminders** are shared by all admins and can have a day and a trip. One about a trip goes with the
  trip, and a finished one after 30 days.
- **Clients** are everyone with a request or a trip, told apart by email address. Notes on a client are only
  for admins, and go with the client's last request and trip, or with their account.
- **Templates and replies.** A trip can be copied or saved as a template, without the client, the dates and
  the confirmation codes. `{name}` in a saved reply becomes the client's first name.
  The ready-made replies to start from are in `js/components/admin-replies.js`.
- **Activity** lists what admins changed, for 12 months. It stores ids and no client names.
- **Search** looks through the newest 500 requests and every trip, and downloads them as spreadsheets (CSV).
- **Guides.** The text, costs and photos of a guide are changed here and reviewed like the settings below.
  `js/lib/guide-fields.js` says what can be changed. Merged changes are in `js/guide-edits.js` and win over
  `js/destinations.js` and `js/travel-info.js`. New photos are resized in the browser, wait in the database,
  and are part of the pull request, together with the pages the build writes.
- **Site settings.** Pausing new trips and the notice work at once. The rest (the example fees, which
  guides are listed, the home page's headline and introduction, the about text, what is included, and
  the questions) becomes a pull request first. The [Admin page changes workflow](https://github.com/christopherfickess/Travel-Advisor-Web-Design/actions/workflows/settings.yml)
  looks for saved changes every 15 minutes, though GitHub can be hours late (**Run workflow** starts it at once), and asks the repository's owner
  for a review. Merging deploys the change, and closing the pull request rejects it. Saving again replaces an open one.
  - **Set up once:** turn on **Allow GitHub Actions to create and approve pull requests** in the
    [Actions settings](https://github.com/christopherfickess/Travel-Advisor-Web-Design/settings/actions), under Workflow permissions.
  - **Why the site doesn't open it itself:** that would need a GitHub key on the site, and whoever stole it could change the code.
  - The quality checks don't start by themselves on these pull requests. The deploy still runs the fast ones.
  - `public/site-settings.json` holds the reviewed settings, only what differs from `js/data.js`. Pages load
    them from `/api/site.js`. Hiding a guide takes it out of the lists, but its page and the sitemap stay.
  - The fees are always shown as examples: to charge real ones, change `feesNote` and
    `planningFeeText` in `js/data.js`.

`npm run admin` tests all of it in a browser.

## Deliberately not components

- **Home hero headline and intro** stay in `index.html` so they're in the
  page before any JS runs.
- **Contact form** stays in `index.html` so it works without JS too. It posts to
  `/api/contact` (`worker/contact.js`), which emails it. A copy is kept for the
  admin page for 12 months, and someone who is signed in also gets the trip details in their account.

## Security policy

`_headers` sends a strict CSP (`script-src 'self'`,
`style-src 'self'`, `font-src 'self'`): no inline scripts or styles, no
font CDNs. City colours are therefore set from script via the CSSOM
(`element.style.setProperty`), which the CSP allows, rather than as
`style=""` attributes, which it blocks. The build also adds them to the
published stylesheet, so they are right before any script runs. Images may also be `blob:`, which the
profile photo needs to open very large pictures.

## Without JavaScript

The build runs every component once and writes its markup into the page in
`dist/` (`tools/prerender.mjs`), so search engines and slow phones get the full
content at once. In the browser the component keeps that markup and
`afterRender()` adds its behaviour.

So `render()` must give the same result for every visitor. Put anything that
depends on the visitor, the current time or a server's answer in
`afterRender()`. A tag without `data-from`, like `<gta-account>`, is left for
the browser to render.

`npm run dev` serves `public/`, where the browser renders everything, so edits
to scripts and styles show on reload. The checks and `npm run preview` use `dist/`.

## Exchange rates

Guides show daily costs in local money. The euro and pound rates come from the
[European Central Bank](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html),
which publishes them on working days, free and without a key. `worker/rates.js`
asks for them at most every few hours in each Cloudflare location, and keeps the
last good answer for up to
30 days. If there is none, pages use `BUILT_IN_RATES` in `js/lib/currency.js`. The
page always gives the date of the rate it used. The two Caribbean currencies are
fixed to the dollar, so they need no updates.

To add a currency the bank covers, add it to `CURRENCIES` and `BUILT_IN_RATES`.

## Facts to check again

These change, and were last checked in November 2026:

- **Travel advisory levels** in `js/travel-info.js`. The UK and Spain levels
  came from secondary sources. Compare all of them with travel.state.gov and
  update `level` and `asOf`.
- **Daily cost figures** (`budget` in `js/destinations.js`) are averages
  reported by travellers, and the source gives no date.
- **Ticket prices, fares and opening days** in the guides and field notes.
