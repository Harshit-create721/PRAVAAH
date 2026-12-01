// Geometry used only by the labelled presentation. This is a target mounting
// arrangement on the mining twin, not a claim about the pilot's live coverage.
import { beltStation, loopLength } from './belt-motion.js';

// In the labelled cutaway, retain this station and the short return-belt
// segment it inspects; hide structure that would obscure the optical path.
export function inspectionCutaway(face) {
  if (['demo_camera', 'demo_camera_mount', 'demo_backlight', 'demo_light_path'].includes(face.comp)) return true;
  if (!['belt_carcass', 'demo_splice'].includes(face.comp)) return false;
  const centre = face.pts.reduce((sum,p) => [sum[0]+p[0]/face.pts.length, sum[1]+p[1]/face.pts.length], [0,0]);
  return centre[0] > -10 && centre[0] < 155 && centre[1] < -20;
}

export function inspectionHardware(S, M) {
  const faces = [];
  const paint = (color, comp) => ({ color, comp, ambient: .62, edge: true, material: 'paint' });
  const box = (at, size, color, comp, extra={}) => faces.push(...S.box(at, size, {...paint(color, comp),...extra}));
  const rod = (a, b, radius, color, comp) => faces.push(...S.cylinderBetween(a, b, radius, 12, paint(color, comp)));
  const x = 72, returnY = M.cy - M.r;

  // Camera bracket bolts to the rear stringer, then reaches under the return
  // belt. There is clear space between this station and the return rollers.
  box([x, M.railY, M.rail + 7], [18, 18, 9], '#7c92a2', 'demo_camera_mount');
  box([x, -74, M.rail + 9], [7, 68, 7], '#879aaa', 'demo_camera_mount');
  box([x, -108, 24], [7, 7, 78], '#879aaa', 'demo_camera_mount');
  box([x, -100, 0], [46, 5, 36], '#657d8f', 'demo_camera_mount');
  box([x, -82, 0], [38, 31, 31], '#309f99', 'demo_camera');
  box([x + 20, -82, 0], [4, 20, 22], '#223e50', 'demo_camera');
  rod([x, -66, 0], [x, -53, 0], 10, '#293e4d', 'demo_camera');
  rod([x, -53, 0], [x, -51, 0], 8, '#90ecdf', 'demo_camera');
  for (const side of [-1, 1]) rod([x + side * 14, -87, 16], [x + side * 14, -87, 18], 1.5, '#c3d6df', 'demo_camera');
  rod([x + 20, -80, 0], [x + 40, -80, 20], 2, '#425d73', 'demo_camera_mount');
  rod([x + 40, -80, 20], [x + 40, M.railY, M.rail], 2, '#425d73', 'demo_camera_mount');

  // LED inside the loop, narrower than the belt. Its light face looks down
  // towards the camera through the return strand.
  box([x, returnY + 19, 0], [18, 8, M.width * .88], '#9eacb9', 'demo_backlight', {material:'steel'});
  // The diffuser has thickness: its front lip remains visible in the wide
  // shot, while the lower inspection angle reveals the illuminated underside.
  box([x, returnY + 14.5, 0], [15, 2.5, M.width * .85], '#ffe4a1', 'demo_backlight', {flat:true});
  box([x, returnY + 16, -M.width * .44-.3], [14, 3, .8], '#ffe4a1', 'demo_backlight', {flat:true});
  for (let z=-27;z<=27;z+=9) box([x,returnY+13,z],[8,.6,4.5],'#fff5d3','demo_backlight',{flat:true});
  for (const side of [-1,1]) box([x+side*9.5,returnY+19,0],[1.4,8.6,M.width*.9],'#556b7d','demo_backlight');
  rod([x, returnY + 19, M.width * .45], [x, M.railY, M.rail + 7], 2.4, '#8c9da8', 'demo_camera_mount');
  // Faint optical guides are a schematic viewing cone, not laser beams.
  for (const z of [-M.width * .38, M.width * .38]) {
    rod([x, returnY + 14, z], [x, returnY + 1, z], .55, '#bb9657', 'demo_light_path');
    rod([x, returnY - 2, z], [x, -50, 0], .45, '#548782', 'demo_light_path');
  }

  // The visible side of this camera is -z. Mount the sensors outside that
  // stringer, where both the housing and the attachment can actually be seen.
  // These are illustrative housings at the real measurement locations.
  box([M.x1,14,-63],[17,9,18],'#409da8','demo_vibration');
  box([M.x1,8.6,-63],[21,2,21],'#a7bac6','demo_vibration');
  rod([M.x1+8,14,-63],[M.x1+19,-22,-67],1.2,'#263a47','demo_vibration');

  box([-52,-40,-64],[27,5,24],'#8ca4b4','demo_thermal');
  box([-52,-24,-69],[6,30,6],'#8296a4','demo_thermal');
  box([-52,-7,-70],[23,22,17],'#398f9e','demo_thermal');
  rod([-52,3,-65],[-52,16,-48],6,'#b8cbd3','demo_thermal');
  rod([-52,16,-48],[-52,17.5,-46],4.5,'#183943','demo_thermal');
  rod([-62,-11,-70],[-65,-38,-66],1.3,'#203641','demo_thermal');
  for(const dx of [-8,8]) rod([-52+dx,-12,-78.5],[-52+dx,-12,-79.2],1.2,'#b9cbd4','demo_thermal');

  box([-116,-40,-63],[26,4,22],'#8ca4b4','demo_speed');
  box([-116,-29,-56],[24,18,11],'#398f9e','demo_speed');
  box([-116,-24,-49.8],[7,7,2],'#1a2c36','demo_speed');
  rod([-126,-29,-57],[-130,-42,-63],1.2,'#263a47','demo_speed');
  for(const dx of [-8,8]) rod([-116+dx,-33,-61.5],[-116+dx,-33,-62.2],1.1,'#b9cbd4','demo_speed');

  // Proposed tension instrumentation in the tail take-up force path. These
  // load cells are illustrative additions, not live channels on the pilot.
  for(const side of [-1,1]) {
    const lx=M.x0-31,z=side*(M.face/2+16);
    box([lx,0,z],[22,18,22],'#c59a57','demo_tension',{material:'steel'});
    for(const dx of [-12,12]) box([lx+dx,0,z],[4,25,26],'#a9b6bd','demo_tension',{material:'steel'});
    box([lx,0,z+side*11.3],[13,8,1],'#5b4630','demo_tension');
    rod([lx,-9,z+side*8],[lx+14,-38,z+side*11],1.5,'#454f53','demo_tension');
  }

  // Proposed paired edge switches. The vertical rollers sit outside the
  // normal belt edges; lateral drift would bring the belt into contact.
  // There is no invented centre-offset measurement or alarm in the demo.
  const ax=182;
  for(const side of [-1,1]) {
    box([ax,M.railY,side*65],[24,5,28],'#8a9aa4','demo_alignment');
    box([ax,-6,side*77],[6,68,7],'#8a9aa4','demo_alignment');
    box([ax,20,side*77],[22,25,16],'#c59a57','demo_alignment');
    rod([ax,30,side*70],[ax,30,side*50],3,'#aabac3','demo_alignment');
    rod([ax,17,side*49],[ax,52,side*49],4,'#c1c9cd','demo_alignment');
    rod([ax-8,15,side*83],[ax-12,-35,side*78],1.3,'#454f53','demo_alignment');
  }

  return { faces, anchors: {
    vibration: [M.x1, 14, -72.01],
    thermal: [-52, -7, -78.51], speed: [-116, -27, -61.51],
    camera: [x, -82, -15.51], light: [x, returnY + 16, -M.width*.44-.71],
    belt: [115,returnY,-28],
    tension: [M.x0-31,0,-(M.face/2+16)-11.81],
    alignment: [ax,20,-85.01],
  } };
}

export function movingSplice(S, M, loops, vision) {
  const offset = M.x1 - M.x0 + Math.PI * M.r + M.x1 - 72;
  const distance = offset + loops * loopLength(M);
  const opts = { width: M.width, troughRise: M.trough, flat: M.flat,
    cols: 6, scale: .97, lift: 1.4 };
  const sections = [-3.5, 3.5].map(dx => S.beltSection(beltStation(distance + dx, M), opts));
  return S.loft(sections, { color: vision.damaged ? '#eaa34f' : '#72d9cc',
    comp: 'demo_splice', flat: true, twoSided: true });
}

// Editorial spotlight, separate from telemetry health colours. Only the
// selected sensor housing brightens; the machine and other mounts stay legible.
export function highlightHardware(faces,part) {
  if(!part)return faces;
  return faces.map(face=>face.comp===part
    ? {...face,color:'#8af4df',ambient:.9,material:'paint'} : face);
}
