/**
 * Real-Time 3D Vinyl Toy Brawler Sculpted Avatar Engine (Brawl Stars × Rumbleverse Style)
 *
 * Builds a smooth, seamlessly skinned THREE.SkinnedMesh humanoid directly onto the native
 * 65-bone Mesh2Motion skeleton — supporting live Gender, Weight (Skinny <-> Heavy),
 * Muscle (0 <-> Buff), Height, Oversized Slapping Hands, Hairstyles, Expressive 3D Eyes/Brows/Mouth,
 * Facial Hair, Accessories, Outfits, Squash-and-Stretch Impact Physics, and Exact Floor Grounding!
 */

import * as THREE from 'three';
import type { AvatarConfig } from '../data/avatar';
import { damp, FighterDamageRig } from './vrmEffects';
import {
  cloneM2MRestRig,
  type M2MClipName,
  type M2MLibraryBundle,
} from './m2mLibrary';

export type VinylExpression =
  | 'neutral'
  | 'happy'
  | 'angry'
  | 'surprised'
  | 'stung'
  | 'dizzy'
  | 'smug'
  | 'ko';

export interface PlayVinylClipOptions {
  loop?: boolean;
  fadeIn?: number;
  timeScale?: number;
  clampWhenFinished?: boolean;
  forceRestart?: boolean;
}

// ======================================================
// 1. SATIN VINYL PBR MATERIAL FACTORY
// ======================================================

function makeVinylMat(
  color: string | number,
  opts: { roughness?: number; metalness?: number; emissive?: number; emissiveIntensity?: number } = {}
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.44,
    metalness: opts.metalness ?? 0.04,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
  });
}

function darkenHex(hex: string, factor = 0.72): THREE.Color {
  return new THREE.Color(hex).multiplyScalar(factor);
}

function lightenHex(hex: string, mix = 0.25): THREE.Color {
  return new THREE.Color(hex).lerp(new THREE.Color(0xffffff), mix);
}

// ======================================================
// 2. SEAMLESS MULTI-BONE SKINNED LOFT GEOMETRY BUILDER
//    Builds smooth organic limbs & torsos with ZERO joint seams!
// ======================================================

interface LoftRing {
  center: THREE.Vector3;
  axisU: THREE.Vector3; // local width direction
  axisV: THREE.Vector3; // local depth direction
  rx: number;
  rz: number;
  /** Optional custom radial modulation around angle theta [0..2PI] */
  shapeFn?: (theta: number) => [number, number];
  /** Up to 4 bone influences: [boneIdx, weight] */
  weights: Array<[number, number]>;
}

