import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import type { ComponentMeta } from '../physics';
import type {
  CombustorGlowParams,
  HrsgTubeBankParams,
  QualityMode,
} from './animationParams';
import type { ThemeMode, ViewMode } from '../ui/theme';
import {
  applyBoxUVs,
  getProceduralTextures,
  mergeStaticParts,
} from './proceduralMaterials';

export type LabelMode = 'pins' | 'off';

export interface ProceduralEquipmentProps {
  meta: ComponentMeta;
  position: [number, number, number];
  isSelected: boolean;
  colorHex: string;
  label: string;
  cutawayLabel?: string;
  componentIndex: number;
  labelMode: LabelMode;
  theme?: ThemeMode;
  shaftAngularSpeed: number;
  combustorGlow: CombustorGlowParams;
  hrsgTubeBanks: HrsgTubeBankParams;
  qualityMode: QualityMode;
  viewMode: ViewMode;
  onSelect: () => void;
}

/**
 * Helper to create a revolved LatheGeometry aligned along the horizontal X-axis
 * from an array of [xOffset, radius] profile points.
 */
function createHorizontalLatheGeometry(
  profileXR: [number, number][],
  radialSegments: number,
  phiStart = 0,
  phiLength = Math.PI * 2,
): THREE.BufferGeometry {
  const pts = profileXR.map(([x, r]) => new THREE.Vector2(r, x));
  const geom = new THREE.LatheGeometry(pts, radialSegments, phiStart, phiLength);
  geom.rotateZ(-Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds an orthogonal (90° right-angle) CurvePath with smooth quarter-circle elbows.
 */
function buildOrthogonalElbowCurve(
  waypoints: [number, number, number][],
): THREE.CurvePath<THREE.Vector3> {
  const path = new THREE.CurvePath<THREE.Vector3>();
  const pts = waypoints.map((w) => new THREE.Vector3(...w));
  if (pts.length < 2) return path;
  if (pts.length === 2) {
    path.add(new THREE.LineCurve3(pts[0], pts[1]));
    return path;
  }

  const elbowRadius = 0.22;
  let currentStart = pts[0];

  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const corner = pts[i];
    const next = pts[i + 1];

    const vIn = corner.clone().sub(prev);
    const vOut = next.clone().sub(corner);
    const lenIn = vIn.length();
    const lenOut = vOut.length();
    const r = Math.min(elbowRadius, lenIn * 0.4, lenOut * 0.4);

    const elbowStart = corner.clone().addScaledVector(vIn.normalize(), -r);
    const elbowEnd = corner.clone().addScaledVector(vOut.normalize(), r);

    if (currentStart.distanceTo(elbowStart) > 0.001) {
      path.add(new THREE.LineCurve3(currentStart, elbowStart));
    }
    path.add(new THREE.QuadraticBezierCurve3(elbowStart, corner, elbowEnd));
    currentStart = elbowEnd;
  }

  const finalPt = pts[pts.length - 1];
  if (currentStart.distanceTo(finalPt) > 0.001) {
    path.add(new THREE.LineCurve3(currentStart, finalPt));
  }
  return path;
}

/**
 * Builds a cambered NACA-style airfoil cross-section 2D shape for sculpted rotor blades.
 */
function createAirfoilBladeShape(chord = 0.095, camber = 0.016): THREE.Shape {
  const half = chord * 0.5;
  const s = new THREE.Shape();
  s.moveTo(-half, 0);
  s.quadraticCurveTo(-half * 0.15, camber * 1.45, half, 0.002);
  s.quadraticCurveTo(0, camber * 0.15, -half, -0.006);
  s.closePath();
  return s;
}

/**
 * Builds a sculpted multi-stage bladed turbomachinery rotor using cambered extruded airfoils,
 * stepped forged discs, and blade root collars merged into 1 draw call.
 */
function createSculptedRotorGeometry(
  stages: {
    x: number;
    rHub: number;
    rTip: number;
    blades: number;
    twistRad?: number;
    chord?: number;
  }[],
  qualityMode: QualityMode,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const airfoil = createAirfoilBladeShape(0.092, 0.015);
  const discSegs = qualityMode === 'high' ? 24 : 14;

  if (stages.length >= 2) {
    const minX = stages[0].x;
    const maxX = stages[stages.length - 1].x;
    const avgHub =
      stages.reduce((acc, s) => acc + s.rHub, 0) / Math.max(1, stages.length);
    const drum = new THREE.CylinderGeometry(
      avgHub * 0.88,
      avgHub * 0.88,
      Math.max(0.2, maxX - minX + 0.18),
      discSegs,
    );
    drum.rotateZ(Math.PI / 2);
    drum.translate((minX + maxX) * 0.5, 0, 0);
    parts.push(drum);
  }

  for (const st of stages) {
    const disc = new THREE.CylinderGeometry(st.rHub, st.rHub, 0.072, discSegs);
    disc.rotateZ(Math.PI / 2);
    disc.translate(st.x, 0, 0);
    parts.push(disc);

    const rootRing = new THREE.CylinderGeometry(
      st.rHub + 0.025,
      st.rHub + 0.025,
      0.052,
      discSegs,
    );
    rootRing.rotateZ(Math.PI / 2);
    rootRing.translate(st.x, 0, 0);
    parts.push(rootRing);

    const bladeSpan = Math.max(0.08, st.rTip - st.rHub);
    const twist = st.twistRad ?? 0.38;
    const count =
      qualityMode === 'high'
        ? st.blades
        : Math.max(10, Math.round(st.blades * 0.58));

    const baseBlade = new THREE.ExtrudeGeometry(airfoil, {
      depth: bladeSpan,
      steps: 1,
      bevelEnabled: qualityMode === 'high',
      bevelThickness: 0.003,
      bevelSize: 0.0025,
      bevelSegments: 1,
      curveSegments: qualityMode === 'high' ? 3 : 2,
    });
    baseBlade.rotateX(-Math.PI / 2);
    if (st.chord) {
      baseBlade.scale(st.chord / 0.092, 1, 1);
    }
    baseBlade.rotateY(twist);
    baseBlade.translate(0, st.rHub - 0.012, 0);

    for (let b = 0; b < count; b++) {
      const angle = (b / count) * Math.PI * 2;
      const blade = baseBlade.clone();
      blade.rotateX(angle);
      blade.translate(st.x, 0, 0);
      parts.push(blade);
    }
    baseBlade.dispose();
  }

  return mergeStaticParts(parts);
}

/**
 * Helper to build double-walled sectioned cutaway casings (outer + inner shell +
 * machined cutaway edge walls + rear bolted flanges + inter-stage stator rings).
 */
function createMergedFlangeAndBolts(
  ringXPositions: { x: number; r: number }[],
  splitLength: number,
  maxRadius: number,
  qualityMode: QualityMode,
  isOpenFrontCutaway = false,
  statorXPositions: { x: number; rOuter: number; rInner: number }[] = [],
): { flangesGeo: THREE.BufferGeometry; cutEdgesGeo: THREE.BufferGeometry } {
  const flangeParts: THREE.BufferGeometry[] = [];
  const cutParts: THREE.BufferGeometry[] = [];
  const boltCount = qualityMode === 'high' ? 14 : 8;

  if (!isOpenFrontCutaway) {
    const frontFlange = new THREE.BoxGeometry(splitLength, 0.08, 0.18);
    frontFlange.translate(0, 0, maxRadius * 0.92);
    flangeParts.push(frontFlange);
  } else {
    // Solid machined light-steel longitudinal cut-section walls (Ref Image 3)
    const topCutEdge = new THREE.BoxGeometry(splitLength * 0.72, 0.095, 0.13);
    topCutEdge.translate(-splitLength * 0.08, maxRadius * 0.82, 0.02);
    cutParts.push(topCutEdge);

    const botCutEdge = new THREE.BoxGeometry(splitLength * 0.72, 0.095, 0.13);
    botCutEdge.translate(-splitLength * 0.08, -maxRadius * 0.82, 0.02);
    cutParts.push(botCutEdge);
  }

  const backFlange = new THREE.BoxGeometry(splitLength, 0.09, 0.2);
  backFlange.translate(0, 0, -maxRadius * 0.92);
  flangeParts.push(backFlange);

  const splitSteps = qualityMode === 'high' ? 9 : 5;
  for (let i = 0; i < splitSteps; i++) {
    const bx = -splitLength * 0.44 + (i / (splitSteps - 1)) * (splitLength * 0.88);
    for (const sign of isOpenFrontCutaway ? [-1] : [-1, 1]) {
      const b = new THREE.CylinderGeometry(0.024, 0.024, 0.14, 6);
      b.translate(bx, 0, sign * (maxRadius * 0.95));
      flangeParts.push(b);
    }
  }

  const ringPhiStart = isOpenFrontCutaway ? Math.PI * 0.52 : 0;
  const ringPhiLen = isOpenFrontCutaway ? Math.PI * 0.96 : Math.PI * 2;
  const segs = qualityMode === 'high' ? 28 : 16;

  for (const { x, r } of ringXPositions) {
    const ring = createHorizontalLatheGeometry(
      [
        [x - 0.036, r + 0.068],
        [x + 0.036, r + 0.068],
      ],
      segs,
      ringPhiStart,
      ringPhiLen,
    );
    flangeParts.push(ring);

    for (let i = 0; i < boltCount; i++) {
      const angle = (i / boltCount) * Math.PI * 2;
      const by = Math.cos(angle) * (r + 0.035);
      const bz = Math.sin(angle) * (r + 0.035);
      if (isOpenFrontCutaway && bz > -0.05) continue;
      const bolt = new THREE.CylinderGeometry(0.022, 0.022, 0.11, 6);
      bolt.rotateZ(Math.PI / 2);
      bolt.translate(x, by, bz);
      flangeParts.push(bolt);
    }
  }

  // Stationary inter-stage stator diaphragm arcs inside the lower/rear cutaway half
  for (const st of statorXPositions) {
    const statorArc = createHorizontalLatheGeometry(
      [
        [st.x - 0.018, st.rOuter],
        [st.x - 0.018, st.rInner],
        [st.x + 0.018, st.rInner],
        [st.x + 0.018, st.rOuter],
      ],
      segs,
      Math.PI * 0.56,
      Math.PI * 0.88,
    );
    cutParts.push(statorArc);
  }

  return {
    flangesGeo: mergeStaticParts(flangeParts),
    cutEdgesGeo:
      cutParts.length > 0 ? mergeStaticParts(cutParts) : new THREE.BufferGeometry(),
  };
}

/**
 * Helper to create a braced X-frame structural bay panel between corners.
 */
function pushXBracingStruts(
  target: THREE.BufferGeometry[],
  x1: number,
  x2: number,
  y1: number,
  y2: number,
  z: number,
  thickness = 0.045,
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  const cx = (x1 + x2) * 0.5;
  const cy = (y1 + y2) * 0.5;

  const s1 = new THREE.BoxGeometry(len, thickness, thickness);
  s1.rotateZ(angle);
  s1.translate(cx, cy, z);
  target.push(s1);

  const s2 = new THREE.BoxGeometry(len, thickness, thickness);
  s2.rotateZ(-angle);
  s2.translate(cx, cy, z);
  target.push(s2);
}

/**
 * Animated volumetric GLSL combustor flame core inside the open combustor cutaway.
 */
const CombustorFlameCore: React.FC<{ glow: CombustorGlowParams }> = ({ glow }) => {
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const haloRef = useRef<THREE.ShaderMaterial>(null);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uIntensity: { value: 0.72 },
      uTint: { value: new THREE.Color('#ff8822') },
    }),
    [],
  );

  const haloUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uIntensity: { value: 0.72 },
    }),
    [],
  );

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (matRef.current) {
      matRef.current.uniforms.uTime.value = t;
      matRef.current.uniforms.uIntensity.value = glow.normalizedTit;
      (matRef.current.uniforms.uTint.value as THREE.Color).set(glow.emissiveColorHex);
    }
    if (haloRef.current) {
      haloRef.current.uniforms.uTime.value = t;
      haloRef.current.uniforms.uIntensity.value = glow.normalizedTit;
    }
  });

  const vertexShader = /* glsl */ `
    varying vec2 vUv;
    varying vec3 vNormal;
    void main() {
      vUv = uv;
      vNormal = normalize(normalMatrix * normal);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;

  const coreFragShader = /* glsl */ `
    uniform float uTime;
    uniform float uIntensity;
    uniform vec3 uTint;
    varying vec2 vUv;
    varying vec3 vNormal;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }

    void main() {
      float axial = 1.0 - vUv.y;
      vec2 swirlUv = vec2(vUv.x * 8.0 + sin(uTime * 2.2 + vUv.y * 6.0) * 0.35, vUv.y * 5.0 - uTime * 3.4);
      float turb = noise(swirlUv) * 0.65 + noise(swirlUv * 2.1 + 3.1) * 0.35;
      float heat = clamp(0.42 + uIntensity * 0.55 + (turb - 0.45) * 0.62 - abs(axial - 0.45) * 0.35, 0.0, 1.0);

      vec3 redEdge = vec3(0.75, 0.14, 0.02);
      vec3 amber = vec3(1.0, 0.46, 0.06);
      vec3 whiteHot = vec3(1.0, 0.96, 0.72);

      vec3 col = mix(redEdge, amber, smoothstep(0.05, 0.55, heat));
      col = mix(col, whiteHot, smoothstep(0.55, 0.95, heat));
      col = mix(col, uTint, 0.15);

      gl_FragColor = vec4(col, 0.96);
    }
  `;

  const haloFragShader = /* glsl */ `
    uniform float uTime;
    uniform float uIntensity;
    varying vec2 vUv;
    varying vec3 vNormal;
    void main() {
      float rim = 1.0 - abs(vNormal.z);
      float flicker = 0.85 + 0.15 * sin(uTime * 9.0 + vUv.y * 12.0);
      float alpha = clamp((0.28 + uIntensity * 0.38) * (1.0 - rim * 0.4) * flicker, 0.12, 0.75);
      vec3 col = mix(vec3(1.0, 0.35, 0.04), vec3(1.0, 0.78, 0.28), 0.3 + uIntensity * 0.5);
      gl_FragColor = vec4(col, alpha);
    }
  `;

  return (
    <group position={[0, 0.22, 0.18]} rotation={[0, 0, -Math.PI / 2]}>
      <mesh>
        <cylinderGeometry args={[0.17, 0.22, 0.88, 20, 1]} />
        <shaderMaterial
          ref={matRef}
          uniforms={uniforms}
          vertexShader={vertexShader}
          fragmentShader={coreFragShader}
        />
      </mesh>
      <mesh>
        <cylinderGeometry args={[0.27, 0.31, 0.98, 20, 1]} />
        <shaderMaterial
          ref={haloRef}
          uniforms={haloUniforms}
          vertexShader={vertexShader}
          fragmentShader={haloFragShader}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
    </group>
  );
};

/**
 * Custom GLSL thermal gas-path backdrop inside the HRSG firebox cavity:
 * Smoothly interpolates Superheater (hot) -> Evaporator (mid) -> Economizer (cool) along X.
 */
const HrsgThermalBackdrop: React.FC<{ banks: HrsgTubeBankParams }> = ({ banks }) => {
  const matRef = useRef<THREE.ShaderMaterial>(null);

  const uniforms = useMemo(
    () => ({
      uHot: { value: new THREE.Color(banks.superheaterColorHex) },
      uMid: { value: new THREE.Color(banks.evaporatorColorHex) },
      uCold: { value: new THREE.Color(banks.economizerColorHex) },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useFrame(() => {
    if (matRef.current) {
      (matRef.current.uniforms.uHot.value as THREE.Color).set(banks.superheaterColorHex);
      (matRef.current.uniforms.uMid.value as THREE.Color).set(banks.evaporatorColorHex);
      (matRef.current.uniforms.uCold.value as THREE.Color).set(banks.economizerColorHex);
    }
  });

  return (
    <mesh position={[-0.08, 1.24, 0.78]}>
      <planeGeometry args={[2.86, 2.48]} />
      <shaderMaterial
        ref={matRef}
        uniforms={uniforms}
        vertexShader={`
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `}
        fragmentShader={`
          uniform vec3 uHot;
          uniform vec3 uMid;
          uniform vec3 uCold;
          varying vec2 vUv;
          void main() {
            float x = clamp(vUv.x, 0.0, 1.0);
            vec3 c = x < 0.5
              ? mix(uHot, uMid, smoothstep(0.08, 0.52, x))
              : mix(uMid, uCold, smoothstep(0.48, 0.92, x));
            float vignette = 0.58 + 0.42 * sin(vUv.y * 3.14159);
            vec3 darkCavity = mix(vec3(0.06, 0.08, 0.11), c * 0.72, vignette);
            gl_FragColor = vec4(darkCavity, 1.0);
          }
        `}
      />
    </mesh>
  );
};

/**
 * Heavy stepped concrete & steel machinery foundation skid with uniform concrete PBR texture.
 */
const ConcreteFoundation: React.FC<{
  width: number;
  depth: number;
  yOffset?: number;
  theme?: ThemeMode;
}> = ({ width, depth, yOffset = -0.82, theme = 'light' }) => {
  const textures = useMemo(() => getProceduralTextures(), []);
  const concreteMap =
    theme === 'light' ? textures.concreteLightMap : textures.concreteDarkMap;

  return (
    <group position={[0, yOffset, 0]}>
      <RoundedBox args={[width, 0.36, depth]} radius={0.04} smoothness={2} receiveShadow>
        <meshStandardMaterial
          map={concreteMap}
          bumpMap={textures.concreteBump}
          bumpScale={0.018}
          color={theme === 'light' ? '#cfd7e0' : '#434d5b'}
          metalness={0.06}
          roughness={0.86}
        />
      </RoundedBox>
      <RoundedBox
        args={[width * 0.94, 0.11, depth * 0.9]}
        radius={0.02}
        smoothness={2}
        position={[0, 0.22, 0]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial
          map={textures.castIronMap}
          bumpMap={textures.castIronBump}
          bumpScale={0.01}
          color="#3b444f"
          metalness={0.72}
          roughness={0.38}
        />
      </RoundedBox>
    </group>
  );
};

export const ProceduralEquipment: React.FC<ProceduralEquipmentProps> = ({
  meta,
  position,
  isSelected,
  colorHex,
  label,
  componentIndex,
  labelMode,
  theme = 'light',
  shaftAngularSpeed,
  combustorGlow,
  hrsgTubeBanks,
  qualityMode,
  viewMode,
  onSelect,
}) => {
  const rotorRef = useRef<THREE.Group>(null);
  const textures = useMemo(() => getProceduralTextures(), []);
  const segs = qualityMode === 'high' ? 32 : 16;
  const isXray = viewMode === 'xray';
  const isTempMode = viewMode === 'temperature';
  const TEAL_ACCENT = theme === 'light' ? '#0c5e78' : '#38bdf8';
  const SELECT_GLOW = theme === 'light' ? '#0c5e78' : '#38bdf8';

  const getCasingMaterialProps = (baseColor: string) => ({
    color: isXray
      ? isSelected
        ? '#38bdf8'
        : '#bae6fd'
      : isTempMode
        ? colorHex
        : baseColor,
    map: isXray || isTempMode ? undefined : textures.castIronMap,
    bumpMap: isXray ? undefined : textures.castIronBump,
    bumpScale: 0.018,
    roughnessMap: isXray ? undefined : textures.machinedSteelRoughness,
    emissive: isSelected
      ? SELECT_GLOW
      : isXray
        ? '#38bdf8'
        : isTempMode
          ? colorHex
          : '#000000',
    emissiveIntensity: isSelected ? 0.14 : isXray ? 0.24 : isTempMode ? 0.35 : 0.0,
    metalness: isXray ? 0.15 : 0.80,
    roughness: isXray ? 0.22 : 0.34,
    wireframe: false,
    transparent: true,
    opacity: isXray ? 0.26 : 0.98,
    side: THREE.DoubleSide,
  });

  useFrame((_, delta) => {
    if (rotorRef.current && shaftAngularSpeed > 0) {
      rotorRef.current.rotation.x =
        (rotorRef.current.rotation.x + delta * shaftAngularSpeed) % (Math.PI * 2);
    }
  });

  const geometries = useMemo(() => {
    switch (meta.id) {
      case 'compressor': {
        // Double-walled axial compressor casing with open-front cutaway
        const outerWall = createHorizontalLatheGeometry(
          [
            [-0.96, 0.38],
            [-0.88, 0.9],
            [-0.65, 0.87],
            [-0.42, 0.8],
            [-0.15, 0.72],
            [0.18, 0.64],
            [0.52, 0.57],
            [0.75, 0.53],
          ],
          segs,
          Math.PI * 0.52,
          Math.PI * 0.96,
        );
        const innerLiner = createHorizontalLatheGeometry(
          [
            [-0.94, 0.32],
            [-0.88, 0.83],
            [-0.42, 0.74],
            [0.18, 0.58],
            [0.75, 0.48],
          ],
          segs,
          Math.PI * 0.52,
          Math.PI * 0.96,
        );
        const transitionSpool = createHorizontalLatheGeometry(
          [
            [0.75, 0.53],
            [0.88, 0.51],
            [1.55, 0.51],
          ],
          segs,
          Math.PI * 0.52,
          Math.PI * 0.96,
        );
        const bleedCylinder = new THREE.CylinderGeometry(0.11, 0.11, 1.05, 12);
        bleedCylinder.rotateZ(Math.PI / 2);
        bleedCylinder.translate(-0.25, -0.72, 0.48);
        const casing = mergeStaticParts([
          outerWall,
          innerLiner,
          transitionSpool,
          bleedCylinder,
        ]);

        const { flangesGeo, cutEdgesGeo } = createMergedFlangeAndBolts(
          [
            { x: -0.82, r: 0.86 },
            { x: -0.52, r: 0.8 },
            { x: -0.22, r: 0.72 },
            { x: 0.08, r: 0.64 },
            { x: 0.38, r: 0.57 },
            { x: 0.68, r: 0.52 },
            { x: 1.52, r: 0.51 },
          ],
          2.35,
          0.82,
          qualityMode,
          true,
          [
            { x: -0.7, rOuter: 0.8, rInner: 0.34 },
            { x: -0.4, rOuter: 0.73, rInner: 0.34 },
            { x: -0.1, rOuter: 0.66, rInner: 0.34 },
            { x: 0.2, rOuter: 0.58, rInner: 0.34 },
            { x: 0.49, rOuter: 0.52, rInner: 0.34 },
          ],
        );

        // 10-Stage Sculpted Cambered Airfoil Compressor Rotor
        const rotor = createSculptedRotorGeometry(
          [
            { x: -0.78, rHub: 0.24, rTip: 0.8, blades: 24, twistRad: 0.46 },
            { x: -0.63, rHub: 0.25, rTip: 0.76, blades: 24, twistRad: 0.44 },
            { x: -0.48, rHub: 0.26, rTip: 0.72, blades: 26, twistRad: 0.42 },
            { x: -0.33, rHub: 0.27, rTip: 0.68, blades: 26, twistRad: 0.4 },
            { x: -0.18, rHub: 0.28, rTip: 0.64, blades: 26, twistRad: 0.38 },
            { x: -0.03, rHub: 0.29, rTip: 0.6, blades: 28, twistRad: 0.36 },
            { x: 0.12, rHub: 0.3, rTip: 0.56, blades: 28, twistRad: 0.34 },
            { x: 0.27, rHub: 0.31, rTip: 0.53, blades: 28, twistRad: 0.32 },
            { x: 0.42, rHub: 0.32, rTip: 0.5, blades: 30, twistRad: 0.3 },
            { x: 0.57, rHub: 0.33, rTip: 0.47, blades: 30, twistRad: 0.28 },
          ],
          qualityMode,
        );

        const bellmouthCone = createHorizontalLatheGeometry(
          [
            [-1.25, 0.08],
            [-1.08, 0.22],
            [-0.86, 0.26],
            [-0.78, 0.32],
          ],
          20,
        );

        // Industrial Air Intake Filter House with corrugated walls, tapered plenum & X-braced legs
        const filterParts: THREE.BufferGeometry[] = [];
        const plenum = new THREE.BoxGeometry(0.68, 1.62, 1.82);
        plenum.translate(-0.82, 0.08, 0);
        filterParts.push(plenum);

        const vertDuct = new THREE.BoxGeometry(0.76, 1.55, 1.42);
        vertDuct.translate(-0.82, 1.48, 0);
        filterParts.push(vertDuct);

        const filterBox = new THREE.BoxGeometry(1.96, 1.22, 2.25);
        filterBox.translate(-1.02, 2.52, 0);
        filterParts.push(filterBox);

        const slopedRoof = new THREE.BoxGeometry(2.04, 0.22, 2.32);
        slopedRoof.rotateZ(0.14);
        slopedRoof.translate(-1.02, 3.2, 0);
        filterParts.push(slopedRoof);

        for (const sx of [-1.85, -0.25]) {
          for (const sz of [-1.02, 1.02]) {
            const col = new THREE.BoxGeometry(0.11, 3.1, 0.11);
            col.translate(sx, 0.85, sz);
            filterParts.push(col);
          }
        }
        // True diagonal X-bracing between air intake support stilts (Ref Image 2)
        pushXBracingStruts(filterParts, -1.85, -0.25, -0.5, 1.85, 1.02, 0.045);
        pushXBracingStruts(filterParts, -1.85, -0.25, -0.5, 1.85, -1.02, 0.045);
        const filterHouseMerged = mergeStaticParts(filterParts);

        // Dark Acoustic Louver Panels on Front Weather Intake Face (-X) & Side Evaporative Cooler Bays (Ref Image 2)
        const louverParts: THREE.BufferGeometry[] = [];
        const frontIntakeFace = new THREE.BoxGeometry(0.12, 1.12, 2.02);
        frontIntakeFace.translate(-2.02, 2.52, 0);
        louverParts.push(frontIntakeFace);

        for (const sideZ of [-1.2, 1.2]) {
          const evapBay = new THREE.BoxGeometry(0.92, 1.04, 0.22);
          evapBay.translate(-0.78, 2.46, sideZ);
          louverParts.push(evapBay);
        }
        const filterLouversMerged = mergeStaticParts(louverParts);

        // Galvanized Grating Catwalk Platform Deck
        const deckBox = new THREE.BoxGeometry(2.26, 0.06, 2.66);
        applyBoxUVs(deckBox, 0.8);
        deckBox.translate(-1.02, 1.92, 0);

        // Yellow Safety Handrails & Access Ladder on Air Intake Filter House
        const railParts: THREE.BufferGeometry[] = [];
        const topRail = new THREE.BoxGeometry(2.28, 0.038, 0.038);
        topRail.translate(-1.02, 2.34, 1.32);
        railParts.push(topRail);
        const midRail = new THREE.BoxGeometry(2.28, 0.03, 0.03);
        midRail.translate(-1.02, 2.13, 1.32);
        railParts.push(midRail);
        for (const sx of [-2.12, -1.4, -0.68, 0.08]) {
          const post = new THREE.BoxGeometry(0.035, 0.44, 0.035);
          post.translate(sx, 2.13, 1.32);
          railParts.push(post);
        }
        for (const lx of [-1.72, -1.52]) {
          const lRail = new THREE.CylinderGeometry(0.02, 0.02, 2.8, 6);
          lRail.translate(lx, 0.75, 1.34);
          railParts.push(lRail);
        }
        for (let r = 0; r < 8; r++) {
          const rung = new THREE.CylinderGeometry(0.015, 0.015, 0.2, 6);
          rung.rotateZ(Math.PI / 2);
          rung.translate(-1.62, -0.45 + r * 0.34, 1.34);
          railParts.push(rung);
        }
        const filterRailsMerged = mergeStaticParts(railParts);

        return {
          casing,
          flangesGeo,
          cutEdgesGeo,
          rotor,
          bellmouthCone,
          filterHouseMerged,
          filterLouversMerged,
          filterDeckGeo: deckBox,
          filterRailsMerged,
        };
      }

      case 'combustor': {
        // Open-Front Sectioned Annular Combustor Casing + Rear Transition Spool
        const outerWall = createHorizontalLatheGeometry(
          [
            [-0.85, 0.51],
            [-0.65, 0.76],
            [-0.28, 0.87],
            [0.28, 0.87],
            [0.65, 0.76],
            [0.85, 0.59],
          ],
          segs,
          Math.PI * 0.48,
          Math.PI * 1.04,
        );
        const rearSpool = createHorizontalLatheGeometry(
          [
            [0.85, 0.57],
            [1.55, 0.57],
          ],
          segs,
          Math.PI * 0.52,
          Math.PI * 0.96,
        );
        const casing = mergeStaticParts([outerWall, rearSpool]);

        const { cutEdgesGeo } = createMergedFlangeAndBolts(
          [
            { x: -0.78, r: 0.55 },
            { x: 0.78, r: 0.58 },
          ],
          1.6,
          0.86,
          qualityMode,
          true,
        );

        // Dark heat-resistant combustion liner cans & perforated basket + Overhead Fuel Injector Tree
        const canParts: THREE.BufferGeometry[] = [];
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          if (i === 1 || i === 2) continue;
          const cy = Math.cos(a) * 0.62;
          const cz = Math.sin(a) * 0.62;
          const can = new THREE.CylinderGeometry(0.14, 0.16, 1.06, 12);
          can.rotateZ(Math.PI / 2);
          can.translate(0, cy, cz);
          canParts.push(can);
        }
        const fuelManifold = new THREE.TorusGeometry(0.84, 0.046, 10, 24);
        fuelManifold.rotateY(Math.PI / 2);
        fuelManifold.translate(-0.48, 0, 0);
        canParts.push(fuelManifold);

        // Overhead Fuel Injector Valve Tree + Ignition System Conduit (Ref Image 3)
        for (const vx of [-0.26, 0.0, 0.26]) {
          const vBoss = new THREE.CylinderGeometry(0.085, 0.11, 0.28, 10);
          vBoss.translate(vx, 0.95, 0);
          canParts.push(vBoss);

          const vWheel = new THREE.TorusGeometry(0.08, 0.015, 6, 12);
          vWheel.rotateX(Math.PI / 2);
          vWheel.translate(vx, 1.15, 0);
          canParts.push(vWheel);
        }
        const pressureGauge = new THREE.CylinderGeometry(0.072, 0.072, 0.036, 12);
        pressureGauge.rotateX(Math.PI / 2);
        pressureGauge.translate(-0.48, 1.06, 0.08);
        canParts.push(pressureGauge);

        const gaugeStem = new THREE.CylinderGeometry(0.018, 0.022, 0.22, 8);
        gaugeStem.translate(-0.48, 0.94, 0.04);
        canParts.push(gaugeStem);

        const igniterCurve = buildOrthogonalElbowCurve([
          [0.0, 1.12, 0],
          [0.44, 1.12, 0],
          [0.44, 0.78, 0],
        ]);
        canParts.push(new THREE.TubeGeometry(igniterCurve, 16, 0.036, 8, false));

        const cansMerged = mergeStaticParts(canParts);
        return { casing, cutEdgesGeo, cansMerged };
      }

      case 'gasTurbine': {
        // Double-walled Expanding Gas Turbine Cutaway Casing
        const outerWall = createHorizontalLatheGeometry(
          [
            [-0.88, 0.59],
            [-0.82, 0.62],
            [-0.45, 0.71],
            [-0.05, 0.81],
            [0.35, 0.91],
            [0.75, 1.01],
            [0.82, 0.95],
          ],
          segs,
          Math.PI * 0.52,
          Math.PI * 0.96,
        );
        const innerLiner = createHorizontalLatheGeometry(
          [
            [-0.86, 0.52],
            [-0.45, 0.62],
            [0.35, 0.83],
            [0.75, 0.93],
          ],
          segs,
          Math.PI * 0.52,
          Math.PI * 0.96,
        );
        const casing = mergeStaticParts([outerWall, innerLiner]);

        const { flangesGeo, cutEdgesGeo } = createMergedFlangeAndBolts(
          [
            { x: -0.82, r: 0.6 },
            { x: -0.42, r: 0.7 },
            { x: -0.02, r: 0.8 },
            { x: 0.38, r: 0.9 },
            { x: 0.74, r: 0.98 },
            { x: 1.75, r: 1.14 },
            { x: 2.78, r: 1.3 },
          ],
          1.6,
          0.92,
          qualityMode,
          true,
          [
            { x: -0.58, rOuter: 0.61, rInner: 0.3 },
            { x: -0.3, rOuter: 0.69, rInner: 0.3 },
            { x: -0.02, rOuter: 0.76, rInner: 0.3 },
            { x: 0.26, rOuter: 0.84, rInner: 0.3 },
            { x: 0.54, rOuter: 0.91, rInner: 0.3 },
          ],
        );

        const diffuserCone = createHorizontalLatheGeometry(
          [
            [0.75, 0.9],
            [1.45, 1.07],
            [2.15, 1.2],
            [2.82, 1.34],
          ],
          segs,
        );
        const diffuserParts: THREE.BufferGeometry[] = [diffuserCone];
        for (let s = 0; s < 6; s++) {
          const a = (s / 6) * Math.PI * 2;
          const strut = new THREE.BoxGeometry(0.45, 0.85, 0.05);
          strut.rotateX(a);
          strut.translate(1.05, 0, 0);
          diffuserParts.push(strut);
        }
        const diffuser = mergeStaticParts(diffuserParts);

        const rotor = createSculptedRotorGeometry(
          [
            { x: -0.72, rHub: 0.28, rTip: 0.54, blades: 24, twistRad: -0.35 },
            { x: -0.44, rHub: 0.27, rTip: 0.61, blades: 24, twistRad: -0.38 },
            { x: -0.16, rHub: 0.26, rTip: 0.68, blades: 22, twistRad: -0.41 },
            { x: 0.12, rHub: 0.25, rTip: 0.76, blades: 22, twistRad: -0.44 },
            { x: 0.4, rHub: 0.24, rTip: 0.84, blades: 20, twistRad: -0.47 },
            { x: 0.68, rHub: 0.22, rTip: 0.91, blades: 20, twistRad: -0.5 },
          ],
          qualityMode,
        );

        return { casing, flangesGeo, cutEdgesGeo, diffuser, rotor };
      }

      case 'hrsg': {
        // Multi-depth finned serpentine tube bundles (Superheater -> Evaporator -> Economizer)
        const buildSerpentineTubeBank = (xCenter: number) => {
          const tubes: THREE.BufferGeometry[] = [];
          const rows = qualityMode === 'high' ? 9 : 5;
          for (let r = 0; r < rows; r++) {
            const ty = 0.2 + r * (2.2 / rows);
            for (const tz of [0.88, 1.06]) {
              const t = new THREE.CylinderGeometry(0.048, 0.048, 0.78, 8);
              t.rotateZ(Math.PI / 2);
              t.translate(xCenter, ty, tz);
              tubes.push(t);

              if (qualityMode === 'high') {
                for (let fx = -0.26; fx <= 0.26; fx += 0.13) {
                  const fin = new THREE.CylinderGeometry(0.068, 0.068, 0.015, 8);
                  fin.rotateZ(Math.PI / 2);
                  fin.translate(xCenter + fx, ty, tz);
                  tubes.push(fin);
                }
              }
            }
            const bendSide = r % 2 === 0 ? 0.39 : -0.39;
            const uBend = new THREE.TorusGeometry(0.078, 0.042, 6, 10, Math.PI);
            uBend.rotateZ(bendSide > 0 ? -Math.PI / 2 : Math.PI / 2);
            uBend.translate(xCenter + bendSide, ty + 0.075, 1.06);
            tubes.push(uBend);
          }
          for (const hx of [xCenter - 0.4, xCenter + 0.4]) {
            const hdr = new THREE.CylinderGeometry(0.082, 0.082, 2.38, 10);
            hdr.translate(hx, 1.18, 1.02);
            tubes.push(hdr);
          }
          return mergeStaticParts(tubes);
        };
        const superheaterBank = buildSerpentineTubeBank(-1.05);
        const evaporatorBank = buildSerpentineTubeBank(-0.1);
        const economizerBank = buildSerpentineTubeBank(0.85);

        // Heavy I-Beam Structural Portal Frame + 4-Post X-Braced Lattice Stack Derrick + Tall Exhaust Stack (Ref Images 2 & 4)
        const structParts: THREE.BufferGeometry[] = [];
        for (const cx of [-1.58, -0.55, 0.45, 1.48]) {
          for (const cz of [-1.08, 1.08]) {
            const col = new THREE.BoxGeometry(0.13, 3.35, 0.15);
            col.translate(cx, 1.15, cz);
            structParts.push(col);
          }
        }
        // Horizontal portal tie beams along front bay
        for (const by of [0.1, 1.25, 2.58]) {
          const beam = new THREE.BoxGeometry(3.2, 0.1, 0.12);
          beam.translate(0, by, 1.08);
          structParts.push(beam);
        }

        // Tall Brushed-Steel Cylindrical Exhaust Stack + Circumferential Rib Rings + Flared Cap
        const stack = new THREE.CylinderGeometry(0.46, 0.56, 3.15, segs);
        stack.translate(1.4, 3.85, 0);
        structParts.push(stack);

        const stackCap = new THREE.CylinderGeometry(0.55, 0.46, 0.16, segs);
        stackCap.translate(1.4, 5.45, 0);
        structParts.push(stackCap);

        for (const ringY of [2.65, 3.35, 4.05, 4.75, 5.25]) {
          const band = new THREE.CylinderGeometry(0.54, 0.54, 0.06, segs);
          band.translate(1.4, ringY, 0);
          structParts.push(band);
        }

        // 4-Post Open Structural Steel Lattice Derrick cradling the lower/mid Exhaust Stack + Diagonal X-Braces
        for (const dx of [0.78, 2.02]) {
          for (const dz of [-0.62, 0.62]) {
            const derrickPost = new THREE.BoxGeometry(0.085, 3.9, 0.085);
            derrickPost.translate(dx, 1.95, dz);
            structParts.push(derrickPost);
          }
        }
        for (const gy of [1.2, 2.4, 3.7]) {
          const gFront = new THREE.BoxGeometry(1.26, 0.06, 0.06);
          gFront.translate(1.4, gy, 0.62);
          structParts.push(gFront);
          const gBack = new THREE.BoxGeometry(1.26, 0.06, 0.06);
          gBack.translate(1.4, gy, -0.62);
          structParts.push(gBack);
          const gSide = new THREE.BoxGeometry(0.06, 0.06, 1.26);
          gSide.translate(2.02, gy, 0);
          structParts.push(gSide);
        }
        pushXBracingStruts(structParts, 0.78, 2.02, 0.1, 2.4, 0.62, 0.042);
        pushXBracingStruts(structParts, 0.78, 2.02, 2.4, 3.7, 0.62, 0.042);

        const shNozzle = new THREE.CylinderGeometry(0.18, 0.22, 0.42, 12);
        shNozzle.translate(-1.05, 2.68, 0);
        structParts.push(shNozzle);

        for (const dx of [-0.45, 0.25]) {
          const dc = new THREE.CylinderGeometry(0.09, 0.09, 0.85, 10);
          dc.translate(dx, 2.65, 0.35);
          structParts.push(dc);
        }

        const econNozzle = new THREE.CylinderGeometry(0.16, 0.16, 0.35, 12);
        econNozzle.rotateX(Math.PI / 2);
        econNozzle.translate(0.85, 0.3, 1.05);
        structParts.push(econNozzle);

        const structureMerged = mergeStaticParts(structParts);

        // Corrugated Side/Rear Enclosure Box
        const shellBox = new THREE.BoxGeometry(3.22, 3.12, 1.98);
        applyBoxUVs(shellBox, 0.55);
        shellBox.translate(-0.02, 1.05, -0.06);

        // Galvanized Grating Catwalk Decks (2 tiers + inclined steel staircase)
        const gratingParts: THREE.BufferGeometry[] = [];
        const walk1 = new THREE.BoxGeometry(3.3, 0.08, 0.44);
        walk1.translate(0, 1.15, 1.3);
        gratingParts.push(walk1);
        const walk2 = new THREE.BoxGeometry(3.3, 0.08, 0.44);
        walk2.translate(0, 2.35, 1.3);
        gratingParts.push(walk2);

        // Inclined steel staircase ascending on front-right bay
        for (let s = 0; s < 6; s++) {
          const tread = new THREE.BoxGeometry(0.32, 0.04, 0.28);
          tread.translate(0.45 + s * 0.18, 0.05 + s * 0.19, 1.32);
          gratingParts.push(tread);
        }
        const gratingMerged = mergeStaticParts(gratingParts);

        // Yellow Safety Handrails, Inclined Stair Handrail & 360° Mid-Stack CEMS Catwalk Platform with Beacons
        const yellowParts: THREE.BufferGeometry[] = [];
        for (const wy of [1.15, 2.35]) {
          const rTop = new THREE.BoxGeometry(3.3, 0.04, 0.04);
          rTop.translate(0, wy + 0.42, 1.48);
          yellowParts.push(rTop);
          const rMid = new THREE.BoxGeometry(3.3, 0.03, 0.03);
          rMid.translate(0, wy + 0.22, 1.48);
          yellowParts.push(rMid);
        }
        const stackWalkway = new THREE.CylinderGeometry(0.8, 0.8, 0.06, 22);
        stackWalkway.translate(1.4, 3.82, 0);
        yellowParts.push(stackWalkway);

        const stackRailTop = new THREE.TorusGeometry(0.8, 0.025, 6, 22);
        stackRailTop.rotateX(Math.PI / 2);
        stackRailTop.translate(1.4, 4.18, 0);
        yellowParts.push(stackRailTop);

        const stackRailMid = new THREE.TorusGeometry(0.8, 0.02, 6, 22);
        stackRailMid.rotateX(Math.PI / 2);
        stackRailMid.translate(1.4, 4.0, 0);
        yellowParts.push(stackRailMid);

        for (let p = 0; p < 8; p++) {
          const a = (p / 8) * Math.PI * 2;
          const post = new THREE.CylinderGeometry(0.018, 0.018, 0.42, 6);
          post.translate(1.4 + Math.cos(a) * 0.78, 4.02, Math.sin(a) * 0.78);
          yellowParts.push(post);
        }

        for (const lx of [1.22, 1.44]) {
          const rail = new THREE.CylinderGeometry(0.022, 0.022, 3.4, 6);
          rail.translate(lx, 1.2, 1.5);
          yellowParts.push(rail);
        }
        for (let i = 0; i < 10; i++) {
          const rung = new THREE.CylinderGeometry(0.016, 0.016, 0.22, 6);
          rung.rotateZ(Math.PI / 2);
          rung.translate(1.33, -0.3 + i * 0.32, 1.5);
          yellowParts.push(rung);
        }
        const yellowMerged = mergeStaticParts(yellowParts);

        // Brushed-steel HP Steam Drum + twin safety relief stacks
        const drumParts: THREE.BufferGeometry[] = [];
        const drumCyl = createHorizontalLatheGeometry(
          [
            [-1.15, 0.14],
            [-0.95, 0.45],
            [0.65, 0.45],
            [0.85, 0.14],
          ],
          segs,
        );
        drumCyl.translate(0, 3.05, 0.35);
        drumParts.push(drumCyl);
        for (const rx of [-0.55, 0.25]) {
          const relief = new THREE.CylinderGeometry(0.055, 0.065, 0.42, 8);
          relief.translate(rx, 3.55, 0.35);
          drumParts.push(relief);
        }
        const steamDrum = mergeStaticParts(drumParts);

        return {
          superheaterBank,
          evaporatorBank,
          economizerBank,
          shellBox,
          gratingMerged,
          structureMerged,
          yellowMerged,
          steamDrum,
        };
      }

      case 'steamTurbine': {
        const cutawayStart = Math.PI * 0.52;
        const cutawayLen = Math.PI * 0.96;

        const lpOuter = createHorizontalLatheGeometry(
          [
            [-1.38, 0.38],
            [-1.32, 1.08],
            [-0.82, 0.94],
            [-0.32, 1.08],
            [-0.26, 0.4],
          ],
          segs,
          cutawayStart,
          cutawayLen,
        );
        const ipOuter = createHorizontalLatheGeometry(
          [
            [-0.14, 0.35],
            [-0.08, 0.64],
            [0.16, 0.76],
            [0.38, 0.88],
            [0.42, 0.38],
          ],
          segs,
          cutawayStart,
          cutawayLen,
        );
        const hpOuter = createHorizontalLatheGeometry(
          [
            [0.52, 0.33],
            [0.56, 0.66],
            [0.98, 0.56],
            [1.04, 0.33],
          ],
          segs,
          cutawayStart,
          cutawayLen,
        );

        const ghostFullCasing = createHorizontalLatheGeometry(
          [
            [-1.38, 0.36],
            [-1.32, 1.06],
            [-0.82, 0.92],
            [-0.32, 1.06],
            [-0.22, 0.42],
            [-0.08, 0.62],
            [0.38, 0.86],
            [0.48, 0.38],
            [0.56, 0.64],
            [0.98, 0.54],
            [1.04, 0.32],
          ],
          segs,
        );

        const hoodParts: THREE.BufferGeometry[] = [lpOuter, ipOuter, hpOuter];
        const rearLpHood = new THREE.BoxGeometry(1.16, 0.96, 0.68);
        rearLpHood.translate(-0.82, 0.66, -0.44);
        hoodParts.push(rearLpHood);

        for (const portX of [-1.12, -0.52]) {
          const portRing = new THREE.CylinderGeometry(0.18, 0.2, 0.1, 14);
          portRing.translate(portX, 1.16, -0.42);
          hoodParts.push(portRing);
        }
        const casing = mergeStaticParts(hoodParts);

        const innerShellParts: THREE.BufferGeometry[] = [];
        const hpInner = createHorizontalLatheGeometry(
          [
            [0.56, 0.54],
            [0.96, 0.46],
          ],
          segs,
          cutawayStart,
          cutawayLen,
        );
        innerShellParts.push(hpInner);

        const ipInner = createHorizontalLatheGeometry(
          [
            [-0.06, 0.52],
            [0.36, 0.76],
          ],
          segs,
          cutawayStart,
          cutawayLen,
        );
        innerShellParts.push(ipInner);

        for (const shroudX of [-1.24, -1.1, -0.96, -0.68, -0.54, -0.4]) {
          const rShroud = Math.abs(shroudX + 0.82) > 0.32 ? 0.98 : 0.82;
          const shroudArc = createHorizontalLatheGeometry(
            [
              [shroudX - 0.03, rShroud],
              [shroudX + 0.03, rShroud],
            ],
            segs,
            cutawayStart,
            cutawayLen,
          );
          innerShellParts.push(shroudArc);
        }
        const stInnerShells = mergeStaticParts(innerShellParts);

        const bedParts: THREE.BufferGeometry[] = [];
        const lpExhaustCradle = new THREE.BoxGeometry(1.28, 0.62, 1.65);
        lpExhaustCradle.translate(-0.82, -0.44, 0);
        bedParts.push(lpExhaustCradle);

        for (const ribX of [-1.32, -0.82, -0.32]) {
          const rib = new THREE.BoxGeometry(0.08, 0.48, 1.52);
          rib.translate(ribX, -0.34, 0);
          bedParts.push(rib);
        }
        for (const gussetZ of [-0.74, -0.25, 0.25, 0.74]) {
          const gusset = new THREE.BoxGeometry(1.22, 0.42, 0.06);
          gusset.translate(-0.82, -0.38, gussetZ);
          bedParts.push(gusset);
        }

        for (const pedX of [-1.46, -0.2, 0.47, 1.12]) {
          const pedBase = new THREE.BoxGeometry(0.24, 0.72, 0.72);
          pedBase.translate(pedX, -0.36, 0);
          bedParts.push(pedBase);

          const brgHousing = new THREE.CylinderGeometry(0.26, 0.28, 0.24, 14);
          brgHousing.rotateZ(Math.PI / 2);
          brgHousing.translate(pedX, 0, 0);
          bedParts.push(brgHousing);
        }
        const stBedplate = mergeStaticParts(bedParts);

        const crossoverParts: THREE.BufferGeometry[] = [];
        const crossoverCurve = buildOrthogonalElbowCurve([
          [0.16, 0.68, -0.18],
          [0.16, 2.08, -0.18],
          [-0.82, 2.08, -0.18],
          [-0.82, 0.88, -0.18],
        ]);
        crossoverParts.push(
          new THREE.TubeGeometry(
            crossoverCurve,
            qualityMode === 'high' ? 40 : 24,
            0.27,
            18,
            false,
          ),
        );

        for (const [cx, cy] of [
          [0.16, 0.96],
          [0.16, 1.48],
          [-0.82, 1.08],
          [-0.82, 1.52],
        ]) {
          const collar = new THREE.CylinderGeometry(0.34, 0.34, 0.09, 18);
          collar.translate(cx, cy, -0.18);
          crossoverParts.push(collar);
        }

        const jumperFront = buildOrthogonalElbowCurve([
          [0.82, 0.46, 0.42],
          [0.82, 1.24, 0.72],
          [-0.08, 1.24, 0.72],
          [-0.08, 0.38, 0.62],
        ]);
        crossoverParts.push(new THREE.TubeGeometry(jumperFront, 24, 0.048, 10, false));

        const jumperUnder = buildOrthogonalElbowCurve([
          [0.62, -0.18, 0.56],
          [0.62, -0.64, 0.78],
          [-0.52, -0.64, 0.78],
          [-0.52, -0.18, 0.64],
        ]);
        crossoverParts.push(new THREE.TubeGeometry(jumperUnder, 24, 0.044, 10, false));
        const stCrossoverAndPipes = mergeStaticParts(crossoverParts);

        const valveParts: THREE.BufferGeometry[] = [];
        const steamChestFront = new THREE.CylinderGeometry(0.17, 0.17, 1.15, 14);
        steamChestFront.rotateZ(Math.PI / 2);
        steamChestFront.translate(0.52, -0.06, 0.76);
        valveParts.push(steamChestFront);

        for (const vx of [0.22, 0.55, 0.88]) {
          const vBody = new THREE.CylinderGeometry(0.16, 0.18, 0.48, 14);
          vBody.translate(vx, 0.24, 0.76);
          valveParts.push(vBody);

          const vBonnet = new THREE.CylinderGeometry(0.21, 0.21, 0.07, 14);
          vBonnet.translate(vx, 0.5, 0.76);
          valveParts.push(vBonnet);

          for (const postZ of [0.66, 0.86]) {
            const post = new THREE.CylinderGeometry(0.022, 0.022, 0.34, 6);
            post.translate(vx, 0.68, postZ);
            valveParts.push(post);
          }
          const topRing = new THREE.TorusGeometry(0.12, 0.024, 6, 12);
          topRing.rotateX(Math.PI / 2);
          topRing.translate(vx, 0.85, 0.76);
          valveParts.push(topRing);
        }

        const govTower = new THREE.CylinderGeometry(0.12, 0.14, 1.25, 14);
        govTower.translate(0.45, 0.78, -0.68);
        valveParts.push(govTower);
        const govHead = new THREE.BoxGeometry(0.3, 0.32, 0.3);
        govHead.translate(0.45, 1.45, -0.68);
        valveParts.push(govHead);

        const hpAdmission = new THREE.CylinderGeometry(0.18, 0.22, 0.3, 12);
        hpAdmission.translate(0.65, 0.56, 0);
        valveParts.push(hpAdmission);

        const lpExhaustNozzle = new THREE.CylinderGeometry(0.22, 0.26, 0.3, 12);
        lpExhaustNozzle.translate(-0.65, 0.68, 0);
        valveParts.push(lpExhaustNozzle);

        const stValvesAndActuators = mergeStaticParts(valveParts);

        const { flangesGeo, cutEdgesGeo } = createMergedFlangeAndBolts(
          [
            { x: -1.32, r: 1.04 },
            { x: -0.32, r: 1.04 },
            { x: 0.12, r: 0.72 },
            { x: 0.38, r: 0.84 },
            { x: 0.58, r: 0.62 },
            { x: 0.96, r: 0.54 },
          ],
          2.35,
          1.02,
          qualityMode,
          true,
        );

        const rotor = createSculptedRotorGeometry(
          [
            { x: -1.26, rHub: 0.24, rTip: 0.98, blades: 28, twistRad: -0.48 },
            { x: -1.1, rHub: 0.26, rTip: 0.86, blades: 26, twistRad: -0.42 },
            { x: -0.94, rHub: 0.28, rTip: 0.74, blades: 24, twistRad: -0.36 },
            { x: -0.7, rHub: 0.28, rTip: 0.74, blades: 24, twistRad: 0.36 },
            { x: -0.54, rHub: 0.26, rTip: 0.86, blades: 26, twistRad: 0.42 },
            { x: -0.38, rHub: 0.24, rTip: 0.98, blades: 28, twistRad: 0.48 },
            { x: -0.04, rHub: 0.24, rTip: 0.52, blades: 24, twistRad: -0.32 },
            { x: 0.08, rHub: 0.24, rTip: 0.6, blades: 24, twistRad: -0.35 },
            { x: 0.21, rHub: 0.24, rTip: 0.68, blades: 22, twistRad: -0.38 },
            { x: 0.34, rHub: 0.24, rTip: 0.76, blades: 22, twistRad: -0.42 },
            { x: 0.58, rHub: 0.25, rTip: 0.52, blades: 26, twistRad: -0.3 },
            { x: 0.7, rHub: 0.25, rTip: 0.49, blades: 26, twistRad: -0.3 },
            { x: 0.82, rHub: 0.25, rTip: 0.46, blades: 26, twistRad: -0.28 },
            { x: 0.94, rHub: 0.25, rTip: 0.43, blades: 26, twistRad: -0.28 },
          ],
          qualityMode,
        );

        return {
          casing,
          ghostFullCasing,
          stInnerShells,
          stBedplate,
          stCrossoverAndPipes,
          stValvesAndActuators,
          flangesGeo,
          cutEdgesGeo,
          rotor,
        };
      }

      case 'generator': {
        const casing = createHorizontalLatheGeometry(
          [
            [-1.08, 0.34],
            [-0.95, 0.78],
            [-0.78, 0.86],
            [0.78, 0.86],
            [0.95, 0.78],
            [1.08, 0.34],
          ],
          segs,
          Math.PI * 0.38,
          Math.PI * 1.24,
        );
        const finParts: THREE.BufferGeometry[] = [];
        for (let i = -5; i <= 5; i++) {
          const fin = new THREE.CylinderGeometry(0.91, 0.91, 0.04, segs);
          fin.rotateZ(Math.PI / 2);
          fin.translate(i * 0.14, 0, 0);
          finParts.push(fin);
        }
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          const bar = new THREE.BoxGeometry(1.55, 0.06, 0.06);
          bar.translate(0, Math.cos(a) * 0.88, Math.sin(a) * 0.88);
          finParts.push(bar);
        }
        const termBox = new THREE.BoxGeometry(0.78, 0.62, 0.45);
        termBox.translate(0, 0.18, 0.96);
        finParts.push(termBox);

        const topCooler = new THREE.BoxGeometry(1.25, 0.24, 0.95);
        topCooler.translate(0, 0.92, 0);
        finParts.push(topCooler);

        for (const fx of [-0.68, 0.68]) {
          const foot = new THREE.BoxGeometry(0.28, 0.45, 1.85);
          foot.translate(fx, -0.58, 0);
          finParts.push(foot);
        }
        const finsMerged = mergeStaticParts(finParts);

        const rotor = createSculptedRotorGeometry(
          [
            { x: -0.65, rHub: 0.34, rTip: 0.72, blades: 12, twistRad: 0, chord: 0.14 },
            { x: -0.22, rHub: 0.36, rTip: 0.74, blades: 12, twistRad: 0, chord: 0.14 },
            { x: 0.22, rHub: 0.36, rTip: 0.74, blades: 12, twistRad: 0, chord: 0.14 },
            { x: 0.65, rHub: 0.34, rTip: 0.72, blades: 12, twistRad: 0, chord: 0.14 },
          ],
          qualityMode,
        );

        return { casing, finsMerged, rotor };
      }

      case 'condenser': {
        const casing = createHorizontalLatheGeometry(
          [
            [-1.44, 0.18],
            [-1.26, 0.74],
            [-0.98, 0.78],
            [0.98, 0.78],
            [1.26, 0.74],
            [1.44, 0.18],
          ],
          segs,
        );
        const ribParts: THREE.BufferGeometry[] = [];
        for (const rx of [-1.05, -0.52, 0, 0.52, 1.05]) {
          const rib = new THREE.CylinderGeometry(0.83, 0.83, 0.06, segs);
          rib.rotateZ(Math.PI / 2);
          rib.translate(rx, 0, 0);
          ribParts.push(rib);
        }
        for (const sx of [-0.82, 0.82]) {
          const saddle = new THREE.BoxGeometry(0.28, 0.55, 1.55);
          saddle.translate(sx, -0.52, 0);
          ribParts.push(saddle);
        }
        const mainDome = new THREE.CylinderGeometry(0.34, 0.48, 0.55, 16);
        mainDome.translate(-0.65, 0.7, 0);
        ribParts.push(mainDome);

        for (const dx of [-0.1, 0.38, 0.82]) {
          const auxBoss = new THREE.CylinderGeometry(0.14, 0.18, 0.36, 12);
          auxBoss.translate(dx, 0.78, 0);
          ribParts.push(auxBoss);
        }

        const hotwellNozzle = new THREE.CylinderGeometry(0.18, 0.22, 0.28, 12);
        hotwellNozzle.rotateZ(Math.PI / 2);
        hotwellNozzle.translate(1.25, 0, 0);
        ribParts.push(hotwellNozzle);

        const ribsMerged = mergeStaticParts(ribParts);
        return { casing, ribsMerged };
      }

      case 'pump': {
        const pumpBody = createHorizontalLatheGeometry(
          [
            [-0.72, 0.22],
            [-0.58, 0.42],
            [-0.1, 0.42],
            [-0.04, 0.16],
          ],
          segs,
        );
        const motorParts: THREE.BufferGeometry[] = [];
        const motorCore = createHorizontalLatheGeometry(
          [
            [0.12, 0.18],
            [0.18, 0.36],
            [0.72, 0.36],
            [0.8, 0.2],
          ],
          segs,
        );
        motorParts.push(motorCore);

        for (let f = 0; f < 6; f++) {
          const mFin = new THREE.CylinderGeometry(0.39, 0.39, 0.03, 16);
          mFin.rotateZ(Math.PI / 2);
          mFin.translate(0.22 + f * 0.09, 0, 0);
          motorParts.push(mFin);
        }
        const motorBody = mergeStaticParts(motorParts);

        const rotor = createSculptedRotorGeometry(
          [
            { x: -0.45, rHub: 0.11, rTip: 0.33, blades: 12, twistRad: 0.35 },
            { x: -0.25, rHub: 0.11, rTip: 0.33, blades: 12, twistRad: 0.35 },
          ],
          qualityMode,
        );
        return { pumpBody, motorBody, rotor };
      }
    }
  }, [meta.id, segs, qualityMode]);

  useEffect(() => {
    return () => {
      Object.values(geometries).forEach((g) => {
        if (g instanceof THREE.BufferGeometry) g.dispose();
      });
    };
  }, [geometries]);

  const renderIndustrialAsset = () => {
    switch (meta.id) {
      case 'compressor': {
        return (
          <group>
            <ConcreteFoundation width={2.55} depth={2.25} theme={theme} />
            <mesh castShadow receiveShadow geometry={geometries.casing}>
              <meshStandardMaterial {...getCasingMaterialProps('#586370')} />
            </mesh>
            <mesh castShadow geometry={geometries.flangesGeo}>
              <meshStandardMaterial
                map={textures.machinedSteelMap}
                color={isSelected ? TEAL_ACCENT : '#d2dbe3'}
                metalness={0.88}
                roughness={0.2}
                wireframe={isXray}
              />
            </mesh>
            <mesh geometry={geometries.cutEdgesGeo}>
              <meshStandardMaterial
                color="#eef2f6"
                metalness={0.92}
                roughness={0.14}
                wireframe={isXray}
              />
            </mesh>
            <mesh geometry={geometries.bellmouthCone}>
              <meshStandardMaterial
                color="#1565a8"
                emissive="#0d477a"
                emissiveIntensity={0.22}
                metalness={0.74}
                roughness={0.22}
              />
            </mesh>
            <mesh castShadow receiveShadow geometry={geometries.filterHouseMerged}>
              <meshStandardMaterial
                map={textures.corrugatedCladdingMap}
                bumpMap={textures.corrugatedCladdingBump}
                bumpScale={0.015}
                color="#cfd6de"
                metalness={0.58}
                roughness={0.38}
                wireframe={isXray}
                transparent
                opacity={isXray ? 0.3 : 0.96}
              />
            </mesh>
            <mesh castShadow receiveShadow geometry={geometries.filterLouversMerged}>
              <meshStandardMaterial
                map={textures.louverGrilleMap}
                bumpMap={textures.louverGrilleBump}
                bumpScale={0.018}
                color="#ffffff"
                metalness={0.48}
                roughness={0.45}
                wireframe={isXray}
              />
            </mesh>
            <mesh receiveShadow geometry={geometries.filterDeckGeo}>
              <meshStandardMaterial
                map={textures.gratingMap}
                bumpMap={textures.gratingBump}
                bumpScale={0.012}
                color="#cbd5e1"
                metalness={0.62}
                roughness={0.38}
              />
            </mesh>
            <mesh geometry={geometries.filterRailsMerged}>
              <meshStandardMaterial color="#e0a419" metalness={0.42} roughness={0.34} />
            </mesh>
            <group ref={rotorRef}>
              <mesh geometry={geometries.rotor}>
                <meshStandardMaterial
                  map={textures.machinedSteelMap}
                  color="#eef2f6"
                  metalness={0.92}
                  roughness={0.16}
                />
              </mesh>
            </group>
          </group>
        );
      }

      case 'combustor': {
        return (
          <group>
            <ConcreteFoundation width={2.05} depth={1.95} theme={theme} />
            <mesh castShadow receiveShadow geometry={geometries.casing}>
              <meshStandardMaterial {...getCasingMaterialProps('#5c483d')} />
            </mesh>
            <mesh geometry={geometries.cutEdgesGeo}>
              <meshStandardMaterial
                color="#eef2f6"
                metalness={0.92}
                roughness={0.14}
                wireframe={isXray}
              />
            </mesh>
            <mesh castShadow geometry={geometries.cansMerged}>
              <meshStandardMaterial
                map={textures.castIronMap}
                color="#4d3124"
                emissive={combustorGlow.emissiveColorHex}
                emissiveIntensity={combustorGlow.emissiveIntensity * 0.26}
                metalness={0.68}
                roughness={0.32}
                wireframe={isXray}
              />
            </mesh>
            <CombustorFlameCore glow={combustorGlow} />
            <pointLight
              position={[0, 0.35, 0.35]}
              color={combustorGlow.emissiveColorHex}
              intensity={combustorGlow.pointLightIntensity}
              distance={6.0}
              decay={2}
            />
          </group>
        );
      }

      case 'gasTurbine': {
        return (
          <group>
            <ConcreteFoundation width={4.3} depth={2.3} theme={theme} />
            <mesh castShadow receiveShadow geometry={geometries.casing}>
              <meshStandardMaterial {...getCasingMaterialProps('#586370')} />
            </mesh>
            <mesh castShadow geometry={geometries.flangesGeo}>
              <meshStandardMaterial
                map={textures.machinedSteelMap}
                color={isSelected ? TEAL_ACCENT : '#d2dbe3'}
                metalness={0.9}
                roughness={0.18}
                wireframe={isXray}
              />
            </mesh>
            <mesh geometry={geometries.cutEdgesGeo}>
              <meshStandardMaterial
                color="#eef2f6"
                metalness={0.92}
                roughness={0.14}
                wireframe={isXray}
              />
            </mesh>
            <mesh castShadow receiveShadow geometry={geometries.diffuser}>
              <meshStandardMaterial
                map={textures.aluminumCladdingMap}
                bumpMap={textures.aluminumCladdingBump}
                bumpScale={0.012}
                color="#9ca6b2"
                metalness={0.78}
                roughness={0.32}
                wireframe={isXray}
                transparent
                opacity={isXray ? 0.32 : 0.92}
              />
            </mesh>
            <group ref={rotorRef}>
              <mesh geometry={geometries.rotor}>
                <meshStandardMaterial
                  map={textures.machinedSteelMap}
                  color="#ece7df"
                  emissive="#c2410c"
                  emissiveIntensity={0.18}
                  metalness={0.9}
                  roughness={0.18}
                />
              </mesh>
            </group>
          </group>
        );
      }

      case 'hrsg': {
        return (
          <group>
            <ConcreteFoundation width={4.0} depth={3.0} theme={theme} />
            <mesh castShadow receiveShadow geometry={geometries.shellBox}>
              <meshStandardMaterial
                map={textures.corrugatedCladdingMap}
                bumpMap={textures.corrugatedCladdingBump}
                bumpScale={0.015}
                color={isTempMode ? colorHex : '#8893a0'}
                emissive={isSelected ? SELECT_GLOW : isTempMode ? colorHex : '#000000'}
                emissiveIntensity={isSelected ? 0.12 : isTempMode ? 0.26 : 0.0}
                metalness={0.58}
                roughness={0.4}
                wireframe={isXray}
                transparent
                opacity={isXray ? 0.28 : 0.96}
              />
            </mesh>

            {!isXray && <HrsgThermalBackdrop banks={hrsgTubeBanks} />}

            <mesh geometry={geometries.superheaterBank}>
              <meshStandardMaterial
                map={textures.machinedSteelMap}
                color={
                  isTempMode
                    ? hrsgTubeBanks.superheaterColorHex
                    : new THREE.Color(hrsgTubeBanks.superheaterColorHex)
                        .lerp(new THREE.Color('#8f4c38'), 0.35)
                        .getStyle()
                }
                emissive={hrsgTubeBanks.superheaterColorHex}
                emissiveIntensity={hrsgTubeBanks.superheaterGlow * 0.44}
                metalness={0.78}
                roughness={0.26}
              />
            </mesh>
            <mesh geometry={geometries.evaporatorBank}>
              <meshStandardMaterial
                map={textures.machinedSteelMap}
                color={
                  isTempMode
                    ? hrsgTubeBanks.evaporatorColorHex
                    : new THREE.Color(hrsgTubeBanks.evaporatorColorHex)
                        .lerp(new THREE.Color('#7a6c58'), 0.36)
                        .getStyle()
                }
                emissive={hrsgTubeBanks.evaporatorColorHex}
                emissiveIntensity={hrsgTubeBanks.evaporatorGlow * 0.4}
                metalness={0.78}
                roughness={0.26}
              />
            </mesh>
            <mesh geometry={geometries.economizerBank}>
              <meshStandardMaterial
                map={textures.machinedSteelMap}
                color={
                  isTempMode
                    ? hrsgTubeBanks.economizerColorHex
                    : new THREE.Color(hrsgTubeBanks.economizerColorHex)
                        .lerp(new THREE.Color('#4b6778'), 0.38)
                        .getStyle()
                }
                emissive={hrsgTubeBanks.economizerColorHex}
                emissiveIntensity={hrsgTubeBanks.economizerGlow * 0.36}
                metalness={0.78}
                roughness={0.26}
              />
            </mesh>

            <mesh castShadow receiveShadow geometry={geometries.steamDrum}>
              <meshStandardMaterial
                map={textures.aluminumCladdingMap}
                bumpMap={textures.aluminumCladdingBump}
                bumpScale={0.012}
                color="#dce3ec"
                metalness={0.82}
                roughness={0.22}
                wireframe={isXray}
              />
            </mesh>

            <mesh receiveShadow geometry={geometries.gratingMerged}>
              <meshStandardMaterial
                map={textures.gratingMap}
                bumpMap={textures.gratingBump}
                bumpScale={0.012}
                color="#cbd5e1"
                metalness={0.65}
                roughness={0.36}
              />
            </mesh>

            <mesh castShadow receiveShadow geometry={geometries.structureMerged}>
              <meshStandardMaterial
                map={textures.machinedSteelMap}
                bumpMap={textures.machinedSteelBump}
                bumpScale={0.01}
                color="#aeb8c4"
                metalness={0.78}
                roughness={0.28}
                wireframe={isXray}
              />
            </mesh>

            <mesh castShadow geometry={geometries.yellowMerged}>
              <meshStandardMaterial color="#e0a419" metalness={0.42} roughness={0.32} />
            </mesh>
          </group>
        );
      }

      case 'steamTurbine': {
        return (
          <group>
            <ConcreteFoundation width={2.9} depth={2.3} theme={theme} />
            <mesh
              castShadow={!isXray}
              receiveShadow
              geometry={isXray ? geometries.ghostFullCasing : geometries.casing}
            >
              <meshStandardMaterial {...getCasingMaterialProps('#636e7b')} />
            </mesh>

            <mesh geometry={geometries.cutEdgesGeo}>
              <meshStandardMaterial
                color="#eef2f6"
                metalness={0.92}
                roughness={0.14}
                wireframe={isXray}
              />
            </mesh>

            <mesh castShadow={!isXray} geometry={geometries.stInnerShells}>
              <meshStandardMaterial
                map={textures.castIronMap}
                color={isTempMode ? colorHex : '#c46d3b'}
                emissive={isSelected ? SELECT_GLOW : '#7c2d12'}
                emissiveIntensity={isSelected ? 0.14 : 0.16}
                metalness={0.68}
                roughness={0.28}
                transparent={isXray}
                opacity={isXray ? 0.34 : 1}
                side={THREE.DoubleSide}
              />
            </mesh>

            <mesh castShadow receiveShadow geometry={geometries.stBedplate}>
              <meshStandardMaterial
                map={textures.castIronMap}
                bumpMap={textures.castIronBump}
                bumpScale={0.012}
                color="#49535e"
                metalness={0.8}
                roughness={0.34}
                transparent={isXray}
                opacity={isXray ? 0.38 : 1}
              />
            </mesh>

            <mesh castShadow={!isXray} geometry={geometries.stCrossoverAndPipes}>
              <meshStandardMaterial
                map={textures.machinedSteelMap}
                color={
                  isTempMode ? colorHex : isXray ? '#bae6fd' : '#c99374'
                }
                metalness={isXray ? 0.25 : 0.8}
                roughness={0.22}
                transparent={isXray}
                opacity={isXray ? 0.36 : 1}
              />
            </mesh>

            <mesh castShadow={!isXray} geometry={geometries.stValvesAndActuators}>
              <meshStandardMaterial
                map={textures.machinedSteelMap}
                color="#dce3ec"
                metalness={0.62}
                roughness={0.24}
                transparent={isXray}
                opacity={isXray ? 0.44 : 1}
              />
            </mesh>

            <mesh castShadow={!isXray} geometry={geometries.flangesGeo}>
              <meshStandardMaterial
                color="#cbd5e1"
                metalness={0.88}
                roughness={0.2}
                transparent={isXray}
                opacity={isXray ? 0.35 : 1}
              />
            </mesh>

            <group ref={rotorRef}>
              <mesh geometry={geometries.rotor}>
                <meshStandardMaterial
                  map={textures.machinedSteelMap}
                  color="#eef2f6"
                  emissive="#b45309"
                  emissiveIntensity={0.14}
                  metalness={0.94}
                  roughness={0.14}
                />
              </mesh>
            </group>
          </group>
        );
      }

      case 'generator': {
        return (
          <group>
            <ConcreteFoundation width={2.45} depth={2.15} theme={theme} />
            <mesh castShadow receiveShadow geometry={geometries.casing}>
              <meshStandardMaterial {...getCasingMaterialProps('#254876')} />
            </mesh>
            <mesh castShadow geometry={geometries.finsMerged}>
              <meshStandardMaterial
                map={textures.machinedSteelMap}
                color={isSelected ? '#2dd4bf' : '#315d94'}
                metalness={0.72}
                roughness={0.3}
                wireframe={isXray}
              />
            </mesh>
            <group ref={rotorRef}>
              <mesh geometry={geometries.rotor}>
                <meshStandardMaterial
                  color="#d97706"
                  emissive="#92400e"
                  emissiveIntensity={0.18}
                  metalness={0.86}
                  roughness={0.22}
                />
              </mesh>
            </group>
          </group>
        );
      }

      case 'condenser': {
        return (
          <group>
            <ConcreteFoundation width={3.0} depth={1.95} yOffset={-0.42} theme={theme} />
            <mesh castShadow receiveShadow geometry={geometries.casing}>
              <meshStandardMaterial
                map={textures.aluminumCladdingMap}
                bumpMap={textures.aluminumCladdingBump}
                bumpScale={0.015}
                color={isXray ? '#bae6fd' : isTempMode ? colorHex : '#b8c2cc'}
                emissive={isSelected ? SELECT_GLOW : '#000000'}
                emissiveIntensity={isSelected ? 0.14 : 0}
                metalness={0.76}
                roughness={0.28}
                wireframe={isXray}
                transparent={isXray}
                opacity={isXray ? 0.34 : 1}
              />
            </mesh>
            <mesh castShadow geometry={geometries.ribsMerged}>
              <meshStandardMaterial
                color={isSelected ? SELECT_GLOW : '#64748b'}
                metalness={0.78}
                roughness={0.28}
                wireframe={isXray}
              />
            </mesh>
          </group>
        );
      }

      case 'pump': {
        return (
          <group>
            <ConcreteFoundation width={1.95} depth={1.35} yOffset={-0.42} theme={theme} />
            <mesh castShadow receiveShadow geometry={geometries.pumpBody}>
              <meshStandardMaterial {...getCasingMaterialProps('#26538d')} />
            </mesh>
            <mesh castShadow position={[-0.35, 0.38, 0]}>
              <cylinderGeometry args={[0.14, 0.16, 0.28, 12]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.84} roughness={0.22} />
            </mesh>
            <mesh castShadow receiveShadow geometry={geometries.motorBody}>
              <meshStandardMaterial
                map={textures.castIronMap}
                color="#25303d"
                metalness={0.74}
                roughness={0.3}
                wireframe={isXray}
              />
            </mesh>
            <mesh position={[0.04, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.16, 0.16, 0.24, 12]} />
              <meshStandardMaterial color="#e0a419" metalness={0.48} roughness={0.34} />
            </mesh>
            <group ref={rotorRef}>
              <mesh geometry={geometries.rotor}>
                <meshStandardMaterial color="#e2e8f0" metalness={0.88} roughness={0.18} />
              </mesh>
            </group>
          </group>
        );
      }
    }
  };

  const pinOffsetMap: Record<ComponentMeta['id'], [number, number, number]> = {
    steamTurbine: [-0.1, 2.05, 0.2],
    generator: [0, 1.65, 0.2],
    compressor: [-0.2, 2.15, 0.2],
    combustor: [0, 1.38, 0.2],
    gasTurbine: [0.2, 1.75, 0.2],
    hrsg: [0, 3.35, 0.35],
    condenser: [0, 1.25, 0.4],
    pump: [0, 1.05, 0.4],
  };

  return (
    <group
      position={position}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      {renderIndustrialAsset()}
      {isSelected && (
        <mesh position={[0, -0.78, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.28, 1.48, 36]} />
          <meshBasicMaterial color={TEAL_ACCENT} side={THREE.DoubleSide} />
        </mesh>
      )}
      {labelMode === 'pins' && (
        <Html position={pinOffsetMap[meta.id]} center zIndexRange={[4, 12]}>
          <button
            type="button"
            tabIndex={-1}
            className={`anchor-pin ${isSelected ? 'anchor-pin-active' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              onSelect();
            }}
            title={label}
          >
            <span className="anchor-pin-num">{componentIndex}</span>
            <span className="anchor-pin-name">{label}</span>
          </button>
        </Html>
      )}
    </group>
  );
};

