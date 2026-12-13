// URL resolution is relative to this module even under a GitHub Pages subdirectory.
export async function readAudio(path) {
  const response = await fetch(new URL(path, import.meta.url));
  if (!response.ok) throw Error('Audio ' + path + ' HTTP ' + response.status);
  return response.arrayBuffer();
}

export function createEquityWorker() {
  return new Worker(new URL('./equity-worker.mjs', import.meta.url), { type: 'module' });
}
