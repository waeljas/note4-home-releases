// Talks to a real NOTE4 over USB with esptool-js (Espressif's flasher for Chrome).
// Every function here is also provided by device-practice.js, so the page runs
// the same steps with or without a panel.

import { ESPLoader, Transport } from '../vendor/esptool-js/esptool.js';
import { md5hex } from './md5.js';

const MB = 1024 * 1024;
const CHUNK = 256 * 1024; // esptool-js copies its buffer on every packet, so read in pieces

// USB chips a NOTE4 may show up as: Espressif's own USB (ESP32-S3), and the
// common USB-serial bridges, in case a board uses one.
const FILTERS = [0x303a, 0x1a86, 0x10c4, 0x0403].map((usbVendorId) => ({ usbVendorId }));

export const webSerialAvailable = () => 'serial' in navigator;

export async function connectReal(log) {
  const port = await navigator.serial.requestPort({ filters: FILTERS });
  const transport = new Transport(port, false);
  const terminal = {
    clean() {},
    writeLine: (s) => log(String(s)),
    write: (s) => log(String(s), true),
  };
  const loader = new ESPLoader({ transport, baudrate: 921600, romBaudrate: 115200, terminal });
  let chip;
  try {
    chip = await loader.main('default_reset');
  } catch (e) {
    try { await transport.disconnect(); } catch (_) { /* already closed */ }
    throw Object.assign(new Error(String(e && e.message || e)), { code: 'no-sync' });
  }
  const name = loader.chip.CHIP_NAME;
  const features = await loader.chip.getChipFeatures(loader);
  const mac = await loader.chip.readMac(loader);
  const size = await loader.detectFlashSize();
  const flashMB = size ? parseInt(size, 10) : 0;
  const dev = new RealDevice(loader, transport);
  dev.info = { chip, name, features: Array.isArray(features) ? features.join(', ') : String(features), mac, flashMB };
  log(`Connected: ${chip}, ${dev.info.features}, flash ${size}, MAC ${mac}`);
  if (name !== 'ESP32-S3') throw Object.assign(new Error(`This is a ${name}, not a NOTE4 (ESP32-S3).`), { code: 'wrong-chip', dev });
  if (flashMB !== 16) throw Object.assign(new Error(`Flash is ${size}, a NOTE4 has 16 MB.`), { code: 'wrong-flash', dev });
  return dev;
}

class RealDevice {
  constructor(loader, transport) {
    this.loader = loader;
    this.transport = transport;
    this.practice = false;
  }

  // Reads len bytes from addr, in pieces, retrying each piece up to 3 times.
  async readFlash(addr, len, onBytes) {
    const out = new Uint8Array(len);
    for (let off = 0; off < len; off += CHUNK) {
      const n = Math.min(CHUNK, len - off);
      for (let attempt = 1; ; attempt++) {
        try {
          const part = await this.loader.readFlash(addr + off, n, (_p, got) => onBytes && onBytes(off + got));
          out.set(part.subarray(0, n), off);
          break;
        } catch (e) {
          if (attempt >= 3) throw e;
          this.loader.info(`Read at 0x${(addr + off).toString(16)} failed (${e.message}), trying again`);
        }
      }
      if (onBytes) onBytes(off + n);
    }
    return out;
  }

  // The panel works out the MD5 of a flash region itself.
  async flashMd5(addr, len) {
    return (await this.loader.flashMd5sum(addr, len)).toLowerCase();
  }

  // files: [{data: Uint8Array, address}]. Checks every file afterwards.
  async write(files, { eraseAll }, onProgress) {
    const total = files.reduce((s, f) => s + f.data.length, 0);
    const before = files.map((_, i) => files.slice(0, i).reduce((s, f) => s + f.data.length, 0));
    if (eraseAll) {
      onProgress('erase', 0);
      await this.loader.eraseFlash();
    }
    onProgress('write', 0);
    await this.loader.writeFlash({
      fileArray: files.map((f) => ({ data: f.data, address: f.address })),
      flashMode: 'keep', flashFreq: 'keep', flashSize: 'keep',
      eraseAll: false, compress: true,
      reportProgress: (i, written, size) => onProgress('write', (before[i] + (written / size) * files[i].data.length) / total),
    });
    onProgress('check', 0);
    for (let i = 0; i < files.length; i++) {
      const want = md5hex(files[i].data);
      const got = await this.flashMd5(files[i].address, files[i].data.length);
      if (want !== got) throw Object.assign(new Error(`Check failed at 0x${files[i].address.toString(16)}`), { code: 'verify' });
      onProgress('check', (i + 1) / files.length);
    }
  }

  async restart() {
    try { await this.loader.after('hard_reset'); } catch (e) { this.loader.info('Restart: ' + e.message); }
    await this.close();
  }

  async close() {
    try { await this.transport.disconnect(); } catch (_) { /* already closed */ }
  }
}

// The panel's own messages (its log over USB), for the first-day test and for
// pasting into a bug report. Restarts the panel first (as esptool does for the
// ESP32-S3's own USB), so the log starts at the beginning. Writes nothing to
// the panel. Returns a function that stops reading.
export async function readMessages(onLine) {
  const port = await navigator.serial.requestPort({ filters: FILTERS });
  await port.open({ baudRate: 115200 });
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    await port.setSignals({ dataTerminalReady: false, requestToSend: true });
    await pause(100);
    await port.setSignals({ dataTerminalReady: false, requestToSend: false });
  } catch (_) { /* some bridges have no reset lines */ }
  let stopped = false, reader = null, line = '';
  const dec = new TextDecoder();
  (async () => {
    while (!stopped) {
      try {
        reader = port.readable.getReader();
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          line += dec.decode(value, { stream: true });
          const parts = line.split(/\r?\n/);
          line = parts.pop();
          for (const p of parts) onLine(p.replace(/\x1b\[[0-9;]*m/g, ''));
        }
      } catch (_) {
        await pause(300);  // the panel restarted: its USB comes back by itself
      } finally {
        try { reader && reader.releaseLock(); } catch (_) { /* gone */ }
      }
      if (!port.readable) break;
    }
  })();
  return async () => {
    stopped = true;
    try { await reader.cancel(); } catch (_) { /* gone */ }
    try { await port.close(); } catch (_) { /* gone */ }
  };
}

export const SIZE_16MB = 16 * MB;
