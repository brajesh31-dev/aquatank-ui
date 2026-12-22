# AquaTank UI

[Live gallery](https://brajesh31-dev.github.io/aquatank-ui/) · [Source](https://github.com/brajesh31-dev/aquatank-ui) · [Brajesh Kumar](https://github.com/brajesh31-dev)

Each control ships as a standalone script with its artwork and sounds embedded. Open a demo folder for usage, events, and examples.

[Button](button/) · [Checkbox](checkbox/) · [Delete](delete/) · [Progress](progress/) · [Search](search/) · [Slider](slider/) · [Stepper](stepper/) · [Switch](switch/) · [Tabs](tabs/)

## Local development

Use Node.js 22 or newer. Edit the controls in src/ and their documentation in tools/spec.mjs. Regenerate the static files from the project root.

```sh
node tools/build.mjs
node tools/docs.mjs
python -m http.server 8000
```

Open http://localhost:8000/ and run `node tools/test.mjs` in another terminal. Set CHROME to your browser executable if Chromium is unavailable on PATH.

See the [skill](skills/aquatank-ui/SKILL.md), [starter](skills/aquatank-ui/starter.html), and [making-of notes](making-of/README.md).

## GitHub Pages

Choose GitHub Actions as the Pages source in repository settings. Pushes to main and manual runs publish the checked-in site from the project root. Run both generators with `--check` before publishing.

The [MIT license](LICENSE) covers code. The Gabarito font and ElevenLabs sound effects have separate terms.
