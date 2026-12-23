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
| Click, then mouse (or drag) | Look around. Esc frees the mouse |
| Wheel | Camera distance |
| Space (hold) | Look through a clean circle in the lens |
| C | Wipe the curtain away, or bring it back |
| 1 2 3 | Day, evening, night |
| H | Hide the panel |

## How it works

1. The real world is drawn to a small hidden image, 4 x 8 samples per character. Its alpha channel says *what* each sample is: grass, roof, samurai and so on.
2. For each character cell the graphics card finds which material owns it, measures the shape inside it, and picks the closest character from that material's own vocabulary. A cell only changes when a clearly better character appears, which stops shimmer.
3. Only the characters are printed. In daylight the picture flips to dark ink on paper.

| File | Job |
|---|---|
| `src/curtain.js` | The curtain: vocabularies, character choice, printing, wipe and lens |
| `src/surface.js` | Shared light, mist, and the look of each time of day |
| `src/samurai.js` | Body, walk and run, cloth |
| `src/player.js` | Movement and camera |
| `src/world/` | Land, grass, trees, shrines, sky, shadow |
| `src/kit.js` | Merges small shapes and labels them for the curtain |

## Credits

- [Three.js](https://threejs.org) (MIT), [M PLUS 1 Code](https://fonts.google.com/specimen/M+PLUS+1+Code) (OFL 1.1).
- Choosing characters by shape: idea from [Beyond the Luminance Ramp](https://tympanus.net/codrops/?p=120018) by Edoardo Lunardi. Rewritten, no code copied.
- Mood and lessons: [ASCII RONIN](https://freztech.itch.io/ascii-ronin). Grass that clumps and rolls in waves: *Ghost of Tsushima*.
