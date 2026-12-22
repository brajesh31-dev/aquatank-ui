# Button

A button with a loading state you can watch. Press it and food falls in where you pressed, two goldfish go after it, and the button stays busy until the last flake is gone.

For real work, set `el.busy = true`: the food keeps falling until you set it to `false`, and then they finish what is left.

One of nine in this repo. Same idea in each (an ordinary control built as a glass tank with live goldfish), different control.

## Run it

```sh
python3 -m http.server 8000     # from the repo folder
# open http://localhost:8000/button/
```

`?embed=1` hides the heading, the hint and the readout. `?night` starts with the lights off.

## Use it

`button.js` is the whole control: one file of about 0.7 MB with its pictures and sounds inside it, and no dependencies.

```html
<script src="button.js"></script>
<aquatank-button>Save</aquatank-button>
```

```js
const el = document.querySelector('aquatank-button');
el.addEventListener('click', async () => {
  el.busy = true;            // food keeps falling
  await save();
  el.busy = false;           // they finish what is left
});
el.addEventListener('done', () => console.log('the last flake is gone'));
```

| attribute | what it sets | default |
|---|---|---|
| `busy` | starts busy | off |
| `busy-label` | the words while they eat | `Eating` |
| `done-label` | the words for a second and a half afterwards | `Fed` |
| `label` | the words a screen reader says, if no `<label>` points at it | its text |
| `disabled` | greys it out and stops it | off |

- **Events.** `click`, and `done` when it stops being busy. A press while it is busy does nothing and fires nothing.
- **Without `busy` it still takes a few seconds,** because the fish have to eat what you dropped.
- **Keys.** Space or Enter drops the food in the middle. It has `aria-busy` while they eat.
- **Size.** It fills the width it is given, up to 248 pixels, and keeps its shape. In a grid or a flex row, give its cell `min-width: 0` (or `minmax(0, 1fr)`) so it can shrink on a phone.
- **Any page colour.** The glass reads the background colour behind it and tints itself to match. On a dark page it starts at night, with its lamp on. Words take the font of your page.
- **Sound.** Only after a tap or a key press. `window.AquaTank.muted = true` silences every AquaTank control on the page. The recordings are not covered by the MIT licence.

## What happens

| you | it |
|---|---|
| press it | flakes fall in where you pressed, float, soak and sink |
| wait | the fish leave their corners, take the flakes one at a time and go back |
| set `busy` | more food falls every couple of seconds |

With `prefers-reduced-motion` the water and the fish hold still, and move only for a moment when you use it.

## Limits

- **It does not submit a form.** Call `form.requestSubmit()` from your click handler.
- **A fish can cross the words** for a moment after a meal.
- **Leave room around it.** The shadow and the light falling through the glass are drawn up to about 60 pixels outside the element. They take no clicks, but a parent with `overflow: hidden` will cut them.
- **It needs WebGL 2.** Without it the control still works, drawn as a plain tinted shape with no water or fish.
- **Checked in headless Chromium** on a desktop graphics card, with real touch and key events. Not tried in Safari or Firefox, on a real phone, or with a screen reader.
