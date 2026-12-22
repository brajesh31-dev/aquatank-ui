---
name: aquatank-ui
description: Build, change or wire in a UI control that is made as a realistic glass tank with simulated water and live goldfish (a switch whose thumb is a fish, a slider that scrapes algae, a button that is busy while the fish eat), using the core from AquaTank UI. Use when asked to add one of the aquatank-* controls to an app, to change how one behaves, or to make a new control in the same style. Covers the core, choosing what the fish or the water does, what makes glass, water and fish read as real, and the look-at-every-state check that has to happen before calling it done.
---

# AquaTank UI

A control in this set is an ordinary control (a switch, a slider, a hold-to-delete button) made as a glass tank with water and goldfish in it. The fish or the water carries the state. A real `<button>` or `<input>` lies under every tank, so it still works with a keyboard and a screen reader.

This skill comes with:

- `core.js`: the shared core. The renderer, the fish, the sound, and the class every control extends.
- `starter.html` and `art/`: the smallest whole example, a refresh button where the fish does a lap. Copy it to start a new one.
- `look.mjs`: runs a control through a list of steps and saves a photograph of each side by side.

If the job is only to put an existing control into an app, skip to **Wire it in** and **Check it**.

## 1. Decide three things before building

1. **The control.** It must still be that control with the tank taken away: a real button, input or tab list with its keys, focus and value.
2. **The vessel.** Take the control's ordinary shape at its ordinary size and make it out of glass: a pill for a switch, a tube for a field, a trough for a button, a bowl where a round thing makes sense. Seen from the front. Never a photograph of an aquarium with a control placed on it.
3. **What carries the state.** One thing a fish or water really does, that is the state: the fish is at one end or the other, the glass is clean up to here, the water is this high, the food is or is not gone. If the state needs a colour or an icon to be understood, pick again.

## 2. The rules

- **Nothing passes through the glass.** Fish leave a vessel by leaping over the rim or in a net. Food falls in at the top.
- **The fish has a reason.** It goes to the cursor, the food, the other bowl. Random swimming is for when nothing is happening.
- **The water reacts to everything that touches it.** Every turn, drop, leap and pour pushes it. `T.slosh` tilts it, `T.poke` dents it, `T.splash` throws drops.
- **Undo for anything destructive,** and the fish is always fine.
- **Clear water.** If it looks like tinted paint, there is too much colour in it. Real water that size is nearly colourless.
- **No cards, no frames.** The tank sits straight on the page and its shadow does the rest.
- **One sound per event, from a recording.** Loops (scraping, pouring) follow the hand's speed and stop when it stops.

## 3. The core

Load `core.js`, then use what it puts on `window.AquaTank`:

- **`AquaTank.add({ art, sounds, shapes })`** registers pictures and sounds by name, as file paths or data URIs. `room` is always needed. A fish kind needs three things: its side picture, its `-front` picture and its entry in `shapes`.
- **`class extends AquaTank.Control`** with `static W, H` (design size in pixels), `static art` (names it needs), `static html`, `static css`, and `static watch` (attributes to follow). Then:
  - `build()` runs once. Wire the real element. Everything must work here, with no tank.
  - `show()` writes the state into the HTML. It runs whenever something changes.
  - `make()` runs when the glass is ready. Build the tank and connect the state to it. It can run again if the element is moved, so read the state, never assume the start.
  - Mark the real element with `data-main` and it is disabled with the host. `this.fire(type, detail)` sends an event. `this.said('Default')` is its accessible name. `this.internals.setFormValue()` puts it in a form.
