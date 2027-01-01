# Perfect Edge

[Play Perfect Edge](https://theeluwin.github.io/perfect-edge/) · [Korean](https://theeluwin.github.io/perfect-edge/ko/) · [English](https://theeluwin.github.io/perfect-edge/en/) · [Japanese](https://theeluwin.github.io/perfect-edge/ja/)

Perfect Edge is a 3D figure skating game. Use a keyboard or touch controls to glide, jump, and spin. Choreograph a program to music, skate it in competition, and export your replay as a video.

- **Tests** — Take on individual skating challenges.
- **Competition** — Compete in the Short Program (SP) and Free Skating (FS) in Standard or Season mode.
- **Program** — Create SP, FS, and Gala (EX) programs.
- **Practice** — Pick a move from the Element Guide, then review your inputs, judging results, and changes in stamina.

## Build and run

```sh
uv sync --locked
npm ci
npm run dev
```

The development server runs at <http://127.0.0.1:4173/> by default.

- `npm test` validates the game content and runs the [automated tests](test/README.md).
- `npm run build` recreates `dist/` and checks the localized HTML pages, sitemap, local asset paths, and audio files.
- `npm run preview` serves the production build locally.

## Languages

The root URL opens in English unless the player has saved a language. A language in the URL takes priority over that preference. For example, use [Korean](https://theeluwin.github.io/perfect-edge/ko/) or [English](https://theeluwin.github.io/perfect-edge/en/) to test a specific translation.

English is the source language for the code, documentation, and message keys. Use the same keys and placeholders in every file under `content/locales/`. Wrap localizable HTML text and attributes in `{{...}}`. The build translates these markers before the first paint.

For new features, test the Korean copy first, then check the English wording and layout. Review the remaining translations once the feature is stable.
