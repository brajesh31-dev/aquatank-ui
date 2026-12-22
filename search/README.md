# Search

A search field that is a glass tube of water. Click into it and the goldfish swims up to the end of your text and stays there, moving along with every letter.

Press Enter and it does a lap of the field while you go and look.

One of nine in this repo. Same idea in each (an ordinary control built as a glass tank with live goldfish), different control.

## Run it

```sh
python3 -m http.server 8000     # from the repo folder
# open http://localhost:8000/search/
```

`?embed=1` hides the heading, the hint and the readout. `?night` starts with the lights off.

## Use it

`search.js` is the whole control: one file of about 0.4 MB with its pictures and sounds inside it, and no dependencies.

```html
<script src="search.js"></script>
<aquatank-search name="q" placeholder="Search" label="Search the site"></aquatank-search>
```

```js
const el = document.querySelector('aquatank-search');
el.addEventListener('input', () => console.log(el.value));
el.addEventListener('search', () => find(el.value));   // Enter
```

| attribute | what it sets | default |
|---|---|---|
| `value` | the text it starts with | empty |
| `placeholder` | the grey text | `Search` |
| `name` | the name it is sent under in a form | none |
| `label` | the words a screen reader says, if no `<label>` points at it | Search |
| `disabled` | greys it out and stops it | off |

- **Events.** `input`, `change`, and `search` when Enter is pressed, all with `detail.value`.
- **It is a real `<input type="search">`,** so selection, paste, spelling and phone keyboards behave.
- **Enter does not submit the form around it.** Listen for `search` and call `form.requestSubmit()` if you want that.
- **Size.** It fills the width it is given, up to 360 pixels, and keeps its shape. In a grid or a flex row, give its cell `min-width: 0` (or `minmax(0, 1fr)`) so it can shrink on a phone.
- **Any page colour.** The glass reads the background colour behind it and tints itself to match. On a dark page it starts at night, with its lamp on. Words take the font of your page.
- **Sound.** Only after a tap or a key press. `window.AquaTank.muted = true` silences every AquaTank control on the page. The recordings are not covered by the MIT licence.

## What happens

| you | it |
|---|---|
| click into it | the fish swims to the end of the text and faces it |
| type | the fish backs along in front of the letters, with a ripple and a bubble for each one |
| press Enter | it darts the length of the field and back |
| leave | it goes back to its corner |

With `prefers-reduced-motion` the water and the fish hold still, and move only for a moment when you use it.

## Limits

- **It finds nothing by itself.** Listen for `search`.
- **Long text runs under the fish** once it is wider than the field.
- **Leave room around it.** The shadow and the light falling through the glass are drawn up to about 60 pixels outside the element. They take no clicks, but a parent with `overflow: hidden` will cut them.
- **It needs WebGL 2.** Without it the control still works, drawn as a plain tinted shape with no water or fish.
- **Checked in headless Chromium** on a desktop graphics card, with real touch and key events. Not tried in Safari or Firefox, on a real phone, or with a screen reader.
