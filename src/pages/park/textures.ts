import * as THREE from 'three';

export interface ParkTextureSet {
  readonly terrain: THREE.CanvasTexture;
  readonly cobble: THREE.CanvasTexture;
  readonly stripeRed: THREE.CanvasTexture;
  readonly stripeYellow: THREE.CanvasTexture;
  readonly stripeBlue: THREE.CanvasTexture;
  readonly stripePurple: THREE.CanvasTexture;
  readonly helterBand: THREE.CanvasTexture;
}

function makeCanvas(width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildTerrainTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = makeCanvas(size, size);
  const tex = canvas ? new THREE.CanvasTexture(canvas) : (new THREE.Texture() as THREE.CanvasTexture);

  if (canvas) {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const rand = mulberry32(104729);
      ctx.fillStyle = '#6ea832';
      ctx.fillRect(0, 0, size, size);

      // Soft moss and sunlit grass mottling
      for (let i = 0; i < 420; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 10 + rand() * 34;
        ctx.fillStyle = rand() > 0.45 ? 'rgba(85, 136, 36, 0.24)' : 'rgba(134, 189, 64, 0.20)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Warm worn dirt patches for RCT3 ground depth
      for (let i = 0; i < 65; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 12 + rand() * 28;
        ctx.fillStyle = 'rgba(196, 163, 110, 0.22)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Fine turf grain speckles
      for (let i = 0; i < 1400; i++) {
        const x = Math.floor(rand() * size);
        const y = Math.floor(rand() * size);
        ctx.fillStyle = rand() > 0.5 ? 'rgba(60, 102, 24, 0.18)' : 'rgba(220, 238, 160, 0.14)';
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }

  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildCobbleTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const tex = canvas ? new THREE.CanvasTexture(canvas) : (new THREE.Texture() as THREE.CanvasTexture);

  if (canvas) {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const rand = mulberry32(88123);
      ctx.fillStyle = '#b9a88c';
      ctx.fillRect(0, 0, size, size);

      const rows = 8;
      const cols = 4;
      const cellH = size / rows;
      const cellW = size / cols;

      for (let r = 0; r < rows; r++) {
        const offsetX = r % 2 === 0 ? 0 : cellW * 0.5;
        for (let c = -1; c <= cols; c++) {
          const x = c * cellW + offsetX + 2;
          const y = r * cellH + 2;
          const shade = 206 + Math.floor(rand() * 24);
          const g = shade - 14;
          const b = shade - 40;
          ctx.fillStyle = `rgb(${shade}, ${g}, ${b})`;
          ctx.fillRect(x, y, cellW - 4, cellH - 4);
        }
      }
    }
  }

  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildStripeTexture(primaryHex: string, secondaryHex = '#fffbeb', stripes = 12): THREE.CanvasTexture {
  const width = 256;
  const height = 64;
  const canvas = makeCanvas(width, height);
  const tex = canvas ? new THREE.CanvasTexture(canvas) : (new THREE.Texture() as THREE.CanvasTexture);

  if (canvas) {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const bandW = width / stripes;
      for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = i % 2 === 0 ? primaryHex : secondaryHex;
        ctx.fillRect(i * bandW, 0, Math.ceil(bandW), height);
      }
      // Subtle scalloped bottom trim
      ctx.fillStyle = 'rgba(15, 23, 42, 0.18)';
      ctx.fillRect(0, height - 6, width, 6);
    }
  }

  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildHelterBandTexture(): THREE.CanvasTexture {
  const width = 256;
  const height = 256;
  const canvas = makeCanvas(width, height);
  const tex = canvas ? new THREE.CanvasTexture(canvas) : (new THREE.Texture() as THREE.CanvasTexture);

  if (canvas) {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#facc15';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#2563eb';
      for (let y = 0; y < height; y += 32) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        for (let x = 0; x <= width; x += 16) {
          ctx.lineTo(x, y + Math.sin((x / width) * Math.PI * 4) * 6);
        }
        ctx.lineTo(width, y + 14);
        for (let x = width; x >= 0; x -= 16) {
          ctx.lineTo(x, y + 14 + Math.sin((x / width) * Math.PI * 4) * 6);
        }
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createSignTexture(label: string, bgColor = '#78350f', textColor = '#fffbeb'): THREE.CanvasTexture {
  const width = 256;
  const height = 64;
  const canvas = makeCanvas(width, height);
  const tex = canvas ? new THREE.CanvasTexture(canvas) : (new THREE.Texture() as THREE.CanvasTexture);

  if (canvas) {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, width - 8, height - 8);

      ctx.fillStyle = textColor;
      ctx.font = 'bold 26px ui-sans-serif, system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label.slice(0, 18), width / 2, height / 2 + 1);
    }
  }

  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createParkTextures(): ParkTextureSet {
  return {
    terrain: buildTerrainTexture(),
    cobble: buildCobbleTexture(),
    stripeRed: buildStripeTexture('#dc2626'),
    stripeYellow: buildStripeTexture('#facc15'),
    stripeBlue: buildStripeTexture('#2563eb'),
    stripePurple: buildStripeTexture('#9333ea'),
    helterBand: buildHelterBandTexture(),
  };
}

export function disposeParkTextures(set: ParkTextureSet): void {
  set.terrain.dispose();
  set.cobble.dispose();
  set.stripeRed.dispose();
  set.stripeYellow.dispose();
  set.stripeBlue.dispose();
  set.stripePurple.dispose();
  set.helterBand.dispose();
}
