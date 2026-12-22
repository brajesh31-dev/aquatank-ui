# Delete

A hold-to-delete button with a conscience. Hold it and the water drains out from under a goldfish, which turns and looks straight at you. Let go and the water comes back.

Hold for 2.6 seconds and it is confirmed. A net takes the fish out first, and Undo puts it back.

One of nine in this repo. Same idea in each (an ordinary control built as a glass tank with live goldfish), different control.

## Run it

```sh
python3 -m http.server 8000     # from the repo folder
# open http://localhost:8000/delete/
```

`?embed=1` hides the heading, the hint and the readout. `?night` starts with the lights off.

## Use it

`delete.js` is the whole control: one file of about 0.9 MB with its pictures and sounds inside it, and no dependencies.

```html
<script src="delete.js"></script>
<aquatank-delete label="Hold to delete" label-done="Deleted"></aquatank-delete>
```

```js
const el = document.querySelector('aquatank-delete');
el.addEventListener('confirm', () => remove(item));
el.addEventListener('undo', () => restore(item));
```

| attribute | what it sets | default |
|---|---|---|
| `label` | the words at rest | `Hold to delete` |
| `label-hold` | early in the hold | `Keep holding` |
| `label-look` | halfway | `It can see you` |
| `label-last` | near the end | `Last chance` |
| `label-done` | after it is confirmed | `Deleted. The fish is fine.` |
| `label-undo` | the link under it | `Undo` |
| `disabled` | greys it out and stops it | off |

- **Events.** `confirm` after a full hold, and `undo` if the link is pressed. A short hold fires nothing.
- **`el.undo()`** puts it back from your own code; `el.undo(true)` does it without the event. `el.gone` says which state it is in.
- **Keys.** Hold Space or Enter.
- **Size.** It fills the width it is given, up to 248 pixels, and keeps its shape. In a grid or a flex row, give its cell `min-width: 0` (or `minmax(0, 1fr)`) so it can shrink on a phone.
- **Any page colour.** The glass reads the background colour behind it and tints itself to match. On a dark page it starts at night, with its lamp on. Words take the font of your page.
- **Sound.** Only after a tap or a key press. `window.AquaTank.muted = true` silences every AquaTank control on the page. The recordings are not covered by the MIT licence.

## What happens

| you | it |
|---|---|
| hold it | the water drains, a jet runs out of the bottom and the fish turns to face you |
| let go early | the water comes back and nothing has happened |
| hold to the end | a net takes the fish out and the tank stays empty |
| press Undo | the tank fills and the fish drops back in |

With `prefers-reduced-motion` the water and the fish hold still, and move only for a moment when you use it.

## Limits

- **It deletes nothing by itself.** Listen for `confirm`.
- **The Undo link sits below the element,** so leave about 60 pixels under it.
- **A fish can cross the words** for a moment after Undo.
- **Leave room around it.** The shadow and the light falling through the glass are drawn up to about 60 pixels outside the element. They take no clicks, but a parent with `overflow: hidden` will cut them.
- **It needs WebGL 2.** Without it the control still works, drawn as a plain tinted shape with no water or fish.
- **Checked in headless Chromium** on a desktop graphics card, with real touch and key events. Not tried in Safari or Firefox, on a real phone, or with a screen reader.
