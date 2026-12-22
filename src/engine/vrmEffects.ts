import * as THREE from 'three';
import type { VRM, VRMHumanBoneName } from '@pixiv/three-vrm';

// ======================================================
// 1. GENSHIN-STYLE SMOOTH DAMPING UTILITIES
// ======================================================

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-lambda * dt));
}

export function dampVec3(current: THREE.Vector3, target: THREE.Vector3, lambda: number, dt: number): THREE.Vector3 {
  const f = 1 - Math.exp(-lambda * dt);
  current.lerp(target, f);
  return current;
}

// ======================================================
// 2. SMOOTH FACIAL EXPRESSION BLENDER (NO SNAPPING!)
// ======================================================

const EXP_KEYS = ['angry', 'happy', 'sad', 'surprised', 'relaxed', 'blink', 'aa', 'oh'] as const;
export type ExpressionKey = (typeof EXP_KEYS)[number];
export type ExpressionMap = Partial<Record<ExpressionKey, number>>;

export class VrmExpressionBlender {
  private readonly current: Record<ExpressionKey, number> = {
    angry: 0, happy: 0, sad: 0, surprised: 0, relaxed: 0, blink: 0, aa: 0, oh: 0,
  };
  private readonly target: Record<ExpressionKey, number> = {
    angry: 0, happy: 0, sad: 0, surprised: 0, relaxed: 0, blink: 0, aa: 0, oh: 0,
  };

  public setTarget(values: ExpressionMap): void {
    for (const k of EXP_KEYS) {
      this.target[k] = values[k] ?? 0;
    }
  }

  public update(vrm: VRM, dt: number, speed = 14): void {
    const em = vrm.expressionManager;
    if (!em) return;
    for (const k of EXP_KEYS) {
      const rate = k === 'blink' ? 28 : speed;
      this.current[k] = damp(this.current[k], this.target[k], rate, dt);
      try {
        em.setValue(k, this.current[k]);
      } catch {
        // Optional blendshape not present on every VRM
      }
    }
  }
}

// ======================================================
// 3. GENSHIN-GRADE DYNAMIC HAIR & CLOTH SPRING PHYSICS
// ======================================================

interface JointBaseline {
  joint: {
    settings: {
      gravityDir: THREE.Vector3;
      gravityPower: number;
      stiffness: number;
      dragForce: number;
    };
  };
  baseDir: THREE.Vector3;
  basePower: number;
  phaseOffset: number;
}

export class VrmSpringPhysicsDriver {
  private readonly joints: JointBaseline[] = [];
  private readonly impulse = new THREE.Vector3();
  private clock = 0;

  constructor(vrm: VRM, phaseSeed = 0) {
    const mgr = vrm.springBoneManager;
    if (!mgr) return;
    let idx = 0;
    for (const joint of mgr.joints) {
      const s = joint.settings as unknown as JointBaseline['joint']['settings'];
      if (!s || !s.gravityDir) continue;
      // Tuned for natural hair & cloth physics that ALWAYS obey downward gravity
      s.stiffness = Math.max(0.32, s.stiffness * 0.84);
      s.dragForce = Math.max(0.28, Math.min(0.48, s.dragForce * 0.9));

      this.joints.push({
        joint: { settings: s },
        baseDir: s.gravityDir.clone(),
        basePower: Math.max(0.95, s.gravityPower),
        phaseOffset: phaseSeed + idx * 0.43,
      });
      idx += 1;
    }
  }

  public addImpulse(x: number, y: number, z: number): void {
    this.impulse.x = THREE.MathUtils.clamp(this.impulse.x + x * 0.65, -3.5, 3.5);
    this.impulse.y = THREE.MathUtils.clamp(this.impulse.y + y * 0.25, -2.5, 0.45);
    this.impulse.z = THREE.MathUtils.clamp(this.impulse.z + z * 0.65, -3.5, 3.5);
  }

