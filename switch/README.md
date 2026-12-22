# Switch

A switch with a goldfish for a thumb. Tap it and the fish turns round, darts to the other end, and stops there facing the way it went. The water it pushed takes a second to settle.

With the `lights` attribute it also works the lights: off, and every AquaTank tank on the page goes dark and glows from the lamp inside.

One of nine in this repo. Same idea in each (an ordinary control built as a glass tank with live goldfish), different control.

## Run it

```sh
python3 -m http.server 8000     # from the repo folder
# open http://localhost:8000/switch/
```

`?embed=1` hides the heading, the hint and the readout. `?night` starts with the lights off.

## Use it

`switch.js` is the whole control: one file of about 0.4 MB with its pictures and sounds inside it, and no dependencies.

```html
<script src="switch.js"></script>
<aquatank-switch name="notify" label="Notifications" checked></aquatank-switch>
```

```js
const el = document.querySelector('aquatank-switch');
el.addEventListener('change', () => console.log(el.checked));
el.checked = true;   // from code: the fish swims over, no event
```

| attribute | what it sets | default |
|---|---|---|
| `checked` | starts on | off |
| `lights` | the switch also works the lights: on is day, off is night | off |
| `name` | the name it is sent under in a form | none |
| `value` | what is sent when it is on | `on` |
| `label` | the words a screen reader says, if no `<label>` points at it | Switch |
| `disabled` | greys it out and stops it | off |

- **Events.** `input` and `change`, with `detail.checked`.
- **Keys.** Space or Enter. Its button has `role="switch"`.
- **The lights are the page's.** With `lights`, it sets `AquaTank.night`, which puts the class `aquatank-night` and the variable `--aquatank-night` (0 to 1, eased) on `<html>`. Your own page can follow either.
- **Size.** It fills the width it is given, up to 148 pixels, and keeps its shape. In a grid or a flex row, give its cell `min-width: 0` (or `minmax(0, 1fr)`) so it can shrink on a phone.
- **Any page colour.** The glass reads the background colour behind it and tints itself to match. On a dark page it starts at night, with its lamp on. Words take the font of your page.
- **Sound.** Only after a tap or a key press. `window.AquaTank.muted = true` silences every AquaTank control on the page. The recordings are not covered by the MIT licence.

## What happens

| you | it |
|---|---|
| tap or press Space | the fish turns, kicks once and swims to the other end; the water slops the opposite way |
| turn it off, with `lights` | the page dims over half a second and a lamp comes on in every tank |
| leave it | the fish holds its end, sculling with its fins |

With `prefers-reduced-motion` the water and the fish hold still, and move only for a moment when you use it.

## Limits

- **It has no words on it.** Put your own label next to it. The end the fish faces is the only sign of which way is on, so the label matters.
- **Leave room around it.** The shadow and the light falling through the glass are drawn up to about 60 pixels outside the element. They take no clicks, but a parent with `overflow: hidden` will cut them.
- **It needs WebGL 2.** Without it the control still works, drawn as a plain tinted shape with no water or fish.
- **Checked in headless Chromium** on a desktop graphics card, with real touch and key events. Not tried in Safari or Firefox, on a real phone, or with a screen reader.
