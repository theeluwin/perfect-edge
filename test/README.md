# Tests

After [setting up the development environment](../README.md#build-and-run), run `npm test` from the repository root. This validates the YAML files, updates the generated modules, and runs every `*.test.mjs` file.

To run a subset of tests, run `node scripts/content.mjs` before your first run and after any YAML changes. Then run the tests you need.

```sh
node --test "test/plush/*.test.mjs"
node --test test/content/locales.test.mjs
```

| Directory | Coverage |
| --- | --- |
| `simulation` | Inputs, element execution, skating paths, and resource use |
| `judging` | Physics, competition rules, technical and program component scores, and score sheets |
| `program` | Program composition, SP, FS, and EX samples, saves, and replays |
| `editor` | Editor interface, element insertion, and reordering |
| `interface` | Control settings, help, training, records, and playback screens |
| `motion` | Pose transitions, joint spacing, and blade contact with the ice |
| `rendering` | Skater appearance, camera, gala lighting and ice, competition endings, and video export |
| `audio` | Music playback, sound effects, and volume controls |
| `badge` | Test demonstrations, pass criteria, and progress tracking |
| `plush` | Plush collection, unlock conditions, and display |
| `content` | YAML validation, translations, localized static pages, settings, and module loading |

Add new tests as `name.test.mjs` in the relevant directory. Keep shared test setup and browser mocks in `support/`.
