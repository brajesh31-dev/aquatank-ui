# Checkbox

A checkbox with a moss ball in a glass cube of water. Unticked, it sits on the bottom. Tick it and it fizzes, lets go and floats up to bob at the surface, which is what a real one does on a bright day.

One of nine in this repo. Same idea in each (an ordinary control built as a glass tank with live goldfish), different control.

## Run it

```sh
python3 -m http.server 8000     # from the repo folder
# open http://localhost:8000/checkbox/
```

`?embed=1` hides the heading, the hint and the readout. `?night` starts with the lights off.

## Use it

`checkbox.js` is the whole control: one file of about 0.2 MB with its pictures and sounds inside it, and no dependencies.

```html
<script src="checkbox.js"></script>
<aquatank-checkbox name="water" checked>Change a third of the water</aquatank-checkbox>
```

```js
const el = document.querySelector('aquatank-checkbox');
el.addEventListener('change', () => console.log(el.checked));
```

| attribute | what it sets | default |
|---|---|---|
| `checked` | starts ticked | off |
| `name` | the name it is sent under in a form | none |
| `value` | what is sent when it is ticked | `on` |
| `label` | the words a screen reader says, if no `<label>` points at it | Checkbox |
| `disabled` | greys it out and stops it | off |

- **The text inside the element is its label,** and clicking it ticks the box.
- **Events.** `input` and `change`, with `detail.checked`.
- **Keys.** Space. It is a real `<input type="checkbox">`.
- **Size.** It fills the width it is given, up to 360 pixels, and keeps its shape. In a grid or a flex row, give its cell `min-width: 0` (or `minmax(0, 1fr)`) so it can shrink on a phone.
- **Any page colour.** The glass reads the background colour behind it and tints itself to match. On a dark page it starts at night, with its lamp on. Words take the font of your page.
- **Sound.** Only after a tap or a key press. `window.AquaTank.muted = true` silences every AquaTank control on the page. The recordings are not covered by the MIT licence.

## What happens

| you | it |
|---|---|
| tick it | the ball fizzes, rises, breaks the surface and bobs |
| untick it | it turns over and sinks |
| leave it ticked | it lets go of a bubble now and then |

With `prefers-reduced-motion` the water and the fish hold still, and move only for a moment when you use it.

## Limits

- **There is no tick mark.** Up is done and down is not. The label dims when it is done as a second sign.
- **Leave room around it.** The shadow and the light falling through the glass are drawn up to about 60 pixels outside the element. They take no clicks, but a parent with `overflow: hidden` will cut them.
- **It needs WebGL 2.** Without it the control still works, drawn as a plain tinted shape with no water or fish.
- **Checked in headless Chromium** on a desktop graphics card, with real touch and key events. Not tried in Safari or Firefox, on a real phone, or with a screen reader.
