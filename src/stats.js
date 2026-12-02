// Small, dependency-free statistics helpers.

/** @param {number[]} xs */
export function median(xs) {
  const a = xs.filter(Number.isFinite).sort((x, y) => x - y);
  if (!a.length) return NaN;
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

/** Linear-interpolated quantile, q in [0,1]. @param {number[]} xs @param {number} q */
export function quantile(xs, q) {
  const a = xs.filter(Number.isFinite).sort((x, y) => x - y);
  if (!a.length) return NaN;
  const pos = (a.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return a[lo] + (a[hi] - a[lo]) * (pos - lo);
}

/** Round to cents-and-a-bit, keeps JSON tidy. @param {number} x */
export const round4 = (x) => (Number.isFinite(x) ? Math.round(x * 1e4) / 1e4 : null);