- **`this.tank(element, { vessels, eye, sheets, pad, shy })`** puts a tank behind an element, with the origin at its middle, y up, in pixels. `pill`, `trough` and `bowl` make the vessels. `sheets` is how many layers things are drawn on: one per overlapping fish or plant up to 4. `eye: [0, 100]` looks down into it a little, for open tops. `pad` is how far the drawing may reach outside.
- **`new Fish(T, { L, kind, x, y, home })`:** `L` is its length in pixels. `go(x, y, speed)`, `wander()`, `face`, `startle(x, y)`, `leap(vessel)`, `drop(y)`, and `stare`.
- **`T.hooks.push((dt) => ...)`** runs every frame. **`T.up(seconds)`** keeps it moving under reduced motion.
- **`T.things`** holds plants (`mode: 1`), floating balls (`0`), nets (`2`) and streams of water (`3`). **`T.flake`** drops food, **`T.bubble`** makes a bubble.
- **`AquaTank.scene.manual = true`** stops the clock, and `AquaTank.frame(ms)` steps it, for filming.

The files in `src/controls/` of the [repo](https://github.com/brajesh31-dev/aquatank-ui) are the best examples; each is about a hundred lines.

## 4. What made it read as real

Learned the slow way. Check these before touching a shader.

- **Compare against photographs, close up.** At three times the size the faults are obvious. At normal size you only feel that something is off.
- **Glass has two surfaces.** The outer and inner face each bend and reflect. One surface looks like plastic wrap.
- **Reflect a real room.** A measured room photograph with a window in it, not a painted highlight. The window should also appear upside down off the back wall.
- **Work in linear light.** A window reflected at four percent still has to come out white.
- **The rim is a rod of glass.** It bends the page behind it.
- **A fish is a solid body.** Two flat halves look fine from the side and fall apart when it turns. Close the body, give it a head-on photograph as well as a side one, let the eyes stand out, and row the side fins.
- **Look at a turntable.** Photograph the fish from twelve angles before calling it done.
- **Water needs fixed time steps.** Tie the wave speed to the frame rate and an uneven frame will spike it.
- **Test with the most fish it can hold.** Faults that never show with one fish show with six.

## 5. Look before you say it is done

A control that runs without errors has told you nothing about how it reads.

1. Serve the folder and run `look.mjs` with one `--step` per state (`EL` is the element):

   ```sh
   node look.mjs "http://localhost:8000/starter.html" --step "at rest:" --step "pressed:EL.shadowRoot.querySelector('button').click():300" --step "settled::2500"
   ```

2. Open the sheet and read each frame. Can you tell the state without the label? Is any fish outside the glass? Is a shadow or a net cut off in a straight line? If so, give `pad` more room.
3. Run it again with `--night`, with `--still`, and with `--zoom 2`.
4. Fix what you see and look again. Expect several rounds.

## 6. Wire it in

- **One file per control.** It carries the core, its pictures and its sounds. In the repo, edit `src/`, `art/` or `sounds/` and run `node tools/build.mjs`; the built files are not edited by hand.
- **Load it with a plain script tag,** not as a module, and do not split or rewrite it.
- **Leave room.** The shadow reaches about 60 pixels past the element, and Delete's Undo link sits below it. No `overflow: hidden` on the parent. In a grid or flex cell add `min-width: 0`.
- **It takes your font and reads your background colour.** Do not add a card behind it.
- **Attributes for the starting state, properties and events for the rest.** Each folder's README lists them.
- **`AquaTank.night` and `AquaTank.muted`** are for the whole page.
- **Do not edit the file to restyle someone else's control.** Say what needs to look different.

## 7. Check it

Use it the way a person would, in a real browser, and report each separately.

- **Pointer and touch:** real presses and drags sent through the DevTools protocol, not calls into the code. `tools/test.mjs` in the repo does this for every control.
- **Keyboard:** Tab to it, then the keys that should work it, including a held key for a hold.
- **Widths:** 1280 and 390 with no sideways scroll, and 320 with reduced motion.
- **Forms:** `new FormData(form)` should contain its value, and `form.reset()` should put it back.
- **No WebGL 2:** it must still work as a flat shape.
- **Take it out of the page and put it back.** It should stop drawing, then come back in the state it was in.
- **Sound:** listen to it. A test can tell you a cue was asked for, not that it sounds right.

## 8. Say what is true

What it does now. What you checked, and how: "photographed each state with look.mjs" is not "watched it move". What is still weak.
