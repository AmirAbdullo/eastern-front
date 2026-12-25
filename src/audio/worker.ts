import { work, type Job } from './jobs';

addEventListener('message', ({ data }: MessageEvent<Job>) => {
  const tone = work(data);
  postMessage(tone, { transfer: tone.channels.map(({ buffer }) => buffer) });
});
