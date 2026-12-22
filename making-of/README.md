# How it was made

The brief was one sentence: "Let's make a fish bowl UI set that feels real." It took three rounds. The first got the behaviour, the second the water and the glass ("can you push the realism on the water and the glass"), the third the fish ("can you push the realism on the fish too"). Every image and sound prompt is in [prompts.md](prompts.md).

## 1. What the fish is for

Each control started as an ordinary control at its ordinary size, made out of glass. Then one question: what does a fish, or the water, already do that is this state?

- A switch is on or off: the fish is at one end or the other.
- A slider is how much: the glass is clean up to here, because you scraped it.
- A button is busy: there is still food.
- Delete should be hard: the water is going and it is looking at you.

One rule held it together. Nothing passes through the glass. A fish leaves by leaping over the rim or in a net.

## 2. The glass and the water

The first version looked like teal paint in a plastic outline. Next to photographs of real bowls, at three times the size, the reasons were plain.

![Before and after: the first glass on the left, the second on the right](concept/glass-before-after.webp)

What changed:

- **Less colour.** Water that size is almost clear.
- **A wall with thickness.** The light bends at the outer face and again at the inner one. The rim is worked out as a rod of glass that bends whatever is behind it.
- **A real room to reflect.** A measured photograph of an empty room with a window (Poly Haven, CC0), packed into 21 KB. The window shows on the front of the glass, and again upside down off the back wall.
- **Linear light.** Glass reflects about four percent of what faces it. A bright window at four percent is still white, and that only works if the light is added up before it is squeezed for the screen.

Each tank is drawn in three passes. First the inside (fish, plants, bubbles) as colour and depth. Then the light through the water: a grid of sun rays is bent through the vessel onto the wall, and where they crowd together it gets bright. Then the glass, one or two rays per pixel, through the wall and the water to whatever they hit.

The inside is drawn on up to four separate sheets. With only one, a fish in front of a plant cut a hole in the plant, because bending the light lets you see round the fish.

The water is a small height field, 64 by 8 cells, stepped 240 times a second. The fixed step matters: tied to the frame rate, one slow frame made it spike.

## 3. The fish

The pictures are generated photographs of three goldfish, each from the side and then from the front, with the side view as the reference for its own front view.

![The three fish, side and front](concept/fish-photos.webp)

For two rounds the body was those side pictures puffed out into two halves. It looked right swimming past. Turning towards you it had a gap down the middle of its face, and nobody had looked at it from there.

![The first fish in the top half, the finished one below](concept/fish-before-after.webp)

Now it is one closed body, bent along a spine, with the front picture blended over the snout. The eyes are separate balls that stand out from the head. The paired fins are cut from the side picture and row. The back fin, belly fin and tail are thin sheets that ripple.

The check that would have caught it is a turntable, so it is a fixed step now.

![The calico from twelve angles](concept/turntable.webp)

## 4. The rest

The plant, the moss ball and the gravel are generated pictures too.

![Plant, moss ball and gravel](concept/props.webp)

The sounds are recordings from a sound effects model, cut short. The scraping, pouring and draining are loops whose loudness follows what is happening: the scrape is as loud as your hand is fast.

## 5. From a page to components

The set was built as one page first. Turning it into elements changed some behaviour:

- **Progress waits for you.** On the page it filled itself. Here your code sets the value.
- **The button can be held busy.** On the page the food was the timer. Here `busy` keeps it falling until your work is done.
- **The glass reads your page.** The first page was one fixed grey. The tanks now tint themselves to the colour behind them.
- **Words are yours.** Tab names, button text and the lines on Delete are attributes.
