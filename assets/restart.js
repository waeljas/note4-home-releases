// Restarting a NOTE4 over USB, and listening until its software really runs.
//
// Why this isn't left to esptool-js (0.7.1): its "hard reset" only releases the
// reset line and never pulls it, so nothing restarts (fixed in its 0.8.0). And
// even a real reset over the ESP32-S3's own USB doesn't read the front button's
// pin (GPIO0) again, so a panel started in download mode by holding that button
// stays there. Only the chip's watchdog, the reset hole or the power gets it out.
// https://docs.espressif.com/projects/esptool/en/latest/esp32s3/troubleshooting.html

export const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export const OURS = /NOTE4 Home (starting|running)/;
// Any software starting: the chip's own first line, or ESP-IDF's.
export const ANY_SOFTWARE = /SPI_FAST_FLASH_BOOT|cpu_start:|NOTE4 Home (starting|running)/;
export const DOWNLOAD_MODE = /waiting for download/;

// ESP32-S3 registers, as in Espressif's esptool (targets/esp32s3.py).
const GPIO_STRAP = 0x60004038, STRAP_GPIO0 = 1 << 3;       // GPIO0 as it was at the last full reset
const OPTION1 = 0x6000812c, FORCE_DOWNLOAD = 1;            // "stay in download mode", set over USB
const WDT_CONFIG0 = 0x60008098, WDT_CONFIG1 = 0x6000809c, WDT_PROTECT = 0x600080b0, WDT_KEY = 0x50d83aa1;
const WDT_TICKS = 20000; // a fraction of a second: time to close the port first (esptool uses 2000)

// One reset line at a time, RTS first: some Windows drivers only send RTS along
// with the next DTR change (esptool does the same).
async function lines(port, reset) {
  await port.setSignals({ requestToSend: reset });
  await port.setSignals({ dataTerminalReady: false });
}

// Reads what the panel prints, and finds its USB port again whenever it goes
// away and comes back (it does on every full restart).
export class Listener {
  constructor(port, onLine, serial = navigator.serial, quietMs = 6000) {
    this.quietMs = this.patience = quietMs;
    this.port = port;
    this.onLine = onLine;
    this.serial = serial;
    this.info = port.getInfo();
    this.stopped = false;
    this.isOpen = false;
    this.waiting = new Set();
    this.running = this.run();
  }

  async candidates() {
    const all = await this.serial.getPorts();
    const same = all.filter((p) => {
      const i = p.getInfo();
      return p !== this.port && i.usbVendorId === this.info.usbVendorId && i.usbProductId === this.info.usbProductId;
    });
    return [this.port, ...same].filter((p) => p.connected !== false);
  }

  async open() {
    for (const p of await this.candidates()) {
      try {
        await p.open({ baudRate: 115200, bufferSize: 65536 });  // the start prints faster than the default 255 bytes can take
      } catch (_) { continue; } // not back yet
      this.port = p;
      // Opening may raise the lines; settle them so that closing can't restart
      // the panel into download mode.
      try { await lines(p, false); } catch (_) { /* no such lines */ }
      return true;
    }
    return false;
  }

  async run() {
    while (!this.stopped) {
      let ok = false;
      try { ok = await this.open(); } catch (_) { /* tried again below */ }
      if (!ok) { await pause(200); continue; }
      this.isOpen = true;
      const dec = new TextDecoder();
      let rest = '', quiet = false;
      while (!this.stopped && !quiet && this.port.readable) {
        const reader = this.reader = this.port.readable.getReader();
        // On some computers the port goes silent when the panel's Wi-Fi starts,
        // though the panel goes on. Opening it again brings the messages back,
        // and doesn't restart the panel.
        let timer = 0;
        const wait = () => { clearTimeout(timer); timer = setTimeout(() => { quiet = true; reader.cancel().catch(() => {}); }, this.patience); };
        try {
          wait();
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            this.patience = this.quietMs;
            wait();
            const parts = (rest + dec.decode(value, { stream: true })).split(/\r?\n/);
            rest = parts.pop();
            for (const s of parts) this.line(s.replace(/\x1b\[[0-9;]*m/g, ''));
          }
        } catch (_) { /* unplugged or restarted */ } finally { clearTimeout(timer); reader.releaseLock(); }
        await pause(50);
      }
      this.isOpen = false;
      if (quiet) this.patience = Math.min(this.patience * 2, 60000);  // nothing to say, perhaps: ask less often
      // Closing a port that broke can wait for ever.
      await Promise.race([this.port.close().catch(() => {}), pause(2000)]);
    }
  }

  line(s) {
    if (this.stopped) return;
    this.onLine(s);
    for (const w of [...this.waiting]) if (w.re.test(s)) w.done(s);
  }

  // Resolves to the first line that matches, or to null after ms (0: no limit).
  waitFor(re, ms) {
    return new Promise((resolve) => {
      const w = { re, done: (s) => { clearTimeout(timer); this.waiting.delete(w); resolve(s); } };
      const timer = ms ? setTimeout(() => w.done(null), ms) : 0;
      this.waiting.add(w);
    });
  }

  // Pulls the reset line for a moment. True if the panel's USB took it.
  async pulse(ms = 3000) {
    for (const end = Date.now() + ms; !this.isOpen; await pause(50)) if (this.stopped || Date.now() > end) return false;
    try {
      await lines(this.port, true);
      await pause(100);
      await lines(this.port, false);
      return true;
    } catch (_) { return false; }
  }

  async stop() {
    this.stopped = true;
    for (const w of [...this.waiting]) w.done(null);
    try { await this.reader.cancel(); } catch (_) { /* gone */ }
    await this.running;
  }
}

// Sets the chip's watchdog to restart everything shortly. The answer to the last
// writes may never come, which is fine.
async function armWatchdog(loader) {
  await loader.writeReg(WDT_PROTECT, WDT_KEY);
  await loader.writeReg(WDT_CONFIG1, WDT_TICKS);
  try {
    await loader.writeReg(WDT_CONFIG0, ((1 << 31) | (5 << 28) | (1 << 8) | 2) >>> 0);
    await loader.writeReg(WDT_PROTECT, 0);
  } catch (_) { /* already restarting */ }
}

// Restarts a panel that is connected to the flasher, then keeps listening.
// disconnect: closes the flasher's port.
export async function restartFromFlasher({ loader, port, disconnect, log, onLine, serial }) {
  let watchdog = false;
  try {
    await loader.writeReg(OPTION1, 0, FORCE_DOWNLOAD);
    watchdog = ((await loader.readReg(GPIO_STRAP)) & STRAP_GPIO0) === 0;
    log(watchdog ? 'Restart: the front button was held at power-on (download mode), so restarting with the watchdog'
      : 'Restart: with the reset line');
    if (watchdog) await armWatchdog(loader);
  } catch (e) { watchdog = false; log(`Restart: ${e && e.message}; using the reset line`); }
  await disconnect();
  if (watchdog) await pause(700);
  const l = new Listener(port, onLine, serial);
  if (!watchdog) await l.pulse();
  l.watchdog = watchdog;
  return l;
}

// Waits until the software is seen running. After a full restart the first lines
// may be gone before the port is open again, so if nothing is heard, one more
// restart by the reset line (which keeps the USB port) shows them.
export async function seenRunning(l, expect, { first = 5000, second = 10000 } = {}) {
  if (await l.waitFor(expect, first)) return true;
  const again = l.waitFor(expect, second);
  await l.pulse();
  return !!(await again);
}