  public update(dt: number, ambientWind = 1.0): void {
    this.clock += dt;
    const decay = Math.exp(-6.0 * dt);
    this.impulse.multiplyScalar(decay);

    const tmpDir = new THREE.Vector3();
    for (const item of this.joints) {
      const p = this.clock * 1.9 + item.phaseOffset;
      const breezeX = (Math.sin(p) * 0.16 + Math.sin(p * 2.1) * 0.06) * ambientWind;
      const breezeZ = (Math.cos(p * 0.85) * 0.12 + Math.sin(p * 1.5) * 0.05) * ambientWind;

      tmpDir
        .copy(item.baseDir)
        .multiplyScalar(item.basePower)
        .add(new THREE.Vector3(breezeX + this.impulse.x, this.impulse.y, breezeZ + this.impulse.z));

      // Real gravity guard: hair & clothes always hang downward, flowing sideways/back on motion
      tmpDir.y = Math.min(-0.55, tmpDir.y);

      const mag = tmpDir.length();
      if (mag > 0.001) {
        item.joint.settings.gravityDir.copy(tmpDir).divideScalar(mag);
        item.joint.settings.gravityPower = Math.min(3.2, mag);
      }
    }
  }
}

// ======================================================
// 4. WORLD-SPACE CHEEK LOCATOR & OPEN-PALM FINGERS
//    (Zero robotic IK — pure finger flattening on real mocap!)
// ======================================================

const _qId = new THREE.Quaternion();
const _qTmp = new THREE.Quaternion();
const _eTmp = new THREE.Euler();

export function getVrmBasis(vrm: VRM): {
  forward: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  chestPos: THREE.Vector3;
  headPos: THREE.Vector3;
} {
  vrm.scene.updateWorldMatrix(true, true);
  const q = new THREE.Quaternion();
  vrm.scene.getWorldQuaternion(q);
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(q).normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(forward, up).normalize();

  const chestNode =
    vrm.humanoid.getRawBoneNode('upperChest') ??
    vrm.humanoid.getRawBoneNode('chest') ??
    vrm.humanoid.getRawBoneNode('spine');
  const headNode = vrm.humanoid.getRawBoneNode('head');
  const chestPos = new THREE.Vector3();
  const headPos = new THREE.Vector3();
  if (chestNode) chestNode.getWorldPosition(chestPos);
  else chestPos.copy(vrm.scene.position).add(new THREE.Vector3(0, 1.15, 0));
  if (headNode) headNode.getWorldPosition(headPos);
  else headPos.copy(vrm.scene.position).add(new THREE.Vector3(0, 1.45, 0));

  return { forward, right, up, chestPos, headPos };
}

/**
 * Returns the exact world-space 3D position of a fighter's camera-facing cheek
 * for accurate shockwaves, chalk dust bursts, and hit sparks.
 */
export function getDefenderCheekWorldPos(vrm: VRM, cameraFacingSide: 1 | -1): THREE.Vector3 {
  const { forward, right, headPos } = getVrmBasis(vrm);
  return headPos
    .clone()
    .addScaledVector(forward, 0.095)
    .addScaledVector(right, -0.062 * cameraFacingSide)
    .add(new THREE.Vector3(0, 0.045, 0));
}

const RIGHT_FINGERS: VRMHumanBoneName[] = [
  'rightThumbMetacarpal', 'rightThumbProximal', 'rightThumbDistal',
  'rightIndexProximal', 'rightIndexIntermediate', 'rightIndexDistal',
  'rightMiddleProximal', 'rightMiddleIntermediate', 'rightMiddleDistal',
  'rightRingProximal', 'rightRingIntermediate', 'rightRingDistal',
  'rightLittleProximal', 'rightLittleIntermediate', 'rightLittleDistal',
];

const LEFT_FINGERS: VRMHumanBoneName[] = [
  'leftThumbMetacarpal', 'leftThumbProximal', 'leftThumbDistal',
  'leftIndexProximal', 'leftIndexIntermediate', 'leftIndexDistal',
  'leftMiddleProximal', 'leftMiddleIntermediate', 'leftMiddleDistal',
  'leftRingProximal', 'leftRingIntermediate', 'leftRingDistal',
  'leftLittleProximal', 'leftLittleIntermediate', 'leftLittleDistal',
];

