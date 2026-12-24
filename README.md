# KAGE 影

A small 3D samurai world at golden hour, seen through a curtain of text. Without the curtain: a quiet sunset.
With it: dusk falls, the letters burn, and things appear that were not there before.
Everything is made in code: no models, no textures.

## Run it

```
npm install
npm start
```

You need [Node](https://nodejs.org) 22 or newer. Open http://localhost:3220. `npm run dev` is for working on it, `npm test` runs the checks.

## Two players

After the opening, choose **Multiplayer**. Both players scan the same code. The first phone becomes **Kage 影**, the ember blade; the second becomes **Yuki 雪**, the frost blade. Each phone glows in the colour of its fighter. Press ✕ to be ready.

- Best of three rounds, 60 seconds each, 180 health. Both fighters use the same moves and the same numbers.
- Walk with ◀ and ▶, step around him with ▲ and ▼.
- Attacks use the same buttons for both fighters: ◀ or ▶ with □ or △ strikes towards him, ▼ with △ is the low sweep, ▼ with □ cuts and leaps back, ▲ with □ slips to his side.
- Standing still or stepping back blocks high and middle cuts by itself, but a heavy blow breaks that. Hold ○ (or L1) for a real guard, ○ with ▼ for a low one. Low cuts must be guarded low, high cuts pass over a low guard, middle cuts beat it.
- An attack that starts within about 2.4 metres always reaches him.
- Tap ○ at the last moment to parry. A roll slips through a cut.
- Later hits of a combo hurt less, a hit into an attack hurts more, and damage through a guard can never end a round.
- A lost phone pauses the fight. A gamepad or the keyboard can stand in for a missing phone.
- Esc returns to the menu. The duel (`/multiplayer`) and the demo (`/demo`) are pages of their own, so nothing of a fight stays behind.

All numbers are in `src/rules.js`.

## The story (`/story`)

Kasumi, a village that lives one evening again and again. A complete story from the first snow to the last sunrise, an hour or more long. It saves by itself after every scene.

- Text only. ✕, □, Enter, Space or a click goes on; ▲ and ▼ choose an answer.
- Five circles: the rescue, five neighbours in an open village, two bosses, the long night, Lantern Night, and an epilogue.
- The village has natural edges: bamboo, stone and mist. Kage says himself why he will not go further.
- **The Clear Eye:** hold △ (I) and the curtain lifts. You see what is really there.
- In a fight, hold ○ to guard, tap it at the last moment to parry, ✕ with a direction rolls. Every defeat makes the next try a little kinder.
- On the phone the story has its own controller: a camera stick between the four buttons.

The story lasts about half an hour: a wanderer saves a boy on a snowy road, comes to a village on its feast day, helps five neighbours, and learns what became of them. How it is built, all in `src/story/`: the scenes are plain async functions (`tale.js`, the five neighbours in `part2.js`, the last duel in `part5.js`), `story.js` runs them (camera flights, light, borders, saving), `guide.js` is the round map with the quest and the markers, `life.js` the people who fish, walk, play and sit around the fire, `body.js` sews one body with finger, sleeve and hair bones, `folk.js` dresses it as everybody and moves them, `src/people.js` paints their faces and woven patterns in the shader, `brawl.js` fights one against several, `spectacle.js` makes fire, stars, rain and falling letters, `props.js` the small things, `talk.js` the words. Everything is original and made in code.

## Your phone as the controller

1. Put the phone on the same Wi-Fi and scan the code in the panel on the right.
2. If Windows asks about the firewall, choose **Allow**. The phone warns about a home-made certificate: tap **Advanced**, then **Proceed**.
3. Turn the phone sideways and tap **Tap to begin**. The buttons are on the left, movement is on the right.
   Along the top: L2 Phantom star, L1 guard, R1 flash draw (hold, then let go), R2 run. Button size and vibration are behind the gear.
4. The circle inside the arrows is a small stick: push it to walk in any direction and at any speed. The arrows are for combos.
5. Drag on the pad in the middle to turn the camera, tap it twice to put it back. In a fight it returns by itself after a moment.

PS and Xbox pads work too: plug one in and press a button. The phone needs the little server from `npm start`, so it does not work when the game is hosted as a plain website.

## Put it on the internet

The game needs a host that runs Node and keeps connections open. [render.yaml](render.yaml) holds the settings for [Render](https://render.com): sign in with GitHub, choose **New**, then **Blueprint**, pick this repository and apply. Every push to the branch is then published by itself.

Everywhere else: build with `npm ci --include=dev && npm run build`, start with `node server/index.mjs`, and set `PUBLIC=1`. Each game screen gets its own room, and its code leads only there.

The server only introduces a phone to the laptop. After that, presses go straight between them ([kit/direct.js](kit/direct.js)), with a second copy through the server in case a network blocks the short way. The lobby says **Phone directly connected** when it works.

## Controls

| Phone, PS pad | Xbox pad | Keyboard | Action |
|---|---|---|---|
| ▲ ▼ ◀ ▶ | D-pad or left stick | WASD or arrows | Move. Twice and hold: run |
| □ | X | J, F, left click | Quick cut |
| △ | Y | I, right click | Heavy cut |
| ✕ | A | K | Roll. Standing still: jump |
| ○ | B | L | Hold: guard, with ▼ low guard. Tap: parry |

Keyboard only: Shift run, Space jump, Q (hold) flash draw, R rest, mouse look, wheel distance, V clean lens, C curtain, M mute, H panels.

All combos are listed in the game, on the left. They live in one table, `src/combos.js`: strings such as □ □ △, directions, motions such as ▼ ▶ △, button pairs, and moves out of a roll, a guard or the air.

The strongest one is **Phantom star**, ✕ and ○ together: five dashes draw a star, then its lines catch fire.

Places to find: the duelling arena (its floor is a drum: listen to your steps), the main shrine, the pagoda, the lone gate, a tea house by the koi pond, a farmhouse, a storehouse and a bell tower. The shrine, pagoda and houses can be entered.

## How it works

1. The real world is drawn to a hidden image. Its alpha channel says *what* each pixel is: grass, roof, steel, sun and so on.
2. For each character cell the graphics card measures the shape inside it and picks the closest character: Latin signs and katakana. On even ground real writing stands, its brightness carries the tone, and it thins out in the shade. The land behind it is painted in flat strokes, far things go soft like behind a film lens, and the letters burn only where there is light. Calm film colours, grain, sideways bloom and cinema bars finish the picture. A cell only changes when a clearly better character appears, which stops shimmer, and a new letter glows for a moment.
3. The characters are woven into the picture. How strongly depends on the material, and on **Text strength** in the panel.
4. Behind the curtain the picture is richer: wet stone mirrors the scene, lantern light hangs in the mist, edges are smoothed, and the samurai gets silk, gold thread, moonlight and firelight. It sinks into dusk and the letters become the light. They burn near the samurai, lanterns and footprints, ripple with the wind, and flare in rings when a blow lands. Fox fires and stars exist only there.
5. Sun, light shafts, the blade and its trail, fish and petals are never turned into text.

## How it stays fast

- Grass lies in tiles. Tiles outside the view are never drawn, and only those at his feet use the finest blades.
- There are almost 900 trees. Near ones have a full model, farther ones a simple one, and beyond 40 metres a tree is a picture of itself: two triangles, photographed from eight sides at the start (`src/world/impostor.js`). They are sorted again only when the view has really changed.
- A villager is one single drawing. Patterns, folds and faces are mathematics in the shader, not triangles or images.
- Sky and ground are painted last, so nothing hidden by a house is painted twice.
- The world is drawn at 60 % size, because the letters carry the look. The number of screen pixels has a fixed budget too.
- Soft things (fire in the letters, wet mirrors, mist, glow) are worked out on a picture nine times smaller.
- The shadow of the land is drawn once and kept until he has walked eight metres. Only his own small shadow is redrawn.
- Five quality levels, from a gaming laptop to an old office one. Built-in graphics start in the middle, and the game moves between levels by watching the frame rate.
- Cloth is most of the processor work, so its loops are plain numbers without temporary objects. On a slow processor the cloth gets simpler, and the picture stays as it is.
- The fighters are drawn a second time in full sharpness, with smooth edges and an ink outline, while the world under the letters stays small.
- The title page is drawn on its own thread, so building the world never freezes it.

## Good to know

One wind field moves everything: grass, trees, petals, the cloak and the scarf (`gust()` in `src/surface.js`, mirrored in `src/wind.js`).
Buildings, the bridge and rocks collide as real triangles through Three.js's Octree. Whatever is hard and can be seen at body height stops him too, without being marked by hand (`src/world/hard.js`), and after every small step his body must stand free (`#free()` in `src/player.js`). `node tools/sweep.mjs 3` sends a robot over the whole valley, running, jumping and rolling into everything at 60, 30 and 20 pictures a second, and lists every place where physics fails. Tree trunks are simple round posts.

| File | Job |
|---|---|
| `src/curtain.js` | The curtain: character choice, light shafts and glow, printing, wipe and lens |
| `src/surface.js` | Shared light, mist, wind and the golden-hour colors |
| `src/samurai.js` | Body and its animations |
| `src/cloth.js` | Cloak and scarf sheets, soft trousers and sleeves, springs |
| `src/fx.js` | Hit stop, slow motion, slashes, sparks, fox fires, ink frame |
| `src/sound.js` | Plays music and sound |
| `src/orchestra.js` | The instruments: koto, shamisen, felt piano, ten strings, bamboo flute, drums, steel and footsteps, worked out from how the real ones move, on another core |
| `src/themes.js` | The music as notes: one village tune in many clothes |
| `src/ambience.js` | The village itself: crickets, wind chimes, mill, owls, shutters, and small sounds of hands and feet |
| `src/sword.js` | Sword motions, blade, scabbard and light trail |
| `src/intro.js`, `src/title.worker.js` | The title page and the loading |
| `src/duel.js`, `src/rules.js` | Two-player fights: rounds, hits, camera, and all damage numbers |
| `src/duel-ui.js` | Menu, lobby, health bars |
| `src/rig.js`, `src/armour.js`, `src/frost.js` | The skeleton with its one skin, and all plates, hands and shoes. Yuki's suit follows old samurai armour: horned helmet, iron war face, laced rows |
| `src/looks.js`, `src/aura.js` | The two fighters and their auras |
| `src/opening.js` | The opening: he falls, cuts the title in half, it shatters, and the pieces become the game |
| `src/combos.js` | Every combo, and how button presses become moves |
| `src/input.js` | Phone, gamepads, keyboard and mouse as the same eight buttons |
| `src/fabric.js` | Dragon, waves and blossoms painted onto cloak, trousers and hat |
| `play.html`, `src/play.js` | The phone screen |
| `kit/`, `server/` | The phone connection, from [Car_And_Controller](https://github.com/Shiv-007i/Car_And_Controller) |
| `src/player.js` | Movement, collisions, jumping and camera |
| `src/world/` | Land, grass, trees and sakura, arena, shrines, village, pond, sky, shadow |
| `src/kit.js` | Merges small shapes and labels them for the curtain |

## Credits

- [Three.js](https://threejs.org) (MIT), [M PLUS 1 Code](https://fonts.google.com/specimen/M+PLUS+1+Code) (OFL 1.1).
- Choosing characters by shape: idea from [Beyond the Luminance Ramp](https://tympanus.net/codrops/?p=120018) by Edoardo Lunardi. Rewritten, no code copied.
- Health and damage follow the habits of *Tekken 8*: its [health](https://esports.gg/guides/tekken-8/health-in-tekken-8-explained) and [frame data](https://tekkendocs.com/t8/framedata). Shadow caching and half-size effects: a talk on [Genshin Impact](https://nugglet.github.io/posts/2022/12/console_graphics_rendering_pipeline_genshin_impact).
- Mood and lessons: [ASCII RONIN](https://freztech.itch.io/ascii-ronin). Grass that clumps and rolls in waves: *Ghost of Tsushima*.
- Sword motions: original keyframes with anime timing, based on written iaido basics, such as the [Toyama-ryu notes on chiburi and noto](https://toyamaryu.org/kihon_fundamentals_chiburi_noto.htm).
- Music: original, in the dark miyako-bushi scale. Drone, koto and flute while exploring; taiko, deep bass and distorted shamisen when the blade is out. All instruments are synthesised; no recordings are used.
