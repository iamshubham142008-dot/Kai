// Pure-JS 96x54 luma + Sobel-edge 48-tile (8x6) visual delta watcher & ViewBaseline deduplicator.
// Detects meaningful UI changes, computes dirty-region crop boxes, and skips redundant screenshots.

const CV_W = 96;
const CV_H = 54;
const TILE_COLS = 8;
const TILE_ROWS = 6;
const TILE_W = CV_W / TILE_COLS; // 12
const TILE_H = CV_H / TILE_ROWS; // 9
const TOTAL_TILES = TILE_COLS * TILE_ROWS; // 48

function computeSobelEdges(luma, w = CV_W, h = CV_H) {
  const edges = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const gx =
        -luma[idx - w - 1] + luma[idx - w + 1] +
        -2 * luma[idx - 1] + 2 * luma[idx + 1] +
        -luma[idx + w - 1] + luma[idx + w + 1];
      const gy =
        -luma[idx - w - 1] - 2 * luma[idx - w] - luma[idx - w + 1] +
        luma[idx + w - 1] + 2 * luma[idx + w] + luma[idx + w + 1];
      edges[idx] = Math.min(255, (Math.abs(gx) + Math.abs(gy)) >> 2);
    }
  }
  return edges;
}

/**
 * Builds a LumaFrame from a raw BGRA/RGBA bitmap of size CV_W * CV_H * 4.
 */
function buildFrameFromBitmap(bitmap, { hwnd = "", bounds = null, order = "bgra" } = {}) {
  const expected = CV_W * CV_H * 4;
  if (!bitmap || bitmap.length < expected) return null;
  const luma = new Uint8Array(CV_W * CV_H);
  const rOff = order === "rgba" ? 0 : 2;
  const gOff = 1;
  const bOff = order === "rgba" ? 2 : 0;
  for (let i = 0, p = 0; i < luma.length; i++, p += 4) {
    luma[i] = Math.round(0.299 * bitmap[p + rOff] + 0.587 * bitmap[p + gOff] + 0.114 * bitmap[p + bOff]);
  }
  return {
    hwnd: String(hwnd || ""),
    bounds: bounds ? { ...bounds } : null,
    luma,
    edges: computeSobelEdges(luma, CV_W, CV_H),
  };
}

/**
 * Builds a LumaFrame from Electron nativeImage (optional helper).
 */
function buildFrameFromNativeImage(nativeImage, base64OrBuffer, meta = {}) {
  if (!nativeImage || !base64OrBuffer) return null;
  try {
    const buf = Buffer.isBuffer(base64OrBuffer) ? base64OrBuffer : Buffer.from(base64OrBuffer, "base64");
    const img = nativeImage.createFromBuffer(buf);
    if (!img || img.isEmpty()) return null;
    const resized = img.resize({ width: CV_W, height: CV_H, quality: "good" });
    return buildFrameFromBitmap(resized.toBitmap(), { ...meta, order: "bgra" });
  } catch {
    return null;
  }
}

function compareFrames(prev, next) {
  if (!prev || !next) {
    return {
      globalMad: 255,
      edgeMad: 255,
      changedTiles: TOTAL_TILES,
      dirtyMask: (1n << BigInt(TOTAL_TILES)) - 1n,
      dirtyMaskHex: "ffffffffffff",
      maxTileMad: 255,
      windowSwitched: true,
      isVisualChange: true,
      isWidespread: true,
    };
  }
  const windowSwitched =
    (prev.hwnd && next.hwnd && prev.hwnd !== next.hwnd) ||
    (prev.bounds && next.bounds && (prev.bounds.width !== next.bounds.width || prev.bounds.height !== next.bounds.height));
  if (windowSwitched) {
    return {
      globalMad: 255,
      edgeMad: 255,
      changedTiles: TOTAL_TILES,
      dirtyMask: (1n << BigInt(TOTAL_TILES)) - 1n,
      dirtyMaskHex: "ffffffffffff",
      maxTileMad: 255,
      windowSwitched: true,
      isVisualChange: true,
      isWidespread: true,
    };
  }

  let lumaSum = 0;
  let edgeSum = 0;
  const tileSums = new Float64Array(TOTAL_TILES);
  for (let y = 0; y < CV_H; y++) {
    const tr = Math.floor(y / TILE_H);
    const rowOff = y * CV_W;
    for (let x = 0; x < CV_W; x++) {
      const tc = Math.floor(x / TILE_W);
      const i = rowOff + x;
      const dl = Math.abs(next.luma[i] - prev.luma[i]);
      const de = Math.abs(next.edges[i] - prev.edges[i]);
      lumaSum += dl;
      edgeSum += de;
      tileSums[tr * TILE_COLS + tc] += dl;
    }
  }
  const pxCount = CV_W * CV_H;
  const tilePx = TILE_W * TILE_H;
  const globalMad = lumaSum / pxCount;
  const edgeMad = edgeSum / pxCount;
  let dirtyMask = 0n;
  let changedTiles = 0;
  let maxTileMad = 0;
  for (let t = 0; t < TOTAL_TILES; t++) {
    const mad = tileSums[t] / tilePx;
    if (mad > maxTileMad) maxTileMad = mad;
    if (mad >= 6.5) {
      dirtyMask |= 1n << BigInt(t);
      changedTiles += 1;
    }
  }
  const isVisualChange = changedTiles >= 2 || globalMad >= 3.2 || edgeMad >= 4.0 || maxTileMad >= 14.0;
  return {
    globalMad: Number(globalMad.toFixed(2)),
    edgeMad: Number(edgeMad.toFixed(2)),
    changedTiles,
    dirtyMask,
    dirtyMaskHex: dirtyMask.toString(16).padStart(12, "0"),
    maxTileMad: Number(maxTileMad.toFixed(2)),
    windowSwitched: false,
    isVisualChange,
    isWidespread: changedTiles >= 20,
  };
}

