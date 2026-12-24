import { bakeJob, type Job } from './job';

/** Bakes pictures away from the page, so that the map never waits for one. */
addEventListener('message', ({ data }: MessageEvent<{ key: string; job: Job }>) => {
  const picture = bakeJob(data.job);
  postMessage({ key: data.key, picture }, { transfer: [picture.data.buffer] });
});
