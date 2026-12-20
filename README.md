# F1 Elo Predictions

Chess-style Elo ratings for Formula 1, with **the driver and the car rated separately**, for every season from 1950 to 2026.

Live site: https://f1-elo-predictions.pages.dev

This is a fan project made for fun. It is not connected to Formula 1, the FIA, any team or any driver. The numbers are computer estimates and may be wrong or out of date. See the Terms tab on the site.

## What it does

- Gives every driver a driver Elo and every team's car a car Elo for each season. 1500 is average.
- Driver Elo learns mostly from teammate duels (same car, so the car cancels out), plus a small amount from the rest of the grid.
- **Career ratings** (graphs, rankings, car list) come from `src/fit.js`: one fit over every race at once, so a season's rating matches that season's teammate results. Driver ratings may change between seasons, but each change has a cost, so careers stay smooth.
- **Predictions** use the race-by-race Elo in `src/engine.js`, which only knows the past, with a slow skill part and a fast form part.
- `src/audit.js` writes `audit.md`, a sense-check sheet of famous drivers next to their teammate records.
- Car Elo is what is left over once driver skill is accounted for.
- Puts any driver in any car and predicts who finishes ahead.
- Tests itself: hidden seasons it never trained on, a made-up F1 world with known answers, and a list of self-checks.

Tested on past races it calls about 79% of head-to-heads correctly when both cars finish. F1 has a lot of luck in it, so do not expect much more than that.

## Run it

You need [Node.js](https://nodejs.org) 18 or newer. There are no other dependencies.

1. Download the F1DB CSV release (https://github.com/f1db/f1db/releases) and unzip it into `data/raw/`.
2. Build the ratings (takes a few minutes):
   ```
   node src/build.js
   ```
3. Copy `data/results.json` to `web/data.json`.
4. Serve the `web` folder with any static web server, for example `npx serve web`.

## Layout

| Path | What it is |
|---|---|
| `src/load.js` | Reads the race results and sorts out finishes, breakdowns and crashes |
| `src/engine.js` | The Elo maths |
| `src/score.js` | Accuracy measuring and tuning |
| `src/synth.js` | The made-up F1 world used to test for bias |
| `src/build.js` | Runs everything and writes `data/results.json` |
| `src/step*.js` | Experiments kept for reference |
| `web/` | The website (plain HTML and JavaScript, no build step) |

## Known weak spots

- It does not know who caused a collision, so collisions blame nobody.
- A little car speed still leaks into driver ratings, and two strong teammates in a top car are hard to rate.
- Ratings compare drivers with their own era, so 1950s and 2020s numbers are not strictly the same scale.

Ideas and fixes are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Credits and licence

- Race data: [F1DB](https://github.com/f1db/f1db), licensed CC BY 4.0. The files `data/*.json` and `web/data.json` are derived from it.
- Code: MIT licence, see [LICENSE](LICENSE).
