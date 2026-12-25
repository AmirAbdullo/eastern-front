// Measures every sound and every tone of the orchestra, in decibels, and writes them as WAV files:
//   node scripts/run-sounds.mjs              all of them, to docs/untracked/sounds
//   node scripts/run-sounds.mjs explosion    those whose name begins like this
import { mkdirSync, writeFileSync } from 'node:fs';
import { runnerImport } from 'vite';

const FOLDER = 'docs/untracked/sounds';
const [start = ''] = process.argv.slice(2);
const { module } = await runnerImport('./scripts/sounds.ts');
mkdirSync(FOLDER, { recursive: true });
for (const { name, channels, rate, report } of module.takes()) {
  if (!name.startsWith(start)) continue;
  writeFileSync(`${FOLDER}/${name}.wav`, wav(channels, rate));
  console.log(name.padEnd(28), report);
}
console.log(`Written to ${FOLDER}`);

function wav(channels, rate) {
  const size = channels[0].length * channels.length * 2;
  const file = Buffer.alloc(44 + size);
  file.write('RIFF', 0);
  file.writeUInt32LE(36 + size, 4);
  file.write('WAVEfmt ', 8);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20);
  file.writeUInt16LE(channels.length, 22);
  file.writeUInt32LE(rate, 24);
  file.writeUInt32LE(rate * channels.length * 2, 28);
  file.writeUInt16LE(channels.length * 2, 32);
  file.writeUInt16LE(16, 34);
  file.write('data', 36);
  file.writeUInt32LE(size, 40);
  for (let i = 0; i < channels[0].length; i++) {
    channels.forEach((samples, k) => file.writeInt16LE(Math.round(samples[i] * 32767), 44 + (i * channels.length + k) * 2));
  }
  return file;
}
