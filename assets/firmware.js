// Finds the firmware to install: a published build on this site
// (firmware/stable or firmware/test, each with a manifest.json), or a file the
// user picks (the note4-firmware.zip from GitHub Actions, or a single .bin).

import { md5hex } from './md5.js';
import { unzip } from './unzip.js';

const MAX = 16 * 1024 * 1024;
const isImage = (b) => b && b.length > 0 && b[0] === 0xe9; // ESP32 image header

export class BadFirmware extends Error {}

function check(fw) {
  if (!fw.parts.length) throw new BadFirmware('no files');
  for (const p of fw.parts) {
    if (p.address + p.data.length > MAX) throw new BadFirmware(`${p.name} does not fit in 16 MB`);
  }
  const boot = fw.parts.find((p) => p.address === 0);
  if (!boot || !isImage(boot.data)) throw new BadFirmware('no bootloader at address 0');
  return fw;
}

export async function loadPublished(channel, base = 'firmware/') {
  let m;
  try {
    const r = await fetch(`${base}${channel}/manifest.json`, { cache: 'no-store' });
    if (!r.ok) return null;
    m = await r.json();
  } catch (_) {
    return null;
  }
  const parts = [];
  for (const p of m.parts) {
    const r = await fetch(`${base}${channel}/${p.file}`, { cache: 'no-store' });
    if (!r.ok) throw new BadFirmware(`could not download ${p.file}`);
    const data = new Uint8Array(await r.arrayBuffer());
    if (p.md5 && md5hex(data) !== p.md5) throw new BadFirmware(`${p.file} was damaged while downloading`);
    parts.push({ data, address: Number(p.offset), name: p.file });
  }
  const pt = parts.find((p) => p.name === 'partition-table.bin');
  return check({ channel, version: m.version, built: m.built, commit: m.commit, parts, ptable: pt ? pt.data : null });
}

export async function fromFile(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const files = await unzip(bytes).catch(() => { throw new BadFirmware('not a readable zip'); });
    const args = files['flasher_args.json'];
    if (!args) throw new BadFirmware('flasher_args.json missing');
    const j = JSON.parse(new TextDecoder().decode(args));
    const parts = Object.entries(j.flash_files || {}).map(([off, path]) => {
      const name = path.split('/').pop();
      if (!files[name]) throw new BadFirmware(`${name} missing from the zip`);
      return { data: files[name], address: parseInt(off, 16), name };
    }).sort((a, b) => a.address - b.address);
    const info = files['BUILD-INFO.txt'] ? new TextDecoder().decode(files['BUILD-INFO.txt']) : '';
    const version = (info.match(/Version:\s*(\S+)/) || [])[1] || '?';
    const commit = ((info.match(/Commit:\s*(\S+)/) || [])[1] || '').slice(0, 7);
    return check({ channel: 'file', name: file.name, version, commit, parts, ptable: files['partition-table.bin'] || null });
  }
  if (!isImage(bytes)) throw new BadFirmware('not an ESP32 image');
  // A single image is written from address 0; the memory is erased first.
  return check({ channel: 'file', name: file.name, version: file.name, parts: [{ data: bytes, address: 0, name: file.name }], ptable: null });
}

// Small fake build so Practice mode works even where no build is published.
export function practiceFirmware() {
  const mk = (n, head) => { const b = new Uint8Array(n); crypto.getRandomValues(b.subarray(0, Math.min(n, 65536))); if (head) b[0] = 0xe9; return b; };
  const ptable = mk(0xc00);
  return {
    channel: 'practice', version: '0.1.0 (practice)',
    parts: [
      { data: mk(20 * 1024, true), address: 0x0, name: 'bootloader.bin' },
      { data: ptable, address: 0x8000, name: 'partition-table.bin' },
      { data: mk(0x2000), address: 0x19000, name: 'ota_data_initial.bin' },
      { data: mk(600 * 1024, true), address: 0x20000, name: 'note4_home.bin' },
    ],
    ptable,
  };
}
