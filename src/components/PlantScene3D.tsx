import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, GizmoHelper, GizmoViewport, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useLanguage } from '../i18n/LanguageContext';
import {
  PLANT_COMPONENTS,
  type CombinedCycleResult,
  type ComponentId,
} from '../physics';
import {
  buildSceneAnimationParams,
  CAMERA_OVERVIEW_MOBILE,
  CAMERA_OVERVIEW_SHOT,
  CAMERA_PRESETS,
  COMPONENT_CAMERA_SHOTS,
  COMPONENT_POSITIONS_3D,
  ENERGY_FLOW_ORDER,
  PIPE_SERVICE_COLORS,
  POWERTRAIN_SHAFT,
  temperatureToHexColor,
  type CameraPresetId,
  type CameraShot,
  type CoolingTowerPlumeParams,
  type HeatShimmerParams,
  type PipeAnimationSegment,
  type PipeColorMode,
  type QualityMode,
  type StackPlumeParams,
} from '../scene/animationParams';
import {
  OptionalPlantScenery,
  ProceduralEquipment,
  type LabelMode,
} from '../scene/ProceduralEquipment';
import {
  applyBoxUVs,
  getProceduralTextures,
  mergeStaticParts,
} from '../scene/proceduralMaterials';
import type { ThemeMode, ViewMode } from '../ui/theme';
import {
  IconArrowLeft,
  IconCamera,
  IconFullscreen,
  IconMouse,
  IconResetCamera,
  IconSettings,
  IconTag,
  IconZoomIn,
  IconZoomOut,
} from './Icons';
import { ViewportSettings } from './ViewportSettings';

interface PlantScene3DProps {
  result: CombinedCycleResult;
  selectedComponent: ComponentId;
  focusSeq: number;
  onSelectComponent: (id: ComponentId) => void;
  flowPlaying: boolean;
  showcaseMode: boolean;
  onToggleShowcase: () => void;
  viewMode: ViewMode;
  onChangeViewMode: (mode: ViewMode) => void;
  theme: ThemeMode;
  resetSignal: number;
}

class CanvasErrorBoundary extends React.Component<
  { children: React.ReactNode; fallback: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode; fallback: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

/**
 * Atmospheric Studio Sky Dome with smooth horizon-to-zenith GLSL gradient (1 draw call).
 */
const StudioSkyDome: React.FC<{ theme: ThemeMode }> = ({ theme }) => {
  const matRef = useRef<THREE.ShaderMaterial>(null);

  const uniforms = useMemo(
    () => ({
      uHorizon: { value: new THREE.Color('#f2efe8') },
      uMid: { value: new THREE.Color('#dde3eb') },
      uZenith: { value: new THREE.Color('#bccadd') },
    }),
    [],
  );

  useEffect(() => {
    if (!matRef.current) return;
    if (theme === 'light') {
      (matRef.current.uniforms.uHorizon.value as THREE.Color).set('#f2efe8');
      (matRef.current.uniforms.uMid.value as THREE.Color).set('#dde3eb');
      (matRef.current.uniforms.uZenith.value as THREE.Color).set('#bccadd');
    } else {
      (matRef.current.uniforms.uHorizon.value as THREE.Color).set('#1e2a3a');
      (matRef.current.uniforms.uMid.value as THREE.Color).set('#111822');
      (matRef.current.uniforms.uZenith.value as THREE.Color).set('#080b10');
    }
  }, [theme]);

  const vertexShader = /* glsl */ `
    varying vec3 vWorldPos;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `;

  const fragmentShader = /* glsl */ `
    uniform vec3 uHorizon;
    uniform vec3 uMid;
    uniform vec3 uZenith;
    varying vec3 vWorldPos;
    void main() {
      float h = clamp(normalize(vWorldPos).y, -0.15, 1.0);
      vec3 lowCol = mix(uHorizon, uMid, smoothstep(-0.04, 0.24, h));
      vec3 skyCol = mix(lowCol, uZenith, smoothstep(0.24, 0.85, h));
      gl_FragColor = vec4(skyCol, 1.0);
    }
  `;

  return (
    <mesh>
      <sphereGeometry args={[58, 28, 16]} />
      <shaderMaterial
        ref={matRef}
        uniforms={uniforms}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        side={THREE.BackSide}
        depthWrite={false}
      />
    </mesh>
  );
};

/**
 * Generates an architectural studio IBL reflection map using Three.js RoomEnvironment
 * augmented with overhead warm softbox and cool sky cards for metallic reflections.
 */
const LocalStudioEnvironment: React.FC<{ theme: ThemeMode }> = ({ theme }) => {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmremGenerator = new THREE.PMREMGenerator(gl);
    pmremGenerator.compileEquirectangularShader();
    const roomEnv = new RoomEnvironment();

    // Warm overhead softbox + cool architectural side fill for crisp turbine blade & rotor speculars
    const softboxGeo = new THREE.PlaneGeometry(18, 8);
    const softboxMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#fff5e6').multiplyScalar(1.8),
      side: THREE.DoubleSide,
    });
    const softbox = new THREE.Mesh(softboxGeo, softboxMat);
    softbox.position.set(2, 11, 5);
    softbox.rotation.x = Math.PI / 2;
    roomEnv.add(softbox);

    const fillGeo = new THREE.PlaneGeometry(16, 10);
    const fillMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#dbeafe').multiplyScalar(1.35),
      side: THREE.DoubleSide,
    });
    const fillCard = new THREE.Mesh(fillGeo, fillMat);
    fillCard.position.set(-12, 4, -8);
    fillCard.lookAt(0, 0, 0);
    roomEnv.add(fillCard);

    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = theme === 'light' ? 0.96 : 1.18;

    return () => {
      scene.environment = null;
      softboxGeo.dispose();
      softboxMat.dispose();
      fillGeo.dispose();
      fillMat.dispose();
      envTarget.dispose();
      roomEnv.dispose();
      pmremGenerator.dispose();
    };
  }, [gl, scene, theme]);

  return null;
};

/**
 * Exposes live Three.js WebGL main-scene triangle count and draw calls as DOM attributes on `.canvas-wrapper`.
 */
