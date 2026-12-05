import * as THREE from '../vendor/three.module.js';

const TAU = Math.PI * 2;
const CENTER_Y = 1.42;
const RADIUS = 1.96;
const clamp = THREE.MathUtils.clamp;
const between = (min, max) => min + Math.random() * (max - min);

// Each crystal is a camera-facing particle in 3D space. Subpixel crystals
// resolve to soft points; only the larger ones draw their six branched arms.
const flakeFragment = `
  varying float opacity;
  varying float seed;
  varying float pixels;
  varying float angle;

  float segment(vec2 p, vec2 a, vec2 b) {
    vec2 ray = b - a;
    return length(p - a - ray * clamp(dot(p - a, ray) / dot(ray, ray), 0.0, 1.0));
  }

  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float aa = clamp(1.5 / max(1.0, pixels), 0.035, 0.5);
    float softDot = 1.0 - smoothstep(0.20, 0.94, r);
    float snow = softDot;
    if (pixels > 5.0 && seed > 0.28) {
      float a = mod(atan(p.y, p.x) + angle + 0.523599, 1.047198) - 0.523599;
      vec2 arm = r * vec2(cos(a), abs(sin(a)));
      float d = segment(arm, vec2(0.0), vec2(0.93, 0.0));
      d = min(d, segment(arm, vec2(0.36, 0.0), vec2(0.61, 0.25)));
      d = min(d, segment(arm, vec2(0.58, 0.0), vec2(0.79, 0.17)));
      float arms = 1.0 - smoothstep(0.047, 0.047 + aa, d);
      snow = mix(softDot, arms, smoothstep(5.0, 9.0, pixels));
    }
    float alpha = snow * opacity;
    if (alpha < 0.018) discard;
    vec3 tint = mix(vec3(0.66, 0.86, 1.0), vec3(1.0, 0.99, 0.92), seed);
    gl_FragColor = vec4(tint, alpha);
    #include <colorspace_fragment>
  }
`;

const particleVaryings = `
  uniform float viewportHeight;
  varying float opacity;
  varying float seed;
  varying float pixels;
  varying float angle;
`;

const indoorVertex = `
  ${particleVaryings}
  attribute vec4 grain;
  uniform float time;
  uniform float rotation;
  uniform float falling;
  uniform float power;
  uniform float fade;
  void main() {
    float y = mix(0.055, 3.315, 1.0 - fract(grain.y + falling * (0.46 + grain.w)));
    float slice = sqrt(max(0.0, 3.68 - (y - 1.42) * (y - 1.42)));
    float distanceFromAxis = slice * mix(0.12, 0.99, sqrt(grain.z));
    float azimuth = grain.x * 6.283185 + rotation * (0.86 + grain.z * 0.18);
    // Two loosely wound snow ribbons gather inside the glass as the toy shakes.
    float spiral = rotation + y * 2.40 + step(0.50, grain.w) * 3.141593;
    float arc = atan(sin(spiral - azimuth), cos(spiral - azimuth));
    // At full strength the spiral sits inside a volume of turbulent powder.
    // Only some grains join the spiral, so it never collapses into two bare lines.
    float powder = fract(grain.x * 31.71 + grain.z * 17.53);
    float followsSpiral = smoothstep(0.35, 0.66, powder);
    azimuth += arc * power * mix(0.04, 0.83, followsSpiral);
    azimuth += (0.058 + power * 0.22) * sin(time * 1.16 + 19.0 * grain.y + y * 2.1);
    vec3 p = vec3(cos(azimuth) * distanceFromAxis, y, sin(azimuth) * distanceFromAxis);
    vec4 view = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * view;
    float diameter = mix(0.015, 0.082, pow(grain.w, 2.1));
    float cloud = (1.0 - smoothstep(0.23, 0.39, powder)) * power * power;
    diameter += power * 0.015 + cloud * mix(0.080, 0.14, grain.y);
    float worldScale = length(modelMatrix[0].xyz);
    pixels = clamp(diameter * worldScale * viewportHeight * 0.5 * projectionMatrix[1][1] / max(0.2, -view.z), 1.0, 48.0);
    gl_PointSize = pixels;
    seed = mix(grain.w, 0.17, cloud);
    angle = time * (grain.x - 0.52) * 1.05 + grain.z * 10.0;
    opacity = (0.46 + grain.z * 0.50) * (1.0 - cloud * 0.34) * fade;
  }
`;

