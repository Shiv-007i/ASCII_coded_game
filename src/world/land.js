import { forgotten } from './hard.js';
import { createArena } from './arena.js';
import { createGhosts } from './ghosts.js';
import { createGrass } from './grass.js';
import { createGround } from './ground.js';
import { createGrove } from './grove.js';
import { createPond } from './pond.js';
import { createScenery } from './scenery.js';
import { createShrines } from './shrines.js';
import { createMotes, createPetals, createSky } from './sky.js';
import { createStreet } from './street.js';
import { height, PLACES, POND, pondDistance, road } from './terrain.js';
import { createFestival, createTown } from './town.js';
import { createTrees } from './trees.js';
import { createVillage } from './village.js';

// The old land of version 1, for the demo: walk, look, take pictures. lake.js is the world of the duel; both give the same things.
export async function createWorld(loading) {
  await loading(0.25, 'Raising the shrines');
  const arena = createArena(), shrines = createShrines(), village = createVillage(), pond = createPond(), street = createStreet(), scenery = createScenery(), ghosts = createGhosts(), town = createTown(), feast = createFestival();
  // Bamboo behind the houses, on both sides of the street: where the land ends, one can see why.
  const groves = [[[-17, 86], [-17.5, 58], [-17, 33], [-12, 24]], [[27, 30], [28, 50], [20, 62], [18, 86]]].map(createGrove);
  await loading(0.45, 'Waiting for the cherry trees');
  const trees = createTrees();
  await loading(0.65, 'Sowing the grass');
  const grass = createGrass(), ground = createGround();
  ground.renderOrder = 2; grass.group.traverse((o) => { o.renderOrder = 1; }); // houses and trees first: what they hide is not painted twice
  const still = [arena, shrines, village, ...street.blocks, ...scenery.statics, ...ghosts.statics, ...town.blocks];
  const marked = [arena.solid, shrines.solid, village.solid, pond.solid, trees.solid, ...street.blocks.map((b) => b.solid), ...[...scenery.statics, ...ghosts.statics, ...town.blocks].map((b) => b.solid).filter(Boolean)];
  const drum = (p) => Math.hypot(p.x - PLACES.arena.x, p.z - PLACES.arena.z) < 17 && p.y > PLACES.arena.y + 0.2; // the arena floor is a giant drum
  return {
    lake: false, still: still.map((b) => b.geometry), trunks: trees.trunks,
    moving: [createSky(), ground, grass.group, trees.group, pond.group, scenery.moving, ghosts.moving, town.moving, feast.group, ...groves.map((g) => g.group), createMotes(), createPetals(trees.sakura)],
    solids: (solid) => [marked, [forgotten(still.map((b) => b.geometry), marked, solid)]], // crates, screens, posts: whatever one can see
    lights: [...arena.lights.map((l) => ({ ...l, strength: 0.6 })), ...shrines.lights, ...village.lights, ...street.lights, ...scenery.lights, ...town.lights],
    drum, underfoot: (p, floor) => pondDistance(p.x, p.z) < 1.05 && p.y < POND.level - 0.05 ? 'water' : drum(p) ? 'drum' : floor > height(p.x, p.z) + 0.06 ? 'wood' : road(p.x, p.z) > 0.5 ? 'dirt' : 'grass',
    update(dt, time, hero, eye) { scenery.update(time); ghosts.update(time, hero, eye); town.update(time, hero); pond.update(dt, time, hero); },
    before(renderer, scene, camera, hero) { grass.update(hero); for (const g of groves) g.update(camera); trees.update(camera, hero); },
    bake(renderer) { trees.bake(renderer); }, quality(share) { grass.setQuality(share); trees.setQuality(share); },
  };
}