const WebGLStatsProbe: React.FC<{
  wrapperRef: React.RefObject<HTMLDivElement | null>;
}> = ({ wrapperRef }) => {
  const { gl, scene } = useThree();

  useEffect(() => {
    const prevAfterRender = scene.onAfterRender;
    scene.onAfterRender = (renderer, scn, cam, geometry, material, group) => {
      if (typeof prevAfterRender === 'function') {
        prevAfterRender.call(scene, renderer, scn, cam, geometry, material, group);
      }
      if (wrapperRef.current && gl.info.render.triangles > 200) {
        wrapperRef.current.dataset.triangles = String(gl.info.render.triangles);
        wrapperRef.current.dataset.drawcalls = String(gl.info.render.calls);
      }
    };
    return () => {
      scene.onAfterRender = prevAfterRender;
    };
  }, [gl, scene, wrapperRef]);

  return null;
};

/**
 * Smoothly interpolates camera position and OrbitControls target on preset selection,
 * equipment focus, camera reset, or manual zoom clicks.
 */
const CameraFocusController: React.FC<{
  activeShot: CameraShot;
  resetCounter: number;
  zoomSignal: { factor: number; seq: number };
  isMobile: boolean;
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
}> = ({ activeShot, resetCounter, zoomSignal, isMobile, controlsRef }) => {
  const { camera } = useThree();
  const desiredPos = useMemo(
    () => new THREE.Vector3(...activeShot.position),
    [activeShot.position],
  );
  const desiredTarget = useMemo(
    () => new THREE.Vector3(...activeShot.target),
    [activeShot.target],
  );
  const animRemainingRef = useRef(0);

  useEffect(() => {
    const persp = camera as THREE.PerspectiveCamera;
    const nextFov = isMobile ? 56 : 42;
    if (persp.fov !== undefined && persp.fov !== nextFov) {
      persp.fov = nextFov;
      persp.updateProjectionMatrix();
    }
  }, [camera, isMobile]);

  useEffect(() => {
    animRemainingRef.current = 1.15;
  }, [desiredPos, desiredTarget, resetCounter]);

  useEffect(() => {
    if (zoomSignal.seq === 0) return;
    animRemainingRef.current = 0;
    const target = controlsRef.current
      ? controlsRef.current.target
      : new THREE.Vector3(...CAMERA_OVERVIEW_SHOT.target);
    const offset = camera.position.clone().sub(target);
    const nextLen = THREE.MathUtils.clamp(offset.length() * zoomSignal.factor, 2.8, 44);
    offset.setLength(nextLen);
    camera.position.copy(target).add(offset);
    if (controlsRef.current) {
      controlsRef.current.update();
    }
  }, [zoomSignal, camera, controlsRef]);

  useFrame((_, delta) => {
    if (animRemainingRef.current <= 0) return;
    animRemainingRef.current = Math.max(0, animRemainingRef.current - delta);

    const step = Math.min(1, delta * 5.2);
    camera.position.lerp(desiredPos, step);
    if (controlsRef.current) {
      controlsRef.current.target.lerp(desiredTarget, step);
      controlsRef.current.update();
    }
  });

  return null;
};

/**
 * Single continuous synchronous shaft with bolted couplings merged into 2 draw calls.
 * Spans Steam Turbine (-8.6) – Generator (-5.2) – Compressor (-1.6) – Combustor (0.8) – Gas Turbine (3.2).
 */
const SynchronousShaft: React.FC<{ angularSpeed: number }> = ({ angularSpeed }) => {
  const shaftGroupRef = useRef<THREE.Group>(null);
  const textures = useMemo(() => getProceduralTextures(), []);

  useFrame((_, delta) => {
    if (shaftGroupRef.current && angularSpeed > 0) {
      shaftGroupRef.current.rotation.x =
        (shaftGroupRef.current.rotation.x + delta * angularSpeed) % (Math.PI * 2);
    }
  });

  const { steelMerged, keywayMerged } = useMemo(() => {
    const steelParts: THREE.BufferGeometry[] = [];
    const keyParts: THREE.BufferGeometry[] = [];

    const mainRod = new THREE.CylinderGeometry(0.13, 0.13, POWERTRAIN_SHAFT.length, 18);
    mainRod.rotateZ(Math.PI / 2);
    steelParts.push(mainRod);

    const couplingX = [-7.0, -6.8, -3.5, -3.3, -0.45, 1.95];
    for (const absX of couplingX) {
      const relX = absX - POWERTRAIN_SHAFT.centerX;
      const flange = new THREE.CylinderGeometry(0.25, 0.25, 0.12, 14);
      flange.rotateZ(Math.PI / 2);
      flange.translate(relX, 0, 0);
      steelParts.push(flange);

      const stripe = new THREE.BoxGeometry(0.14, 0.16, 0.08);
      stripe.translate(relX, 0.22, 0);
      keyParts.push(stripe);
    }

    return {
      steelMerged: mergeStaticParts(steelParts),
      keywayMerged: mergeStaticParts(keyParts),
    };
  }, []);

  useEffect(() => {
    return () => {
      steelMerged.dispose();
      keywayMerged.dispose();
    };
  }, [steelMerged, keywayMerged]);

  return (
    <group
      ref={shaftGroupRef}
      position={[POWERTRAIN_SHAFT.centerX, POWERTRAIN_SHAFT.y, POWERTRAIN_SHAFT.z]}
    >
      <mesh castShadow geometry={steelMerged}>
        <meshStandardMaterial
          map={textures.machinedSteelMap}
          color="#e2e8f0"
          metalness={0.9}
          roughness={0.16}
        />
      </mesh>
      <mesh geometry={keywayMerged}>
        <meshBasicMaterial color="#0f766e" />
      </mesh>
    </group>
  );
};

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

  const elbowRadius = 0.28;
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

interface IndustrialPipeWithParticlesProps {
  seg: PipeAnimationSegment;
  pipeColorMode: PipeColorMode;
  viewMode: ViewMode;
  qualityMode: QualityMode;
}