function buildSkinnedLoft(
  rings: LoftRing[],
  radialSegs: number,
  capStart = true,
  capEnd = true
): THREE.BufferGeometry {
  const positions: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];
  const indices: number[] = [];

  const pushWeight = (wList: Array<[number, number]>) => {
    const padded: Array<[number, number]> = [
      wList[0] ?? [0, 0],
      wList[1] ?? [0, 0],
      wList[2] ?? [0, 0],
      wList[3] ?? [0, 0],
    ];
    let sum = padded[0][1] + padded[1][1] + padded[2][1] + padded[3][1];
    if (sum <= 0.0001) {
      padded[0] = [0, 1];
      sum = 1;
    }
    for (let k = 0; k < 4; k++) {
      skinIndices.push(padded[k][0]);
      skinWeights.push(padded[k][1] / sum);
    }
  };

  const stride = radialSegs + 1;
  const p = new THREE.Vector3();

  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    for (let s = 0; s <= radialSegs; s++) {
      const theta = (s / radialSegs) * Math.PI * 2;
      let cx = Math.cos(theta) * ring.rx;
      let cz = Math.sin(theta) * ring.rz;
      if (ring.shapeFn) {
        const [mx, mz] = ring.shapeFn(theta);
        cx *= mx;
        cz *= mz;
      }
      p.copy(ring.center)
        .addScaledVector(ring.axisU, cx)
        .addScaledVector(ring.axisV, cz);
      positions.push(p.x, p.y, p.z);
      pushWeight(ring.weights);
    }
  }

  // Auto-detect winding sign so outward normals ALWAYS point away from the ring center
  let flipWinding = false;
  if (rings.length >= 2) {
    const r0 = rings[0];
    const r1 = rings[1];
    const tangent = r1.center.clone().sub(r0.center);
    const crossUV = new THREE.Vector3().crossVectors(r0.axisU, r0.axisV);
    // If (axisU x axisV) points opposite to tangent, flip triangle winding
    if (crossUV.dot(tangent) > 0) {
      flipWinding = true;
    }
  }

  for (let r = 0; r < rings.length - 1; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = (r + 1) * stride + s;
      const d = c + 1;
      if (flipWinding) {
        indices.push(a, b, c, b, d, c);
      } else {
        indices.push(a, c, b, b, c, d);
      }
    }
  }

  if (capStart && rings.length > 0) {
    const first = rings[0];
    const centerIdx = positions.length / 3;
    positions.push(first.center.x, first.center.y, first.center.z);
    pushWeight(first.weights);
    for (let s = 0; s < radialSegs; s++) {
      if (flipWinding) indices.push(centerIdx, s + 1, s);
      else indices.push(centerIdx, s, s + 1);
    }
  }

  if (capEnd && rings.length > 0) {
    const last = rings[rings.length - 1];
    const base = (rings.length - 1) * stride;
    const centerIdx = positions.length / 3;
    positions.push(last.center.x, last.center.y, last.center.z);
    pushWeight(last.weights);
    for (let s = 0; s < radialSegs; s++) {
      if (flipWinding) indices.push(centerIdx, base + s, base + s + 1);
      else indices.push(centerIdx, base + s + 1, base + s);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Helper: converts a standard non-skinned geometry positioned in world/rest space into a single-bone SkinnedMesh geometry */
function skinGeometryToBone(geo: THREE.BufferGeometry, boneIndex: number): THREE.BufferGeometry {
  const count = geo.attributes.position.count;
  const si = new Uint16Array(count * 4);
  const sw = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    si[i * 4] = boneIndex;
    sw[i * 4] = 1;
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  return geo;
}

// ======================================================
// 3. EXPRESSIVE 3D VINYL FACE & HAIRSTYLE BUILDER
// ======================================================

interface VinylFaceRig {
  headScalePivot: THREE.Group;
  hairBounceGroup: THREE.Group;
  leftLidTop: THREE.Mesh;
  rightLidTop: THREE.Mesh;
  leftPupilGroup: THREE.Group;
  rightPupilGroup: THREE.Group;
  leftBrow: THREE.Mesh;
  rightBrow: THREE.Mesh;
  mouthSmile: THREE.Group;
  mouthOpen: THREE.Group;
  mouthGrit: THREE.Group;
  mouthShock: THREE.Mesh;
  eyeBaseY: number;
  browBaseY: number;
  cheekAnchorR: THREE.Object3D;
  cheekAnchorL: THREE.Object3D;
  damageRig: FighterDamageRig;
}

function buildVinylHeadAndFace(
  config: AvatarConfig,
  skinMat: THREE.MeshStandardMaterial,
  hairMat: THREE.MeshStandardMaterial,
  cheekSide: 1 | -1
): VinylFaceRig {
  const w = config.weight / 100;
  const m = config.muscle / 100;
  const isFem = config.gender === 'feminine';
  const isMasc = config.gender === 'masculine';

  // Head pivot allows real squash-and-stretch spring physics without disturbing bone animations!
  const headScalePivot = new THREE.Group();
  headScalePivot.position.set(0, 0.135, 0.01);

  // Stylized Brawl-Stars / Rumbleverse head proportions (generous expressive head!)
  const headW = 0.165 * (0.94 + w * 0.16 + m * 0.06) * (isFem ? 0.94 : 1.0);
  const headH = 0.188 * (0.98 + (isMasc ? 0.04 : 0));
  const headD = 0.168 * (0.95 + w * 0.12);

  // Sculpted cranium + lower jaw contour
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 20), skinMat);
  cranium.scale.set(headW, headH, headD);
  cranium.castShadow = true;
  headScalePivot.add(cranium);

  // Sculpted vinyl jaw / cheeks (chubbier when weight is high, squarer when muscular/masculine!)
  const jaw = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 14), skinMat);
  jaw.scale.set(
    headW * (isMasc ? 0.84 + m * 0.12 + w * 0.12 : 0.72 + w * 0.18),
    headH * 0.56,
    headD * 0.82
  );
  jaw.position.set(0, -headH * 0.42, headD * 0.16);
  headScalePivot.add(jaw);

  // Cute rounded vinyl ears
  const earGeo = new THREE.SphereGeometry(0.036, 14, 12);
  const earL = new THREE.Mesh(earGeo, skinMat);
  earL.scale.set(0.65, 1.05, 0.85);
  earL.position.set(headW * 0.96, -0.01, -0.01);
  const earR = earL.clone();
  earR.position.x = -headW * 0.96;
  headScalePivot.add(earL, earR);

  // Sculpted cute stylized nose
  const noseMat = makeVinylMat(darkenHex(config.skinTone, 0.93).getHex(), { roughness: 0.46 });
  const nose = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.016, 8, 12), noseMat);
  nose.position.set(0, -0.012, headD * 0.99);
  nose.rotation.x = 0.35;
  headScalePivot.add(nose);

  // --- EXPRESSIVE 3D CARTOON EYES ---
  const eyeWhiteMat = makeVinylMat(0xfdfdfd, { roughness: 0.18, metalness: 0.02 });
  const irisMat = makeVinylMat(config.eyeColor, { roughness: 0.2, metalness: 0.05 });
  const pupilMat = makeVinylMat(0x0b0f19, { roughness: 0.12 });
  const catchlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const lidMat = makeVinylMat(darkenHex(config.skinTone, 0.9).getHex(), { roughness: 0.48 });

  const eyeScaleY =
    config.eyeStyle === 'wide' ? 1.18 : config.eyeStyle === 'fierce' ? 0.86 : config.eyeStyle === 'chill' ? 0.78 : 1.0;
  const eyeSpacing = headW * 0.41;
  const eyeBaseY = 0.022;
  const eyeZ = headD * 0.84;

  const buildEye = (sideSign: 1 | -1) => {
    const group = new THREE.Group();
    group.position.set(eyeSpacing * sideSign, eyeBaseY, eyeZ);
    group.rotation.y = sideSign * 0.22;

    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.036, 16, 14), eyeWhiteMat);
    sclera.scale.set(0.98, 1.08 * eyeScaleY, 0.56);
    group.add(sclera);

    const pupilGroup = new THREE.Group();
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.024, 14, 12), irisMat);
    iris.scale.set(1, 1.05 * eyeScaleY, 0.42);
    iris.position.set(0, 0, 0.014);
    pupilGroup.add(iris);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.014, 12, 10), pupilMat);
    pupil.scale.set(1, 1.04, 0.4);
    pupil.position.set(0, 0, 0.02);
    pupilGroup.add(pupil);

    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 8, 8), catchlightMat);
    dot.position.set(0.008 * sideSign, 0.009, 0.025);
    pupilGroup.add(dot);
    group.add(pupilGroup);

    // Animated upper eyelid (rotates down to blink or wince!)
    const lidGeo = new THREE.SphereGeometry(0.039, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const lidTop = new THREE.Mesh(lidGeo, lidMat);
    lidTop.scale.set(1.02, 1.12 * eyeScaleY, 0.62);
    lidTop.rotation.x = config.eyeStyle === 'chill' ? -0.35 : -0.95;
    group.add(lidTop);

    // Subtle feminine upper lash accent
    if (isFem) {
      const lash = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.009, 0.012), pupilMat);
      lash.position.set(0.005 * sideSign, 0.034 * eyeScaleY, 0.014);
      lash.rotation.z = -0.14 * sideSign;
      group.add(lash);
    }

    headScalePivot.add(group);
    return { lidTop, pupilGroup };
  };

  const leftEye = buildEye(1);
  const rightEye = buildEye(-1);

  // --- EXPRESSIVE 3D EYEBROWS ---
  const browMat = makeVinylMat(darkenHex(config.hairColor, 0.78).getHex(), { roughness: 0.45 });
  const browThick = config.browStyle === 'thick' ? 0.022 : config.browStyle === 'arched' ? 0.013 : 0.017;
  const browBaseY = eyeBaseY + 0.056;

  const browGeo = new THREE.CapsuleGeometry(browThick * 0.52, 0.052, 6, 10);
  browGeo.rotateZ(Math.PI / 2);
  const leftBrow = new THREE.Mesh(browGeo, browMat);
  leftBrow.position.set(eyeSpacing, browBaseY, headD * 0.91);
  leftBrow.rotation.y = 0.22;
  const rightBrow = new THREE.Mesh(browGeo, browMat);
  rightBrow.position.set(-eyeSpacing, browBaseY, headD * 0.91);
  rightBrow.rotation.y = -0.22;
  headScalePivot.add(leftBrow, rightBrow);

  // --- EXPRESSIVE 3D MOUTHS (SMILE / OPEN YELL / GRITTED / SHOCKED O) ---
  const mouthDarkMat = makeVinylMat(0x3a141c, { roughness: 0.5 });
  const teethMat = makeVinylMat(0xffffff, { roughness: 0.18 });
  const tongueMat = makeVinylMat(0xf472b6, { roughness: 0.4 });
  const mouthY = -headH * 0.42;
  const mouthZ = headD * 0.97;

  // 1. Confident vinyl grin with white teeth (just like the teal hoodie guy!)
  const mouthSmile = new THREE.Group();
  mouthSmile.position.set(0, mouthY, mouthZ);
  const smileBack = new THREE.Mesh(new THREE.CapsuleGeometry(0.017, 0.044, 6, 10), mouthDarkMat);
  smileBack.rotation.z = Math.PI / 2;
  smileBack.scale.set(1, 0.8, 0.42);
  const smileTeeth = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.04, 6, 10), teethMat);
  smileTeeth.rotation.z = Math.PI / 2;
  smileTeeth.position.set(0, 0.005, 0.004);
  smileTeeth.scale.set(1, 0.72, 0.42);
  mouthSmile.add(smileBack, smileTeeth);
  headScalePivot.add(mouthSmile);

  // 2. Open battle-yell mouth
  const mouthOpen = new THREE.Group();
  mouthOpen.position.set(0, mouthY - 0.005, mouthZ);
  const openCav = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 10), mouthDarkMat);
  openCav.scale.set(1.15, 0.92, 0.42);
  const openTeeth = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.012, 0.014), teethMat);
  openTeeth.position.set(0, 0.016, 0.008);
  const openTongue = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), tongueMat);
  openTongue.position.set(0, -0.014, 0.006);
  openTongue.scale.set(1.05, 0.55, 0.45);
  mouthOpen.add(openCav, openTeeth, openTongue);
  mouthOpen.visible = false;
  headScalePivot.add(mouthOpen);

  // 3. Gritted clenched teeth (buff bruiser & stung reaction!)
  const mouthGrit = new THREE.Group();
  mouthGrit.position.set(0, mouthY, mouthZ + 0.004);
  const gritPlate = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.05, 6, 10), teethMat);
  gritPlate.rotation.z = Math.PI / 2;
  gritPlate.scale.set(1, 0.75, 0.4);
  const gritLine = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.003, 0.014), mouthDarkMat);
  gritLine.position.z = 0.004;
  mouthGrit.add(gritPlate, gritLine);
  mouthGrit.visible = false;
  headScalePivot.add(mouthGrit);

  // 4. Shocked O mouth
  const mouthShock = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 10), mouthDarkMat);
  mouthShock.position.set(0, mouthY - 0.004, mouthZ + 0.003);
  mouthShock.scale.set(0.82, 1.08, 0.42);
  mouthShock.visible = false;
  headScalePivot.add(mouthShock);

  // --- FACIAL HAIR / FACE EXTRAS ---
  const facialMat = makeVinylMat(darkenHex(config.hairColor, 0.72).getHex(), { roughness: 0.48 });
  if (config.facialHair === 'mustache' || config.facialHair === 'beard') {
    // Iconic chunky handlebar brawler mustache (just like the Mohawk Bruiser in the concept art!)
    const mustGroup = new THREE.Group();
    mustGroup.position.set(0, mouthY + 0.024, mouthZ + 0.012);
    const mSide = (s: 1 | -1) => {
      const tuft = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.036, 8, 12), facialMat);
      tuft.position.set(0.028 * s, -0.006, -0.004);
      tuft.rotation.z = (Math.PI / 2 - 0.42) * s;
      tuft.rotation.y = 0.25 * s;
      return tuft;
    };
    mustGroup.add(mSide(1), mSide(-1));
    headScalePivot.add(mustGroup);
  }
  if (config.facialHair === 'beard') {
    const beard = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), facialMat);
    beard.scale.set(headW * 0.88, headH * 0.48, headD * 0.82);
    beard.position.set(0, -headH * 0.56, headD * 0.24);
    headScalePivot.add(beard);
  } else if (config.facialHair === 'goatee') {
    const goatee = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 10), facialMat);
    goatee.scale.set(0.95, 1.15, 0.65);
    goatee.position.set(0, mouthY - 0.036, mouthZ - 0.004);
    headScalePivot.add(goatee);
  } else if (config.facialHair === 'bandage') {
    const tapeMat = makeVinylMat(0xfffbeb, { roughness: 0.65 });
    const tape = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.02, 0.012), tapeMat);
    tape.position.set(0, -0.002, headD * 0.99);
    tape.rotation.z = -0.1;
    headScalePivot.add(tape);
  }

  // --- SCULPTED 3D VINYL HAIRSTYLES (HIGH HAIRLINE ABOVE BROWS, CHUNKY SCULPTED LOCKS!) ---
  const hairBounceGroup = new THREE.Group();
  headScalePivot.add(hairBounceGroup);

  const addHairLock = (
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    sx: number,
    sy: number,
    sz: number
  ) => {
    const lock = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 10), hairMat);
    lock.scale.set(sx, sy, sz);
    lock.position.set(x, y, z);
    lock.rotation.set(rx, ry, rz);
    lock.castShadow = true;
    hairBounceGroup.add(lock);
  };

  if (config.hairStyle === 'spiky') {
    // High swept vinyl crown (keeps forehead & expressive eyebrows 100% clear!)
    const crown = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.44), hairMat);
    crown.scale.set(headW * 1.07, headH * 0.96, headD * 1.08);
    crown.position.set(0, 0.048, -0.02);
    crown.rotation.x = -0.22;
    hairBounceGroup.add(crown);
    // Chunky dynamic Brawl-Stars swept hair spikes!
    addHairLock(0.01, headH * 1.04, 0.045, 0.35, 0, -0.28, 0.95, 2.05, 0.72);
    addHairLock(0.088, headH * 0.96, 0.055, 0.32, 0.25, -0.68, 0.85, 1.85, 0.68);
    addHairLock(-0.082, headH * 0.95, 0.045, 0.28, -0.2, 0.62, 0.82, 1.75, 0.66);
    addHairLock(0.13, headH * 0.68, 0.005, 0.12, 0.25, -1.12, 0.72, 1.45, 0.65);
    addHairLock(-0.13, headH * 0.68, 0.005, 0.12, -0.25, 1.12, 0.72, 1.45, 0.65);
    addHairLock(0.0, headH * 0.88, -0.095, -0.65, 0, -0.1, 1.05, 1.85, 0.78);
    addHairLock(-0.085, headH * 0.72, -0.105, -0.85, -0.25, 0.38, 0.88, 1.55, 0.72);
    addHairLock(0.085, headH * 0.72, -0.105, -0.85, 0.25, -0.38, 0.88, 1.55, 0.72);
  } else if (config.hairStyle === 'mohawk') {
    // Bold sculpted rounded vinyl mohawk ridge (just like the Mohawk Bruiser concept!)
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      const angle = -0.32 + t * 1.65;
      const chunk = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.075, 8, 12), hairMat);
      chunk.scale.set(0.82, 1.15, 1.05);
      chunk.position.set(0, Math.cos(angle) * headH * 1.02 + 0.02, Math.sin(angle) * headD * 0.96 * -1 + 0.05);
      chunk.rotation.x = -angle;
      chunk.castShadow = true;
      hairBounceGroup.add(chunk);
    }
  } else if (config.hairStyle === 'afro') {
    const main = new THREE.Mesh(new THREE.SphereGeometry(headW * 1.45, 22, 18), hairMat);
    main.position.set(0, headH * 0.56, -0.045);
    main.castShadow = true;
    hairBounceGroup.add(main);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const puff = new THREE.Mesh(new THREE.SphereGeometry(headW * 0.54, 12, 10), hairMat);
      puff.position.set(Math.cos(a) * headW * 0.92, headH * 0.68 + (i % 2) * 0.04, Math.sin(a) * headD * 0.82 - 0.04);
      hairBounceGroup.add(puff);
    }
  } else if (config.hairStyle === 'ponytail') {
    const crown = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.46), hairMat);
    crown.scale.set(headW * 1.08, headH * 0.98, headD * 1.08);
    crown.position.set(0, 0.045, -0.02);
    crown.rotation.x = -0.2;
    hairBounceGroup.add(crown);
    addHairLock(-0.055, headH * 0.62, headD * 0.78, 0.4, 0, 0.45, 0.75, 1.2, 0.55);
    addHairLock(0.055, headH * 0.62, headD * 0.78, 0.4, 0, -0.45, 0.75, 1.2, 0.55);
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.011, 8, 16), makeVinylMat(0xffc400));
    tie.position.set(0, headH * 0.72, -headD * 0.96);
    tie.rotation.x = 0.7;
    const tail1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.14, 10, 14), hairMat);
    tail1.position.set(0, headH * 0.42, -headD * 1.24);
    tail1.rotation.x = 0.52;
    const tailTip = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.12, 12), hairMat);
    tailTip.position.set(0, headH * 0.12, -headD * 1.38);
    tailTip.rotation.x = Math.PI - 0.2;
    hairBounceGroup.add(tie, tail1, tailTip);
  } else if (config.hairStyle === 'bob') {
    const bob = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
    bob.scale.set(headW * 1.15, headH * 1.06, headD * 1.14);
    bob.position.set(0, 0.04, -0.03);
    bob.rotation.x = -0.2;
    hairBounceGroup.add(bob);
    const sideL = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.11, 8, 12), hairMat);
    sideL.position.set(headW * 0.94, -0.03, 0.01);
    sideL.rotation.z = 0.12;
    const sideR = sideL.clone();
    sideR.position.x = -headW * 0.94;
    sideR.rotation.z = -0.12;
    hairBounceGroup.add(sideL, sideR);
  } else if (config.hairStyle === 'curly') {
    const curls = [
      [0, headH * 0.98, 0.03, 0.072],
      [0.08, headH * 0.92, 0.04, 0.064],
      [-0.08, headH * 0.92, 0.04, 0.064],
      [0.12, headH * 0.68, 0.0, 0.058],
      [-0.12, headH * 0.68, 0.0, 0.058],
      [0.05, headH * 0.94, -0.06, 0.068],
      [-0.06, headH * 0.92, -0.06, 0.068],
      [0, headH * 0.72, -0.11, 0.068],
      [0.09, headH * 0.54, -0.09, 0.055],
      [-0.09, headH * 0.54, -0.09, 0.055],
    ];
    for (const [cx, cy, cz, cr] of curls) {
      const c = new THREE.Mesh(new THREE.SphereGeometry(cr, 12, 10), hairMat);
      c.position.set(cx, cy, cz);
      c.castShadow = true;
      hairBounceGroup.add(c);
    }
  } else if (config.hairStyle === 'undercut') {
    const wave = new THREE.Mesh(new THREE.CapsuleGeometry(headW * 0.56, 0.14, 10, 16), hairMat);
    wave.position.set(0.02, headH * 0.9, 0.02);
    wave.rotation.set(Math.PI / 2 - 0.22, 0, -0.25);
    wave.scale.set(1.05, 1.0, 0.72);
    hairBounceGroup.add(wave);
    const back = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.44), hairMat);
    back.scale.set(headW * 1.04, headH * 0.92, headD * 1.04);
    back.position.set(0, 0.045, -0.025);
    back.rotation.x = -0.18;
    hairBounceGroup.add(back);
  }

  // --- HEAD ACCESSORIES ---
  if (config.accessory === 'shades') {
    const shadeFrame = makeVinylMat(0x111827, { roughness: 0.25, metalness: 0.4 });
    const lensMat = makeVinylMat(0x0ea5e9, { roughness: 0.1, metalness: 0.65, emissive: 0x0284c7, emissiveIntensity: 0.35 });
    const g = new THREE.Group();
    g.position.set(0, eyeBaseY + 0.002, headD * 0.99);
    const lensGeo = new THREE.BoxGeometry(0.068, 0.04, 0.016);
    const l1 = new THREE.Mesh(lensGeo, lensMat);
    l1.position.x = eyeSpacing;
    const l2 = new THREE.Mesh(lensGeo, lensMat);
    l2.position.x = -eyeSpacing;
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.012, 0.014), shadeFrame);
    bridge.position.y = 0.01;
    g.add(l1, l2, bridge);
    headScalePivot.add(g);
  } else if (config.accessory === 'headband') {
    const bandMat = makeVinylMat(0xe11d48, { roughness: 0.5 });
    const band = new THREE.Mesh(new THREE.TorusGeometry(headW * 1.03, 0.02, 10, 28), bandMat);
    band.rotation.x = Math.PI / 2;
    band.position.set(0, browBaseY + 0.036, -0.005);
    band.scale.set(1, headD / headW, 1);
    const tail1 = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.14, 0.008), bandMat);
    tail1.position.set(0.02, browBaseY - 0.02, -headD * 1.12);
    tail1.rotation.set(0.45, 0, 0.2);
    const tail2 = tail1.clone();
    tail2.position.x = -0.02;
    tail2.rotation.z = -0.2;
    hairBounceGroup.add(band, tail1, tail2);
  } else if (config.accessory === 'cap') {
    const capMat = makeVinylMat(config.topColor, { roughness: 0.5 });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), capMat);
    dome.scale.set(headW * 1.1, headH * 0.85, headD * 1.1);
    dome.position.set(0, headH * 0.25, -0.008);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(headW * 0.92, headW * 0.92, 0.016, 16, 1, false, Math.PI * 0.65, Math.PI * 0.7), makeVinylMat(0x18181b));
    brim.position.set(0, headH * 0.28, -headD * 0.72);
    brim.rotation.x = 0.15;
    hairBounceGroup.add(dome, brim);
  }

  // Exact cheek anchors for slap sparks, chalk dust & dynamic slap handprint!
  const cheekAnchorR = new THREE.Object3D();
  cheekAnchorR.position.set(-headW * 0.85, -0.01, headD * 0.62);
  const cheekAnchorL = new THREE.Object3D();
  cheekAnchorL.position.set(headW * 0.85, -0.01, headD * 0.62);
  headScalePivot.add(cheekAnchorR, cheekAnchorL);

  // Reuse our FighterDamageRig (slap mark, X-band-aid, dizzy stars, sweat drops) attached to headScalePivot!
  const fakeVrmLike = {
    humanoid: {
      getRawBoneNode: (name: string) => (name === 'head' ? headScalePivot : null),
    },
  } as unknown as ConstructorParameters<typeof FighterDamageRig>[0];
  const damageRig = new FighterDamageRig(fakeVrmLike, cheekSide);

  return {
    headScalePivot,
    hairBounceGroup,
    leftLidTop: leftEye.lidTop,
    rightLidTop: rightEye.lidTop,
    leftPupilGroup: leftEye.pupilGroup,
    rightPupilGroup: rightEye.pupilGroup,
    leftBrow,
    rightBrow,
    mouthSmile,
    mouthOpen,
    mouthGrit,
    mouthShock,
    eyeBaseY,
    browBaseY,
    cheekAnchorR,
    cheekAnchorL,
    damageRig,
  };
}

