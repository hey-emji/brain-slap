/**
 * Real 3D Stylized Wrestling / Slap Stadium Ring (Vinyl Toy Brawler Art Direction)
 *
 * Replaces the flat 2D JPEG wallpaper with a true lightweight 3D stadium arena:
 * cushioned canvas ring mat, 4 corner turnbuckle posts with stacked vinyl pads,
 * 3-tier ropes, overhead steel truss + volumetric spotlight cones, and an
 * InstancedMesh cheering stadium crowd (1 draw call!) for real 3D camera parallax!
 */

import * as THREE from 'three';

export interface SlapRingStageHandle {
  group: THREE.Group;
  podium: THREE.Group;
  hatchRing: THREE.Mesh;
  update: (elapsed: number, excitement: number) => void;
  dispose: () => void;
}

function createRingCanvasTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(256, 256, 20, 256, 256, 270);
    g.addColorStop(0, '#eee8dc');
    g.addColorStop(0.58, '#dcd3c3');
    g.addColorStop(0.88, '#b5ac9e');
    g.addColorStop(1, '#7a7570');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);

    // Subtle tournament ring emblem circles in center
    ctx.strokeStyle = 'rgba(180, 140, 80, 0.28)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(256, 256, 138, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(30, 41, 59, 0.14)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(256, 256, 178, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle canvas weave grain
    ctx.fillStyle = 'rgba(0,0,0,0.025)';
    for (let y = 0; y < 512; y += 6) {
      ctx.fillRect(0, y, 512, 1);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildCompactPodium(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x1e2536,
    roughness: 0.45,
    metalness: 0.35,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xffc400,
    roughness: 0.3,
    metalness: 0.4,
    emissive: 0x664400,
    emissiveIntensity: 0.25,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.33, 0.08, 16), bodyMat);
  base.position.y = 0.04;
  g.add(base);

  const col = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.72, 0.34), bodyMat);
  col.position.y = 0.42;
  col.castShadow = true;
  col.receiveShadow = true;
  g.add(col);

  const top = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 0.44), bodyMat);
  top.position.y = 0.81;
  top.castShadow = true;
  g.add(top);

  const trim = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.028, 0.46), trimMat);
  trim.position.y = 0.77;
  g.add(trim);

  // Chalk bowl on top!
  const bowl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.075, 0.055, 16),
    new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5 })
  );
  bowl.position.y = 0.88;
  g.add(bowl);

  const chalkMound = new THREE.Mesh(
    new THREE.SphereGeometry(0.088, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 })
  );
  chalkMound.position.y = 0.885;
  g.add(chalkMound);

  return g;
}

