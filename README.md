# KAGE 影

A small 3D samurai world seen through a curtain that turns everything into text.
Everything is made in code: no models, no textures.

## Run it

```
npm install
npm run dev
```

Then open the address it prints. `npm test` checks the world, `npm run build` makes a version to host.

| Key | Action |
|---|---|
| WASD or arrows | Walk, relative to the camera |
| Shift | Run |
| Space | Jump. A short tap is a small hop |
| Click the view, then mouse (or drag) | Look around. Esc frees the mouse |
| Click again, or F | Draw the sword and cut. Keep pressing for a combo |
| R | Kneel and rest |
| Wheel | Camera distance |
| V (hold) | Look through a clean circle in the lens |
| C | Wipe the curtain away, or bring it back |
| H | Hide the panel |

Places to find: the main shrine, the pagoda, the lone gate, a tea house by the koi pond, a farmhouse, a storehouse and a bell tower. The shrine, pagoda and houses can be entered.

## How it works

1. The real world is drawn to a small hidden image, 4 x 8 samples per character. Its alpha channel says *what* each sample is: grass, roof, samurai and so on.
2. For each character cell the graphics card finds which material owns it, measures the shape inside it, and picks the closest character from that material's own vocabulary. A cell only changes when a clearly better character appears, which stops shimmer.
3. This happens on two grids. Things near the samurai, and landmarks, use small crisp characters. Far things use characters twice as big.
4. Each character is printed on a dim tile of its own color, so big shapes read at a glance.

One wind field moves everything: grass, trees, petals, the cloak and the scarf (`gust()` in `src/surface.js`, mirrored in `src/wind.js`).
Buildings, the bridge and rocks collide as real triangles through Three.js's Octree. Tree trunks are simple round posts.

| File | Job |
|---|---|
| `src/curtain.js` | The curtain: vocabularies, character choice, printing, wipe and lens |
| `src/surface.js` | Shared light, mist, wind and the golden-hour colors |
| `src/samurai.js` | Body, animations, sword and cloth |
| `src/player.js` | Movement, collisions, jumping and camera |
| `src/world/` | Land, grass, trees, shrines, village, pond, sky, shadow |
| `src/kit.js` | Merges small shapes and labels them for the curtain |

## Credits

- [Three.js](https://threejs.org) (MIT), [M PLUS 1 Code](https://fonts.google.com/specimen/M+PLUS+1+Code) (OFL 1.1).
- Choosing characters by shape: idea from [Beyond the Luminance Ramp](https://tympanus.net/codrops/?p=120018) by Edoardo Lunardi. Rewritten, no code copied.
- Mood and lessons: [ASCII RONIN](https://freztech.itch.io/ascii-ronin). Grass that clumps and rolls in waves: *Ghost of Tsushima*.