// ======================================================
// 4. CHUNKY SCULPTED VINYL SNEAKERS / BOOTS
// ======================================================

function buildChunkyShoe(
  config: AvatarConfig,
  shoeMat: THREE.MeshStandardMaterial,
  soleMat: THREE.MeshStandardMaterial,
  sideSign: 1 | -1
): THREE.Group {
  const g = new THREE.Group();
  const isBoot = config.shoeStyle === 'boots';
  const isHigh = config.shoeStyle === 'hightops';
  const w = config.weight / 100;
  const bulk = 0.94 + w * 0.18 + (isBoot ? 0.1 : 0);

  // Thick rubber sole resting cleanly at local y = 0.00!
  const sole = new THREE.Mesh(new THREE.CapsuleGeometry(0.062 * bulk, 0.135, 8, 14), soleMat);
  sole.rotation.x = Math.PI / 2;
  sole.scale.set(1.0, 1.0, 0.48);
  sole.position.set(0, 0.03, 0.045);
  sole.castShadow = true;
  g.add(sole);

  // Chunky upper shoe body
  const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.056 * bulk, 0.11, 8, 14), shoeMat);
  upper.rotation.x = Math.PI / 2;
  upper.scale.set(0.98, 1.0, 0.72);
  upper.position.set(0, 0.068, 0.036);
  upper.castShadow = true;
  g.add(upper);

  // Rounded toe dome
  const toe = new THREE.Mesh(new THREE.SphereGeometry(0.058 * bulk, 14, 10), shoeMat);
  toe.scale.set(0.98, 0.72, 1.08);
  toe.position.set(0, 0.062, 0.105);
  g.add(toe);

  // Ankle cuff (taller for Boots & High-Tops!)
  const cuffH = isBoot ? 0.135 : isHigh ? 0.095 : 0.055;
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.056 * bulk, 0.058 * bulk, cuffH, 14), shoeMat);
  cuff.position.set(0, 0.075 + cuffH * 0.42, -0.01);
  cuff.castShadow = true;
  g.add(cuff);

  // Crisp 3D lace bars
  const laceMat = makeVinylMat(isBoot ? 0x29201a : 0xf8fafc, { roughness: 0.6 });
  for (let i = 0; i < 3; i++) {
    const lace = new THREE.Mesh(new THREE.CapsuleGeometry(0.006, 0.042 * bulk, 4, 8), laceMat);
    lace.rotation.z = Math.PI / 2;
    lace.position.set(0, 0.092 + i * 0.015, 0.062 - i * 0.02);
    g.add(lace);
  }

  // Slight outward athletic stance polish
  g.rotation.y = sideSign * 0.06;
  return g;
}

