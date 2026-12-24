// Decides once a second how good the picture may be, from the frame rate alone.
export class Pace {
  best = 60; simple = false; // best: how fast this screen can go. simple: the processor needs simpler cloth
  #slow = 0; #fast = 0; #drops = 0; #before = [];
  constructor(lowest) { this.lowest = lowest; }

  // fps: frames in the last second. work: milliseconds per frame this page itself needed. Returns the level to use.
  second(fps, work, level) {
    this.best = Math.min(Math.max(this.best, fps), 120);
    this.#slow = fps < this.best * 0.88 ? this.#slow + 1 : 0;
    this.#fast = fps > this.best * 0.96 ? this.#fast + 1 : 0;
    if (this.#slow >= 2) {
      // Is it the processor that is late? Then a smaller picture would not help, but simpler cloth does.
      if (work > 5 && !this.simple) { this.simple = true; this.#slow = 0; return level; }
      // Two steps down and no faster? Then the browser itself holds the brake (battery saver, slow screen): back to the good picture.
      if (this.#before.length > 1 && fps < this.#before.at(-2) * 1.08) { this.best = fps; this.#slow = this.#fast = this.#drops = 0; this.#before = []; return Math.max(0, level - 2); }
      if (work < 600 / fps && level < this.lowest) { this.#before.push(fps); this.#slow = this.#fast = 0; this.#drops++; return level + 1; }
    }
    // One bad moment is forgiven; a computer that keeps struggling is left alone.
    if (this.#fast >= 8 && level > 0 && this.#drops < 3) { this.#fast = 0; this.#before = []; return level - 1; }
    return level;
  }
}
