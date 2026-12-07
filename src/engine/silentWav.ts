// R31: a short silent WAV. Looping it keeps a Media Session active, so a headset's
// play/pause button reaches the page (browsers only route media keys to a page that plays audio).

/** A mono 8-bit PCM WAV of `seconds` of silence. */
export function silentWav(seconds: number, sampleRate = 8000): Uint8Array {
  const samples = Math.max(1, Math.round(seconds * sampleRate));
  const bytes = new Uint8Array(44 + samples);
  const view = new DataView(bytes.buffer);
  const ascii = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) bytes[at + i] = s.charCodeAt(i);
  };
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + samples, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true); // byte rate: 1 byte per sample
  view.setUint16(32, 1, true); // block align
  view.setUint16(34, 8, true); // bits per sample
  ascii(36, 'data');
  view.setUint32(40, samples, true);
  bytes.fill(128, 44); // 8-bit PCM silence is the midpoint
  return bytes;
}

/** `silentWav` as a data: URI for an <audio> element. */
export function silentWavDataUri(seconds: number): string {
  let bin = '';
  for (const b of silentWav(seconds)) bin += String.fromCharCode(b);
  return `data:audio/wav;base64,${btoa(bin)}`;
}