// ======================================================
// 5. FULL VINYL TOY BRAWLER AVATAR INSTANCE + PHYSICS
// ======================================================

export class VinylFighterAvatar {
  public readonly root = new THREE.Group();
  public readonly rig: THREE.Group;
  public readonly skeleton: THREE.Skeleton;
  public readonly bones = new Map<string, THREE.Bone>();
  public readonly mixer: THREE.AnimationMixer;
  public readonly config: AvatarConfig;
  public readonly face: VinylFaceRig;

  private readonly actions = new Map<M2MClipName, THREE.AnimationAction>();
  private currentClip: M2MClipName | null = null;
  private currentAction: THREE.AnimationAction | null = null;

  // Real-time shoe-sole anchors for mathematically locked floor contact (ZERO floating!)
  private readonly soleMarkers: THREE.Object3D[] = [];
  // Spring squash-and-stretch impact physics
  private squashVal = 0;
  private squashVel = 0;
  private hairBounceX = 0;
  private hairBounceVelX = 0;
  private hairBounceZ = 0;
  private hairBounceVelZ = 0;
  private blinkClock = Math.random() * 4;
  private expression: VinylExpression = 'neutral';
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(
    config: AvatarConfig,
    bundle: M2MLibraryBundle,
    cheekSide: 1 | -1 = 1
  ) {
    this.config = config;
    this.rig = cloneM2MRestRig(bundle);
    this.root.add(this.rig);

    // Collect every Bone in the native Mesh2Motion hierarchy
    const boneList: THREE.Bone[] = [];
    const boneIdx = new Map<string, number>();
    this.rig.traverse((obj) => {
      if ((obj as THREE.Bone).isBone) {
        const b = obj as THREE.Bone;
        boneIdx.set(b.name, boneList.length);
        boneList.push(b);
        this.bones.set(b.name, b);
      }
    });

    this.rig.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(boneList);
    this.skeleton.calculateInverses();

    // Helper: read bone rest world position
    const bPos = (name: string): THREE.Vector3 => {
      const b = this.bones.get(name);
      return b ? b.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3();
    };
    const bId = (name: string): number => boneIdx.get(name) ?? 0;

    // Extract AvatarConfig morphological parameters
    const w = config.weight / 100;       // 0 (skinny) -> 1 (heavy/chubby)
    const m = config.muscle / 100;       // 0 (no muscle) -> 1 (buff bruiser)
    const hScale = 0.86 + (config.height / 100) * 0.22;
    const isFem = config.gender === 'feminine';
    const isMasc = config.gender === 'masculine';

    // Materials (buttery satin-matte Vinyl Toy PBR!)
    const skinMat = makeVinylMat(config.skinTone, { roughness: 0.42 });
    const hairMat = makeVinylMat(config.hairColor, { roughness: 0.36 });
    const topMat = makeVinylMat(config.topColor, { roughness: 0.56 });
    const topAccentMat = makeVinylMat(lightenHex(config.topColor, 0.35).getHex(), { roughness: 0.52 });
    const sleeveMat =
      config.topStyle === 'varsity'
        ? makeVinylMat(0xf1f5f9, { roughness: 0.54 })
        : config.topStyle === 'vest' || config.topStyle === 'tank'
        ? skinMat
        : topMat;
    const bottomMat = makeVinylMat(config.bottomColor, { roughness: 0.62 });
    const shoeMat = makeVinylMat(config.shoeColor, { roughness: 0.45 });
    const soleMat = makeVinylMat(config.shoeStyle === 'boots' ? 0x261d17 : 0xf1f5f9, { roughness: 0.55 });
    const wrapMat = makeVinylMat(0xe7e2d5, { roughness: 0.68 });
    const beltMat = makeVinylMat(0x272320, { roughness: 0.5 });
    const buckleMat = makeVinylMat(0xcbd5e1, { roughness: 0.25, metalness: 0.72 });

    this.disposables.push(
      skinMat, hairMat, topMat, topAccentMat, bottomMat, shoeMat, soleMat, wrapMat, beltMat, buckleMat
    );
    if (sleeveMat !== skinMat && sleeveMat !== topMat) this.disposables.push(sleeveMat);

    const addSkinned = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
      this.disposables.push(geo);
      const mesh = new THREE.SkinnedMesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.bind(this.skeleton);
      this.rig.add(mesh);
      return mesh;
    };

