import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Generates seamless tri-planar (box-projected) UV coordinates from vertex positions
 * and normals so composite/extruded/translated BufferGeometries receive uniform PBR textures.
 */
export function applyBoxUVs(
  geometry: THREE.BufferGeometry,
  scale = 0.5,
): THREE.BufferGeometry {
  if (!geometry.attributes.normal) {
    geometry.computeVertexNormals();
  }
  const pos = geometry.attributes.position;
  const norm = geometry.attributes.normal;
  if (!pos || !norm) return geometry;

  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));

    if (nx >= ny && nx >= nz) {
      uvs[i * 2] = z * scale;
      uvs[i * 2 + 1] = y * scale;
    } else if (ny >= nx && ny >= nz) {
      uvs[i * 2] = x * scale;
      uvs[i * 2 + 1] = z * scale;
    } else {
      uvs[i * 2] = x * scale;
      uvs[i * 2 + 1] = y * scale;
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geometry;
}

/**
 * Safely merges an array of static BufferGeometries into a single BufferGeometry
 * while preserving UVs (generating box-projected UVs where missing) and disposing
 * temporary source geometries to minimize WebGL draw calls.
 */
export function mergeStaticParts(
  geometries: THREE.BufferGeometry[],
): THREE.BufferGeometry {
  if (geometries.length === 0) {
    return new THREE.BufferGeometry();
  }

  const normalized = geometries.map((g) => {
    const nonIndexed = g.index ? g.toNonIndexed() : g.clone();
    if (!nonIndexed.attributes.normal) {
      nonIndexed.computeVertexNormals();
    }
    if (!nonIndexed.attributes.uv) {
      applyBoxUVs(nonIndexed, 0.5);
    }
    // Keep only canonical attributes (position, normal, uv) so mergeGeometries never mismatches
    for (const attrName of Object.keys(nonIndexed.attributes)) {
      if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
        nonIndexed.deleteAttribute(attrName);
      }
    }
    return nonIndexed;
  });

  const merged = mergeGeometries(normalized, false);
  for (const g of geometries) {
    g.dispose();
  }
  for (const n of normalized) {
    n.dispose();
  }
  if (!merged) {
    return new THREE.BufferGeometry();
  }
  merged.computeVertexNormals();
  return merged;
}

export interface ProceduralTextureSet {
  machinedSteelMap: THREE.CanvasTexture;
  machinedSteelRoughness: THREE.CanvasTexture;
  machinedSteelBump: THREE.CanvasTexture;
  brushedMetalRoughness: THREE.CanvasTexture;
  castIronMap: THREE.CanvasTexture;
  castIronBump: THREE.CanvasTexture;
  corrugatedCladdingMap: THREE.CanvasTexture;
  corrugatedCladdingBump: THREE.CanvasTexture;
  louverGrilleMap: THREE.CanvasTexture;
  louverGrilleBump: THREE.CanvasTexture;
  concreteLightMap: THREE.CanvasTexture;
  concreteDarkMap: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  gratingMap: THREE.CanvasTexture;
  gratingBump: THREE.CanvasTexture;
  aluminumCladdingMap: THREE.CanvasTexture;
  aluminumCladdingBump: THREE.CanvasTexture;
}

let cachedTextures: ProceduralTextureSet | null = null;

function makeRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

function createCanvas(size = 512): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return [c, c.getContext('2d')];
}

/**
 * Generates 512×512 in-memory procedural PBR CanvasTextures (no external image files)
 * covering brushed machined steel, sand-cast iron/steel, corrugated siding, intake louvers,
 * architectural light/dark concrete slabs, galvanized floor grating, and aluminum cladding.
 */
