// Works out instruments and foley on another core, so making a sound never costs a picture.
import { FOLEY, INSTRUMENTS, renderRoom } from './orchestra.js';
onmessage = ({ data: { key, name, args, sr } }) => { const ch = name === 'room' ? renderRoom(sr) : (INSTRUMENTS[name] ?? FOLEY[name])(sr, ...args); postMessage({ key, ch }, ch.map((d) => d.buffer)); };