    // ======================================================
    // A. SEAMLESS SKINNED TORSO (MORPHS FOR GENDER, WEIGHT & MUSCLE!)
    // ======================================================
    const pPel = bPos('pelvis');
    const pSp1 = bPos('spine_01');
    const pSp2 = bPos('spine_02');
    const pSp3 = bPos('spine_03');
    const pNeck = bPos('neck_01');
    const iPel = bId('pelvis');
    const iSp1 = bId('spine_01');
    const iSp2 = bId('spine_02');
    const iSp3 = bId('spine_03');
    const iNeck = bId('neck_01');

    const X_AXIS = new THREE.Vector3(1, 0, 0);
    const Z_AXIS = new THREE.Vector3(0, 0, 1);

    const hipW = (0.145 + w * 0.085 + (isFem ? 0.028 : 0) + m * 0.015);
    const hipD = (0.115 + w * 0.075 + (isFem ? 0.015 : 0));
    const waistW = (0.122 + w * 0.115 + m * 0.025) * (isFem ? 0.86 : 1.0);
    const waistD = (0.105 + w * 0.105 + m * 0.012);
    const chestW = (0.155 + w * 0.065 + m * 0.085) * (isMasc ? 1.08 : isFem ? 0.92 : 1.0);
    const chestD = (0.115 + w * 0.06 + m * 0.055);
    const neckR = 0.056 + w * 0.018 + m * 0.022;

    const bellyPush = w * 0.068;
    const chestPush = m * 0.036 + (isFem ? 0.024 : 0);

    const torsoBaseMat = config.topStyle === 'vest' ? skinMat : topMat;

    // Lower pelvis shorts/pants skirt base
    const pelvisGeo = buildSkinnedLoft(
      [
        {
          center: pPel.clone().add(new THREE.Vector3(0, -0.07, 0)),
          axisU: X_AXIS,
          axisV: Z_AXIS,
          rx: hipW * 0.92,
          rz: hipD * 0.9,
          weights: [[iPel, 1]],
        },
        {
          center: pPel.clone(),
          axisU: X_AXIS,
          axisV: Z_AXIS,
          rx: hipW * 1.04,
          rz: hipD * 1.03,
          weights: [[iPel, 0.85], [iSp1, 0.15]],
        },
        {
          center: pPel.clone().lerp(pSp1, 0.85),
          axisU: X_AXIS,
          axisV: Z_AXIS,
          rx: hipW * 0.99,
          rz: hipD * 0.98,
          weights: [[iPel, 0.45], [iSp1, 0.55]],
        },
      ],
      20,
      true,
      true
    );
    addSkinned(pelvisGeo, bottomMat);

    // Belt + shiny buckle at waist (especially sharp on Vest & Shorts!)
    const beltGeo = buildSkinnedLoft(
      [
        {
          center: pSp1.clone().add(new THREE.Vector3(0, -0.022, bellyPush * 0.25)),
          axisU: X_AXIS,
          axisV: Z_AXIS,
          rx: waistW * 1.04,
          rz: waistD * 1.04,
          weights: [[iPel, 0.5], [iSp1, 0.5]],
        },
        {
          center: pSp1.clone().add(new THREE.Vector3(0, 0.022, bellyPush * 0.3)),
          axisU: X_AXIS,
          axisV: Z_AXIS,
          rx: waistW * 1.03,
          rz: waistD * 1.03,
          weights: [[iSp1, 0.9], [iPel, 0.1]],
        },
      ],
      20,
      false,
      false
    );
    addSkinned(beltGeo, config.topStyle === 'hoodie' ? topAccentMat : beltMat);

    // Upper torso skinned loft (pelvis -> waist -> mid-rib -> broad muscular chest -> shoulders -> neck!)
    const torsoRings: LoftRing[] = [
      {
        center: pSp1.clone().add(new THREE.Vector3(0, -0.01, bellyPush * 0.35)),
        axisU: X_AXIS,
        axisV: Z_AXIS,
        rx: waistW * 0.98,
        rz: waistD * 0.98,
        weights: [[iPel, 0.35], [iSp1, 0.65]],
      },
      {
        center: pSp1.clone().lerp(pSp2, 0.55).add(new THREE.Vector3(0, 0, bellyPush * 0.62)),
        axisU: X_AXIS,
        axisV: Z_AXIS,
        rx: THREE.MathUtils.lerp(waistW, chestW, 0.32),
        rz: THREE.MathUtils.lerp(waistD, chestD, 0.32) + bellyPush * 0.35,
        weights: [[iSp1, 0.55], [iSp2, 0.45]],
      },
      {
        center: pSp2.clone().lerp(pSp3, 0.42).add(new THREE.Vector3(0, 0, chestPush * 0.65)),
        axisU: X_AXIS,
        axisV: Z_AXIS,
        rx: chestW * 0.96,
        rz: chestD * 1.02 + chestPush * 0.35,
        weights: [[iSp2, 0.45], [iSp3, 0.55]],
      },
      {
        center: pSp3.clone().add(new THREE.Vector3(0, 0.04, chestPush * 0.72)),
        axisU: X_AXIS,
        axisV: Z_AXIS,
        rx: chestW * 1.08,
        rz: chestD * 1.04 + chestPush * 0.25,
        weights: [[iSp3, 0.85], [iSp2, 0.15]],
      },
      {
        center: pSp3.clone().lerp(pNeck, 0.75).add(new THREE.Vector3(0, 0.01, 0)),
        axisU: X_AXIS,
        axisV: Z_AXIS,
        rx: chestW * 0.82,
        rz: chestD * 0.78,
        weights: [[iSp3, 0.7], [iNeck, 0.3]],
      },
      {
        center: pNeck.clone().add(new THREE.Vector3(0, -0.01, 0.01)),
        axisU: X_AXIS,
        axisV: Z_AXIS,
        rx: neckR * 1.15,
        rz: neckR * 1.1,
        weights: [[iNeck, 0.75], [iSp3, 0.25]],
      },
    ];
    addSkinned(buildSkinnedLoft(torsoRings, 22, true, true), torsoBaseMat);

    // Sculpted neck column connecting smoothly into the head
    const neckRings: LoftRing[] = [
      {
        center: pNeck.clone().add(new THREE.Vector3(0, -0.03, 0.01)),
        axisU: X_AXIS,
        axisV: Z_AXIS,
        rx: neckR,
        rz: neckR,
        weights: [[iSp3, 0.4], [iNeck, 0.6]],
      },
      {
        center: bPos('head').add(new THREE.Vector3(0, 0.02, 0)),
        axisU: X_AXIS,
        axisV: Z_AXIS,
        rx: neckR * 0.88,
        rz: neckR * 0.88,
        weights: [[iNeck, 0.65], [bId('head'), 0.35]],
      },
    ];
    addSkinned(buildSkinnedLoft(neckRings, 14, true, true), skinMat);