function dirtyBboxScreen(delta, bounds, padPx = 24, clipRegion = null) {
  if (!delta || !delta.dirtyMask || !bounds || bounds.width <= 0 || bounds.height <= 0) return null;
  let minCol = TILE_COLS;
  let maxCol = -1;
  let minRow = TILE_ROWS;
  let maxRow = -1;
  for (let r = 0; r < TILE_ROWS; r++) {
    for (let c = 0; c < TILE_COLS; c++) {
      if ((delta.dirtyMask & (1n << BigInt(r * TILE_COLS + c))) !== 0n) {
        if (c < minCol) minCol = c;
        if (c > maxCol) maxCol = c;
        if (r < minRow) minRow = r;
        if (r > maxRow) maxRow = r;
      }
    }
  }
  if (maxCol < 0) return null;
  let left = bounds.left + Math.floor((minCol / TILE_COLS) * bounds.width) - padPx;
  let top = bounds.top + Math.floor((minRow / TILE_ROWS) * bounds.height) - padPx;
  let right = bounds.left + Math.ceil(((maxCol + 1) / TILE_COLS) * bounds.width) + padPx;
  let bottom = bounds.top + Math.ceil(((maxRow + 1) / TILE_ROWS) * bounds.height) + padPx;
  left = Math.max(bounds.left, left);
  top = Math.max(bounds.top, top);
  right = Math.min(bounds.left + bounds.width, right);
  bottom = Math.min(bounds.top + bounds.height, bottom);
  if (clipRegion) {
    left = Math.max(left, clipRegion.left);
    top = Math.max(top, clipRegion.top);
    right = Math.min(right, clipRegion.left + clipRegion.width);
    bottom = Math.min(bottom, clipRegion.top + clipRegion.height);
  }
  if (right <= left || bottom <= top) return null;
  return { left, top, width: right - left, height: bottom - top };
}

class ViewBaseline {
  constructor() {
    this.frame = null;
    this.imageBase64 = null;
    this.controlsSig = "";
    this.observedAt = 0;
  }

  reset() {
    this.frame = null;
    this.imageBase64 = null;
    this.controlsSig = "";
    this.observedAt = 0;
  }

  update(frame, imageBase64, controls = []) {
    const controlsSig = Array.isArray(controls)
      ? controls.map((c) => `${c.id}|${c.role}|${c.name}|${c.focused ? 1 : 0}|${(c.actions || []).join(",")}`).join(";")
      : "";
    const delta = this.frame && frame ? compareFrames(this.frame, frame) : compareFrames(null, frame);
    const sameExactImage = Boolean(this.imageBase64 && imageBase64 && this.imageBase64 === imageBase64);
    const deduped = Boolean(
      this.frame &&
      controlsSig === this.controlsSig &&
      (sameExactImage || (frame && !delta.isVisualChange)),
    );
    const dtMs = this.observedAt ? Math.max(0, Date.now() - this.observedAt) : 0;
    this.frame = frame || this.frame;
    this.imageBase64 = imageBase64 || this.imageBase64;
    this.controlsSig = controlsSig;
    this.observedAt = Date.now();
    return {
      deduped,
      dtMs,
      delta,
      dirtyBbox: delta.isVisualChange && !delta.isWidespread && frame?.bounds
        ? dirtyBboxScreen(delta, frame.bounds)
        : null,
    };
  }
}

module.exports = {
  CV_W,
  CV_H,
  TILE_COLS,
  TILE_ROWS,
  TOTAL_TILES,
  computeSobelEdges,
  buildFrameFromBitmap,
  buildFrameFromNativeImage,
  compareFrames,
  dirtyBboxScreen,
  ViewBaseline,
};
