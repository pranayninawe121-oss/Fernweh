# Fernweh

Spin the globe and see the cheapest places to fly from any city. Filter by month, trip length, budget, region and nonstop flights.

## Run it

Needs Node 20 or later. There is nothing to install or build.

```sh
TRAVELPAYOUTS_TOKEN=your-token SERPAPI_KEY=your-key npm start
```

Then open http://localhost:3000. Without a token it shows made-up sample fares, clearly marked.

## Settings

| Variable | What it does | Default |
| --- | --- | --- |
| `TRAVELPAYOUTS_TOKEN` | Turns on real fares from the Aviasales Data API | off, sample fares |
| `SERPAPI_KEY` | Turns on "Check price now" with Google Flights | off |
| `CHECKS_PER_DAY` | Price checks added to the allowance each day, for everyone together | 8 |
| `MARKET` | Country whose fares fill in when the departure country has few | `de` |
| `SITE_URL` | Public address, used for link previews | set by Render |

Never commit the keys. The number of checks used comes from SerpApi's own count, so a restart doesn't reset it. Unused checks carry over to the next day.

## Location

The browser only asks for your location when you tap the location button. The nearest airport is found in the browser: your position is never sent to the server or saved.

## Links and saved trips

The address bar holds the current search, or the trip that is open, so any link can be shared. Someone else's link doesn't change your own settings. Saved trips stay in the browser, and their price is looked up again on each visit.

## Good to know

- Fares are the cheapest that Aviasales users found in the last 48 hours. They aren't live, and quiet routes can be missing.
- Fares are kept for 30 minutes and price checks for an hour.
- Bags and seats often cost extra.

## Credits

- Fares: [Travelpayouts / Aviasales](https://www.travelpayouts.com/)
- Airports: [OurAirports](https://ourairports.com/), public domain, shortened
- Type: [Figtree](https://github.com/erikdkennedy/figtree), SIL Open Font License, served from here
- Earth pictures: NASA Blue Marble, recoloured, and clouds and relief as shipped with [three-globe](https://github.com/vasturiano/three-globe) (MIT)
- Icons: [Lucide](https://lucide.dev) (ISC)
- Map and country borders: [Natural Earth](https://www.naturalearthdata.com/), public domain, via [world-atlas](https://github.com/topojson/world-atlas) (ISC)
- [d3-geo](https://github.com/d3/d3-geo), [d3-array](https://github.com/d3/d3-array) and [topojson-client](https://github.com/topojson/topojson-client) (ISC)