    // Outfit-specific sculpted 3D torso details attached to spine_03!
    const spine3Bone = this.bones.get('spine_03');
    if (spine3Bone) {
      if (config.topStyle === 'hoodie') {
        // Plush folded vinyl hoodie collar + 2 dangling drawstrings!
        const hood = new THREE.Mesh(new THREE.TorusGeometry(neckR * 1.55, 0.036, 10, 22), topMat);
        hood.rotation.x = Math.PI / 2 + 0.25;
        hood.position.set(0, 0.145, -0.025);
        spine3Bone.add(hood);

        const stringGeo = new THREE.CapsuleGeometry(0.006, 0.085, 4, 8);
        const sL = new THREE.Mesh(stringGeo, topAccentMat);
        sL.position.set(0.042, 0.06, chestD * 0.95);
        const sR = sL.clone();
        sR.position.x = -0.042;
        spine3Bone.add(sL, sR);
      } else if (config.topStyle === 'vest') {
        // Smooth curved sleeveless brawler vest straps wrapping naturally around the sculpted chest!
        const strapGeo = new THREE.CapsuleGeometry(chestW * 0.34, 0.26, 8, 14);
        const pL = new THREE.Mesh(strapGeo, topMat);
        pL.scale.set(0.82, 1.0, (chestD * 1.08) / (chestW * 0.34));
        pL.position.set(chestW * 0.56, -0.02, 0.01);
        const pR = pL.clone();
        pR.position.x = -chestW * 0.56;
        // Back vest yoke connecting both sides smoothly behind the shoulders
        const backPlate = new THREE.Mesh(new THREE.CapsuleGeometry(chestW * 0.62, 0.22, 8, 14), topMat);
        backPlate.scale.set(1.0, 1.0, 0.42);
        backPlate.position.set(0, 0.0, -chestD * 0.68);
        // Sculpted upturned vest collar around neck
        const collar = new THREE.Mesh(new THREE.TorusGeometry(neckR * 1.48, 0.026, 8, 20, Math.PI * 1.45), topMat);
        collar.rotation.x = Math.PI / 2;
        collar.rotation.z = Math.PI * 0.78;
        collar.position.set(0, 0.14, -0.01);
        spine3Bone.add(pL, pR, backPlate, collar);
      } else if (config.topStyle === 'varsity') {
        // Crisp vertical varsity trim stripe
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.32, chestD * 0.2), topAccentMat);
        stripe.position.set(0, -0.02, chestD * 0.94);
        spine3Bone.add(stripe);
      }
    }
    const spine1Bone = this.bones.get('spine_01');
    if (spine1Bone && config.topStyle !== 'hoodie') {
      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.046, 0.025), buckleMat);
      buckle.position.set(0, 0.0, waistD * 1.05 + bellyPush * 0.28);
      spine1Bone.add(buckle);
    }

    // ======================================================
    // B. SEAMLESS SKINNED ARMS + BIG ICONIC 5-FINGER SLAPPING HANDS!
    // ======================================================
    const buildArmAndBigHand = (side: 'l' | 'r') => {
      const s = side === 'l' ? 1 : -1;
      const pSh = bPos(`upperarm_${side}`);
      const pEl = bPos(`lowerarm_${side}`);
      const pWr = bPos(`hand_${side}`);
      const iClav = bId(`clavicle_${side}`);
      const iUp = bId(`upperarm_${side}`);
      const iLo = bId(`lowerarm_${side}`);
      const iHa = bId(`hand_${side}`);

      const U = new THREE.Vector3(0, 1, 0);
      const V = new THREE.Vector3(0, 0, 1);

      const deltR = 0.066 + w * 0.026 + m * 0.044;
      const bicepR = 0.056 + w * 0.024 + m * 0.038;
      const elbowR = 0.048 + w * 0.018 + m * 0.022;
      const foreR = 0.05 + w * 0.018 + m * 0.03;
      const wristR = 0.042 + w * 0.012 + m * 0.014;

      const isShortSleeve = config.topStyle === 'tee';
      const isSleeveless = config.topStyle === 'vest' || config.topStyle === 'tank';

      // Upper arm (shoulder deltoid boulder -> bicep -> elbow)
      const upperArmRings: LoftRing[] = [
        {
          center: pSh.clone().add(new THREE.Vector3(-0.04 * s, 0, 0)),
          axisU: U,
          axisV: V,
          rx: deltR * 1.06,
          rz: deltR * 1.04,
          weights: [[iSp3, 0.55], [iClav, 0.25], [iUp, 0.2]],
        },
        {
          center: pSh.clone(),
          axisU: U,
          axisV: V,
          rx: deltR * 1.12,
          rz: deltR * 1.08,
          weights: [[iUp, 0.72], [iClav, 0.28]],
        },
        {
          center: pSh.clone().lerp(pEl, 0.45),
          axisU: U,
          axisV: V,
          rx: bicepR * 1.08,
          rz: bicepR * 1.02,
          weights: [[iUp, 1]],
        },
        {
          center: pEl.clone(),
          axisU: U,
          axisV: V,
          rx: elbowR,
          rz: elbowR,
          weights: [[iUp, 0.5], [iLo, 0.5]],
        },
      ];
      addSkinned(buildSkinnedLoft(upperArmRings, 16, true, false), isSleeveless ? skinMat : sleeveMat);

      // Forearm (elbow -> meaty forearm -> wrist cuff)
      const foreRings: LoftRing[] = [
        {
          center: pEl.clone(),
          axisU: U,
          axisV: V,
          rx: elbowR,
          rz: elbowR,
          weights: [[iUp, 0.5], [iLo, 0.5]],
        },
        {
          center: pEl.clone().lerp(pWr, 0.42),
          axisU: U,
          axisV: V,
          rx: foreR,
          rz: foreR,
          weights: [[iLo, 1]],
        },
        {
          center: pWr.clone().add(new THREE.Vector3(-0.025 * s, 0, 0)),
          axisU: U,
          axisV: V,
          rx: wristR,
          rz: wristR,
          weights: [[iLo, 0.8], [iHa, 0.2]],
        },
      ];
      const foreMat = isSleeveless || isShortSleeve ? skinMat : sleeveMat;
      addSkinned(buildSkinnedLoft(foreRings, 16, false, true), foreMat);

      // Wrist wraps / dark cuffs (iconic Rumbleverse / Style 1 silhouette!)
      if (config.accessory === 'wristwraps' || config.topStyle === 'hoodie' || config.topStyle === 'varsity') {
        const cuffMat = config.accessory === 'wristwraps' ? wrapMat : topAccentMat;
        const cuffRings: LoftRing[] = [
          {
            center: pWr.clone().add(new THREE.Vector3(-0.085 * s, 0, 0)),
            axisU: U,
            axisV: V,
            rx: wristR * 1.24,
            rz: wristR * 1.24,
            weights: [[iLo, 1]],
          },
          {
            center: pWr.clone().add(new THREE.Vector3(-0.018 * s, 0, 0)),
            axisU: U,
            axisV: V,
            rx: wristR * 1.22,
            rz: wristR * 1.22,
            weights: [[iLo, 0.85], [iHa, 0.15]],
          },
        ];
        addSkinned(buildSkinnedLoft(cuffRings, 14, true, true), cuffMat);
      }

      // === ICONIC BIG VINYL BRAWLER SLAPPING HAND (5 REAL ARTICULATED FINGERS!!) ===
      const hSize = 1.28 + (config.handSize / 100) * 0.56; // Big expressive slapping mitts!
      // Sculpted rounded palm pad bound directly to hand_l / hand_r
      const palmGeo = new THREE.SphereGeometry(1, 16, 14);
      palmGeo.scale(0.068 * hSize, 0.032 * hSize, 0.062 * hSize);
      palmGeo.translate(pWr.x + 0.056 * hSize * s, pWr.y, pWr.z - 0.008);
      addSkinned(skinGeometryToBone(palmGeo, iHa), skinMat);

      // Build all 5 chunky vinyl fingers bound directly to the real Mesh2Motion finger bones!
      const fingerNames = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const;
      const fingerRad: Record<(typeof fingerNames)[number], number> = {
        thumb: 0.0175,
        index: 0.0145,
        middle: 0.015,
        ring: 0.014,
        pinky: 0.0125,
      };
      for (const fn of fingerNames) {
        const b1 = `${fn}_01_${side}`;
        const b2 = `${fn}_02_${side}`;
        const b3 = `${fn}_03_${side}`;
        const b4 = `${fn}_04_leaf_${side}`;
        const p1 = bPos(b1);
        const p2 = bPos(b2);
        const p3 = bPos(b3);
        const p4 = bPos(b4);
        // Scale finger length gently outward from wrist to match our oversized slapping hand!
        const scaleFromWr = (pt: THREE.Vector3) =>
          pWr.clone().addScaledVector(pt.clone().sub(pWr), 0.72 + hSize * 0.42);
        const q1 = scaleFromWr(p1);
        const q2 = scaleFromWr(p2);
        const q3 = scaleFromWr(p3);
        const q4 = scaleFromWr(p4);

        const dir = q4.clone().sub(q1).normalize();
        const uAxis = new THREE.Vector3(0, 1, 0);
        if (Math.abs(dir.dot(uAxis)) > 0.9) uAxis.set(0, 0, 1);
        const vAxis = new THREE.Vector3().crossVectors(dir, uAxis).normalize();
        uAxis.crossVectors(vAxis, dir).normalize();

        const rBase = fingerRad[fn] * hSize;
        const i1 = bId(b1);
        const i2 = bId(b2);
        const i3 = bId(b3);

        const fRings: LoftRing[] = [
          { center: q1, axisU: uAxis, axisV: vAxis, rx: rBase * 1.08, rz: rBase * 1.05, weights: [[iHa, 0.35], [i1, 0.65]] },
          { center: q2, axisU: uAxis, axisV: vAxis, rx: rBase * 0.98, rz: rBase * 0.96, weights: [[i1, 0.5], [i2, 0.5]] },
          { center: q3, axisU: uAxis, axisV: vAxis, rx: rBase * 0.9, rz: rBase * 0.88, weights: [[i2, 0.45], [i3, 0.55]] },
          { center: q4, axisU: uAxis, axisV: vAxis, rx: rBase * 0.68, rz: rBase * 0.68, weights: [[i3, 1]] },
        ];
        addSkinned(buildSkinnedLoft(fRings, 10, true, true), skinMat);
      }
    };

    buildArmAndBigHand('l');
    buildArmAndBigHand('r');

    // ======================================================
    // C. SEAMLESS SKINNED LEGS + CHUNKY GROUNDED SHOES!
    // ======================================================
    const buildLegAndShoe = (side: 'l' | 'r') => {
      const s = side === 'l' ? 1 : -1;
      const pTh = bPos(`thigh_${side}`);
      const pCa = bPos(`calf_${side}`);
      const pFo = bPos(`foot_${side}`);
      const iTh = bId(`thigh_${side}`);
      const iCa = bId(`calf_${side}`);
      const iFo = bId(`foot_${side}`);

      const thighR = 0.08 + w * 0.038 + m * 0.028;
      const kneeR = 0.062 + w * 0.022 + m * 0.015;
      const calfR = 0.066 + w * 0.024 + m * 0.022;
      const ankleR = 0.048 + w * 0.014;
      const isShorts = config.bottomStyle === 'shorts';
      const isCargo = config.bottomStyle === 'cargo';

      const thighRings: LoftRing[] = [
        {
          center: pTh.clone().add(new THREE.Vector3(0, 0.03, 0)),
          axisU: X_AXIS,
          axisV: Z_AXIS,
          rx: thighR * 1.06,
          rz: thighR * 1.06,
          weights: [[iPel, 0.55], [iTh, 0.45]],
        },
        {
          center: pTh.clone().lerp(pCa, 0.48),
          axisU: X_AXIS,
          axisV: Z_AXIS,
          rx: thighR * (isCargo ? 1.08 : 0.98),
          rz: thighR * (isCargo ? 1.08 : 0.98),
          weights: [[iTh, 1]],
        },
        {
          center: pCa.clone().add(new THREE.Vector3(0, isShorts ? 0.08 : 0, 0)),
          axisU: X_AXIS,
          axisV: Z_AXIS,
          rx: isShorts ? kneeR * 1.18 : kneeR,
          rz: isShorts ? kneeR * 1.18 : kneeR,
          weights: [[iTh, 0.6], [iCa, 0.4]],
        },
      ];
      addSkinned(buildSkinnedLoft(thighRings, 16, true, true), bottomMat);

      const calfRings: LoftRing[] = [
        {
          center: pCa.clone().add(new THREE.Vector3(0, isShorts ? 0.07 : 0, 0)),
          axisU: X_AXIS,
          axisV: Z_AXIS,
          rx: kneeR * 0.95,
          rz: kneeR * 0.95,
          weights: [[iTh, 0.45], [iCa, 0.55]],
        },
        {
          center: pCa.clone().lerp(pFo, 0.42),
          axisU: X_AXIS,
          axisV: Z_AXIS,
          rx: calfR * (isCargo ? 1.12 : 1.0),
          rz: calfR * (isCargo ? 1.12 : 1.0),
          weights: [[iCa, 1]],
        },
        {
          center: pFo.clone().add(new THREE.Vector3(0, 0.03, 0)),
          axisU: X_AXIS,
          axisV: Z_AXIS,
          rx: ankleR,
          rz: ankleR,
          weights: [[iCa, 0.8], [iFo, 0.2]],
        },
      ];
      addSkinned(buildSkinnedLoft(calfRings, 16, false, true), isShorts ? skinMat : bottomMat);

      // Attach sculpted chunky vinyl shoe to foot bone, oriented horizontally in rest space!
      const footBone = this.bones.get(`foot_${side}`);
      if (footBone) {
        const shoeMount = new THREE.Group();
        // Counter-rotate foot bone's rest world orientation so shoe sits dead flat facing +Z!
        const invFootQ = footBone.getWorldQuaternion(new THREE.Quaternion()).invert();
        shoeMount.quaternion.copy(invFootQ);
        // Position shoe bottom cleanly at world y = 0 in rest pose!
        const footWorldY = pFo.y;
        const localDownOffset = new THREE.Vector3(0, -footWorldY, 0).applyQuaternion(invFootQ);
        shoeMount.position.copy(localDownOffset);

        const shoe = buildChunkyShoe(config, shoeMat, soleMat, s);
        shoeMount.add(shoe);

        // Exact mathematical sole contact markers (heel + toe at local y = 0.00!)
        const heelMarker = new THREE.Object3D();
        heelMarker.position.set(0, 0, -0.02);
        const toeMarker = new THREE.Object3D();
        toeMarker.position.set(0, 0, 0.12);
        shoeMount.add(heelMarker, toeMarker);
        this.soleMarkers.push(heelMarker, toeMarker);

        footBone.add(shoeMount);
      }
    };

    buildLegAndShoe('l');
    buildLegAndShoe('r');

    // ======================================================
    // D. EXPRESSIVE SCULPTED VINYL HEAD ATTACHED TO HEAD BONE
    // ======================================================
    this.face = buildVinylHeadAndFace(config, skinMat, hairMat, cheekSide);
    const headBone = this.bones.get('head');
    if (headBone) {
      const headMount = new THREE.Group();
      headMount.quaternion.copy(headBone.getWorldQuaternion(new THREE.Quaternion()).invert());
      headMount.add(this.face.headScalePivot);
      headBone.add(headMount);
    }

    // Apply proportional character height scale cleanly on the inner rig
    this.rig.scale.setScalar(hScale);

    // Setup native AnimationMixer with all 29 Mesh2Motion clips!
    this.mixer = new THREE.AnimationMixer(this.rig);
    for (const [clipName, clip] of bundle.clips) {
      this.actions.set(clipName, this.mixer.clipAction(clip));
    }
  }

  public get activeClip(): M2MClipName | null {
    return this.currentClip;
  }

  public play(name: M2MClipName, opts: PlayVinylClipOptions = {}): THREE.AnimationAction | null {
    const next = this.actions.get(name);
    if (!next) return null;

    const {
      loop = true,
      fadeIn = 0.24,
      timeScale = 1,
      clampWhenFinished = false,
      forceRestart = false,
    } = opts;

    if (this.currentClip === name && !forceRestart) {
      next.timeScale = timeScale;
      return next;
    }

    next.reset();
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    next.clampWhenFinished = clampWhenFinished;
    next.timeScale = timeScale;
    next.enabled = true;
    next.setEffectiveWeight(1);

    if (this.currentAction && this.currentAction !== next && fadeIn > 0) {
      next.play();
      this.currentAction.crossFadeTo(next, fadeIn, false);
    } else {
      this.mixer.stopAllAction();
      next.play();
    }

    this.currentClip = name;
    this.currentAction = next;
    return next;
  }

  public setExpression(exp: VinylExpression): void {
    this.expression = exp;
  }

  /** Triggers juicy vinyl-toy squash-and-stretch + hair spring impulse! */
  public triggerImpactSquash(intensity = 1.0, dirSign = 1): void {
    this.squashVel += 7.5 * intensity;
    this.hairBounceVelX += 9.5 * intensity * dirSign;
    this.hairBounceVelZ -= 4.2 * intensity;
  }

  public addMotionImpulse(vx: number, vz: number): void {
    this.hairBounceVelX += vx;
    this.hairBounceVelZ += vz;
  }

  /** Returns exact world-space position of camera-facing cheek for sparks & cheek-height aim! */
  public getCheekWorldPos(cameraFacingSide: 1 | -1): THREE.Vector3 {
    this.root.updateWorldMatrix(true, true);
    const anchor = cameraFacingSide === 1 ? this.face.cheekAnchorL : this.face.cheekAnchorR;
    return anchor.getWorldPosition(new THREE.Vector3());
  }

  public getHandWorldPos(side: 'r' | 'l' = 'r'): THREE.Vector3 {
    this.root.updateWorldMatrix(true, true);
    const b = this.bones.get(`hand_${side}`);
    return b ? b.getWorldPosition(new THREE.Vector3()) : this.root.position.clone().add(new THREE.Vector3(0, 1.1, 0));
  }

  /**
   * Opens all 5 big chunky vinyl fingers wide & flat for unmistakable open-palm slaps!
   */
  public applyOpenPalm(side: 'r' | 'l' | 'both' = 'both', weight = 1): void {
    const w = THREE.MathUtils.clamp(weight, 0, 1);
    if (w <= 0.001) return;
    const idQ = new THREE.Quaternion();
    const splay = (s: 'l' | 'r') => {
      const fingers = ['index', 'middle', 'ring', 'pinky', 'thumb'];
      for (const f of fingers) {
        for (const seg of ['01', '02', '03']) {
          const b = this.bones.get(`${f}_${seg}_${s}`);
          if (b) b.quaternion.slerp(idQ, w * (f === 'thumb' ? 0.65 : 0.95));
        }
      }
    };
    if (side === 'r' || side === 'both') splay('r');
    if (side === 'l' || side === 'both') splay('l');
  }

  /**
   * Gently elevates the natural mocap upperarm swing plane to match the rival's cheek height
   * while preserving 100% of the human artist-authored elbow, forearm, and open-palm motion!
   */
  public aimSlapAtCheekHeight(side: 'r' | 'l', targetCheekY: number, weight = 1): void {
    const w = THREE.MathUtils.clamp(weight, 0, 1);
    if (w <= 0.001) return;
    const upper = this.bones.get(`upperarm_${side}`);
    const hand = this.bones.get(`hand_${side}`);
    if (!upper || !hand || !upper.parent) return;

    this.root.updateWorldMatrix(true, true);
    const vSh = upper.getWorldPosition(new THREE.Vector3());
    const vHd = hand.getWorldPosition(new THREE.Vector3());
    const vArm = vHd.sub(vSh);
    const armLen = vArm.length();
    if (armLen < 0.12) return;

    const curElev = Math.asin(THREE.MathUtils.clamp(vArm.y / armLen, -0.95, 0.95));
    const desiredElev = Math.asin(THREE.MathUtils.clamp((targetCheekY - vSh.y) / armLen, -0.85, 0.92));
    const deltaAngle = THREE.MathUtils.clamp(desiredElev - curElev, -0.32, 0.95) * w;
    if (Math.abs(deltaAngle) < 0.01) return;

    const axis = new THREE.Vector3().crossVectors(vArm, new THREE.Vector3(0, 1, 0));
    if (axis.lengthSq() < 1e-5) return;
    axis.normalize();

    const qLiftW = new THREE.Quaternion().setFromAxisAngle(axis, deltaAngle);
    const qPar = upper.parent.getWorldQuaternion(new THREE.Quaternion());
    const qLiftL = qPar.clone().invert().multiply(qLiftW).multiply(qPar);
    upper.quaternion.premultiply(qLiftL);
    upper.updateWorldMatrix(true, true);
  }

  public update(
    dt: number,
    opts: {
      ground?: boolean;
      allowLift?: boolean;
      floorY?: number;
      hpRatio?: number;
      freshSlapFlash?: number;
      dizzy?: boolean;
      sweating?: boolean;
      postMixerPose?: () => void;
    } = {}
  ): void {
    const {
      ground = true,
      allowLift = false,
      floorY = 0,
      hpRatio = 1,
      freshSlapFlash = 0,
      dizzy = false,
      sweating = false,
      postMixerPose,
    } = opts;

    this.mixer.update(dt);
    if (postMixerPose) postMixerPose();

    // 1. Real Vinyl-Toy Squash-and-Stretch + Hair Spring Physics!
    const kSquash = 175;
    const dSquash = 12;
    this.squashVel += (-kSquash * this.squashVal - dSquash * this.squashVel) * dt;
    this.squashVal = THREE.MathUtils.clamp(this.squashVal + this.squashVel * dt, -0.32, 0.32);
    const sx = 1 - this.squashVal * 0.65;
    const sy = 1 + this.squashVal * 0.55;
    const sz = 1 + this.squashVal * 0.4;
    this.face.headScalePivot.scale.set(sx, sy, sz);

    const kHair = 95;
    const dHair = 8.5;
    this.hairBounceVelX += (-kHair * this.hairBounceX - dHair * this.hairBounceVelX) * dt;
    this.hairBounceX = THREE.MathUtils.clamp(this.hairBounceX + this.hairBounceVelX * dt, -0.28, 0.28);
    this.hairBounceVelZ += (-kHair * this.hairBounceZ - dHair * this.hairBounceVelZ) * dt;
    this.hairBounceZ = THREE.MathUtils.clamp(this.hairBounceZ + this.hairBounceVelZ * dt, -0.28, 0.28);
    this.face.hairBounceGroup.rotation.set(this.hairBounceZ, 0, -this.hairBounceX);

    // 2. Smooth Expressive Cartoon Eyes, Eyelids, Brows & Mouths!
    this.blinkClock += dt;
    const autoBlink = this.blinkClock % 3.9 > 3.77 ? 1 : 0;
    const exp = this.expression;
    const closedAmt =
      exp === 'ko' ? 1.0 : exp === 'stung' ? 0.88 : autoBlink ? 0.95 : exp === 'smug' ? 0.42 : 0.0;
    const targetLidRot = THREE.MathUtils.lerp(-0.98, 0.12, closedAmt);
    this.face.leftLidTop.rotation.x = damp(this.face.leftLidTop.rotation.x, targetLidRot, 24, dt);
    this.face.rightLidTop.rotation.x = damp(this.face.rightLidTop.rotation.x, targetLidRot, 24, dt);

    const browTilt =
      exp === 'angry' ? -0.34 : exp === 'stung' ? 0.3 : exp === 'surprised' ? 0.16 : exp === 'smug' ? -0.14 : -0.06;
    const browLift = exp === 'surprised' ? 0.018 : exp === 'angry' ? -0.008 : 0;
    this.face.leftBrow.rotation.z = damp(this.face.leftBrow.rotation.z, browTilt, 16, dt);
    this.face.rightBrow.rotation.z = damp(this.face.rightBrow.rotation.z, -browTilt, 16, dt);
    this.face.leftBrow.position.y = damp(this.face.leftBrow.position.y, this.face.browBaseY + browLift, 16, dt);
    this.face.rightBrow.position.y = damp(this.face.rightBrow.position.y, this.face.browBaseY + browLift, 16, dt);

    // Dizzy eye spin!
    if (exp === 'dizzy' || dizzy) {
      const a = this.blinkClock * 9;
      this.face.leftPupilGroup.position.set(Math.cos(a) * 0.008, Math.sin(a) * 0.008, 0);
      this.face.rightPupilGroup.position.set(Math.cos(-a) * 0.008, Math.sin(-a) * 0.008, 0);
    } else {
      this.face.leftPupilGroup.position.set(0, 0, 0);
      this.face.rightPupilGroup.position.set(0, 0, 0);
    }

    this.face.mouthSmile.visible = exp === 'neutral' || exp === 'happy' || exp === 'smug';
    this.face.mouthOpen.visible = exp === 'angry';
    this.face.mouthGrit.visible = exp === 'stung';
    this.face.mouthShock.visible = exp === 'surprised' || exp === 'dizzy' || exp === 'ko';

    this.face.damageRig.update(dt, { hpRatio, freshSlapFlash, dizzy, sweating });

    // 3. EXACT MATHEMATICAL FOOT-SOLE FLOOR GROUNDING (ZERO FLOATING EVER!)
    if (ground && this.soleMarkers.length > 0) {
      this.root.updateWorldMatrix(true, true);
      const wp = new THREE.Vector3();
      let minSoleY = Infinity;
      for (const m of this.soleMarkers) {
        m.getWorldPosition(wp);
        if (wp.y < minSoleY) minSoleY = wp.y;
      }
      if (Number.isFinite(minSoleY)) {
        if (allowLift) {
          if (minSoleY < floorY) {
            this.root.position.y += floorY - minSoleY;
          }
        } else {
          this.root.position.y += floorY - minSoleY;
        }
      }
    }
  }

  public dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.rig);
    this.face.damageRig.dispose();
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
  }
}
