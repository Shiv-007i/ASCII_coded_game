// A straight line between phone and game (WebRTC). The server only introduces the two, then presses no longer travel through it.
// It is allowed to lose messages: every message carries totals, and the server path delivers a second copy anyway.
// say(msg): sends a message through the server. heard(text): something came down the line. offer: true on the side that starts.
export function direct(say, heard, offer = false) {
  if (typeof RTCPeerConnection === 'undefined') return { open: false, hear() {}, send() {}, close() {} };
  // The helper only tells each side its own public address, for when they are not on the same Wi-Fi.
  const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] });
  let line = null, turn = Promise.resolve();
  const use = (channel) => { line = channel; line.onmessage = (e) => heard(e.data); };
  const describe = async (what) => { await pc.setLocalDescription(what); say({ t: 'rtc', sdp: pc.localDescription }); };
  const next = (step) => { turn = turn.then(step).catch(() => {}); }; // one step after the other. A failure only means: no short cut
  pc.onicecandidate = (e) => { if (e.candidate) say({ t: 'rtc', ice: e.candidate }); };
  pc.ondatachannel = (e) => use(e.channel);
  if (offer) { use(pc.createDataChannel('pad', { ordered: false, maxRetransmits: 0 })); next(async () => describe(await pc.createOffer())); }
  return {
    get open() { return line?.readyState === 'open'; },
    hear({ sdp, ice }) { next(async () => { if (sdp) { await pc.setRemoteDescription(sdp); if (sdp.type === 'offer') await describe(await pc.createAnswer()); } else if (ice) await pc.addIceCandidate(ice); }); },
    send(text) { if (this.open) try { line.send(text); } catch { /* the other path has it */ } },
    close() { pc.close(); },
  };
}
