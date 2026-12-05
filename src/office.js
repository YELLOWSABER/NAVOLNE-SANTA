import * as THREE from '../vendor/three.module.js';

// All dimensions are local to the snow globe. Positive Z faces the visitor.
function softBox() {
  const geometry = new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  const positions = geometry.attributes.position;
  const normals = geometry.attributes.normal;
  const point = new THREE.Vector3();
  const core = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const radius = 0.065;
  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions, i);
    core.copy(point).clampScalar(-0.5 + radius, 0.5 - radius);
    normal.subVectors(point, core).normalize();
    point.copy(core).addScaledVector(normal, radius);
    positions.setXYZ(i, point.x, point.y, point.z);
    normals.setXYZ(i, normal.x, normal.y, normal.z);
  }
  return geometry;
}

function extrudedProfile(points, depth, bevel) {
  const shape = new THREE.Shape();
  points.forEach(([x, y], i) => i ? shape.lineTo(x, y) : shape.moveTo(x, y));
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth, steps: 1, bevelEnabled: bevel > 0,
    bevelSegments: 2, bevelSize: bevel, bevelThickness: bevel, curveSegments: 8
  });
  return geometry.translate(0, 0, -depth / 2);
}

function firSkirt() {
  const profile = [
    [0.02, 0.06], [0.75, 0], [1, 0.10], [0.91, 0.25],
    [0.62, 0.51], [0.31, 0.77], [0.035, 1], [0, 1.01]
  ];
  const geometry = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 24);
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
    const angle = Math.atan2(z, x);
    const wave = Math.cos(6 * angle + 0.4) * Math.max(0, 0.65 - y);
    positions.setXYZ(i, x * (1 + 0.055 * wave), y - 0.09 * wave, z * (1 + 0.055 * wave));
  }
  geometry.computeVertexNormals();
  return geometry;
}

function starGeometry() {
  const points = Array.from({ length: 10 }, (_, i) => {
    const angle = Math.PI / 2 + i * Math.PI / 5;
    const r = i % 2 ? 0.45 : 1;
    return [Math.cos(angle) * r, Math.sin(angle) * r];
  });
  return extrudedProfile(points, 0.22, 0.065);
}