export function buildSlapRingStage(opts: { includePodium?: boolean } = {}): SlapRingStageHandle {
  const { includePodium = true } = opts;
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // Ring dimensions (centered at 0,0,0, top mat strictly at y = 0.00!)
  const ringHalf = 2.45;
  const canvasTex = createRingCanvasTexture();
  disposables.push(canvasTex);

  // 1. Cushioned 3D Wrestling/Slap Ring Canvas Mat (top surface at y = 0)
  const matGeo = new THREE.BoxGeometry(ringHalf * 2, 0.5, ringHalf * 2);
  const matMaterial = new THREE.MeshStandardMaterial({
    map: canvasTex,
    roughness: 0.68,
    metalness: 0.02,
  });
  const ringMat = new THREE.Mesh(matGeo, matMaterial);
  ringMat.position.y = -0.25;
  ringMat.receiveShadow = true;
  group.add(ringMat);
  disposables.push(matGeo, matMaterial);

  // Dark stadium apron skirt under the ring
  const apronGeo = new THREE.BoxGeometry(ringHalf * 2 + 0.14, 1.4, ringHalf * 2 + 0.14);
  const apronMat = new THREE.MeshStandardMaterial({ color: 0x1e2436, roughness: 0.65 });
  const apron = new THREE.Mesh(apronGeo, apronMat);
  apron.position.y = -0.95;
  group.add(apron);
  disposables.push(apronGeo, apronMat);

  // Hydraulic hatch ring in center of canvas
  const hatchGeo = new THREE.RingGeometry(0.28, 0.35, 32);
  const hatchMat = new THREE.MeshBasicMaterial({
    color: 0xffc400,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.55,
  });
  const hatchRing = new THREE.Mesh(hatchGeo, hatchMat);
  hatchRing.rotation.x = -Math.PI / 2;
  hatchRing.position.y = 0.005;
  group.add(hatchRing);
  disposables.push(hatchGeo, hatchMat);

  // 2. 4 Corner Posts + Stacked Vinyl Turnbuckle Pads + 3 Ring Ropes!
  const postMat = new THREE.MeshStandardMaterial({ color: 0x8b5a3c, roughness: 0.52 });
  const padMat = new THREE.MeshStandardMaterial({ color: 0xd9a773, roughness: 0.45 });
  const ropeColors = [0xd94b4b, 0xf2ece1, 0x3b82f6]; // Classic red/white/blue ropes!
  const ropeHeights = [1.14, 0.78, 0.42];
  const corners: Array<[number, number]> = [
    [-ringHalf + 0.12, -ringHalf + 0.12],
    [ringHalf - 0.12, -ringHalf + 0.12],
    [ringHalf - 0.12, ringHalf - 0.12],
    [-ringHalf + 0.12, ringHalf - 0.12],
  ];

  const postGeo = new THREE.CylinderGeometry(0.085, 0.095, 1.42, 14);
  const padGeo = new THREE.CapsuleGeometry(0.092, 0.11, 8, 12);
  disposables.push(postMat, padMat, postGeo, padGeo);

  for (const [cx, cz] of corners) {
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.set(cx, 0.68, cz);
    post.castShadow = true;
    group.add(post);

    for (const ry of ropeHeights) {
      const pad = new THREE.Mesh(padGeo, padMat);
      pad.position.set(cx * 0.94, ry, cz * 0.94);
      pad.rotation.z = Math.PI / 2;
      pad.rotation.y = Math.atan2(-cx, -cz);
      group.add(pad);
    }
  }

  // Build ropes on back, left, and right sides (front side kept low/open so camera never gets blocked!)
  const ropeSides: Array<[[number, number], [number, number]]> = [
    [corners[0], corners[1]], // Back wall
    [corners[0], corners[3]], // Left wall
    [corners[1], corners[2]], // Right wall
  ];
  for (let rIdx = 0; rIdx < ropeHeights.length; rIdx++) {
    const rMat = new THREE.MeshStandardMaterial({ color: ropeColors[rIdx], roughness: 0.48 });
    disposables.push(rMat);
    for (const [a, b] of ropeSides) {
      const pA = new THREE.Vector3(a[0], ropeHeights[rIdx], a[1]);
      const pB = new THREE.Vector3(b[0], ropeHeights[rIdx], b[1]);
      const len = pA.distanceTo(pB);
      const mid = pA.clone().lerp(pB, 0.5);
      const geo = new THREE.CylinderGeometry(0.026, 0.026, len, 10);
      disposables.push(geo);
      const rope = new THREE.Mesh(geo, rMat);
      rope.position.copy(mid);
      rope.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pB.clone().sub(pA).normalize());
      group.add(rope);
    }
  }

  // 3. Stylized 3D Stadium Bowl + Neon Ribbon Bands + Overhead Truss & Spotlights!
  const bowlMat = new THREE.MeshStandardMaterial({
    color: 0x161b2c,
    roughness: 0.85,
    side: THREE.BackSide,
  });
  const bowlGeo = new THREE.CylinderGeometry(9.5, 6.2, 8.5, 28, 1, true);
  const bowl = new THREE.Mesh(bowlGeo, bowlMat);
  bowl.position.y = 2.8;
  group.add(bowl);
  disposables.push(bowlGeo, bowlMat);

  // Glowing stadium LED ribbon tiers
  const ribbonColors = [0x3b82f6, 0x9333ea, 0xffc400];
  ribbonColors.forEach((hex, idx) => {
    const rGeo = new THREE.TorusGeometry(6.8 + idx * 0.75, 0.08, 8, 42);
    const rMat = new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.55 });
    const r = new THREE.Mesh(rGeo, rMat);
    r.rotation.x = Math.PI / 2;
    r.position.y = 0.85 + idx * 1.15;
    group.add(r);
    disposables.push(rGeo, rMat);
  });

  // Overhead octagonal steel light truss + warm spotlight bulbs + soft volumetric cones!
  const trussMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.65 });
  const trussGeo = new THREE.TorusGeometry(3.8, 0.09, 8, 8);
  const truss = new THREE.Mesh(trussGeo, trussMat);
  truss.rotation.x = Math.PI / 2;
  truss.position.y = 4.25;
  group.add(truss);
  disposables.push(trussMat, trussGeo);

  const bulbGeo = new THREE.SphereGeometry(0.14, 10, 10);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff5d6 });
  const coneGeo = new THREE.ConeGeometry(1.15, 4.1, 16, 1, true);
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xffe9b3,
    transparent: true,
    opacity: 0.055,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposables.push(bulbGeo, bulbMat, coneGeo, coneMat);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const lx = Math.cos(a) * 3.55;
    const lz = Math.sin(a) * 3.55;
    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.set(lx, 4.1, lz);
    group.add(bulb);

    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(lx * 0.72, 2.05, lz * 0.72);
    cone.lookAt(0, 0, 0);
    cone.rotateX(-Math.PI / 2);
    group.add(cone);
  }

  // 4. Atmospheric Cheering Stadium Bleacher Crowd (Single InstancedMesh = 1 Draw Call!)
  const crowdCount = 72;
  const specGeo = new THREE.CapsuleGeometry(0.14, 0.22, 6, 8);
  const specMat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.0 });
  const crowdMesh = new THREE.InstancedMesh(specGeo, specMat, crowdCount);
  disposables.push(specGeo, specMat);

  const crowdBase: Array<{ x: number; y: number; z: number; phase: number; scale: number }> = [];
  const palette = [0x9f1239, 0x1d4ed8, 0xb45309, 0x047857, 0x6b21a8, 0x9a3412, 0x475569, 0x831843];
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  for (let i = 0; i < crowdCount; i++) {
    const tier = i % 3;
    const angle = ((i / crowdCount) * Math.PI * 1.45) + Math.PI * 0.77;
    const radius = 5.9 + tier * 1.15 + ((i * 7) % 5) * 0.08;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const y = 0.35 + tier * 0.85;
    const scale = 0.8 + (i % 3) * 0.08;
    crowdBase.push({ x, y, z, phase: i * 0.73, scale });

    dummy.position.set(x, y, z);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    crowdMesh.setMatrixAt(i, dummy.matrix);

    color.setHex(palette[i % palette.length]).multiplyScalar(0.32 + (2 - tier) * 0.08);
    crowdMesh.setColorAt(i, color);
  }
  crowdMesh.instanceMatrix.needsUpdate = true;
  if (crowdMesh.instanceColor) crowdMesh.instanceColor.needsUpdate = true;
  group.add(crowdMesh);

  // 5. Collapsible Hydraulic Center Podium
  const podium = buildCompactPodium();
  podium.visible = includePodium;
  group.add(podium);

  const update = (elapsed: number, excitement: number) => {
    const bounceAmp = 0.055 + excitement * 0.11;
    const speed = 4.2 + excitement * 5.0;
    for (let i = 0; i < crowdCount; i++) {
      const b = crowdBase[i];
      const hop = Math.abs(Math.sin(elapsed * speed + b.phase)) * bounceAmp;
      dummy.position.set(b.x, b.y + hop, b.z);
      dummy.scale.set(b.scale, b.scale * (1 + hop * 0.4), b.scale);
      dummy.updateMatrix();
      crowdMesh.setMatrixAt(i, dummy.matrix);
    }
    crowdMesh.instanceMatrix.needsUpdate = true;
  };

  const dispose = () => {
    for (const d of disposables) d.dispose();
  };

  return { group, podium, hatchRing, update, dispose };
}
