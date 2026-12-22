# Tabs

Two or three tabs, a small bowl over each, and one goldfish. Pick a tab and it crouches, jumps out of its bowl, crosses the gap and lands in the next one.

One of nine in this repo. Same idea in each (an ordinary control built as a glass tank with live goldfish), different control.

## Run it

```sh
python3 -m http.server 8000     # from the repo folder
# open http://localhost:8000/tabs/
```

`?embed=1` hides the heading, the hint and the readout. `?night` starts with the lights off.

## Use it

`tabs.js` is the whole control: one file of about 0.7 MB with its pictures and sounds inside it, and no dependencies.

```html
<script src="tabs.js"></script>
<aquatank-tabs tabs="Day,Week,Month" label="Range"></aquatank-tabs>
```

```js
const el = document.querySelector('aquatank-tabs');
el.addEventListener('change', (e) => show(e.detail.label));   // or e.detail.value, counted from 0
el.value = 2;   // from code: the fish jumps there, no event
```

| attribute | what it sets | default |
|---|---|---|
| `tabs` | two or three names, separated by commas | `One,Two,Three` |
| `value` | which one is picked, counted from 0 | `0` |
| `name` | the name it is sent under in a form | none |
| `label` | the words a screen reader says, if no `<label>` points at it | Tabs |
| `disabled` | greys it out and stops it | off |

- **Events.** `input` and `change`, with `detail.value` (counted from 0) and `detail.label`.
- **Keys.** Left and Right move between tabs, Home and End go to the ends. The roles are `tablist` and `tab`.
- **The panels are yours.** Show and hide them on `change`. The tabs live in a shadow root, so `aria-controls` cannot point at your panel: give each panel `role="tabpanel"` and its own `aria-label`.
- **Size.** It fills the width it is given, up to 378 pixels, and keeps its shape. In a grid or a flex row, give its cell `min-width: 0` (or `minmax(0, 1fr)`) so it can shrink on a phone.
- **Any page colour.** The glass reads the background colour behind it and tints itself to match. On a dark page it starts at night, with its lamp on. Words take the font of your page.
- **Sound.** Only after a tap or a key press. `window.AquaTank.muted = true` silences every AquaTank control on the page. The recordings are not covered by the MIT licence.

## What happens

| you | it |
|---|---|
| pick a tab | the fish ducks, leaps across and lands with a splash; the first bowl is left rocking |
| pick another before it lands | it lands, then jumps again |

With `prefers-reduced-motion` the water and the fish hold still, and move only for a moment when you use it.

## Limits

- **Three at most,** and short names: each has 126 pixels.
- **Leave room around it.** The shadow and the light falling through the glass are drawn up to about 60 pixels outside the element. They take no clicks, but a parent with `overflow: hidden` will cut them.
- **It needs WebGL 2.** Without it the control still works, drawn as a plain tinted shape with no water or fish.
- **Checked in headless Chromium** on a desktop graphics card, with real touch and key events. Not tried in Safari or Firefox, on a real phone, or with a screen reader.
