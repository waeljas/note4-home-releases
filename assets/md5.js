// MD5 of a Uint8Array, as lowercase hex. The ESP32 flasher reports MD5 for
// flash regions, so we use it to prove a backup or a write matches the panel.
// Incremental, so a 16 MB backup can be hashed while it is being read.

const K = new Int32Array(64);
for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0;
const R = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];

export class MD5 {
  constructor() {
    this.h = new Int32Array([0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476]);
    this.buf = new Uint8Array(64);
    this.bufLen = 0;
    this.total = 0;
    this.w = new Int32Array(16);
  }

  _block(b, o) {
    const w = this.w;
    for (let i = 0; i < 16; i++) {
      const j = o + i * 4;
      w[i] = b[j] | (b[j + 1] << 8) | (b[j + 2] << 16) | (b[j + 3] << 24);
    }
    let [a, bb, c, d] = this.h;
    for (let i = 0; i < 64; i++) {
      let f, g;
      if (i < 16) { f = (bb & c) | (~bb & d); g = i; }
      else if (i < 32) { f = (d & bb) | (~d & c); g = (5 * i + 1) & 15; }
      else if (i < 48) { f = bb ^ c ^ d; g = (3 * i + 5) & 15; }
      else { f = c ^ (bb | ~d); g = (7 * i) & 15; }
      const s = R[(i >> 4) * 4 + (i & 3)];
      const x = (a + f + K[i] + w[g]) | 0;
      a = d; d = c; c = bb;
      bb = (bb + ((x << s) | (x >>> (32 - s)))) | 0;
    }
    this.h[0] = (this.h[0] + a) | 0;
    this.h[1] = (this.h[1] + bb) | 0;
    this.h[2] = (this.h[2] + c) | 0;
    this.h[3] = (this.h[3] + d) | 0;
  }

  update(data) {
    let i = 0;
    this.total += data.length;
    if (this.bufLen) {
      while (i < data.length && this.bufLen < 64) this.buf[this.bufLen++] = data[i++];
      if (this.bufLen < 64) return this;
      this._block(this.buf, 0);
      this.bufLen = 0;
    }
    for (; i + 64 <= data.length; i += 64) this._block(data, i);
    while (i < data.length) this.buf[this.bufLen++] = data[i++];
    return this;
  }

  hex() {
    const bits = this.total * 8;
    const pad = new Uint8Array(((this.bufLen < 56 ? 56 : 120) - this.bufLen) + 8);
    pad[0] = 0x80;
    const n = pad.length - 8;
    const lo = bits >>> 0, hi = Math.floor(bits / 2 ** 32) >>> 0;
    for (let i = 0; i < 4; i++) { pad[n + i] = (lo >>> (8 * i)) & 255; pad[n + 4 + i] = (hi >>> (8 * i)) & 255; }
    this.total -= pad.length; // padding is not counted
    this.update(pad);
    let out = '';
    for (const v of this.h) for (let i = 0; i < 4; i++) out += ((v >>> (8 * i)) & 255).toString(16).padStart(2, '0');
    return out;
  }
}

export const md5hex = (data) => new MD5().update(data).hex();