const IndustrialPipeWithParticles: React.FC<IndustrialPipeWithParticlesProps> = ({
  seg,
  pipeColorMode,
  viewMode,
  qualityMode,
}) => {
  const instancedRef = useRef<THREE.InstancedMesh>(null);
  const phaseOffsetRef = useRef(0);
  const textures = useMemo(() => getProceduralTextures(), []);
  const particleCount = qualityMode === 'high' ? 28 : 14;
  const effectiveColorMode: PipeColorMode =
    viewMode === 'temperature' ? 'temperature' : pipeColorMode;
  const isXray = viewMode === 'xray';
  const isInternalGasPath = seg.loop === 'gas';

  const { curve, tubeGeo, fittingsGeo } = useMemo(() => {
    const c = buildOrthogonalElbowCurve(seg.waypoints);
    const tubularSegments = qualityMode === 'high' ? 48 : 22;
    const radialSegments = qualityMode === 'high' ? 14 : 8;
    const pipeRadius = isInternalGasPath ? 0.068 : 0.115;
    const g = new THREE.TubeGeometry(c, tubularSegments, pipeRadius, radialSegments, false);

    const pts = seg.waypoints.map((w) => new THREE.Vector3(...w));
    const sVec = pts[0];
    const eVec = pts[pts.length - 1];
    const totalSpan = Math.max(0.001, sVec.distanceTo(eVec));
    const posAttr = g.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);
    const tmpVec = new THREE.Vector3();
    const tmpColor = new THREE.Color();
    const jacketMetal = new THREE.Color('#9aa5b1');

    for (let i = 0; i < posAttr.count; i++) {
      if (effectiveColorMode === 'service') {
        tmpColor.set(seg.serviceColorHex);
        if (!isInternalGasPath) {
          tmpColor.lerp(jacketMetal, 0.44);
        }
      } else {
        tmpVec.fromBufferAttribute(posAttr, i);
        const u = Math.max(0, Math.min(1, tmpVec.distanceTo(sVec) / totalSpan));
        const localT_K = seg.inletT_K + u * (seg.outletT_K - seg.inletT_K);
        tmpColor.set(temperatureToHexColor(localT_K));
      }
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    // Machined Bolted Flange Disc Pairs aligned perpendicular to curve tangent + Pipe Supports (no sphere blobs!)
    const fitParts: THREE.BufferGeometry[] = [];
    const up = new THREE.Vector3(0, 1, 0);

    const pushTangentFlangePair = (uParam: number, radiusScale = 1.48) => {
      const p = c.getPointAt(uParam);
      const tangent = c.getTangentAt(uParam).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(up, tangent);

      for (const offset of [-0.025, 0.025]) {
        const disc = new THREE.CylinderGeometry(
          pipeRadius * radiusScale,
          pipeRadius * radiusScale,
          0.036,
          qualityMode === 'high' ? 14 : 8,
        );
        disc.applyQuaternion(q);
        disc.translate(
          p.x + tangent.x * offset,
          p.y + tangent.y * offset,
          p.z + tangent.z * offset,
        );
        fitParts.push(disc);
      }

      if (qualityMode === 'high' && !isInternalGasPath) {
        const perp1 = new THREE.Vector3(1, 0, 0).cross(tangent);
        if (perp1.lengthSq() < 0.01) perp1.set(0, 0, 1).cross(tangent);
        perp1.normalize();
        const perp2 = tangent.clone().cross(perp1).normalize();
        const rBolt = pipeRadius * (radiusScale - 0.16);
        for (let b = 0; b < 6; b++) {
          const a = (b / 6) * Math.PI * 2;
          const bx = p.x + (perp1.x * Math.cos(a) + perp2.x * Math.sin(a)) * rBolt;
          const by = p.y + (perp1.y * Math.cos(a) + perp2.y * Math.sin(a)) * rBolt;
          const bz = p.z + (perp1.z * Math.cos(a) + perp2.z * Math.sin(a)) * rBolt;
          const bolt = new THREE.CylinderGeometry(0.014, 0.014, 0.095, 6);
          bolt.applyQuaternion(q);
          bolt.translate(bx, by, bz);
          fitParts.push(bolt);
        }
      }
    };

    if (!isInternalGasPath) {
      pushTangentFlangePair(0.015);
      pushTangentFlangePair(0.985);
      if (pts.length >= 4) {
        pushTangentFlangePair(0.35);
        pushTangentFlangePair(0.68);
      }

      // Vertical steel pipe support stanchions grounding lower outdoor horizontal runs to concrete apron
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i];
        const p1 = pts[i + 1];
        const isHoriz = Math.abs(p0.y - p1.y) < 0.05;
        const span = p0.distanceTo(p1);
        if (isHoriz && p0.y > 0.3 && p0.y < 2.2 && span > 1.8) {
          const mx = (p0.x + p1.x) * 0.5;
          const my = p0.y;
          const mz = (p0.z + p1.z) * 0.5;
          const h = my - pipeRadius - -0.22;
          if (h > 0.18) {
            const post = new THREE.CylinderGeometry(0.045, 0.052, h, 8);
            post.translate(mx, -0.22 + h * 0.5, mz);
            fitParts.push(post);

            const shoe = new THREE.BoxGeometry(0.24, 0.05, 0.24);
            shoe.translate(mx, my - pipeRadius - 0.025, mz);
            fitParts.push(shoe);
          }
        }
      }
    } else {
      pushTangentFlangePair(0.02, 1.32);
    }

    if (seg.valvePosition) {
      const [vx, vy, vz] = seg.valvePosition;
      const vBody = new THREE.CylinderGeometry(0.17, 0.17, 0.32, 12);
      vBody.rotateZ(Math.PI / 2);
      vBody.translate(vx, vy, vz);
      fitParts.push(vBody);

      const vStem = new THREE.CylinderGeometry(0.032, 0.032, 0.28, 6);
      vStem.translate(vx, vy + 0.22, vz);
      fitParts.push(vStem);

      const vWheel = new THREE.TorusGeometry(0.15, 0.026, 6, 12);
      vWheel.rotateX(Math.PI / 2);
      vWheel.translate(vx, vy + 0.36, vz);
      fitParts.push(vWheel);
    }

    return {
      curve: c,
      tubeGeo: g,
      fittingsGeo: mergeStaticParts(fitParts),
    };
  }, [
    seg.waypoints,
    seg.inletT_K,
    seg.outletT_K,
    seg.serviceColorHex,
    seg.valvePosition,
    effectiveColorMode,
    qualityMode,
    isInternalGasPath,
  ]);

  useEffect(() => {
    return () => {
      tubeGeo.dispose();
      fittingsGeo.dispose();
    };
  }, [tubeGeo, fittingsGeo]);

  const particleColorHex = useMemo(() => {
    if (seg.particleStyle === 'liquid-water') return '#38bdf8';
    if (seg.particleStyle === 'wet-steam') return '#bae6fd';
    if (seg.particleStyle === 'superheated-steam') return '#fef08a';
    return seg.service === 'air' ? '#7dd3fc' : '#fdba74';
  }, [seg.particleStyle, seg.service]);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const upAxis = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const quat = useMemo(() => new THREE.Quaternion(), []);

  useFrame((_, delta) => {
    const mesh = instancedRef.current;
    if (!mesh) return;

    if (seg.particleSpeed > 0) {
      phaseOffsetRef.current = (phaseOffsetRef.current + delta * seg.particleSpeed) % 1;
    }

    const lenStretch =
      seg.particleStyle === 'superheated-steam'
        ? 1.55
        : seg.particleStyle === 'gas'
          ? 1.35
          : 1.05;

    for (let i = 0; i < particleCount; i++) {
      const t = (phaseOffsetRef.current + i / particleCount) % 1;
      const pt = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t);

      dummy.position.copy(pt);
      quat.setFromUnitVectors(upAxis, tangent);
      dummy.quaternion.copy(quat);
      const pulse = 0.88 + 0.24 * Math.sin(t * Math.PI * 4 + i);
      dummy.scale.set(pulse, pulse * lenStretch, pulse);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      <mesh castShadow={!isInternalGasPath} geometry={tubeGeo}>
        <meshStandardMaterial
          vertexColors
          map={isInternalGasPath ? undefined : textures.machinedSteelMap}
          bumpMap={isInternalGasPath ? undefined : textures.aluminumCladdingBump}
          bumpScale={0.01}
          roughnessMap={isInternalGasPath ? undefined : textures.machinedSteelRoughness}
          metalness={isInternalGasPath ? 0.25 : 0.72}
          roughness={isInternalGasPath ? 0.38 : 0.28}
          wireframe={false}
          transparent
          opacity={isXray ? 0.28 : isInternalGasPath ? 0.34 : 0.94}
        />
      </mesh>
      {!isInternalGasPath && (
        <mesh castShadow geometry={fittingsGeo}>
          <meshStandardMaterial
            map={textures.machinedSteelMap}
            color="#cbd5e1"
            metalness={0.85}
            roughness={0.22}
            wireframe={false}
            transparent={isXray}
            opacity={isXray ? 0.32 : 1}
          />
        </mesh>
      )}
      <instancedMesh ref={instancedRef} args={[undefined, undefined, particleCount]}>
        <coneGeometry args={[0.078, 0.24, 10]} />
        <meshBasicMaterial color={particleColorHex} />
      </instancedMesh>
    </group>
  );
};

