// A pretend NOTE4 for Practice mode: the page runs the very same steps
// (backup, check, install, restore) against 16 MB kept in memory.
// Nothing here touches USB or any real device.

import { md5hex } from './md5.js';

const MB = 1024 * 1024;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// The pretend panel keeps its memory while the page is open, like a real one.
let flash = null;

export function connectPractice(log, { speed = 1, stuck = false } = {}) {
  if (!flash) {
    flash = new Uint8Array(16 * MB).fill(0xff);
    // Some recognisable "factory" content: a boot header and patterned data.
    flash[0] = 0xe9;
    let x = 12345;
    for (let i = 16; i < 3 * MB; i++) { x = (x * 1103515245 + 12345) >>> 0; flash[i] = x >>> 24; }
  }
  const dev = new PracticeDevice(flash, log, speed, stuck);
  dev.info = { chip: 'ESP32-S3 (QFN56) (revision v0.2)', name: 'ESP32-S3', features: 'Wi-Fi, BLE, Embedded PSRAM 8MB (practice)', mac: 'PRACTICE', flashMB: 16 };
  log('Practice mode: a pretend panel. Nothing is sent to a real device.');
  log(`Connected: ${dev.info.chip}, flash 16MB`);
  return dev;
}

class PracticeDevice {
  constructor(flash, log, speed, stuck) {
    this.stuck = stuck; // for tests: the panel doesn't restart until "the reset hole is pressed"
    this.flash = flash;
    this.log = log;
    this.practice = true;
    // Bytes per 50 ms tick: about 15 s for a 16 MB read at speed 1.
    this.rate = Math.round((16 * MB) / 300 * speed);
  }

  async readFlash(addr, len, onBytes) {
    for (let off = 0; off < len; off += this.rate) {
      await wait(50);
      if (onBytes) onBytes(Math.min(len, off + this.rate));
    }
    return this.flash.slice(addr, addr + len);
  }

  async flashMd5(addr, len) {
    await wait(300);
    return md5hex(this.flash.subarray(addr, addr + len));
  }

  async write(files, { eraseAll }, onProgress) {
    if (eraseAll) {
      onProgress('erase', 0);
      for (let i = 1; i <= 20; i++) { await wait(60); onProgress('erase', i / 20); }
      this.flash.fill(0xff);
      this.log('Practice: erased all 16 MB');
    }
    const total = files.reduce((s, f) => s + f.data.length, 0);
    let done = 0;
    for (const f of files) {
      const step = Math.max(4096, Math.round(total / 60));
      for (let o = 0; o < f.data.length; o += step) {
        await wait(50);
        const n = Math.min(step, f.data.length - o);
        this.flash.set(f.data.subarray(o, o + n), f.address + o);
        done += n;
        onProgress('write', done / total);
      }
      this.log(`Practice: wrote ${f.data.length} bytes at 0x${f.address.toString(16)}`);
    }
    onProgress('check', 0);
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (md5hex(f.data) !== (await this.flashMd5(f.address, f.data.length))) throw Object.assign(new Error('Check failed'), { code: 'verify' });
      onProgress('check', (i + 1) / files.length);
    }
  }

  async restart({ onSeen }) {
    await wait(400);
    if (!this.stuck) { this.log('Practice: panel restarted'); return { ok: true, stop() {} }; }
    window.practiceReset = onSeen;
    return { ok: false, stop() { window.practiceReset = null; } };
  }
  async close() {}
}