const outdoorVertex = `
  ${particleVaryings}
  attribute vec4 appearance;
  uniform float time;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * view;
    pixels = clamp(appearance.x * viewportHeight * 0.5 * projectionMatrix[1][1] / max(0.2, -view.z), 1.0, 41.0);
    gl_PointSize = pixels;
    opacity = appearance.y;
    seed = appearance.z;
    angle = appearance.w + time * (seed - 0.48);
  }
`;

function points(geometry, vertex, uniforms) {
  const material = new THREE.ShaderMaterial({
    uniforms: { viewportHeight: { value: 720 }, ...uniforms },
    vertexShader: vertex,
    fragmentShader: flakeFragment,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const result = new THREE.Points(geometry, material);
  const size = new THREE.Vector2();
  result.onBeforeRender = renderer => {
    material.uniforms.viewportHeight.value = renderer.getDrawingBufferSize(size).y;
  };
  result.frustumCulled = false;
  return result;
}

function ribbonGeometry() {
  const vertices = [];
  const indices = [];
  const sections = 7;
  for (let i = 0; i <= sections; i++) {
    const t = i / sections;
    const twist = (t - 0.5) * 2.95;
    for (const edge of [-1, 1]) {
      vertices.push(Math.cos(twist) * 0.42 * edge,
        (t - 0.5) * 2, Math.sin(twist) * 0.42 * edge + Math.sin(t * Math.PI) * 0.23);
    }
    if (i < sections) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function starGeometry() {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const angle = Math.PI * 0.5 + i * Math.PI / 5;
    const radius = i % 2 ? 0.41 : 0.99;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

function confettiBatch(geometry, capacity, palette) {
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    metalness: 0.28,
    roughness: 0.38,
    emissive: 0x282222,
    emissiveIntensity: 0.25,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  mesh.count = 0;
  mesh.visible = false;
  const particles = Array.from({ length: capacity }, () => ({
    life: 0, pos: new THREE.Vector3(), velocity: new THREE.Vector3(),
    tint: palette[0], rx: 0, ry: 0, rz: 0, spin: 0, flutter: 0, size: 0, length: 1,
  }));
  return { mesh, palette, particles, next: 0 };
}

export function createWeather(scene, world, options = {}) {
  const compact = options.compact ?? (typeof matchMedia === 'function' && matchMedia('(max-width: 720px)').matches);
  const innerCount = compact ? 2140 : 3180;
  const outerCount = compact ? 265 : 410;
  const grains = new Float32Array(innerCount * 4);
  for (let i = 0; i < grains.length; i++) grains[i] = Math.random();
  const indoorGeo = new THREE.BufferGeometry();
  indoorGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(innerCount * 3), 3));
  indoorGeo.setAttribute('grain', new THREE.BufferAttribute(grains, 4));
  const indoor = points(indoorGeo, indoorVertex, {
    time: { value: 0 }, rotation: { value: 0 }, falling: { value: 0 },
    power: { value: 0 }, fade: { value: 1 },
  });
  indoor.name = 'Метель внутри шара';
  indoor.renderOrder = 2;
  world.add(indoor);

  const positions = new Float32Array(outerCount * 3);
  const looks = new Float32Array(outerCount * 4);
  const outdoorGeo = new THREE.BufferGeometry();
  outdoorGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  outdoorGeo.setAttribute('appearance', new THREE.BufferAttribute(looks, 4).setUsage(THREE.DynamicDrawUsage));
  const outdoor = points(outdoorGeo, outdoorVertex, { time: { value: 0 } });
  outdoor.name = 'Снежинки в воздухе';
  outdoor.renderOrder = 7;
  outdoor.visible = false;
  scene.add(outdoor);
  const snow = Array.from({ length: outerCount }, () => ({
    life: 0, duration: 0, size: 0, phase: 0, seed: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
  }));

  const palette = ['#ffda68', '#ff5147', '#00b1c9', '#fff8df', '#ffae45', '#eb4876', '#82eafd'].map(c => new THREE.Color(c));
  const pieces = [
    confettiBatch(ribbonGeometry(), compact ? 146 : 218, palette),
    confettiBatch(starGeometry(), compact ? 43 : 63, [palette[0], palette[4], palette[3]]),
  ];
  pieces[0].mesh.name = 'Новогодние ленты';
  pieces[1].mesh.name = 'Золотые звёзды';
  for (const batch of pieces) scene.add(batch.mesh);

  const globeCenter = new THREE.Vector3();
  const burstCenter = new THREE.Vector3();
  const local = new THREE.Vector3();
  const transform = new THREE.Object3D();
  const worldBasis = new THREE.Matrix3();
  const camera = options.camera;
  const rainPosition = new THREE.Vector3();
  const openingOnScreen = new THREE.Vector3();
  const openingRadius = new THREE.Vector2();
  let worldScale = 1;
  let centerDepth = 1;
  const rainColumns = [Math.random(), Math.random()];
  let clock = 0;
  let release = -1;
  let previousReveal = -1;
  let outdoorCursor = 0;
  let snowCredit = 0;
  let showerCredit = 0;
  let powderCredit = 0;
  let reduced = false;
  let energy = 0;

  function getWorldFrame() {
    world.updateWorldMatrix(true, false);
    globeCenter.set(0, CENTER_Y, 0).applyMatrix4(world.matrixWorld);
    worldScale = world.matrixWorld.getMaxScaleOnAxis() || 1;
    worldBasis.setFromMatrix4(world.matrixWorld);
    if (camera) {
      camera.updateWorldMatrix(true, false);
      centerDepth = -local.copy(globeCenter).applyMatrix4(camera.matrixWorldInverse).z;
      openingOnScreen.copy(globeCenter).project(camera);
      const projection = camera.projectionMatrix.elements;
      openingRadius.set(1.48 * worldScale * projection[0], 0.75 * worldScale * projection[5])
        .multiplyScalar(1 / Math.max(0.1, centerDepth - 1.35 * worldScale));
    }
  }

  // Use the entire active projection, including any off-axis camera view offset.
  // Paper falls on several camera-parallel planes BEHIND the glass and name tag.
  // Positions and foil meshes remain in the Three.js scene even during resizing.
  function startRain(p, flake) {
    const stream = flake ? 1 : 0;
    rainColumns[stream] = (rainColumns[stream] + 0.618034) % 1;
    p.screen = true;
    p.u = (rainColumns[stream] * 2 - 1) * 1.025 + between(-0.02, 0.02);
    p.v = between(1.005, 1.14);
    p.gap = between(0.28, 2.45);
    p.fall = flake ? between(0.39, 0.69) : between(0.54, 0.91);
    if (reduced) p.fall *= 0.76;
    p.drift = between(-0.033, 0.033);
    p.width = flake ? between(0.0030, 0.0085) : between(0.0058, 0.0113);
    p.life = (p.v + 1.19) / p.fall + 0.15;
  }

  function advanceRain(p, dt, phase) {
    const m = camera.projectionMatrix.elements;
    p.v -= p.fall * (1 + 0.075 * Math.cos(clock * 2.4 + phase)) * dt;
    p.u += (p.drift + 0.056 * Math.sin(clock * 2.7 + phase)) * (m[0] / m[5]) * dt;
    if (p.v < -1.12) { p.life = 0; return 0; }
    const depth = Math.max(camera.near + 0.1, centerDepth + p.gap * worldScale);
    const clipZ = -m[10] + m[14] / depth;
    rainPosition.set(p.u, p.v, clipZ).unproject(camera);
    const dx = (p.u - openingOnScreen.x) / Math.max(0.02, openingRadius.x);
    const dy = (p.v - openingOnScreen.y) / Math.max(0.02, openingRadius.y);
    const clearance = 0.36 + 0.64 * Math.min(1, dx * dx + dy * dy);
    return p.width * 2 * depth / m[5] * clearance;
  }

  function looseSnow(isBurst) {
    const p = snow[outdoorCursor];
    outdoorCursor = (outdoorCursor + 1) % outerCount;
    const a = between(0, TAU);
    const up = isBurst ? between(-0.30, 0.96) : between(-0.56, 1);
    const radial = Math.sqrt(1 - up * up);
    const dx = Math.cos(a) * radial, dz = Math.sin(a) * radial;
    const radius = isBurst ? between(0.42, RADIUS) : RADIUS + between(0.02, 0.14);
    local.set(dx * radius, CENTER_Y + up * radius, dz * radius).applyMatrix4(world.matrixWorld);
    const speed = isBurst ? between(2.4, 6.1) : between(0.22, 0.86);
    p.screen = false;
    p.x = local.x; p.y = local.y; p.z = local.z;
    p.vx = (local.x - globeCenter.x) / radius * speed;
    p.vz = (local.z - globeCenter.z) / radius * speed;
    p.vy = (local.y - globeCenter.y) / radius * speed + between(0.12, 1.10) * worldScale;
    p.size = between(isBurst ? 0.03 : 0.064, isBurst ? 0.15 : 0.17) * worldScale;
    p.phase = between(0, TAU);
    p.seed = isBurst ? Math.random() : between(0.40, 1);
    p.life = p.duration = reduced ? between(0.40, 0.82) : between(0.92, isBurst ? 2.55 : 1.86);
  }

  function rainSnow() {
    const p = snow[outdoorCursor];
    outdoorCursor = (outdoorCursor + 1) % outerCount;
    startRain(p, true);
    p.duration = p.life;
    p.seed = between(0.22, 1);
    p.phase = between(0, TAU);
  }

  function emitPiece(shower) {
    const star = Math.random() < 0.215;
    const batch = pieces[star ? 1 : 0];
    const p = batch.particles[batch.next];
    batch.next = (batch.next + 1) % batch.particles.length;
    const scale = worldScale;
    const side = Math.random() < 0.5 ? -1 : 1;
    p.screen = shower && Boolean(camera);
    if (p.screen) {
      startRain(p, false);
    } else if (shower) {
      const width = options.showerWidth ?? (compact ? 3.2 : 5.25);
      // Keep paper on either side while the recipient's name settles in the middle.
      p.pos.set(burstCenter.x + side * between(0.96, width) * scale,
        burstCenter.y + between(3.0, 4.12) * scale, burstCenter.z + between(-1.6, 1.10) * scale);
      p.velocity.set(side * between(-0.20, 0.25), between(-1.55, -0.75), between(-0.30, 0.35)).multiplyScalar(scale);
    } else {
      const a = between(0, TAU);
      const lateral = Math.cos(a);
      const depth = Math.sin(a);
      p.pos.set(lateral * between(0.36, 1.02), CENTER_Y + between(-0.12, 0.65), depth * 0.55).applyMatrix4(world.matrixWorld);
      p.velocity.set(lateral * between(2.15, 5.1) + side * 0.32, between(1.7, 4.95), depth * between(0.85, 2.8)).applyMatrix3(worldBasis);
    }
    p.rx = between(0, TAU); p.ry = between(0, TAU); p.rz = between(0, TAU);
    p.spin = between(2.0, 5.9) * side;
    p.flutter = between(0, TAU);
    p.tint = batch.palette[Math.floor(Math.random() * batch.palette.length)];
    p.size = (star ? between(0.052, 0.105) : between(0.046, 0.115)) * scale;
    p.length = star ? 1 : between(0.90, 1.75);
    if (!p.screen) p.life = reduced ? between(0.65, 1.25) : (shower ? between(3.0, 4.3) : between(2.05, 3.35));
  }

  function burst() {
    if (release >= 0) return;
    getWorldFrame();
    burstCenter.copy(globeCenter);
    release = 0;
    showerCredit = 0;
    const snowCount = reduced ? 25 : Math.floor(outerCount * 0.76);
    for (let i = 0; i < snowCount; i++) looseSnow(true);
    const paperCount = reduced ? 12 : (compact ? 69 : 95);
    for (let i = 0; i < paperCount; i++) emitPiece(false);
    if (camera) {
      for (let i = 0; i < (reduced ? 4 : 20); i++) emitPiece(true);
    }
  }

  function updateLooseSnow(dt) {
    let active = 0;
    const damping = Math.exp(-1.32 * dt);
    for (const p of snow) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) continue;
      const k = active * 3, l = active * 4;
      if (p.screen) {
        looks[l] = advanceRain(p, dt, p.phase);
        if (p.life <= 0) continue;
        positions[k] = rainPosition.x; positions[k + 1] = rainPosition.y; positions[k + 2] = rainPosition.z;
      } else {
        p.vx *= damping; p.vz *= damping;
        p.vy = p.vy * damping - 0.97 * worldScale * dt;
        p.x += (p.vx + Math.sin(clock * 2.4 + p.phase) * 0.16 * worldScale) * dt;
        p.z += p.vz * dt; p.y += p.vy * dt;
        positions[k] = p.x; positions[k + 1] = p.y; positions[k + 2] = p.z;
        looks[l] = p.size;
      }
      looks[l + 1] = Math.min(1, p.life / (p.duration * 0.32)) * 0.91;
      looks[l + 2] = p.seed; looks[l + 3] = p.phase;
      active++;
    }
    outdoor.visible = active > 0;
    if (!active) return;
    outdoorGeo.setDrawRange(0, active);
    outdoorGeo.attributes.position.needsUpdate = true;
    outdoorGeo.attributes.appearance.needsUpdate = true;
    outdoor.material.uniforms.time.value = clock;
  }

  function updatePieces(dt) {
    const damping = Math.exp(-0.96 * dt);
    for (const batch of pieces) {
      let active = 0;
      for (const p of batch.particles) {
        if (p.life <= 0) continue;
        p.life -= dt;
        if (p.life <= 0) continue;
        const sway = Math.sin(clock * 3.7 + p.flutter);
        if (p.screen) {
          p.size = advanceRain(p, dt, p.flutter);
          if (p.life <= 0) continue;
          p.pos.copy(rainPosition);
        } else {
          p.velocity.x *= damping; p.velocity.z *= damping;
          p.velocity.y = Math.max(-2.10 * worldScale, p.velocity.y - 3.62 * worldScale * dt);
          p.pos.addScaledVector(p.velocity, dt);
          p.pos.x += sway * 0.34 * worldScale * dt;
          p.pos.z += Math.cos(clock * 2.8 + p.flutter) * 0.16 * worldScale * dt;
        }
        p.rx += (p.spin * 0.62 + sway * 0.96) * dt;
        p.ry += p.spin * dt; p.rz += p.spin * 0.37 * dt;
        const s = p.size * Math.min(1, p.life / 0.38);
        transform.position.copy(p.pos);
        transform.rotation.set(p.rx, p.ry, p.rz);
        transform.scale.set(s, s * p.length, s);
        transform.updateMatrix();
        batch.mesh.setMatrixAt(active, transform.matrix);
        batch.mesh.setColorAt(active, p.tint);
        active++;
      }
      batch.mesh.count = active;
      batch.mesh.visible = active > 0;
      if (active) {
        batch.mesh.instanceMatrix.needsUpdate = true;
        batch.mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  function reset() {
    for (const p of snow) p.life = 0;
    for (const batch of pieces) {
      for (const p of batch.particles) p.life = 0;
      batch.mesh.count = 0; batch.mesh.visible = false;
      batch.next = 0;
    }
    outdoor.visible = false;
    indoor.visible = true;
    indoor.material.uniforms.fade.value = 1;
    indoor.material.uniforms.power.value = 0;
    indoorGeo.setDrawRange(0, compact ? 33 : 52);
    outdoorCursor = 0; snowCredit = 0; showerCredit = 0; powderCredit = 0;
    energy = 0; release = -1; previousReveal = -1;
  }

  function update(dt, state = {}) {
    dt = clamp(Number(dt) || 0, 0, 0.10);
    clock += dt;
    reduced = Boolean(state.reduced);
    const reveal = state.reveal ?? -1;
    if (previousReveal >= 0 && reveal < 0) reset();
    if (reveal >= 0 && release < 0) burst();
    previousReveal = reveal;
    if (release >= 0) release = Math.max(release + dt, reveal);
    const shake = release < 0 ? clamp(state.shake || 0, 0, 1) : 0;
    let target = release < 0 ? clamp(Math.max(state.energy || 0, shake * 0.56), 0, 1) : 0.08;
    if (reduced) target *= 0.31;
    energy += (target - energy) * (1 - Math.exp(-dt * (release < 0 ? 6.2 : 3.7)));
    const uniform = indoor.material.uniforms;
    uniform.time.value = clock;
    uniform.rotation.value += dt * (0.15 + 3.55 * energy);
    uniform.falling.value += dt * (0.088 + 0.35 * energy);
    uniform.power.value = energy;
    uniform.fade.value = release < 0 ? 1 : Math.max(0, 1 - release / 0.80);
    indoor.visible = uniform.fade.value > 0.02;
    const quiet = reduced ? 15 : (compact ? 33 : 52);
    indoorGeo.setDrawRange(0, Math.round(quiet + (innerCount - quiet) * energy));

    if (release < 0 && shake > 0.025) {
      getWorldFrame();
      snowCredit += dt * (compact ? 50 : 72) * shake * (reduced ? 0.26 : 1);
      while (snowCredit >= 1) { looseSnow(false); snowCredit--; }
    }
    if (release >= 0) getWorldFrame();
    if (release >= 0.12) {
      const peak = release < 3.25;
      const paperRate = reduced ? 3 : (peak ? (compact ? 45 : 63) : (compact ? 24 : 35));
      showerCredit += dt * paperRate;
      while (showerCredit >= 1) { emitPiece(true); showerCredit--; }
      if (camera) {
        powderCredit += dt * (reduced ? 1.2 : (peak ? 32 : 15));
        while (powderCredit >= 1) { rainSnow(); powderCredit--; }
      }
    }
    updateLooseSnow(dt);
    updatePieces(dt);
  }

  function dispose() {
    for (const object of [indoor, outdoor, ...pieces.map(batch => batch.mesh)]) {
      object.removeFromParent();
      object.geometry.dispose();
      object.material.dispose();
      if (object.isInstancedMesh) object.dispose();
    }
  }

  reset();
  return { update, burst, reset, dispose };
}
