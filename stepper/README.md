# Stepper

A number from 0 to 6, shown as that many goldfish in a bowl. Plus drops a new one in from above. Minus lowers a hand net, scoops one up and takes it out, dripping.

You can also take hold of the bowl and move it. The water stays behind for a moment.

One of nine in this repo. Same idea in each (an ordinary control built as a glass tank with live goldfish), different control.

## Run it

```sh
python3 -m http.server 8000     # from the repo folder
# open http://localhost:8000/stepper/
```

`?embed=1` hides the heading, the hint and the readout. `?night` starts with the lights off.

## Use it

`stepper.js` is the whole control: one file of about 1.3 MB with its pictures and sounds inside it, and no dependencies.

```html
<script src="stepper.js"></script>
<aquatank-stepper name="guests" value="3" unit="guests" unit-one="guest" label="How many guests"></aquatank-stepper>
```

```js
const el = document.querySelector('aquatank-stepper');
el.addEventListener('change', () => console.log(el.value));
el.value = 5;   // from code: fish are dropped in or netted out until it matches
```

| attribute | what it sets | default |
|---|---|---|
| `value` | the number it starts at | `min` |
| `min`, `max` | the ends, never outside 0 to 6 | `0`, `6` |
| `unit` | the word after the number | `fish` |
| `unit-one` | the word when there is one | same as `unit` |
| `name` | the name it is sent under in a form | none |
| `label` | the words a screen reader says, if no `<label>` points at it | How many fish |
| `disabled` | greys it out and stops it | off |

- **Events.** `input` and `change`, with `detail.value`, on each press.
- **Keys.** Tab reaches minus and plus; Space or Enter presses them. The number is announced.
- **Size.** It fills the width it is given, up to 300 pixels, and keeps its shape. In a grid or a flex row, give its cell `min-width: 0` (or `minmax(0, 1fr)`) so it can shrink on a phone.
- **Any page colour.** The glass reads the background colour behind it and tints itself to match. On a dark page it starts at night, with its lamp on. Words take the font of your page.
- **Sound.** Only after a tap or a key press. `window.AquaTank.muted = true` silences every AquaTank control on the page. The recordings are not covered by the MIT licence.

## What happens

| you | it |
|---|---|
| press plus | a fish drops in, splashes, sinks and joins the others |
| press minus | a net comes down under the fish nearest the top, lifts it out and drips |
| drag the bowl | it swings on a spring, the water tilts and the fish are left behind |
| tap the glass | every fish bolts |
| hold the pointer still over it | one fish comes to look at it |

With `prefers-reduced-motion` the water and the fish hold still, and move only for a moment when you use it.

## Limits

- **Six is the most.** More than that and the bowl reads as a crowd, not a count.
- **A fish against the side of the bowl can look cut or stretched.** That is the glass bending it, as a real bowl does.
- **Leave room around it.** The shadow and the light falling through the glass are drawn up to about 60 pixels outside the element. They take no clicks, but a parent with `overflow: hidden` will cut them.
- **It needs WebGL 2.** Without it the control still works, drawn as a plain tinted shape with no water or fish.
- **Checked in headless Chromium** on a desktop graphics card, with real touch and key events. Not tried in Safari or Firefox, on a real phone, or with a screen reader.