/**
 * Rising plume for both HRSG exhaust stack and Cooling Tower vapor cloud, plus Heat Shimmer.
 */
const PlumeAndShimmerEffects: React.FC<{
  stackPlume: StackPlumeParams;
  coolingPlume: CoolingTowerPlumeParams;
  heatShimmer: HeatShimmerParams;
  showScenery: boolean;
  qualityMode: QualityMode;
}> = ({ stackPlume, coolingPlume, heatShimmer, showScenery, qualityMode }) => {
  const stackRef = useRef<THREE.InstancedMesh>(null);
  const coolRef = useRef<THREE.InstancedMesh>(null);
  const shimmerRef = useRef<THREE.InstancedMesh>(null);
  const phaseRef = useRef(0);
  const puffCount = qualityMode === 'high' ? 14 : 7;
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame((_, delta) => {
    phaseRef.current = (phaseRef.current + delta * 0.45) % 1;

    if (stackRef.current) {
      const [bx, by, bz] = stackPlume.stackTopPosition;
      for (let i = 0; i < puffCount; i++) {
        const u = (phaseRef.current * (stackPlume.riseSpeed || 0.01) + i / puffCount) % 1;
        const y = by + u * 2.4 + 0.65;
        const swayX = Math.sin(u * Math.PI * 2 + i) * 0.2 * u;
        const swayZ = Math.cos(u * Math.PI * 2 + i) * 0.16 * u;
        const s = 0.48 + u * 1.35 * stackPlume.normalizedStackTemp;
        dummy.position.set(bx + swayX, y, bz + swayZ);
        dummy.scale.set(s, s * 0.8, s);
        dummy.updateMatrix();
        stackRef.current.setMatrixAt(i, dummy.matrix);
      }
      stackRef.current.instanceMatrix.needsUpdate = true;
    }

    if (coolRef.current && showScenery) {
      const [cx, cy, cz] = coolingPlume.towerTopPosition;
      for (let i = 0; i < puffCount; i++) {
        const u = (phaseRef.current * (coolingPlume.riseSpeed || 0.01) + i / puffCount) % 1;
        const y = cy + u * 2.5;
        const swayX = Math.cos(u * Math.PI * 2 + i) * 0.32 * u;
        const swayZ = Math.sin(u * Math.PI * 2 + i) * 0.32 * u;
        const s = 0.85 + u * 1.55;
        dummy.position.set(cx + swayX, y, cz + swayZ);
        dummy.scale.set(s, s * 0.75, s);
        dummy.updateMatrix();
        coolRef.current.setMatrixAt(i, dummy.matrix);
      }
      coolRef.current.instanceMatrix.needsUpdate = true;
    }

    if (shimmerRef.current && qualityMode === 'high') {
      const [dx, dy, dz] = heatShimmer.diffuserTopPosition;
      const [sx, sy, sz] = heatShimmer.stackTopPosition;
      for (let i = 0; i < 6; i++) {
        const u = (phaseRef.current * 1.4 + i / 6) % 1;
        const isStack = i >= 3;
        const baseX = isStack ? sx : dx;
        const baseY = isStack ? sy + 0.65 : dy;
        const baseZ = isStack ? sz : dz;
        const intensity = isStack
          ? heatShimmer.stackIntensity
          : heatShimmer.exhaustIntensity;
        dummy.position.set(
          baseX + Math.sin(u * 10 + i) * 0.14,
          baseY + u * 0.9,
          baseZ,
        );
        const scale = intensity > 0 ? 0.4 + u * 0.6 : 0.001;
        dummy.scale.set(scale * 1.6, scale * 0.25, scale);
        dummy.updateMatrix();
        shimmerRef.current.setMatrixAt(i, dummy.matrix);
      }
      shimmerRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      <instancedMesh ref={stackRef} args={[undefined, undefined, puffCount]}>
        <sphereGeometry args={[0.25, 8, 8]} />
        <meshBasicMaterial
          color={stackPlume.colorHex}
          transparent
          opacity={stackPlume.opacity}
          depthWrite={false}
        />
      </instancedMesh>
      {showScenery && (
        <instancedMesh ref={coolRef} args={[undefined, undefined, puffCount]}>
          <sphereGeometry args={[0.42, 8, 8]} />
          <meshBasicMaterial
            color="#f8fafc"
            transparent
            opacity={coolingPlume.opacity}
            depthWrite={false}
          />
        </instancedMesh>
      )}
      {qualityMode === 'high' && (
        <instancedMesh ref={shimmerRef} args={[undefined, undefined, 6]}>
          <torusGeometry args={[0.35, 0.04, 6, 16]} />
          <meshBasicMaterial
            color="#fdba74"
            transparent
            opacity={0.18}
            depthWrite={false}
          />
        </instancedMesh>
      )}
    </group>
  );
};

/**
 * Architectural Plant Concrete Apron, Stepped Beveled Equipment Plinths, Access Road & Walkway Curb
 * (Zero gridHelper — Light Studio or Dark Studio seamlessly fading into studio horizon fog).
 */
const IndustrialSiteGroundAndSky: React.FC<{ theme: ThemeMode }> = ({ theme }) => {
  const textures = useMemo(() => getProceduralTextures(), []);

  const {
    apronGeo,
    padsAndRoadsGeo,
    pitInteriorGeo,
    redExtractionGeo,
    deckRailingsGeo,
  } = useMemo(() => {
    const floor = new THREE.PlaneGeometry(58, 38);
    applyBoxUVs(floor, 0.22);

    const parts: THREE.BufferGeometry[] = [];
    const mainDeckEast = new THREE.BoxGeometry(16.2, 0.16, 3.8);
    mainDeckEast.translate(2.1, -0.22, -0.8);
    parts.push(mainDeckEast);

    const stCurbNorth = new THREE.BoxGeometry(4.8, 0.16, 0.65);
    stCurbNorth.translate(-8.4, -0.22, -2.38);
    parts.push(stCurbNorth);

    const stCurbSouth = new THREE.BoxGeometry(4.8, 0.16, 0.65);
    stCurbSouth.translate(-8.4, -0.22, 0.78);
    parts.push(stCurbSouth);

    const stCurbWest = new THREE.BoxGeometry(0.6, 0.16, 2.55);
    stCurbWest.translate(-10.5, -0.22, -0.8);
    parts.push(stCurbWest);

    const auxDeck = new THREE.BoxGeometry(10.8, 0.14, 3.0);
    auxDeck.translate(-5.4, -0.24, 2.5);
    parts.push(auxDeck);

    const frontRoad = new THREE.BoxGeometry(28, 0.06, 1.45);
    frontRoad.translate(-1, -0.28, 5.1);
    parts.push(frontRoad);

    const pitParts: THREE.BufferGeometry[] = [];
    const pitFloor = new THREE.BoxGeometry(4.4, 0.1, 2.6);
    pitFloor.translate(-8.3, -0.95, -0.8);
    pitParts.push(pitFloor);

    for (let gx = -9.9; gx <= -6.9; gx += 0.28) {
      const grateBar = new THREE.BoxGeometry(0.06, 0.04, 2.3);
      grateBar.translate(gx, -0.82, -0.8);
      pitParts.push(grateBar);
    }

    for (const hz of [-1.72, 0.18]) {
      const vessel = new THREE.CylinderGeometry(0.42, 0.42, 0.85, 16);
      vessel.translate(-7.85, -0.45, hz);
      pitParts.push(vessel);

      const cap = new THREE.CylinderGeometry(0.46, 0.46, 0.08, 16);
      cap.translate(-7.85, -0.02, hz);
      pitParts.push(cap);
    }

    const redParts: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      const extCurve = buildOrthogonalElbowCurve([
        [-8.35, 0.25, -0.8 + side * 0.35],
        [-8.35, -0.48, -0.8 + side * 0.35],
        [-7.85, -0.48, -0.8 + side * 0.88],
      ]);
      redParts.push(new THREE.TubeGeometry(extCurve, 16, 0.11, 10, false));
    }

    const railParts: THREE.BufferGeometry[] = [];
    const topBar = new THREE.BoxGeometry(14.5, 0.045, 0.045);
    topBar.translate(-3.5, 0.48, -2.62);
    railParts.push(topBar);

    const midBar = new THREE.BoxGeometry(14.5, 0.035, 0.035);
    midBar.translate(-3.5, 0.18, -2.62);
    railParts.push(midBar);

    for (let rx = -10.5; rx <= 3.5; rx += 1.75) {
      const post = new THREE.CylinderGeometry(0.022, 0.022, 0.72, 6);
      post.translate(rx, 0.14, -2.62);
      railParts.push(post);
    }

    // Safety-yellow turbine-hall perimeter walkway stripes on front & side apron
    const frontStripe = new THREE.BoxGeometry(16.2, 0.012, 0.09);
    frontStripe.translate(2.1, -0.135, 1.04);
    railParts.push(frontStripe);

    const auxStripe = new THREE.BoxGeometry(10.8, 0.012, 0.08);
    auxStripe.translate(-5.4, -0.165, 3.94);
    railParts.push(auxStripe);

    return {
      apronGeo: floor,
      padsAndRoadsGeo: mergeStaticParts(parts),
      pitInteriorGeo: mergeStaticParts(pitParts),
      redExtractionGeo: mergeStaticParts(redParts),
      deckRailingsGeo: mergeStaticParts(railParts),
    };
  }, []);

  useEffect(() => {
    return () => {
      apronGeo.dispose();
      padsAndRoadsGeo.dispose();
      pitInteriorGeo.dispose();
      redExtractionGeo.dispose();
      deckRailingsGeo.dispose();
    };
  }, [apronGeo, padsAndRoadsGeo, pitInteriorGeo, redExtractionGeo, deckRailingsGeo]);

  const isLight = theme === 'light';
  const concreteTex = isLight ? textures.concreteLightMap : textures.concreteDarkMap;

  return (
    <group>
      <mesh
        receiveShadow
        geometry={apronGeo}
        position={[-1, -0.32, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <meshStandardMaterial
          map={concreteTex}
          bumpMap={textures.concreteBump}
          bumpScale={0.014}
          color={isLight ? '#dcd9d0' : '#1b222c'}
          metalness={0.06}
          roughness={0.92}
        />
      </mesh>
      <mesh receiveShadow geometry={padsAndRoadsGeo}>
        <meshStandardMaterial
          map={concreteTex}
          bumpMap={textures.concreteBump}
          bumpScale={0.018}
          color={isLight ? '#cbc8bf' : '#283240'}
          metalness={0.08}
          roughness={0.84}
        />
      </mesh>
      <mesh receiveShadow geometry={pitInteriorGeo}>
        <meshStandardMaterial
          map={textures.gratingMap}
          color="#3b4552"
          metalness={0.62}
          roughness={0.38}
        />
      </mesh>
      <mesh castShadow geometry={redExtractionGeo}>
        <meshStandardMaterial color="#b91c1c" metalness={0.55} roughness={0.32} />
      </mesh>
      <mesh castShadow geometry={deckRailingsGeo}>
        <meshStandardMaterial color="#e0a419" metalness={0.45} roughness={0.35} />
      </mesh>
    </group>
  );
};

export const PlantScene3D: React.FC<PlantScene3DProps> = ({
  result,
  selectedComponent,
  focusSeq,
  onSelectComponent,
  flowPlaying,
  showcaseMode,
  onToggleShowcase,
  viewMode,
  onChangeViewMode,
  theme,
  resetSignal,
}) => {
  const { t } = useLanguage();
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const settingsContainerRef = useRef<HTMLDivElement | null>(null);

  const searchParams = useMemo(
    () =>
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search)
        : new URLSearchParams(),
    [],
  );

  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 768 : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 768px)');
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const [qualityMode, setQualityMode] = useState<QualityMode>(() => {
    const q = searchParams.get('quality');
    if (q === 'low' || q === 'high') return q;
    return typeof window !== 'undefined' && window.innerWidth <= 768 ? 'low' : 'high';
  });

  const [showScenery, setShowScenery] = useState<boolean>(() => qualityMode === 'high');

  const [pipeColorMode, setPipeColorMode] = useState<PipeColorMode>(() =>
    searchParams.get('pipeMode') === 'temperature' ? 'temperature' : 'service',
  );

  const [labelMode, setLabelMode] = useState<LabelMode>('pins');
  const [activePreset, setActivePreset] = useState<CameraPresetId>('overview');
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [hasInteracted, setHasInteracted] = useState<boolean>(false);
  const [cameraResetCount, setCameraResetCount] = useState<number>(0);
  const [zoomSignal, setZoomSignal] = useState<{ factor: number; seq: number }>({
    factor: 1,
    seq: 0,
  });

  const [focusedComponent, setFocusedComponent] = useState<ComponentId | null>(() => {
    const focusParam = searchParams.get('focus') as ComponentId | null;
    if (focusParam && focusParam in COMPONENT_CAMERA_SHOTS) {
      return focusParam;
    }
    return null;
  });

  // Sync camera focus when component is selected from outside (e.g. bottom energy flow dock)
  useEffect(() => {
    if (focusSeq > 0) {
      setFocusedComponent(selectedComponent);
      setHasInteracted(true);
    }
  }, [focusSeq, selectedComponent]);

  useEffect(() => {
    if (resetSignal > 0) {
      setFocusedComponent(null);
      setActivePreset('overview');
      setHasInteracted(false);
      setCameraResetCount((c) => c + 1);
    }
  }, [resetSignal]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (settingsOpen) {
          setSettingsOpen(false);
        } else if (focusedComponent !== null) {
          setFocusedComponent(null);
          setActivePreset('overview');
          setCameraResetCount((c) => c + 1);
        }
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (
        settingsOpen &&
        settingsContainerRef.current &&
        !settingsContainerRef.current.contains(e.target as Node)
      ) {
        setSettingsOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('pointerdown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [settingsOpen, focusedComponent]);

  const handleQualityChange = (mode: QualityMode) => {
    setQualityMode(mode);
    setShowScenery(mode === 'high');
  };

  const handleSelectPreset = (preset: CameraPresetId) => {
    setFocusedComponent(null);
    setActivePreset(preset);
    setHasInteracted(true);
    setCameraResetCount((c) => c + 1);
  };

  const handleResetCamera = () => {
    setFocusedComponent(null);
    setActivePreset('overview');
    setHasInteracted(false);
    setCameraResetCount((c) => c + 1);
  };

  const handleZoom = (factor: number) => {
    setHasInteracted(true);
    setZoomSignal((prev) => ({ factor, seq: prev.seq + 1 }));
  };

  const activeCameraShot: CameraShot = focusedComponent
    ? COMPONENT_CAMERA_SHOTS[focusedComponent]
    : activePreset === 'overview' && isMobile
      ? CAMERA_OVERVIEW_MOBILE
      : CAMERA_PRESETS[activePreset];

  const animParams = useMemo(
    () => buildSceneAnimationParams(result, flowPlaying),
    [result, flowPlaying],
  );

  const componentIndexMap = useMemo(() => {
    const map: Record<ComponentId, number> = {
      compressor: 1,
      combustor: 2,
      gasTurbine: 3,
      hrsg: 4,
      steamTurbine: 5,
      condenser: 6,
      pump: 7,
      generator: 8,
    };
    ENERGY_FLOW_ORDER.forEach((id, idx) => {
      map[id] = idx + 1;
    });
    return map;
  }, []);

  const showTemperatureLegend =
    viewMode === 'temperature' || pipeColorMode === 'temperature';
  const studioBgHex = theme === 'light' ? '#e8e6e0' : '#0c1016';

  const presetItems: { id: CameraPresetId; label: string }[] = [
    { id: 'overview', label: t.viewport.cameraOverview },
    { id: 'gasTrain', label: t.viewport.cameraGasTrain },
    { id: 'hrsg', label: t.viewport.cameraHrsg },
    { id: 'steamCooling', label: t.viewport.cameraSteam },
  ];

  return (
    <section className="scene-stage" aria-label={t.appTitle}>
      <div ref={wrapperRef} className="canvas-wrapper">
        {/* Phone-Only Single-Line Quick Bar (ViewModes + Camera Presets) */}
        <div className="mobile-quick-strip liquid-glass" aria-label={t.viewport.cameraOverview}>
          <div className="mobile-strip-group" role="group" aria-label={t.viewModes.ariaLabel}>
            {(['realistic', 'xray', 'temperature'] as ViewMode[]).map((m) => (
              <button
                key={m}
                type="button"
                className={`mobile-strip-btn ${viewMode === m ? 'mobile-strip-btn-active' : ''}`}
                aria-pressed={viewMode === m}
                onClick={() => onChangeViewMode(m)}
              >
                {t.viewModes[m]}
              </button>
            ))}
          </div>
          <span className="mobile-strip-divider" aria-hidden="true" />
          <div className="mobile-strip-group" role="group" aria-label={t.viewport.cameraOverview}>
            {presetItems.map((item) => {
              const isActive = focusedComponent === null && activePreset === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`mobile-strip-btn ${isActive ? 'mobile-strip-btn-active' : ''}`}
                  aria-pressed={isActive}
                  onClick={() => handleSelectPreset(item.id)}
                >
                  {item.label}
                </button>
              );
            })}
            {focusedComponent !== null && (
              <button
                type="button"
                className="mobile-strip-btn mobile-strip-btn-active"
                onClick={handleResetCamera}
              >
                <IconArrowLeft />
                <span>{t.animation.backToOverview}</span>
              </button>
            )}
          </div>
        </div>

        {/* Left Floating Camera & Viewport Tools Rail */}
        <div className="viewport-left-rail">
          <div className="preset-rail-group liquid-glass" role="group" aria-label={t.viewport.cameraOverview}>
            <span className="preset-rail-icon" aria-hidden="true">
              <IconCamera />
            </span>
            {presetItems.map((item) => {
              const isActive = focusedComponent === null && activePreset === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`preset-pill-btn ${isActive ? 'preset-pill-active' : ''}`}
                  aria-pressed={isActive}
                  onClick={() => handleSelectPreset(item.id)}
                >
                  {item.label}
                </button>
              );
            })}
            {focusedComponent !== null && (
              <button
                type="button"
                className="preset-pill-btn preset-pill-active"
                onClick={handleResetCamera}
              >
                <IconArrowLeft />
                <span>{t.animation.backToOverview}</span>
              </button>
            )}
          </div>

          <div className="tool-rail-stack">
            <button
              type="button"
              className={`round-icon-btn ${showcaseMode ? 'round-icon-btn-active' : ''}`}
              onClick={() => {
                if (showcaseMode) {
                  setFocusedComponent(null);
                }
                onToggleShowcase();
              }}
              title={showcaseMode ? t.animation.showcaseExit : t.viewport.fullscreen}
              aria-label={showcaseMode ? t.animation.showcaseExit : t.viewport.fullscreen}
            >
              <IconFullscreen />
            </button>

            <button
              type="button"
              className="round-icon-btn"
              onClick={handleResetCamera}
              title={t.viewport.resetCamera}
              aria-label={t.viewport.resetCamera}
            >
              <IconResetCamera />
            </button>

            <button
              type="button"
              className="round-icon-btn"
              onClick={() => handleZoom(0.82)}
              title={t.viewport.zoomIn}
              aria-label={t.viewport.zoomIn}
            >
              <IconZoomIn />
            </button>

            <button
              type="button"
              className="round-icon-btn"
              onClick={() => handleZoom(1.22)}
              title={t.viewport.zoomOut}
              aria-label={t.viewport.zoomOut}
            >
              <IconZoomOut />
            </button>

            <button
              type="button"
              className={`round-icon-btn ${labelMode === 'pins' ? 'round-icon-btn-active' : ''}`}
              onClick={() => setLabelMode((m) => (m === 'pins' ? 'off' : 'pins'))}
              title={labelMode === 'pins' ? t.viewport.labelsOff : t.viewport.labelsPins}
              aria-label={labelMode === 'pins' ? t.viewport.labelsOff : t.viewport.labelsPins}
              aria-pressed={labelMode === 'pins'}
            >
              <IconTag />
            </button>

            <div ref={settingsContainerRef} className="settings-anchor-wrap">
              <button
                type="button"
                className={`round-icon-btn ${settingsOpen ? 'round-icon-btn-active' : ''}`}
                onClick={() => setSettingsOpen((prev) => !prev)}
                title={t.viewport.settings}
                aria-label={t.viewport.settings}
                aria-expanded={settingsOpen}
              >
                <IconSettings />
              </button>

              {settingsOpen && (
                <div className="viewport-settings-float">
                  <ViewportSettings
                    qualityMode={qualityMode}
                    onChangeQuality={handleQualityChange}
                    showScenery={showScenery}
                    onToggleScenery={() => setShowScenery((prev) => !prev)}
                    pipeColorMode={pipeColorMode}
                    onChangePipeColorMode={setPipeColorMode}
                    viewMode={viewMode}
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Floating Compact Fluid / Thermal Legend (bottom-center above dock) */}
        <div className="viewport-legend-pill liquid-glass">
          {!showTemperatureLegend ? (
            <div className="temp-ticks-row">
              <span className="temp-tick-item">
                <span
                  className="state-dot"
                  style={{ backgroundColor: PIPE_SERVICE_COLORS.air }}
                />
                {t.animation.serviceLegend.air}
              </span>
              <span className="temp-tick-item">
                <span
                  className="state-dot"
                  style={{ backgroundColor: PIPE_SERVICE_COLORS['flue-gas'] }}
                />
                {t.animation.serviceLegend.flueGas}
              </span>
              <span className="temp-tick-item">
                <span
                  className="state-dot"
                  style={{ backgroundColor: PIPE_SERVICE_COLORS.steam }}
                />
                {t.animation.serviceLegend.steam}
              </span>
              <span className="temp-tick-item">
                <span
                  className="state-dot"
                  style={{ backgroundColor: PIPE_SERVICE_COLORS.water }}
                />
                {t.animation.serviceLegend.water}
              </span>
            </div>
          ) : (
            <div className="temp-legend-row" aria-label={t.animation.tempLegend}>
              <span className="temp-legend-label">{t.animation.tempLegend}</span>
              <div className="temp-gradient-bar" />
              <div className="temp-ticks-row">
                {animParams.legendTicks.map((tick) => (
                  <span key={tick.T_K} className="temp-tick-item">
                    <span
                      className="state-dot"
                      style={{ backgroundColor: tick.colorHex }}
                    />
                    {tick.labelK}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Center Orbit Hint (hides after first interaction) */}
        <div
          className={`viewport-rotate-hint ${hasInteracted ? 'viewport-rotate-hint-hidden' : ''}`}
          aria-hidden="true"
        >
          <IconMouse />
          <span>{t.viewport.rotateHint}</span>
        </div>

        <CanvasErrorBoundary
          fallback={
            <div className="webgl-fallback-card" role="region" aria-label={t.appTitle}>
              <div className="webgl-fallback-header">
                <strong className="webgl-fallback-title">{t.appTitle}</strong>
                <span className="webgl-fallback-sub">{t.components.selectedTitle}</span>
              </div>
              <div className="webgl-fallback-grid">
                {PLANT_COMPONENTS.map((meta) => {
                  const active = selectedComponent === meta.id;
                  return (
                    <button
                      key={meta.id}
                      type="button"
                      aria-pressed={active}
                      className={`equip-chip ${active ? 'equip-chip-active' : ''}`}
                      onClick={() => {
                        onSelectComponent(meta.id);
                        setFocusedComponent(meta.id);
                      }}
                    >
                      <span>{t.components[meta.id].name}</span>
                      <span className="equip-chip-states">
                        {meta.inletStateId}-{meta.outletStateId}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          }
        >
          <Canvas
            shadows={qualityMode === 'high' ? 'percentage' : false}
            dpr={isMobile ? [1, 1.5] : [1, 2]}
            gl={{
              preserveDrawingBuffer: true,
              antialias: true,
              toneMapping: THREE.ACESFilmicToneMapping,
              toneMappingExposure: theme === 'light' ? 1.08 : 1.05,
            }}
            camera={{
              position: isMobile
                ? CAMERA_OVERVIEW_MOBILE.position
                : CAMERA_OVERVIEW_SHOT.position,
              fov: isMobile ? 56 : 42,
            }}
          >
            <color attach="background" args={[studioBgHex]} />
            <fog attach="fog" args={[studioBgHex, 32, 74]} />

            <StudioSkyDome theme={theme} />
            <LocalStudioEnvironment theme={theme} />
            <WebGLStatsProbe wrapperRef={wrapperRef} />
            <CameraFocusController
              activeShot={activeCameraShot}
              resetCounter={cameraResetCount}
              zoomSignal={zoomSignal}
              isMobile={isMobile}
              controlsRef={controlsRef}
            />

            {/* Architectural 3-Point Studio & Skylight Illumination */}
            <hemisphereLight
              args={[
                theme === 'light' ? '#f4f7fb' : '#dbeafe',
                theme === 'light' ? '#b8b4aa' : '#0c1016',
                theme === 'light' ? 0.86 : 0.72,
              ]}
            />
            <directionalLight
              castShadow={qualityMode === 'high'}
              position={[11, 16, 12]}
              intensity={theme === 'light' ? 2.1 : 1.65}
              color={theme === 'light' ? '#fff3e0' : '#f8fafc'}
              shadow-bias={-0.0003}
              shadow-normalBias={0.02}
              shadow-radius={3}
              shadow-mapSize={[2048, 2048]}
              shadow-camera-left={-15}
              shadow-camera-right={15}
              shadow-camera-top={11}
              shadow-camera-bottom={-11}
            />
            <directionalLight
              position={[-12, 8, -9]}
              intensity={theme === 'light' ? 0.78 : 0.62}
              color="#c6dcf5"
            />
            <directionalLight
              position={[0, 6, -14]}
              intensity={theme === 'light' ? 0.34 : 0.45}
              color={theme === 'light' ? '#fde68a' : '#38bdf8'}
            />

            <IndustrialSiteGroundAndSky theme={theme} />

            {qualityMode === 'high' && (
              <ContactShadows
                position={[-0.6, -0.29, 0]}
                opacity={theme === 'light' ? 0.36 : 0.56}
                scale={28}
                blur={1.65}
                far={4.5}
                frames={1}
                resolution={512}
              />
            )}

            <SynchronousShaft angularSpeed={animParams.shaftAngularSpeedRadPerSec} />

            {PLANT_COMPONENTS.map((meta) => {
              const outState = result.states[meta.outletStateId];
              const colorHex = temperatureToHexColor(outState.T_K);
              return (
                <ProceduralEquipment
                  key={meta.id}
                  meta={meta}
                  position={COMPONENT_POSITIONS_3D[meta.id]}
                  isSelected={selectedComponent === meta.id}
                  colorHex={colorHex}
                  label={t.components[meta.id].name}
                  componentIndex={componentIndexMap[meta.id]}
                  labelMode={labelMode}
                  theme={theme}
                  shaftAngularSpeed={animParams.shaftAngularSpeedRadPerSec}
                  combustorGlow={animParams.combustorGlow}
                  hrsgTubeBanks={animParams.hrsgTubeBanks}
                  qualityMode={qualityMode}
                  viewMode={viewMode}
                  onSelect={() => {
                    setHasInteracted(true);
                    onSelectComponent(meta.id);
                    setFocusedComponent(meta.id);
                  }}
                />
              );
            })}

            {animParams.pipes.map((seg) => (
              <IndustrialPipeWithParticles
                key={seg.id}
                seg={seg}
                pipeColorMode={pipeColorMode}
                viewMode={viewMode}
                qualityMode={qualityMode}
              />
            ))}

            <PlumeAndShimmerEffects
              stackPlume={animParams.stackPlume}
              coolingPlume={animParams.coolingTowerPlume}
              heatShimmer={animParams.heatShimmer}
              showScenery={showScenery}
              qualityMode={qualityMode}
            />

            {showScenery && <OptionalPlantScenery theme={theme} />}

            {!isMobile && (
              <GizmoHelper alignment="bottom-left" margin={[54, 174]}>
                <GizmoViewport
                  axisColors={['#64748b', '#0c5e78', '#64748b']}
                  labelColor={theme === 'light' ? '#14181f' : '#eef2f6'}
                />
              </GizmoHelper>
            )}

            <OrbitControls
              ref={controlsRef}
              makeDefault
              enablePan
              enableZoom
              enableRotate
              minDistance={2.6}
              maxDistance={46}
              target={
                isMobile ? CAMERA_OVERVIEW_MOBILE.target : CAMERA_OVERVIEW_SHOT.target
              }
              onStart={() => setHasInteracted(true)}
            />
          </Canvas>
        </CanvasErrorBoundary>
      </div>
    </section>
  );
};