export function getProceduralTextures(): ProceduralTextureSet {
  if (cachedTextures) return cachedTextures;

  if (typeof document === 'undefined') {
    const dummy = new THREE.CanvasTexture(null as unknown as HTMLCanvasElement);
    cachedTextures = {
      machinedSteelMap: dummy,
      machinedSteelRoughness: dummy,
      machinedSteelBump: dummy,
      brushedMetalRoughness: dummy,
      castIronMap: dummy,
      castIronBump: dummy,
      corrugatedCladdingMap: dummy,
      corrugatedCladdingBump: dummy,
      louverGrilleMap: dummy,
      louverGrilleBump: dummy,
      concreteLightMap: dummy,
      concreteDarkMap: dummy,
      concreteBump: dummy,
      gratingMap: dummy,
      gratingBump: dummy,
      aluminumCladdingMap: dummy,
      aluminumCladdingBump: dummy,
    };
    return cachedTextures;
  }

  const SIZE = 512;
  const rand = makeRand(20261122);

  // 1. Machined Steel (Albedo + Roughness + Bump with panel seams & rivet lines)
  const [msColC, msColCtx] = createCanvas(SIZE);
  const [msRghC, msRghCtx] = createCanvas(SIZE);
  const [msBmpC, msBmpCtx] = createCanvas(SIZE);
  if (msColCtx && msRghCtx && msBmpCtx) {
    msColCtx.fillStyle = '#adb7c2';
    msColCtx.fillRect(0, 0, SIZE, SIZE);
    msRghCtx.fillStyle = '#5c5c5c';
    msRghCtx.fillRect(0, 0, SIZE, SIZE);
    msBmpCtx.fillStyle = '#808080';
    msBmpCtx.fillRect(0, 0, SIZE, SIZE);

    for (let y = 0; y < SIZE; y++) {
      const n = (rand() - 0.5) * 24;
      const cVal = Math.round(172 + n);
      const rVal = Math.round(86 + n * 0.9);
      const bVal = Math.round(128 + n * 0.5);
      msColCtx.fillStyle = `rgb(${cVal - 4},${cVal},${cVal + 6})`;
      msColCtx.fillRect(0, y, SIZE, 1);
      msRghCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      msRghCtx.fillRect(0, y, SIZE, 1);
      msBmpCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      msBmpCtx.fillRect(0, y, SIZE, 1);
    }

    for (const seam of [128, 256, 384]) {
      msColCtx.fillStyle = 'rgba(40,48,58,0.28)';
      msColCtx.fillRect(0, seam, SIZE, 2);
      msColCtx.fillRect(seam, 0, 2, SIZE);
      msBmpCtx.fillStyle = '#383838';
      msBmpCtx.fillRect(0, seam, SIZE, 2);
      msBmpCtx.fillRect(seam, 0, 2, SIZE);

      for (let k = 16; k < SIZE; k += 32) {
        msBmpCtx.fillStyle = '#c8c8c8';
        msBmpCtx.beginPath();
        msBmpCtx.arc(k, seam - 7, 2.2, 0, Math.PI * 2);
        msBmpCtx.fill();
        msColCtx.fillStyle = 'rgba(230,238,245,0.45)';
        msColCtx.beginPath();
        msColCtx.arc(k, seam - 7, 2, 0, Math.PI * 2);
        msColCtx.fill();
      }
    }
  }

  // 2. Cast Iron / Heavy Forged Turbine Casing (pebbled matte grain)
  const [ciColC, ciColCtx] = createCanvas(SIZE);
  const [ciBmpC, ciBmpCtx] = createCanvas(SIZE);
  if (ciColCtx && ciBmpCtx) {
    ciColCtx.fillStyle = '#737d89';
    ciColCtx.fillRect(0, 0, SIZE, SIZE);
    ciBmpCtx.fillStyle = '#808080';
    ciBmpCtx.fillRect(0, 0, SIZE, SIZE);

    for (let i = 0; i < 9000; i++) {
      const x = Math.floor(rand() * SIZE);
      const y = Math.floor(rand() * SIZE);
      const s = 1 + Math.floor(rand() * 3);
      const v = Math.round(98 + rand() * 44);
      ciColCtx.fillStyle = `rgb(${v},${v + 5},${v + 12})`;
      ciColCtx.fillRect(x, y, s, s);
      const bv = Math.round(95 + rand() * 68);
      ciBmpCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      ciBmpCtx.fillRect(x, y, s, s);
    }

    ciColCtx.strokeStyle = 'rgba(30,36,44,0.32)';
    ciColCtx.lineWidth = 3;
    ciColCtx.strokeRect(2, 2, SIZE - 4, SIZE - 4);
  }

  // 3. Corrugated Galvanized Cladding (vertical ribbed siding with crisp rib relief)
  const [ccColC, ccColCtx] = createCanvas(SIZE);
  const [ccBmpC, ccBmpCtx] = createCanvas(SIZE);
  if (ccColCtx && ccBmpCtx) {
    const pitch = 16;
    for (let x = 0; x < SIZE; x++) {
      const phase = ((x % pitch) / pitch) * Math.PI * 2;
      const wave = Math.sin(phase);
      const shade = Math.round(176 + wave * 36 + (rand() - 0.5) * 8);
      const bump = Math.round(128 + wave * 92);
      ccColCtx.fillStyle = `rgb(${shade - 4},${shade},${shade + 5})`;
      ccColCtx.fillRect(x, 0, 1, SIZE);
      ccBmpCtx.fillStyle = `rgb(${bump},${bump},${bump})`;
      ccBmpCtx.fillRect(x, 0, 1, SIZE);
    }
    for (const hy of [170, 340]) {
      ccColCtx.fillStyle = 'rgba(35, 44, 56, 0.52)';
      ccColCtx.fillRect(0, hy, SIZE, 3);
      ccBmpCtx.fillStyle = '#242424';
      ccBmpCtx.fillRect(0, hy, SIZE, 3);
    }
  }

  // 4. Intake Louver Grille (deep recessed acoustic shadow gaps + sharp metallic slats)
  const [lgColC, lgColCtx] = createCanvas(SIZE);
  const [lgBmpC, lgBmpCtx] = createCanvas(SIZE);
  if (lgColCtx && lgBmpCtx) {
    lgColCtx.fillStyle = '#0c1117';
    lgColCtx.fillRect(0, 0, SIZE, SIZE);
    lgBmpCtx.fillStyle = '#181818';
    lgBmpCtx.fillRect(0, 0, SIZE, SIZE);

    for (let y = 0; y < SIZE; y += 14) {
      const grad = lgColCtx.createLinearGradient(0, y, 0, y + 9);
      grad.addColorStop(0, '#475569');
      grad.addColorStop(0.45, '#a8b4c2');
      grad.addColorStop(1, '#222c38');
      lgColCtx.fillStyle = grad;
      lgColCtx.fillRect(0, y, SIZE, 7);

      lgBmpCtx.fillStyle = '#dcdcdc';
      lgBmpCtx.fillRect(0, y, SIZE, 6);
    }

    lgColCtx.fillStyle = '#64748b';
    lgColCtx.fillRect(0, 0, 14, SIZE);
    lgColCtx.fillRect(SIZE - 14, 0, 14, SIZE);
    lgColCtx.fillRect(SIZE / 2 - 6, 0, 12, SIZE);
    lgColCtx.fillRect(0, 0, SIZE, 14);
    lgColCtx.fillRect(0, SIZE - 14, SIZE, 14);
  }

  // 5. Poured Architectural Concrete Slabs (Warm Light Stone & Deep Basalt Dark + Shared Bump)
  const [clColC, clColCtx] = createCanvas(SIZE);
  const [cdColC, cdColCtx] = createCanvas(SIZE);
  const [cnBmpC, cnBmpCtx] = createCanvas(SIZE);
  if (clColCtx && cdColCtx && cnBmpCtx) {
    clColCtx.fillStyle = '#dddad2';
    clColCtx.fillRect(0, 0, SIZE, SIZE);
    cdColCtx.fillStyle = '#1d242e';
    cdColCtx.fillRect(0, 0, SIZE, SIZE);
    cnBmpCtx.fillStyle = '#808080';
    cnBmpCtx.fillRect(0, 0, SIZE, SIZE);

    for (let i = 0; i < 14000; i++) {
      const x = Math.floor(rand() * SIZE);
      const y = Math.floor(rand() * SIZE);
      const r = 1 + Math.floor(rand() * 3);
      const delta = Math.round((rand() - 0.5) * 28);

      const lv = Math.min(240, Math.max(192, 220 + delta));
      clColCtx.fillStyle = `rgb(${lv + 2},${lv},${lv - 4})`;
      clColCtx.fillRect(x, y, r, r);

      const dv = Math.min(54, Math.max(18, 34 + Math.round(delta * 0.6)));
      cdColCtx.fillStyle = `rgb(${dv - 2},${dv + 2},${dv + 8})`;
      cdColCtx.fillRect(x, y, r, r);

      const bv = Math.min(205, Math.max(55, 128 + delta * 2));
      cnBmpCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      cnBmpCtx.fillRect(x, y, r, r);
    }

    for (const joint of [0, 256]) {
      clColCtx.fillStyle = 'rgba(115, 114, 108, 0.56)';
      clColCtx.fillRect(0, joint, SIZE, 4);
      clColCtx.fillRect(joint, 0, 4, SIZE);

      cdColCtx.fillStyle = 'rgba(8, 12, 18, 0.78)';
      cdColCtx.fillRect(0, joint, SIZE, 4);
      cdColCtx.fillRect(joint, 0, 4, SIZE);

      cnBmpCtx.fillStyle = '#202020';
      cnBmpCtx.fillRect(0, joint, SIZE, 4);
      cnBmpCtx.fillRect(joint, 0, 4, SIZE);
    }
  }

  // 6. Galvanized Steel Bar Grating (Catwalks & Mezzanine Decks)
  const [grColC, grColCtx] = createCanvas(SIZE);
  const [grBmpC, grBmpCtx] = createCanvas(SIZE);
  if (grColCtx && grBmpCtx) {
    grColCtx.fillStyle = '#1e2630';
    grColCtx.fillRect(0, 0, SIZE, SIZE);
    grBmpCtx.fillStyle = '#181818';
    grBmpCtx.fillRect(0, 0, SIZE, SIZE);

    grColCtx.fillStyle = '#8b96a3';
    grBmpCtx.fillStyle = '#d8d8d8';
    for (let x = 0; x < SIZE; x += 16) {
      grColCtx.fillRect(x, 0, 4, SIZE);
      grBmpCtx.fillRect(x, 0, 4, SIZE);
    }
    grColCtx.fillStyle = '#a3aeb9';
    grBmpCtx.fillStyle = '#ffffff';
    for (let y = 0; y < SIZE; y += 32) {
      grColCtx.fillRect(0, y, SIZE, 3);
      grBmpCtx.fillRect(0, y, SIZE, 3);
    }
  }

  // 7. Brushed Aluminum Cladding (Thermal Pipe Jacketing & Condenser Shell)
  const [alColC, alColCtx] = createCanvas(SIZE);
  const [alBmpC, alBmpCtx] = createCanvas(SIZE);
  if (alColCtx && alBmpCtx) {
    alColCtx.fillStyle = '#cfd6de';
    alColCtx.fillRect(0, 0, SIZE, SIZE);
    alBmpCtx.fillStyle = '#808080';
    alBmpCtx.fillRect(0, 0, SIZE, SIZE);

    for (let x = 0; x < SIZE; x++) {
      const v = Math.round(204 + (rand() - 0.5) * 18);
      alColCtx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
      alColCtx.fillRect(x, 0, 1, SIZE);
    }
    for (const y of [64, 192, 320, 448]) {
      alColCtx.fillStyle = 'rgba(65,75,88,0.42)';
      alColCtx.fillRect(0, y, SIZE, 3);
      alColCtx.fillStyle = 'rgba(255,255,255,0.45)';
      alColCtx.fillRect(0, y + 3, SIZE, 2);
      alBmpCtx.fillStyle = '#282828';
      alBmpCtx.fillRect(0, y, SIZE, 3);
      alBmpCtx.fillStyle = '#dcdcdc';
      alBmpCtx.fillRect(0, y + 3, SIZE, 2);
    }
  }

  const machinedSteelRoughness = finalizeTexture(msRghC, 2, 2, false);

  cachedTextures = {
    machinedSteelMap: finalizeTexture(msColC, 2, 2, true),
    machinedSteelRoughness,
    machinedSteelBump: finalizeTexture(msBmpC, 2, 2, false),
    brushedMetalRoughness: machinedSteelRoughness,
    castIronMap: finalizeTexture(ciColC, 2, 2, true),
    castIronBump: finalizeTexture(ciBmpC, 2, 2, false),
    corrugatedCladdingMap: finalizeTexture(ccColC, 2, 1, true),
    corrugatedCladdingBump: finalizeTexture(ccBmpC, 2, 1, false),
    louverGrilleMap: finalizeTexture(lgColC, 2, 2, true),
    louverGrilleBump: finalizeTexture(lgBmpC, 2, 2, false),
    concreteLightMap: finalizeTexture(clColC, 6, 4, true),
    concreteDarkMap: finalizeTexture(cdColC, 6, 4, true),
    concreteBump: finalizeTexture(cnBmpC, 6, 4, false),
    gratingMap: finalizeTexture(grColC, 8, 3, true),
    gratingBump: finalizeTexture(grBmpC, 8, 3, false),
    aluminumCladdingMap: finalizeTexture(alColC, 2, 2, true),
    aluminumCladdingBump: finalizeTexture(alBmpC, 2, 2, false),
  };

  return cachedTextures;
}
