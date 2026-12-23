// The eight buttons, as bits. The phone, PS and Xbox pads and the keyboard all end up as these.
export const B = { up: 1, down: 2, left: 4, right: 8, square: 16, triangle: 32, cross: 64, circle: 128 };
// Sent by the phone while its stick is walking him.
export const STICK_WALKS = 256;
// Held by the phone's R2 shoulder button while running.
export const RUN = 512;
// Pulsed on a double tap of the camera area to put the camera back.
export const RECENTER = 1024;