/**
 * Gently straightens finger bones into an open flat slapping palm on top of
 * real artist-authored mocap swings (leaving shoulders, elbows, wrists & torso 100% mocap!).
 */
export function applyOpenPalmHand(vrm: VRM, side: 'right' | 'left' | 'both', weight = 1): void {
  const w = THREE.MathUtils.clamp(weight, 0, 1);
  if (w <= 0.001) return;

  const openList = (bones: VRMHumanBoneName[], isRight: boolean) => {
    const s = isRight ? 1 : -1;
    for (const name of bones) {
      const node = vrm.humanoid.getNormalizedBoneNode(name);
      if (!node) continue;
      if (name.includes('ThumbMetacarpal')) {
        _eTmp.set(0.06, -0.18 * s, 0.2 * s);
        _qTmp.setFromEuler(_eTmp);
      } else if (name.includes('IndexProximal')) {
        _eTmp.set(0, 0.05 * s, 0);
        _qTmp.setFromEuler(_eTmp);
      } else if (name.includes('LittleProximal')) {
        _eTmp.set(0, -0.07 * s, 0);
        _qTmp.setFromEuler(_eTmp);
      } else {
        _qTmp.copy(_qId);
      }
      node.quaternion.slerp(_qTmp, w);
    }
  };

  if (side === 'right' || side === 'both') openList(RIGHT_FINGERS, true);
  if (side === 'left' || side === 'both') openList(LEFT_FINGERS, false);
}

const _vSh = new THREE.Vector3();
const _vHd = new THREE.Vector3();
const _vArm = new THREE.Vector3();
const _vUp = new THREE.Vector3(0, 1, 0);
const _vAxis = new THREE.Vector3();
const _qPar = new THREE.Quaternion();
const _qParInv = new THREE.Quaternion();
const _qLiftW = new THREE.Quaternion();
const _qLiftL = new THREE.Quaternion();

/**
 * Gently tilts the real artist-authored mocap swing plane at the shoulder by a small
 * world-vertical pitch angle so shorter or taller fighters' open palms sweep right across
 * the opponent's exact cheek height — preserving 100% of the natural mocap elbow & wrist motion.
 */
export function aimSlapSwingAtCheekHeight(
  vrm: VRM,
  side: 'right' | 'left',
  targetCheekY: number,
  weight = 1
): void {
  const w = THREE.MathUtils.clamp(weight, 0, 1);
  if (w <= 0.001) return;

  const upper = vrm.humanoid.getNormalizedBoneNode(side === 'right' ? 'rightUpperArm' : 'leftUpperArm');
  const hand = vrm.humanoid.getNormalizedBoneNode(side === 'right' ? 'rightHand' : 'leftHand');
  if (!upper || !hand || !upper.parent) return;

  vrm.scene.updateWorldMatrix(true, true);
  upper.getWorldPosition(_vSh);
  hand.getWorldPosition(_vHd);
  _vArm.subVectors(_vHd, _vSh);
  const armLen = _vArm.length();
  if (armLen < 0.12) return;

  const curElev = Math.asin(THREE.MathUtils.clamp(_vArm.y / armLen, -0.95, 0.95));
  const desiredElev = Math.asin(THREE.MathUtils.clamp((targetCheekY - _vSh.y) / armLen, -0.85, 0.92));
  const deltaAngle = THREE.MathUtils.clamp(desiredElev - curElev, -0.35, 0.98) * w;
  if (Math.abs(deltaAngle) < 0.01) return;

  _vAxis.crossVectors(_vArm, _vUp);
  if (_vAxis.lengthSq() < 1e-5) return;
  _vAxis.normalize();

  _qLiftW.setFromAxisAngle(_vAxis, deltaAngle);
  upper.parent.getWorldQuaternion(_qPar);
  _qParInv.copy(_qPar).invert();
  _qLiftL.copy(_qParInv).multiply(_qLiftW).multiply(_qPar);
  upper.quaternion.premultiply(_qLiftL);
  upper.updateWorldMatrix(true, true);
}

// ======================================================
// 5. 3D CHEEK BRUISE, HANDPRINT, BAND-AID, DIZZY STARS & SWEAT DROPS
// ======================================================

function createSlapMarkTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 68, 8, 64, 66, 54);
    g.addColorStop(0, 'rgba(255, 42, 85, 0.9)');
    g.addColorStop(0.55, 'rgba(244, 63, 94, 0.5)');
    g.addColorStop(1, 'rgba(244, 63, 94, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);

    ctx.fillStyle = 'rgba(225, 29, 72, 0.76)';
    const fingers = [
      { x: 36, y: 26, w: 11, h: 40, r: -0.22 },
      { x: 52, y: 18, w: 11, h: 46, r: -0.08 },
      { x: 68, y: 20, w: 11, h: 44, r: 0.08 },
      { x: 84, y: 28, w: 10, h: 38, r: 0.22 },
    ];
    for (const f of fingers) {
      ctx.save();
      ctx.translate(f.x, f.y + f.h * 0.5);
      ctx.rotate(f.r);
      ctx.beginPath();
      ctx.roundRect(-f.w * 0.5, -f.h * 0.5, f.w, f.h, 5);
      ctx.fill();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.ellipse(62, 80, 26, 20, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBandAidTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const bg = ctx.createRadialGradient(64, 64, 10, 64, 64, 54);
    bg.addColorStop(0, 'rgba(126, 34, 206, 0.55)');
    bg.addColorStop(0.65, 'rgba(225, 29, 72, 0.34)');
    bg.addColorStop(1, 'rgba(126, 34, 206, 0)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 128, 128);

    const drawStrip = (angle: number) => {
      ctx.save();
      ctx.translate(64, 64);
      ctx.rotate(angle);
      ctx.fillStyle = '#fffbeb';
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(-42, -13, 84, 26, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(-14, -9, 28, 18);
      ctx.restore();
    };
    drawStrip(Math.PI / 4);
    drawStrip(-Math.PI / 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStarShape(): THREE.Shape {
  const shape = new THREE.Shape();
  const pts = 5;
  for (let i = 0; i < pts * 2; i++) {
    const r = i % 2 === 0 ? 0.042 : 0.018;
    const a = (i / (pts * 2)) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

export class FighterDamageRig {
  private readonly root = new THREE.Group();
  private readonly slapMarkMat: THREE.MeshBasicMaterial;
  private readonly bandAidMat: THREE.MeshBasicMaterial;
  private readonly slapMarkMesh: THREE.Mesh;
  private readonly bandAidMesh: THREE.Mesh;
  private readonly starGroup = new THREE.Group();
  private readonly sweatDrops: Array<{ mesh: THREE.Mesh; phase: number; baseX: number }> = [];
  private clock = 0;

  constructor(vrm: VRM, cheekSide: 1 | -1) {
    const headBone = vrm.humanoid.getRawBoneNode('head');
    const slapTex = createSlapMarkTexture();
    const bandTex = createBandAidTexture();

    this.slapMarkMat = new THREE.MeshBasicMaterial({
      map: slapTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    });
    this.bandAidMat = new THREE.MeshBasicMaterial({
      map: bandTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -6,
    });

    const localSide = -cheekSide;
    const cheekX = 0.062 * localSide;
    const cheekY = 0.044;
    const cheekZ = -0.084;

    this.slapMarkMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.078, 0.078), this.slapMarkMat);
    this.slapMarkMesh.position.set(cheekX, cheekY, cheekZ);
    this.slapMarkMesh.rotation.y = Math.PI - 0.52 * localSide;
    this.slapMarkMesh.visible = false;
    this.root.add(this.slapMarkMesh);

    this.bandAidMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.068, 0.068), this.bandAidMat);
    this.bandAidMesh.position.set(cheekX * 1.03, cheekY + 0.008, cheekZ - 0.004);
    this.bandAidMesh.rotation.y = Math.PI - 0.52 * localSide;
    this.bandAidMesh.visible = false;
    this.root.add(this.bandAidMesh);

    const starGeo = new THREE.ShapeGeometry(createStarShape());
    const starMat = new THREE.MeshBasicMaterial({
      color: 0xffe53b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
    });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const star = new THREE.Mesh(starGeo, starMat);
      star.position.set(Math.cos(a) * 0.16, 0, Math.sin(a) * 0.16);
      this.starGroup.add(star);
    }
    this.starGroup.position.set(0, 0.25, 0);
    this.starGroup.visible = false;
    this.root.add(this.starGroup);

    const dropGeo = new THREE.SphereGeometry(0.016, 8, 8);
    const dropMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.92,
    });
    for (let i = 0; i < 3; i++) {
      const mesh = new THREE.Mesh(dropGeo, dropMat);
      mesh.scale.set(0.75, 1.45, 0.75);
      mesh.visible = false;
      this.root.add(mesh);
      this.sweatDrops.push({ mesh, phase: i * 0.33, baseX: (0.11 + i * 0.025) * localSide });
    }

    if (headBone) {
      headBone.add(this.root);
    }
  }

  public update(
    dt: number,
    opts: {
      hpRatio: number;
      freshSlapFlash: number;
      dizzy: boolean;
      sweating: boolean;
    }
  ): void {
    this.clock += dt;
    const damageRatio = THREE.MathUtils.clamp(1 - opts.hpRatio, 0, 1);

    const markAlpha = Math.min(0.95, Math.max(opts.freshSlapFlash * 0.95, damageRatio > 0.06 ? 0.4 + damageRatio * 0.56 : 0));
    this.slapMarkMesh.visible = markAlpha > 0.04;
    this.slapMarkMat.opacity = markAlpha;
    this.slapMarkMesh.scale.setScalar(1 + opts.freshSlapFlash * 0.22);

    const bandAlpha = opts.hpRatio < 0.55 ? THREE.MathUtils.clamp((0.55 - opts.hpRatio) * 3.2, 0, 0.96) : 0;
    this.bandAidMesh.visible = bandAlpha > 0.04;
    this.bandAidMat.opacity = bandAlpha;

    const showStars = opts.dizzy || (opts.hpRatio > 0 && opts.hpRatio < 0.22);
    this.starGroup.visible = showStars;
    if (showStars) {
      this.starGroup.rotation.y = this.clock * 5.2;
      this.starGroup.position.y = 0.24 + Math.sin(this.clock * 6) * 0.015;
      for (const child of this.starGroup.children) {
        child.rotation.y = -this.starGroup.rotation.y;
        child.rotation.z = this.clock * 4;
      }
    }

    for (const d of this.sweatDrops) {
      if (!opts.sweating) {
        d.mesh.visible = false;
        continue;
      }
      const cyc = (this.clock * 2.1 + d.phase) % 1;
      d.mesh.visible = true;
      d.mesh.position.set(
        d.baseX + Math.sin(cyc * Math.PI) * 0.03 * Math.sign(d.baseX),
        0.14 + Math.sin(cyc * Math.PI) * 0.07 - cyc * 0.06,
        -0.04
      );
      const sc = Math.sin(cyc * Math.PI);
      d.mesh.scale.set(0.7 * sc, 1.45 * sc, 0.7 * sc);
    }
  }

  public dispose(): void {
    this.slapMarkMat.map?.dispose();
    this.slapMarkMat.dispose();
    this.bandAidMat.map?.dispose();
    this.bandAidMat.dispose();
    this.root.parent?.remove(this.root);
  }
}

export function createSlapArcMesh(colorHex = 0x00e5ff): THREE.Mesh {
  const geo = new THREE.RingGeometry(0.28, 0.48, 28, 1, -Math.PI * 0.35, Math.PI * 0.9);
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.visible = false;
  return mesh;
}

export function createDimensionSlashes(): THREE.Group {
  const group = new THREE.Group();
  const angles = [0.38, -0.46, 0.12];
  const yOffsets = [0.22, -0.04, -0.24];
  for (let i = 0; i < 3; i++) {
    const slash = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 0.075),
      new THREE.MeshBasicMaterial({
        color: i === 1 ? 0xffe53b : 0xff2a55,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    slash.position.set(0, yOffsets[i], 0.15 + i * 0.04);
    slash.rotation.z = angles[i];
    group.add(slash);
  }
  group.visible = false;
  return group;
}
