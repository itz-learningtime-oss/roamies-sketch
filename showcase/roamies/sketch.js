// A picture as pen strokes, for draw's sketch card. The overlay decodes the picture (sketch.mjs in the sidecar only
// hands it data URLs) and this finds its lines — Gaussian blur, Sobel gradients, non-maximum suppression, a double
// threshold, then chains of edge pixels walked into strokes, straightened and ordered top to bottom the way a person
// works down a page (the same pipeline as the whiteboard builder's contour_processor.py, in plain JavaScript).
// Nothing here touches the DOM: trace() takes ImageData and returns polylines, so Node can test it too.
(() => {
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  // Luminance over white, so a transparent PNG's holes read as paper rather than ink.
  function gray(img) {
    const { data, width, height } = img, out = new Float32Array(width * height);
    for (let i = 0, j = 0; j < out.length; i += 4, j++) {
      const a = (data[i + 3] ?? 255) / 255;
      out[j] = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) * a + 255 * (1 - a);
    }
    return out;
  }
  // 5 × 5 binomial, separable, edges held: OpenCV's GaussianBlur(5) at sigma ≈ 1.1, near enough to look the same.
  function blur(src, w, h) {
    const K = [1, 4, 6, 4, 1], tmp = new Float32Array(w * h), out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0;
      for (let d = -2; d <= 2; d++) s += src[y * w + clamp(x + d, 0, w - 1)] * K[d + 2];
      tmp[y * w + x] = s / 16;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0;
      for (let d = -2; d <= 2; d++) s += tmp[clamp(y + d, 0, h - 1) * w + x] * K[d + 2];
      out[y * w + x] = s / 16;
    }
    return out;
  }
  // Canny: Sobel (L2 gradient, as the reference uses), one thin pixel along each edge's peak, then weak edges kept
  // only where they meet a strong one.
  function canny(g, w, h, low, high) {
    const mag = new Float32Array(w * h), bin = new Uint8Array(w * h), thin = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const tl = g[i - w - 1], t = g[i - w], tr = g[i - w + 1], l = g[i - 1], r = g[i + 1], bl = g[i + w - 1], b = g[i + w], br = g[i + w + 1];
      const gx = tr + 2 * r + br - tl - 2 * l - bl, gy = bl + 2 * b + br - tl - 2 * t - tr;
      mag[i] = Math.sqrt(gx * gx + gy * gy);
      const ax = Math.abs(gx), ay = Math.abs(gy);
      bin[i] = ax > ay * 2.414 ? 0 : ay > ax * 2.414 ? 2 : gx * gy > 0 ? 1 : 3;
    }
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, m = mag[i];
      if (m <= low) continue;
      const d = bin[i];
      const a = d === 0 ? mag[i - 1] : d === 1 ? mag[i - w - 1] : d === 2 ? mag[i - w] : mag[i - w + 1];
      const b = d === 0 ? mag[i + 1] : d === 1 ? mag[i + w + 1] : d === 2 ? mag[i + w] : mag[i + w - 1];
      if (m >= a && m >= b) thin[i] = 1;
    }
    const edge = new Uint8Array(w * h), stack = [];
    for (let i = 0; i < thin.length; i++) if (thin[i] && mag[i] >= high) { edge[i] = 1; stack.push(i); }
    const N8 = [-1, -w - 1, -w, -w + 1, 1, w + 1, w, w - 1];
    while (stack.length) {
      const i = stack.pop();
      for (const d of N8) {
        const j = i + d;
        if (!thin[j] || edge[j] || mag[j] < low) continue;
        edge[j] = 1; stack.push(j);
      }
    }
    return { edge, count: edge.reduce((n, v) => n + v, 0) };
  }
  // Edge pixels into strokes: walk 8-connected neighbours, going as straight as the pixels allow, and start again at
  // every unvisited bit (endpoints and crossings first) so no line is lost. Every pixel lands in exactly one stroke.
  const N8 = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
  function walk(edge, w, h) {
    const deg = new Uint8Array(w * h), px = [];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!edge[i]) continue;
      px.push(i);
      let d = 0;
      for (const [dx, dy] of N8) if (edge[i + dy * w + dx]) d++;
      deg[i] = d;
    }
    const seen = new Uint8Array(w * h), out = [];
    const chain = (start) => {
      const pts = [];
      let i = start, prev = -1;
      for (;;) {
        seen[i] = 1;
        const y = (i / w) | 0, x = i - y * w;
        pts.push([x, y]);
        const hx = prev >= 0 ? x - (prev - ((prev / w) | 0) * w) : 0, hy = prev >= 0 ? y - ((prev / w) | 0) : 0;
        let best = -1, bestDot = -Infinity;
        for (const [dx, dy] of N8) {
          const nx = x + dx, ny = y + dy;
          if (nx < 1 || ny < 1 || nx >= w - 1 || ny >= h - 1) continue;
          const j = ny * w + nx;
          if (!edge[j] || seen[j]) continue;
          const dot = prev >= 0 ? dx * hx + dy * hy : 0;
          if (dot > bestDot) { bestDot = dot; best = j; }
        }
        if (best < 0) break;
        prev = i; i = best;
      }
      return pts;
    };
    for (const i of px) if (deg[i] !== 2 && !seen[i]) out.push(chain(i));
    for (const i of px) if (!seen[i]) out.push(chain(i));
    return out;
  }
  // Douglas–Peucker: the same line with the pixel staircase taken out (approxPolyDP's job in the reference).
  function rdp(pts, eps) {
    const n = pts.length;
    if (n < 3) return pts.slice();
    const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
    const stack = [[0, n - 1]];
    while (stack.length) {
      const [a, b] = stack.pop();
      const [ax, ay] = pts[a], [bx, by] = pts[b], dx = bx - ax, dy = by - ay, ll = dx * dx + dy * dy;
      let far = -1, dist = eps;
      for (let i = a + 1; i < b; i++) {
        const [px, py] = pts[i];
        let d;
        if (ll === 0) d = Math.sqrt((px - ax) ** 2 + (py - ay) ** 2);
        else { const t = clamp(((px - ax) * dx + (py - ay) * dy) / ll, 0, 1); d = Math.sqrt((px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2); }
        if (d > dist) { dist = d; far = i; }
      }
      if (far > 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
    }
    const out = [];
    for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i]);
    return out;
  }
  const pathLen = (pts) => { let s = 0; for (let i = 1; i < pts.length; i++) s += Math.sqrt((pts[i][0] - pts[i - 1][0]) ** 2 + (pts[i][1] - pts[i - 1][1]) ** 2); return s; };
  // Down the page: bands of 1/20 of the height, then left to right, as the reference orders its contours. A pen works
  // a picture roughly that way, so the sketch reads as it is drawn.
  function order(items, h) {
    const band = Math.max(8, h / 20);
    return items.map((it) => {
      let x0 = Infinity, y0 = Infinity;
      for (const [x, y] of it.pts) { if (y < y0) { y0 = y; x0 = x; } else if (y === y0 && x < x0) x0 = x; }
      return { it, key: [Math.floor(y0 / band), x0, y0, -pathLen(it.pts)] };
    }).sort((a, b) => a.key[0] - b.key[0] || a.key[1] - b.key[1] || a.key[2] - b.key[2] || a.key[3] - b.key[3]).map((p) => p.it);
  }
  // Shading: the dark parts of the picture hatched at −35°, the way the whiteboard pack fills shade. Runs of dark
  // pixels along each line become short strokes (the mask is eroded first, so the hatch sits inside the outline).
  function shadePaths(g, w, h, { level = 120, spacing = 9, angle = -35, minRun = 4 } = {}) {
    const dark = new Uint8Array(w * h);
    for (let i = 0; i < dark.length; i++) dark[i] = g[i] < level ? 1 : 0;
    const inner = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (dark[i] && dark[i - 1] && dark[i + 1] && dark[i - w] && dark[i + w]) inner[i] = 1;
    }
    const a = (angle * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
    const cx = w / 2, cy = h / 2, span = Math.sqrt(w * w + h * h), step = 1.5, out = [];
    for (let off = -span / 2; off <= span / 2; off += spacing) {
      let run = null;
      for (let t = -span / 2; t <= span / 2; t += step) {
        const x = cx - off * sin + t * cos, y = cy + off * cos + t * sin, xi = Math.round(x), yi = Math.round(y);
        const on = xi >= 0 && yi >= 0 && xi < w && yi < h && inner[yi * w + xi];
        if (on) { if (run) run.push([x, y]); else run = [[x, y]]; }
        else if (run) { if (pathLen(run) >= minRun) out.push(run); run = null; }
      }
      if (run && pathLen(run) >= minRun) out.push(run);
    }
    return out;
  }
  // The style presets, as the reference's tuning knobs are named there.
  const STYLES = {
    outline: { low: 50, high: 140, tolerance: 0.9, minLen: 7, maxPaths: 300 },
    fine: { low: 32, high: 100, tolerance: 0.55, minLen: 4, maxPaths: 600 },
    colour: { low: 50, high: 140, tolerance: 0.9, minLen: 7, maxPaths: 300, color: true },
    hatch: { low: 50, high: 140, tolerance: 0.9, minLen: 7, maxPaths: 300, shade: true },
  };
  // Ink from a picture's own colours, kept dark enough to read on paper: a light sky or skin would otherwise vanish
  // (the reference samples the mean colour as it is, which is why its colourful mode looks faint on light pictures).
  function meanColor(data, w, h, pts) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < pts.length; i += Math.max(1, Math.round(pts.length / 24))) {
      const x = clamp(Math.round(pts[i][0]), 0, w - 1), y = clamp(Math.round(pts[i][1]), 0, h - 1), k = (y * w + x) * 4;
      r += data[k]; g += data[k + 1]; b += data[k + 2]; n++;
    }
    if (!n) return null;
    r = Math.round(r / n); g = Math.round(g / n); b = Math.round(b / n);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b, k = lum > 90 ? 90 / lum : 1;
    return [Math.round(r * k), Math.round(g * k), Math.round(b * k)];
  }
  /**
   * A picture's lines as strokes.
   * img: { data, width, height } (ImageData). o: a style name, or the tuning fields themselves.
   * Returns { width, height, bbox: [x, y, w, h], paths: [{ pts: [[x, y]…], color: [r, g, b]|null }], shade: [pts…],
   * stats: { edges, paths, points, ms } }. Points are in the image's own pixels; the caller scales them to the card.
   */
  function trace(img, o = {}) {
    const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const w = img.width, h = img.height;
    if (!w || !h) throw new Error('There is no picture to sketch.');
    const opt = { ...(STYLES[o.style] ?? STYLES.outline), ...o };
    const g = blur(gray(img), w, h);
    const { edge, count } = canny(g, w, h, opt.low, opt.high);
    const raw = walk(edge, w, h);
    let paths = [];
    for (const pts of raw) {
      if (pts.length < 3) continue;
      const simple = rdp(pts, opt.tolerance);
      if (simple.length < 2 || pathLen(simple) < opt.minLen) continue;
      paths.push({ pts: simple, len: pathLen(simple), color: opt.color ? meanColor(img.data, w, h, simple) : null });
    }
    paths.sort((a, b) => b.len - a.len);
    paths = paths.slice(0, opt.maxPaths);
    paths = order(paths, h);
    let shade = [];
    if (opt.shade) shade = order(shadePaths(g, w, h, { level: opt.level ?? 120, spacing: opt.hatch ?? 9 }).map((pts) => ({ pts })), h).map((p) => p.pts);
    // The box the strokes fill, so the caller can fit them to the card without leaving a margin of empty pixels.
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of paths) for (const [x, y] of p.pts) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
    if (!paths.length) { x0 = y0 = 0; x1 = y1 = 1; }
    let points = 0;
    for (const p of paths) points += p.pts.length;
    for (const p of shade) points += p.length;
    return {
      width: w, height: h, bbox: [x0, y0, x1 - x0 || 1, y1 - y0 || 1], paths, shade,
      stats: { edges: count, paths: paths.length, shade: shade.length, points, ms: Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) },
    };
  }
  const api = { trace, gray, blur, canny, walk, rdp, order, shadePaths, STYLES };
  if (typeof module === 'object' && module.exports) module.exports = api;
  globalThis.RoamieSketch = api;
})();
