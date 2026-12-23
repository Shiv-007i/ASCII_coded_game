# KAGE 影

A small 3D samurai world at golden hour, woven from text. The world is text; light and steel are real.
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
| Click again, or F | Sword. Keep pressing for draw, slant, rising and overhead cuts. He flicks the blade and sheathes it himself |
| R | Kneel and rest |
| Wheel | Camera distance |
| V (hold) | Look through a clean circle in the lens |
| C | Wipe the curtain away, or bring it back |
| H | Hide the panel |

Places to find: the main shrine, the pagoda, the lone gate, a tea house by the koi pond, a farmhouse, a storehouse and a bell tower. The shrine, pagoda and houses can be entered.

## How it works

1. The real world is drawn to a hidden image. Its alpha channel says *what* each pixel is: grass, roof, steel, sun and so on.
2. For each character cell the graphics card measures the shape inside it and picks the closest character. A cell only changes when a clearly better character appears, which stops shimmer.
3. The characters are woven into the picture. How strongly depends on the material, and on **Text strength** in the panel.
4. Sun, glare, light shafts, lanterns, the blade and its trail, fish and petals are never turned into text.

One wind field moves everything: grass, trees, petals, the cloak and the scarf (`gust()` in `src/surface.js`, mirrored in `src/wind.js`).
Buildings, the bridge and rocks collide as real triangles through Three.js's Octree. Tree trunks are simple round posts.

| File | Job |
|---|---|
| `src/curtain.js` | The curtain: character choice, light shafts and glow, printing, wipe and lens |
| `src/surface.js` | Shared light, mist, wind and the golden-hour colors |
| `src/samurai.js` | Body, animations and cloth |
| `src/sword.js` | Sword motions, blade, scabbard and light trail |
| `src/player.js` | Movement, collisions, jumping and camera |
| `src/world/` | Land, grass, trees, shrines, village, pond, sky, shadow |
| `src/kit.js` | Merges small shapes and labels them for the curtain |

## Credits

- [Three.js](https://threejs.org) (MIT), [M PLUS 1 Code](https://fonts.google.com/specimen/M+PLUS+1+Code) (OFL 1.1).
- Choosing characters by shape: idea from [Beyond the Luminance Ramp](https://tympanus.net/codrops/?p=120018) by Edoardo Lunardi. Rewritten, no code copied.
- Mood and lessons: [ASCII RONIN](https://freztech.itch.io/ascii-ronin). Grass that clumps and rolls in waves: *Ghost of Tsushima*.
- Sword motions: original keyframes based on written iaido basics, such as the [Toyama-ryu notes on chiburi and noto](https://toyamaryu.org/kihon_fundamentals_chiburi_noto.htm).
