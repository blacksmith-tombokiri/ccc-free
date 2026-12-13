import { calculate } from './public-equity.mjs';
self.onmessage = ({ data }) => {
  try {
    self.postMessage({ id: data.id, q: calculate(data.input) });
  } catch {
    self.postMessage({ id: data.id, q: null });
  }
};