/**
 * Merged Industrial Balance-of-Plant Environment (Ref Images 1–5):
 * - Hyperbolic Cooling Tower with 32 diagonal V-strut columns & green CW loop piping
 * - Domed Natural Gas Fuel Storage Tank + crown handrail + yellow gas supply pipeline
 * - Elevated Galvanized-Grating GTCC Mezzanine Deck with yellow handrails & under-deck manifolds
 * - Olive-slate Step-Up Transformer with radiator fins, 3 brown multi-shed porcelain HV bushings & Control Panel
 * - True Open-Truss Lattice HV Transmission Pylon with 4-tier X-bracing, crossarms & insulator strings
 */
export const OptionalPlantScenery: React.FC<{ theme?: ThemeMode }> = ({
  theme = 'light',
}) => {
  const textures = useMemo(() => getProceduralTextures(), []);

  const mergedScenery = useMemo(() => {
    const concreteParts: THREE.BufferGeometry[] = [];
    const steelParts: THREE.BufferGeometry[] = [];
    const gratingParts: THREE.BufferGeometry[] = [];
    const transformerParts: THREE.BufferGeometry[] = [];
    const porcelainParts: THREE.BufferGeometry[] = [];
    const greenPipeParts: THREE.BufferGeometry[] = [];
    const yellowPipeParts: THREE.BufferGeometry[] = [];

    // 1. Hyperbolic Natural-Draft Cooling Tower at [-12.2, 0, 2.5] with 32 V-Strut Colonnade
    const basin = new THREE.CylinderGeometry(1.88, 1.98, 0.32, 28);
    basin.translate(-12.2, -0.14, 2.5);
    concreteParts.push(basin);

    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const sx = -12.2 + Math.cos(a) * 1.72;
      const sz = 2.5 + Math.sin(a) * 1.72;
      for (const tilt of [-0.34, 0.34]) {
        const strut = new THREE.CylinderGeometry(0.036, 0.044, 0.58, 6);
        strut.rotateZ(tilt * Math.sin(a));
        strut.rotateX(tilt * Math.cos(a));
        strut.translate(sx, 0.22, sz);
        concreteParts.push(strut);
      }
    }

    const towerPts: THREE.Vector2[] = [
      [1.68, 0.42],
      [1.38, 1.05],
      [1.14, 1.75],
      [1.04, 2.35],
      [1.12, 2.85],
      [1.24, 3.22],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const towerShell = new THREE.LatheGeometry(towerPts, 28);
    towerShell.translate(-12.2, 0, 2.5);
    concreteParts.push(towerShell);

    const towerRim = new THREE.TorusGeometry(1.24, 0.05, 8, 28);
    towerRim.rotateX(Math.PI / 2);
    towerRim.translate(-12.2, 3.22, 2.5);
    concreteParts.push(towerRim);

    for (const pz of [2.18, 2.82]) {
      const cwPipe = new THREE.CylinderGeometry(0.095, 0.095, 2.75, 12);
      cwPipe.rotateZ(Math.PI / 2);
      cwPipe.translate(-10.4, 0.25, pz);
      greenPipeParts.push(cwPipe);
    }

    // 2. Natural Gas Fuel Storage Tank at [1.4, 0, -4.1]
    const tankPad = new THREE.CylinderGeometry(1.35, 1.42, 0.22, 24);
    tankPad.translate(1.4, -0.18, -4.1);
    concreteParts.push(tankPad);

    const tankBody = new THREE.CylinderGeometry(1.12, 1.12, 2.1, 24);
    tankBody.translate(1.4, 0.95, -4.1);
    steelParts.push(tankBody);

    const tankDome = new THREE.SphereGeometry(
      1.12,
      24,
      12,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.38,
    );
    tankDome.scale(1, 0.42, 1);
    tankDome.translate(1.4, 1.98, -4.1);
    steelParts.push(tankDome);

    const tankCrownRail = new THREE.TorusGeometry(1.06, 0.025, 6, 24);
    tankCrownRail.rotateX(Math.PI / 2);
    tankCrownRail.translate(1.4, 2.15, -4.1);
    yellowPipeParts.push(tankCrownRail);

    const fuelCurve = buildOrthogonalElbowCurve([
      [1.4, 0.45, -3.0],
      [0.32, 0.45, -3.0],
      [0.32, 0.45, -1.65],
      [0.32, 1.38, -1.65],
      [0.32, 1.38, -0.8],
    ]);
    yellowPipeParts.push(new THREE.TubeGeometry(fuelCurve, 24, 0.065, 10, false));

    // 3. Elevated Galvanized-Grating GTCC Mezzanine Deck + Handrails + Aux Piping
    const mezzDeck = new THREE.BoxGeometry(7.6, 0.08, 2.55);
    mezzDeck.translate(0.9, -0.42, -0.8);
    gratingParts.push(mezzDeck);

    const auxManifold = new THREE.CylinderGeometry(0.11, 0.11, 6.8, 12);
    auxManifold.rotateZ(Math.PI / 2);
    auxManifold.translate(0.9, -0.62, 0.56);
    steelParts.push(auxManifold);

    for (const branchX of [-1.8, -0.4, 0.8, 2.4, 3.8]) {
      const collar = new THREE.CylinderGeometry(0.15, 0.15, 0.08, 12);
      collar.rotateZ(Math.PI / 2);
      collar.translate(branchX, -0.62, 0.56);
      steelParts.push(collar);
    }

    for (const railY of [-0.05, -0.22]) {
      const frontRail = new THREE.BoxGeometry(7.6, 0.035, 0.035);
      frontRail.translate(0.9, railY, 0.46);
      yellowPipeParts.push(frontRail);

      const backRail = new THREE.BoxGeometry(7.6, 0.035, 0.035);
      backRail.translate(0.9, railY, -2.06);
      yellowPipeParts.push(backRail);
    }
    for (let px = -2.8; px <= 4.6; px += 0.92) {
      const postF = new THREE.BoxGeometry(0.035, 0.42, 0.035);
      postF.translate(px, -0.2, 0.46);
      yellowPipeParts.push(postF);
    }

    // 4. Step-Up Transformer (Olive Slate), 3 Glazed Porcelain HV Bushings, Control Panel & Open-Truss HV Pylon
    const transPad = new THREE.BoxGeometry(1.9, 0.22, 1.6);
    transPad.translate(-5.2, -0.18, -3.6);
    concreteParts.push(transPad);

    const transTank = new THREE.BoxGeometry(1.25, 1.18, 0.96);
    transTank.translate(-5.2, 0.48, -3.6);
    transformerParts.push(transTank);

    const conservatorDrum = new THREE.CylinderGeometry(0.18, 0.18, 1.1, 14);
    conservatorDrum.rotateZ(Math.PI / 2);
    conservatorDrum.translate(-5.2, 1.24, -4.02);
    transformerParts.push(conservatorDrum);

    for (let r = -4; r <= 4; r++) {
      const radFin = new THREE.BoxGeometry(0.035, 0.92, 1.16);
      radFin.translate(-5.2 + r * 0.135, 0.46, -3.6);
      transformerParts.push(radFin);
    }

    for (const bx of [-5.55, -5.2, -4.85]) {
      const bushCore = new THREE.CylinderGeometry(0.045, 0.065, 0.56, 10);
      bushCore.translate(bx, 1.32, -3.52);
      porcelainParts.push(bushCore);
      for (let s = 0; s < 5; s++) {
        const shed = new THREE.CylinderGeometry(0.1, 0.12, 0.035, 10);
        shed.translate(bx, 1.12 + s * 0.1, -3.52);
        porcelainParts.push(shed);
      }
    }

    const ctrlPanel = new THREE.BoxGeometry(0.62, 0.88, 0.42);
    ctrlPanel.translate(-3.9, 0.25, -2.4);
    steelParts.push(ctrlPanel);

    const powerCableCurve = buildOrthogonalElbowCurve([
      [-5.2, 0.35, -1.55],
      [-3.9, 0.35, -1.55],
      [-3.9, 0.35, -3.6],
      [-4.55, 0.35, -3.6],
    ]);
    yellowPipeParts.push(new THREE.TubeGeometry(powerCableCurve, 20, 0.055, 8, false));

    // True Open-Truss Lattice HV Transmission Pylon at [-5.2, *, -5.6]
    const px0 = -5.2;
    const pz0 = -5.6;
    const tiers = [
      { y1: -0.25, r1: 0.72, y2: 1.05, r2: 0.52 },
      { y1: 1.05, r1: 0.52, y2: 2.35, r2: 0.36 },
      { y1: 2.35, r1: 0.36, y2: 3.65, r2: 0.22 },
      { y1: 3.65, r1: 0.22, y2: 4.55, r2: 0.12 },
    ];
    for (const tier of tiers) {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const p1 = new THREE.Vector3(px0 + sx * tier.r1, tier.y1, pz0 + sz * tier.r1);
          const p2 = new THREE.Vector3(px0 + sx * tier.r2, tier.y2, pz0 + sz * tier.r2);
          const legVec = p2.clone().sub(p1);
          const leg = new THREE.CylinderGeometry(0.032, 0.038, legVec.length(), 6);
          const q = new THREE.Quaternion().setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            legVec.clone().normalize(),
          );
          leg.applyQuaternion(q);
          leg.translate(
            (p1.x + p2.x) * 0.5,
            (p1.y + p2.y) * 0.5,
            (p1.z + p2.z) * 0.5,
          );
          steelParts.push(leg);
        }
      }
      // Horizontal perimeter girt + front X-brace
      const girtF = new THREE.BoxGeometry(tier.r2 * 2, 0.04, 0.04);
      girtF.translate(px0, tier.y2, pz0 + tier.r2);
      steelParts.push(girtF);
      const girtB = new THREE.BoxGeometry(tier.r2 * 2, 0.04, 0.04);
      girtB.translate(px0, tier.y2, pz0 - tier.r2);
      steelParts.push(girtB);
      pushXBracingStruts(
        steelParts,
        px0 - tier.r1,
        px0 + tier.r1,
        tier.y1,
        tier.y2,
        pz0 + tier.r2,
        0.028,
      );
    }
    const arm1 = new THREE.BoxGeometry(2.6, 0.1, 0.1);
    arm1.translate(px0, 3.25, pz0);
    steelParts.push(arm1);
    const arm2 = new THREE.BoxGeometry(1.9, 0.09, 0.09);
    arm2.translate(px0, 4.05, pz0);
    steelParts.push(arm2);

    for (const ix of [-6.35, -4.05]) {
      const ins = new THREE.CylinderGeometry(0.03, 0.03, 0.32, 6);
      ins.translate(ix, 3.06, pz0);
      porcelainParts.push(ins);
    }

    // 3 Sagging HV Catenary Conductors from Step-Up Transformer Bushings -> Pylon Crossarm
    const hvSpans: [[number, number, number], [number, number, number]][] = [
      [
        [-5.55, 1.58, -3.52],
        [-6.05, 3.22, -5.6],
      ],
      [
        [-5.2, 1.58, -3.52],
        [-5.2, 3.22, -5.6],
      ],
      [
        [-4.85, 1.58, -3.52],
        [-4.35, 3.22, -5.6],
      ],
    ];
    for (const [start, end] of hvSpans) {
      const mid: [number, number, number] = [
        (start[0] + end[0]) * 0.5,
        Math.min(start[1], end[1]) - 0.16,
        (start[2] + end[2]) * 0.5,
      ];
      const catenary = new THREE.CatmullRomCurve3([
        new THREE.Vector3(...start),
        new THREE.Vector3(...mid),
        new THREE.Vector3(...end),
      ]);
      steelParts.push(new THREE.TubeGeometry(catenary, 16, 0.022, 6, false));
    }

    // Overhead Pipe Rack H-Frames supporting Main Steam Line + Anchor Baseplates
    for (const rx of [-6.5, -2.5, 1.5, 5.5]) {
      const postL = new THREE.BoxGeometry(0.1, 4.35, 0.1);
      postL.translate(rx, 1.9, -2.55);
      steelParts.push(postL);
      const postR = new THREE.BoxGeometry(0.1, 4.35, 0.1);
      postR.translate(rx, 1.9, -2.15);
      steelParts.push(postR);
      const baseFoot = new THREE.BoxGeometry(0.28, 0.06, 0.68);
      baseFoot.translate(rx, -0.27, -2.35);
      steelParts.push(baseFoot);
      const beam = new THREE.BoxGeometry(0.12, 0.12, 0.65);
      beam.translate(rx, 4.02, -2.35);
      steelParts.push(beam);
    }

    return {
      concrete: mergeStaticParts(concreteParts),
      steel: mergeStaticParts(steelParts),
      grating: mergeStaticParts(gratingParts),
      transformer: mergeStaticParts(transformerParts),
      porcelain: mergeStaticParts(porcelainParts),
      greenPipes: mergeStaticParts(greenPipeParts),
      yellowPipes: mergeStaticParts(yellowPipeParts),
    };
  }, []);

  useEffect(() => {
    return () => {
      mergedScenery.concrete.dispose();
      mergedScenery.steel.dispose();
      mergedScenery.grating.dispose();
      mergedScenery.transformer.dispose();
      mergedScenery.porcelain.dispose();
      mergedScenery.greenPipes.dispose();
      mergedScenery.yellowPipes.dispose();
    };
  }, [mergedScenery]);

  return (
    <group>
      <mesh castShadow receiveShadow geometry={mergedScenery.concrete}>
        <meshStandardMaterial
          map={theme === 'light' ? textures.concreteLightMap : textures.concreteDarkMap}
          bumpMap={textures.concreteBump}
          bumpScale={0.015}
          color={theme === 'light' ? '#d4dbe3' : '#737d8b'}
          metalness={0.08}
          roughness={0.86}
        />
      </mesh>
      <mesh castShadow receiveShadow geometry={mergedScenery.steel}>
        <meshStandardMaterial
          map={textures.machinedSteelMap}
          bumpMap={textures.machinedSteelBump}
          bumpScale={0.01}
          color="#a4aeb9"
          metalness={0.76}
          roughness={0.28}
        />
      </mesh>
      <mesh receiveShadow geometry={mergedScenery.grating}>
        <meshStandardMaterial
          map={textures.gratingMap}
          bumpMap={textures.gratingBump}
          bumpScale={0.012}
          color="#b8c2cc"
          metalness={0.62}
          roughness={0.38}
        />
      </mesh>
      <mesh castShadow receiveShadow geometry={mergedScenery.transformer}>
        <meshStandardMaterial
          map={textures.castIronMap}
          color="#3c4b52"
          metalness={0.55}
          roughness={0.42}
        />
      </mesh>
      <mesh castShadow geometry={mergedScenery.porcelain}>
        <meshStandardMaterial color="#5b2b1d" metalness={0.22} roughness={0.18} />
      </mesh>
      <mesh castShadow geometry={mergedScenery.greenPipes}>
        <meshStandardMaterial color="#15803d" metalness={0.58} roughness={0.32} />
      </mesh>
      <mesh castShadow geometry={mergedScenery.yellowPipes}>
        <meshStandardMaterial color="#e0a419" metalness={0.52} roughness={0.32} />
      </mesh>
    </group>
  );
};
