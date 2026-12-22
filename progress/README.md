# Progress

A bowl with one goldfish in very little water. Feed it a value and a stream of water fills the bowl to match. When it is full the stream stops and the fish finally has room to swim.

One of nine in this repo. Same idea in each (an ordinary control built as a glass tank with live goldfish), different control.

## Run it

```sh
python3 -m http.server 8000     # from the repo folder
# open http://localhost:8000/progress/
```

`?embed=1` hides the heading, the hint and the readout. `?night` starts with the lights off.

## Use it

`progress.js` is the whole control: one file of about 0.8 MB with its pictures and sounds inside it, and no dependencies.

```html
<script src="progress.js"></script>
<aquatank-progress value="0" max="100" label="Uploading"></aquatank-progress>
```

```js
const el = document.querySelector('aquatank-progress');
el.value = 40;             // the water rises to 40 of 100
el.addEventListener('complete', () => console.log('full'));
```

| attribute | what it sets | default |
|---|---|---|
| `value` | where it starts | `0` |
| `max` | the value that means full | `100` |
| `label` | the words a screen reader says, if no `<label>` points at it | Progress |

- **You feed it.** Set `el.value`; the water takes a moment to catch up, so jumpy numbers still pour smoothly.
- **Events.** `complete`, once the water has reached the top.
- **It is a readout, not an input.** It has `role="progressbar"` and nothing to press.
- **Size.** It fills the width it is given, up to 120 pixels, and keeps its shape. In a grid or a flex row, give its cell `min-width: 0` (or `minmax(0, 1fr)`) so it can shrink on a phone.
- **Any page colour.** The glass reads the background colour behind it and tints itself to match. On a dark page it starts at night, with its lamp on. Words take the font of your page.
- **Sound.** Only after a tap or a key press. `window.AquaTank.muted = true` silences every AquaTank control on the page. The recordings are not covered by the MIT licence.

## What happens

| you | it |
|---|---|
| raise `value` | the stream starts, the water rises and the fish gets lifted with it |
| stop raising it | the stream runs out after a second and a half |
| reach `max` | the stream stops, a note sounds and the fish does a lap |
| set it back to 0 | the bowl empties |

With `prefers-reduced-motion` the water and the fish hold still, and move only for a moment when you use it.

## Limits

- **It draws no number,** and there is no "unknown length" state.
- **Leave room around it.** The shadow and the light falling through the glass are drawn up to about 60 pixels outside the element. They take no clicks, but a parent with `overflow: hidden` will cut them.
- **It needs WebGL 2.** Without it the control still works, drawn as a plain tinted shape with no water or fish.
- **Checked in headless Chromium** on a desktop graphics card, with real touch and key events. Not tried in Safari or Firefox, on a real phone, or with a screen reader.
