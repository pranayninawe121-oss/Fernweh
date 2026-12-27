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
| `CHECKS_PER_DAY` | New price checks allowed each day, for everyone together | 8 |
| `MARKET` | Country whose fares to use | `de` |

Never commit the keys. The daily limit resets when the server restarts.

## Location

On the first visit the browser asks for your location to find the nearest airport. This happens in the browser: your position is never sent to the server or saved. If you pick a city yourself, it stops asking.

## Good to know

- Fares are the cheapest that Aviasales users found in the last 48 hours. They aren't live, and quiet routes can be missing.
- Fares are kept for 30 minutes and price checks for an hour.
- Bags and seats often cost extra.

## Credits

- Fares: [Travelpayouts / Aviasales](https://www.travelpayouts.com/)
- Airports: [OurAirports](https://ourairports.com/), public domain, shortened
- Map: [Natural Earth](https://www.naturalearthdata.com/), public domain, via [world-atlas](https://github.com/topojson/world-atlas) (ISC)
- [d3-geo](https://github.com/d3/d3-geo), [d3-array](https://github.com/d3/d3-array) and [topojson-client](https://github.com/topojson/topojson-client) (ISC)
