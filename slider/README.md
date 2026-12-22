# Slider

A slider whose thumb is an algae magnet. Everything it has passed is clean glass with two goldfish behind it. Everything it has not is green.

Pull it back and the algae grows over the part you gave up. The fish only swim where they can be seen.

One of nine in this repo. Same idea in each (an ordinary control built as a glass tank with live goldfish), different control.

## Run it

```sh
python3 -m http.server 8000     # from the repo folder
# open http://localhost:8000/slider/
```

`?embed=1` hides the heading, the hint and the readout. `?night` starts with the lights off.

## Use it

`slider.js` is the whole control: one file of about 0.9 MB with its pictures and sounds inside it, and no dependencies.

```html
<script src="slider.js"></script>
<aquatank-slider name="volume" value="64" label="Volume"></aquatank-slider>
```

```js
const el = document.querySelector('aquatank-slider');
el.addEventListener('input', () => console.log(el.value));
el.value = 30;   // from code: the magnet slides there, no event
```

| attribute | what it sets | default |
|---|---|---|
| `value` | the number it starts at | halfway |
| `min`, `max`, `step` | as on a range input | `0`, `100`, `1` |
| `name` | the name it is sent under in a form | none |
| `label` | the words a screen reader says, if no `<label>` points at it | Slider |
| `disabled` | greys it out and stops it | off |

- **Events.** `input` while it moves, `change` when it is let go, with `detail.value`.
- **Keys.** It is a real `<input type="range">`, so arrows, Page Up, Page Down, Home and End all work.
- **Size.** It fills the width it is given, up to 344 pixels, and keeps its shape. In a grid or a flex row, give its cell `min-width: 0` (or `minmax(0, 1fr)`) so it can shrink on a phone.
- **Any page colour.** The glass reads the background colour behind it and tints itself to match. On a dark page it starts at night, with its lamp on. Words take the font of your page.
- **Sound.** Only after a tap or a key press. `window.AquaTank.muted = true` silences every AquaTank control on the page. The recordings are not covered by the MIT licence.

## What happens

| you | it |
|---|---|
| drag right | the magnet scrapes a clean path, with the sound of it as loud as you are fast |
| drag left | algae creeps back over the glass you left |
| let go | the magnet clicks onto the glass |

With `prefers-reduced-motion` the water and the fish hold still, and move only for a moment when you use it.

## Limits

- **It draws no number.** Show `el.value` yourself if people need to read it.
- **Leave room around it.** The shadow and the light falling through the glass are drawn up to about 60 pixels outside the element. They take no clicks, but a parent with `overflow: hidden` will cut them.
- **It needs WebGL 2.** Without it the control still works, drawn as a plain tinted shape with no water or fish.
- **Checked in headless Chromium** on a desktop graphics card, with real touch and key events. Not tried in Safari or Firefox, on a real phone, or with a screen reader.