export function createOffice(logoTexture) {
  const group = new THREE.Group();
  group.name = 'На Волне · зимняя студия';
  const matte = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0.04 });
  const enamel = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.34, metalness: 0.26 });
  const lit = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const warm = new THREE.MeshStandardMaterial({
    color: 0xffffff, emissive: 0xff8e35, emissiveIntensity: 0.72, roughness: 0.88
  });
  const glazing = new THREE.MeshBasicMaterial({
    color: 0xddfaff, opacity: 0.07, transparent: true, depthWrite: false
  });
  const geom = {
    box: softBox(),
    sphere: new THREE.SphereGeometry(1, 16, 10), pin: new THREE.SphereGeometry(1, 9, 6),
    cylinder: new THREE.CylinderGeometry(1, 1, 1, 16), beam: new THREE.CylinderGeometry(1, 1, 1, 7),
    fir: firSkirt(), star: starGeometry(), glass: new THREE.PlaneGeometry(1, 1)
  };
  const identity = new THREE.Matrix4();
  // The slight turn shows the corrugated end wall even from the front of the globe.
  const studio = new THREE.Matrix4().makeRotationY(-0.28);
  studio.setPosition(0.20, 0, -0.20);
  const batches = new Map();
  const transform = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);

  function stamp(geometry, material, color, frame) {
    transform.updateMatrix();
    const key = geometry.uuid + material.uuid;
    if (!batches.has(key)) batches.set(key, { geometry, material, instances: [] });
    batches.get(key).instances.push([new THREE.Matrix4().multiplyMatrices(frame, transform.matrix), color]);
  }

  function shapes(frame) {
    function part(geometry, material, color, x, y, z, w = 1, h = 1, d = 1, rz = 0, ry = 0, rx = 0) {
      transform.position.set(x, y, z);
      transform.rotation.set(rx, ry, rz);
      transform.scale.set(w, h, d);
      stamp(geometry, material, color, frame);
    }
    return {
      part,
      box(x, y, z, w, h, d, color, material = matte, rz = 0) {
        part(geom.box, material, color, x, y, z, w, h, d, rz);
      },
      oval(x, y, z, rx, h, rz, color, material = matte) {
        part(geom.sphere, material, color, x, y, z, rx, h, rz);
      },
      bead(x, y, z, r, color, material = lit) {
        part(geom.pin, material, color, x, y, z, r, r, r);
      },
      rod(a, b, r, color, material = matte) {
        const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
        const axis = new THREE.Vector3().subVectors(end, start);
        transform.position.copy(start).lerp(end, 0.5);
        transform.scale.set(r, axis.length(), r);
        transform.quaternion.setFromUnitVectors(up, axis.normalize());
        stamp(geom.beam, material, color, frame);
      }
    };
  }
  const s = shapes(studio), garden = shapes(identity);
  const snow = '#f1f8f6', ice = '#d7e8e9', teal = '#108ba1';
  const steel = '#145064', brass = '#da9c54';

  // A glazed studio with a butterfly roof and a warm, furnished cutaway interior.
  s.box(0, 0.115, 0, 1.76, 0.18, 1.06, '#68a9af');
  s.box(0, 0.203, 0, 1.72, 0.055, 1.01, '#c29165');
  s.box(0, 0.625, -0.446, 1.70, 0.83, 0.07, '#ffcb86', warm);
  s.box(-0.825, 0.64, -0.01, 0.054, 0.86, 0.91, '#88b3ac');
  s.box(0.825, 0.73, -0.01, 0.069, 1.07, 0.95, '#00758d');
  for (let i = 0; i < 10; i++) {
    s.box(0.863, 0.74, -0.421 + i * 0.093, 0.016, 1.035, 0.021, '#42b5bd');
  }
  const roofBase = [[-0.96, 1.18], [-0.16, 1.035], [0.96, 1.307]];
  const roofShape = (lower, upper) => [
    ...roofBase.map(([x, y]) => [x, y + lower]),
    ...roofBase.slice().reverse().map(([x, y]) => [x, y + upper])
  ];
  s.part(extrudedProfile(roofShape(-0.08, -0.01), 1.14, 0.012), enamel, '#075669', 0, 0, 0);
  s.part(extrudedProfile(roofShape(-0.013, 0.016), 1.17, 0.009), enamel, '#18b7c8', 0, 0, 0);
  s.part(extrudedProfile(roofShape(0.021, 0.088), 1.18, 0.026), matte, snow, 0, 0, 0);
  // Scallops of snow along the eaves show the thickness of the snow blanket.
  for (const [x, radius] of [[-0.77, 0.15], [-0.48, 0.13], [0.23, 0.20], [0.72, 0.135]]) {
    const roofY = x < -0.16 ? 1.035 + (-0.16 - x) * 0.181 : 1.035 + (x + 0.16) * 0.243;
    s.oval(x, roofY + 0.036, 0.582, radius, 0.04, 0.057, snow);
  }

  // Front portal, three glazed bays and the solid blue sign panel.
  for (const [x, top] of [[-0.806, 1.095], [-0.255, 0.99], [0.29, 1.08]]) {
    s.box(x, (top + 0.217) / 2, 0.461, 0.035, top - 0.217, 0.057, steel);
  }
  s.box(-0.26, 0.244, 0.461, 1.14, 0.037, 0.053, '#247a86');
  s.box(-0.26, 0.831, 0.461, 1.13, 0.023, 0.042, steel);
  s.part(geom.glass, glazing, '#ffffff', -0.265, 0.613, 0.465, 1.09, 0.73, 1);
  s.box(0.558, 0.662, 0.456, 0.53, 0.91, 0.085, teal);
  const sideGable = [[0.28, 1.06], [0.84, 1.06], [0.84, 1.203], [0.28, 1.089]];
  s.part(extrudedProfile(sideGable, 0.085, 0), matte, teal, 0, 0, 0.456);
  for (const x of [0.343, 0.39, 0.73, 0.777]) {
    s.box(x, 0.414, 0.505, 0.012, 0.32, 0.012, '#3da6b1');
  }
  s.box(0.222, 0.566, 0.486, 0.018, 0.110, 0.022, brass, enamel);

  // The actual supplied circular mark, mounted proud of its enamel and brass rim.
  s.part(geom.cylinder, enamel, brass, 0.561, 0.803, 0.523, 0.219, 0.039, 0.219, 0, 0, Math.PI / 2);
  s.part(geom.cylinder, matte, '#fffdf5', 0.561, 0.803, 0.549, 0.205, 0.027, 0.205, 0, 0, Math.PI / 2);
  if (logoTexture) {
    const sign = new THREE.Mesh(new THREE.CircleGeometry(0.196, 48),
      new THREE.MeshBasicMaterial({ map: logoTexture, toneMapped: false }));
    sign.position.set(0.561, 0.803, 0.564);
    sign.updateMatrix();
    sign.matrix.premultiply(studio);
    sign.matrix.decompose(sign.position, sign.quaternion, sign.scale);
    sign.name = 'Вывеска На Волне';
    group.add(sign);
  }

  // Agency workstations, pinboard, pendant lamps and task chairs.
  s.box(-0.38, 0.795, -0.399, 0.705, 0.292, 0.023, '#a76e43');
  s.box(-0.38, 0.795, -0.38, 0.66, 0.247, 0.018, '#e8ab77');
  for (const [x, y, w, h, paper, tilt] of [
    [-0.605, 0.792, 0.16, 0.156, '#fff3db', 0.04],
    [-0.413, 0.839, 0.121, 0.063, '#18a3ad', -0.06],
    [-0.405, 0.764, 0.141, 0.057, '#e26850', -0.04],
    [-0.225, 0.806, 0.165, 0.117, '#ffe5a2', 0.06]
  ]) s.box(x, y, -0.357, w, h, 0.013, paper, matte, tilt);
  s.box(-0.31, 0.461, -0.02, 1.00, 0.042, 0.345, '#c48149');
  for (const x of [-0.73, 0.104]) {
    for (const z of [-0.12, 0.10]) s.box(x, 0.344, z, 0.031, 0.195, 0.035, steel);
  }
  for (const [x, screen] of [[-0.552, '#488d93'], [-0.105, '#9ccacd']]) {
    s.box(x, 0.512, -0.06, 0.026, 0.063, 0.023, steel);
    s.box(x, 0.616, -0.066, 0.263, 0.163, 0.025, '#193f49');
    s.box(x, 0.619, -0.050, 0.237, 0.136, 0.005, screen, lit);
    s.box(x, 0.485, 0.069, 0.141, 0.009, 0.048, '#42484a');
    s.box(x, 0.322, 0.223, 0.131, 0.036, 0.108, '#236b75');
    s.box(x, 0.371, 0.276, 0.136, 0.105, 0.025, '#2b7480');
    s.rod([x, 0.23, 0.22], [x, 0.31, 0.22], 0.012, steel);
  }
  for (const x of [-0.58, -0.11]) {
    s.rod([x, 0.925, 0.025], [x, 1.046, 0.025], 0.005, '#675341');
    s.oval(x, 0.907, 0.025, 0.063, 0.045, 0.063, '#ffe6ad', lit);
  }
  let previousBulb;
  for (let i = 0; i <= 16; i++) {
    const t = i / 16, x = -0.845 + t * 1.685;
    const y = 1.045 + 0.079 * t - 0.105 * Math.sin(t * Math.PI * 2) ** 2;
    const pos = [x, y, 0.525];
    if (previousBulb) s.rod(previousBulb, pos, 0.005, '#476a5e');
    previousBulb = pos;
    s.bead(x, y - 0.011, 0.53, i % 2 ? 0.015 : 0.019, i % 3 ? '#ffdb85' : '#fff1be');
  }

  // Gentle front steps and a few soft windblown banks at the threshold.
  s.box(0.036, 0.072, 0.615, 0.58, 0.109, 0.204, '#86a8aa');
  s.box(0.036, 0.129, 0.615, 0.59, 0.036, 0.212, snow);
  s.box(0.036, 0.038, 0.772, 0.59, 0.061, 0.133, '#81a4a8');
  s.box(0.036, 0.073, 0.772, 0.60, 0.024, 0.144, ice);
  s.oval(0.607, 0.089, 0.536, 0.28, 0.089, 0.14, '#e7f2ef');
  s.oval(-0.619, 0.075, 0.494, 0.31, 0.075, 0.16, snow);
  s.oval(0.86, 0.076, -0.13, 0.107, 0.076, 0.35, snow);

  function fir(x, z, height, radius, decorated) {
    garden.rod([x, 0.005, z], [x, height * 0.49, z], radius * 0.16, '#79503b');
    garden.oval(x, 0.059, z, radius * 0.91, 0.059, radius * 0.83, snow);
    const boughs = [[0.16, 0.39, 1], [0.35, 0.36, 0.83], [0.52, 0.32, 0.65], [0.69, 0.28, 0.46]];
    boughs.forEach(([bottom, span, width], i) => {
      const rad = width * radius;
      garden.part(geom.fir, matte, i % 2 ? '#237467' : '#195c57',
        x, height * bottom, z, rad, height * span, rad, 0, i * 0.49);
      garden.part(geom.fir, matte, i % 2 ? '#f0f7ef' : '#dcece8',
        x, height * (bottom + span * 0.16), z, rad * 0.945, height * span * 0.91, rad * 0.945, 0, i * 0.49);
    });
    if (!decorated) return;
    // Fairy bulbs follow three helices around the tips of the real fir boughs.
    for (let row = 0; row < 3; row++) {
      const count = 11 - row * 2, r = radius * (0.97 - row * 0.19);
      for (let i = 0; i < count; i++) {
        const a = i * Math.PI * 2 / count + row * 0.52;
        const y = height * (0.22 + row * 0.178 + 0.023 * Math.cos(a * 2));
        const red = (i + row) % 4 === 1;
        garden.bead(x + Math.sin(a) * r, y, z + Math.cos(a) * r, red ? 0.034 : 0.022,
          red ? '#d54038' : '#ffde8a', red ? enamel : lit);
      }
    }
    garden.part(geom.star, lit, '#ffdd83', x, height * 1.033, z, 0.12, 0.12, 0.12, 0.035, 0.09);
  }
  fir(-0.94, -0.02, 1.53, 0.397, true);
  fir(1.05, -0.63, 0.80, 0.238, false);

  function present(x, z, w, h, d, paper, ribbon) {
    garden.box(x, 0.035 + h / 2, z, w, h, d, paper);
    garden.box(x, 0.036 + h / 2, z, w * 0.16, h + 0.008, d + 0.008, ribbon, enamel);
    garden.box(x, 0.035 + h / 2, z, w + 0.008, h + 0.009, d * 0.15, ribbon, enamel);
    const top = 0.04 + h;
    garden.oval(x - 0.032, top + 0.015, z, 0.039, 0.020, 0.023, ribbon, enamel);
    garden.oval(x + 0.032, top + 0.015, z, 0.039, 0.020, 0.023, ribbon, enamel);
  }
  present(-1.039, 0.379, 0.23, 0.215, 0.19, '#c93e39', '#f4c368');
  present(-0.809, 0.502, 0.183, 0.14, 0.171, '#fbede1', '#df5346');
  present(-1.142, 0.535, 0.144, 0.117, 0.135, '#159baa', '#f6cd76');

  const bulbs=[], glowSizes=[];
  for (const { geometry, material, instances } of batches.values()) {
    const mesh = new THREE.InstancedMesh(geometry, material, instances.length);
    instances.forEach(([matrix, color], i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, new THREE.Color(color));
      if (material===lit && (geometry===geom.pin || geometry===geom.star || geometry===geom.sphere)) {
        const p=new THREE.Vector3().setFromMatrixPosition(matrix);
        bulbs.push(p.x,p.y,p.z+.013);
        glowSizes.push(geometry===geom.star?.47:geometry===geom.sphere?.27:.16);
      }
    });
    mesh.computeBoundingSphere();
    mesh.computeBoundingBox();
    group.add(mesh);
  }
  const halos=new THREE.BufferGeometry();
  halos.setAttribute('position',new THREE.Float32BufferAttribute(bulbs,3));
  halos.setAttribute('diameter',new THREE.Float32BufferAttribute(glowSizes,1));
  const glow=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    uniforms:{screen:{value:600}},
    vertexShader:`attribute float diameter;uniform float screen;
    void main(){vec4 v=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*v;
       gl_PointSize=clamp(diameter*screen*projectionMatrix[1][1]*.5/-v.z,2.,90.);}`,
    fragmentShader:`void main(){float r=length(gl_PointCoord-.5)*2.;
       float a=exp(-r*r*5.)*(1.-smoothstep(.72,1.,r));
       gl_FragColor=vec4(1.,.51,.13,a*.6);}`
  });
  const lights=new THREE.Points(halos,glow),screen=new THREE.Vector2();
  lights.onBeforeRender=renderer=>{glow.uniforms.screen.value=renderer.getDrawingBufferSize(screen).y;};
  lights.renderOrder=3;group.add(lights);
  return group;
}
