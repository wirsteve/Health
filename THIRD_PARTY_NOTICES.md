# Third-party notices

The application code in this repository was written for this project. No source code was copied from the projects listed under [Projects consulted](#projects-consulted) (see [DECISIONS.md](DECISIONS.md), D-001). The software and data below are used under their own licenses.

## Runtime dependencies

These are the packages the app and worker import directly. Versions are pinned in `package.json` and `pnpm-lock.yaml`.

| Package | Version | License | Use |
|---|---|---|---|
| next | 16.5.1 | MIT | Web framework |
| react, react-dom | 19.3.1 | MIT | UI |
| drizzle-orm | 0.45.4 | Apache-2.0 | Database queries and migrations |
| pg | 8.23.1 | MIT | PostgreSQL driver |
| pg-boss | 12.42.0 | MIT | PostgreSQL-backed job scheduler |
| zod | 4.6.7 | MIT | Validation of all external input |
| jose | 6.3.1 | MIT | Session tokens, reading Peloton token expiry |
| @anthropic-ai/sdk | 1.20.0 | Apache-2.0 | Optional Claude provider |
| openai | 7.74.0 | Apache-2.0 | Optional OpenAI-compatible provider |
| web-push | 4.0.0 | MPL-2.0 | Web Push (VAPID). Used unmodified; its source is available from the npm registry. |
| barcode-detector | 3.2.6 | MIT | Barcode scanning in the browser |
| zxing-wasm (via barcode-detector) | 3.1.9 | MIT | ZXing-C++ WebAssembly build. ZXing-C++ itself is Apache-2.0. The `.wasm` is served from `/vendor`. |
| fflate | 0.8.4 | MIT | Unzipping Apple Health exports |
| sax | 1.6.1 | BlueOak-1.0.0 | Streaming XML parsing of Apple Health exports |
| parse-ingredient | 3.2.1 | MIT | Ingredient-line parsing for recipe import |
| lucide-react | 1.91.0 | ISC | Icons |
| @fontsource/barlow, @fontsource/barlow-condensed | 5.3.1 | SIL Open Font License 1.1 | Self-hosted Barlow typefaces (Jeremy Tribby) |
| tsx | 4.23.16 | MIT | Runs the TypeScript worker and scripts |

## Development dependencies

| Package | License |
|---|---|
| typescript | Apache-2.0 |
| tailwindcss, @tailwindcss/postcss | MIT |
| eslint, eslint-config-next | MIT |
| vitest | MIT |
| @playwright/test | Apache-2.0 |
| drizzle-kit | MIT |
| @types/* | MIT |

### Transitive dependencies

A scan of the installed tree (about 1,460 packages) found:

- **Permissive licenses for nearly everything:** MIT, Apache-2.0, ISC, BSD-2/3-Clause, BlueOak, Unlicense, CC0, CC-BY-4.0 (data files) and Python-2.0.
- **MPL-2.0** (file-level copyleft, used unmodified): `web-push`, plus the build-time tools `lightningcss` and `axe-core`. The last two are not shipped in the images.
- **LGPL-3.0-or-later:** the optional `@img/sharp-libvips-*` binaries that Next.js can use for image optimisation. They are not included in the app image; the standalone build does not ship them.

No GPL or AGPL packages are installed. Re-run the scan before each release:

```bash
pnpm licenses list
```

## Container base images

| Image | License |
|---|---|
| `node:22-bookworm-slim` | Node.js: MIT. Debian packages: their respective licenses. |
| `postgres:16-alpine` | PostgreSQL License. Alpine packages: their respective licenses. |

## Data

| Data | Source | License and attribution |
|---|---|---|
| Packaged food products (barcode and search results, cached in the `foods` table) | Open Food Facts, https://world.openfoodfacts.org | Database: Open Database License (ODbL) 1.0. Contents: Database Contents License (DbCL) 1.0. Product images: CC BY-SA 3.0. Attribution is shown under food search and barcode scanning. |
| Generic and branded food nutrients (search results, cached) | USDA FoodData Central, https://fdc.nal.usda.gov | Public domain (CC0 1.0). Citation: U.S. Department of Agriculture, Agricultural Research Service, FoodData Central. |
| Built-in common foods and recipe ingredient nutrients (`src/core/food/common-foods.ts`, `src/core/meals/ingredients.ts`) | Values rounded from USDA FoodData Central (SR Legacy and Foundation Foods) | Public domain |
| Peloton class and workout data | Your Peloton account | Peloton's terms. Stored only in your own database and not redistributed. |
| Demo Peloton catalog (`src/integrations/peloton/demo-catalog.json`) | Written for this project | Fictional; every title is marked `[DEMO]` |

## Guidelines and research

The coaching rules are based on published guidelines and studies, cited in [EVIDENCE.md](EVIDENCE.md) and `src/core/evidence.ts`. The app paraphrases their recommendations and does not reproduce their text.

## Projects consulted

These were read for protocol facts, data shapes and design ideas. No code was copied. Licenses as recorded in [docs/research/repo-research.md](docs/research/repo-research.md).

| Project | License | What it informed |
|---|---|---|
| edwork/homeassistant-peloton-sensor | Apache-2.0 | Current Peloton sign-in flow and response shapes |
| justmedude/pylotoncycle | BSD-2-Clause | Peloton sign-in and workout endpoints |
| mvanhorn/printing-press-library (Peloton) | Apache-2.0 | Class browse filters |
| philosowaffle/peloton-to-garmin | GPL-3.0 | Facts only: authentication behaviour, field names |
| rlasker3/peloton-mcp | none | Facts only: endpoints, GraphQL stack operations |
| pelo-tech/peloton-api-spec | none | Facts only: endpoint list (outdated) |
| jasonmotylinski/peloton-planner | none | Facts only: Stack GraphQL usage |
| gymcoach-app/gymcoach | MIT | Ideas: coach context payloads, structured adjustments |
| jkguidaven/healthos | MIT | Ideas: read-only coach tools |
| MuscleOtter/rowan-fitness-skill | MIT | Ideas: plan versioning, decision records |
| krishnabhat/fitness-copilot | Proprietary | Ideas only: red-flag checklist |
| wger-project/wger | AGPL-3.0 | Ideas only: progression rule vocabulary |
| simonoppowa/OpenNutriTracker | GPL-3.0 | Facts only: Open Food Facts and USDA field handling |
| mealie-recipes/mealie | AGPL-3.0 | Ideas only: grocery departments, recipe scaling |
| openfoodfacts/openfoodfacts-python, openfoodfacts-js | MIT / Apache-2.0 | API usage, User-Agent etiquette |
| twistymaze/trendweight | MIT | Ideas: trend-weight smoothing |

"Peloton" is a trademark of Peloton Interactive, Inc. This project is not affiliated with or endorsed by Peloton, Apple, the USDA or Open Food Facts.
