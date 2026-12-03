import * as THREE from 'three';
import { createFireworkSound } from './firework-sound.js';

const fireworkDuration = 30;
const heartDuration = 6;
const messageStart = fireworkDuration + heartDuration;
const showDuration = messageStart + 6.5;
const burstLifetime = 2.1;
const messageWidth = 56;
const tau = Math.PI * 2;
const palette = ['#ffc879','#ff9fce','#b7caff','#d4affe','#fff3c8','#8ee8e1'].map(shade => new THREE.Color(shade));
const launchSites = [
  [17.4,-65.8], [23.7,-66.2], [27.7,-58.1], [29.8,-64.8],
];
// Two asymmetric arrangements of [distance from center, height, depth, size].
const volleySlots = [
  [
    [8,44,-135,7.3], [22,36,-133,5.1], [36,48,-153,6.3], [49,30,-151,6.1],
    [9,25,-121,5.3], [23,17,-128,4.2], [34,25,-144,5.8], [49,15,-148,4.4],
  ],
  [
    [8,34,-127,5.2], [24,50,-147,7.4], [39,41,-153,6.2], [53,47,-172,5.3],
    [9,18,-120,4.2], [23,28,-129,6.0], [37,16,-140,4.3], [49,26,-156,5.6],
  ],
];
const ascent = 1.13;

function messageSparks(quality, random) {
  const canvas = document.createElement('canvas');
  canvas.width = 840;
  canvas.height = 128;
  const ink = canvas.getContext('2d', { willReadFrequently: true });
  const message = '老婆 爱你一辈子';
  ink.font = '700 96px "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif';
  ink.textAlign = 'center';
  ink.textBaseline = 'middle';
  ink.fillText(message, canvas.width / 2, canvas.height / 2);
  const pixels = ink.getImageData(0, 0, canvas.width, canvas.height).data;
  const scale = messageWidth / ink.measureText(message).width;
  const step = quality === 'low' ? 6 : 5;
  const particles = [];
  for (let y = 0; y < canvas.height; y += step) {
    for (let x = 0; x < canvas.width; x += step) {
      if (pixels[(y * canvas.width + x) * 4 + 3] < 132) continue;
      const delay = .21 * x / canvas.width + random() * .17;
      const time = messageStart + delay;
      particles.push({
        origin: [0, 34.5, -140],
        vector: [(x - canvas.width / 2) * scale, (canvas.height / 2 - y) * scale, (random() - .5) * .26],
        color: palette[random() < .77 ? 4 : 1], time, span: showDuration - time - random() * .28, kind: 3,
      });
    }
  }
  return particles;
}

function linkedHearts(particles, quality, random) {
  const sparksPerHeart = quality === 'low' ? 240 : 340;
  for (const side of [-1, 1]) {
    const tilt = -side * .24;
    const cos = Math.cos(tilt), sin = Math.sin(tilt);
    // Leave each outline behind the other at a different crossing.
    const gap = side < 0 ? 1.23 : 4.14;
    for (let i = 0; i < sparksPerHeart; i++) {
      const angle = i * tau / sparksPerHeart;
      if (Math.abs(angle - gap) < .055) continue;
      const ring = .77 + (random() - .5) * .045;
      const x = 16 * Math.sin(angle)**3 * ring;
      const y = (13*Math.cos(angle) - 5*Math.cos(2*angle) - 2*Math.cos(3*angle) - Math.cos(4*angle) + 1) * ring;
      particles.push({
        origin: [0, 34.5, -140],
        vector: [side * 8 + x * cos - y * sin, x * sin + y * cos, (random() - .5) * 1.35],
        color: palette[i % 9 === 0 ? 4 : side < 0 ? 1 : 0],
        time: fireworkDuration, span: heartDuration - random() * 1.35, kind: 2,
      });
    }
  }
}

function choreography(quality) {
  let seed = 90713;
  function random() {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const particles = [];
  const stars = quality === 'low' ? 90 : 122;
  for (let wave = 0; wave < 23; wave++) {
    const side = wave % 2 ? 1 : -1;
    const layout = volleySlots[Math.floor(wave / 2) % volleySlots.length];
    const firstBurst = 1.25 + wave * 1.225 + .06 * Math.sin(wave * 2.2);
    for (let i = 0; i < 7; i++) {
      const [column,height,depth,size] = layout[(wave + i * 3) % layout.length];
      const [x,z] = launchSites[(wave + i) % launchSites.length];
      const time = firstBurst + i * .115 + random() * .04;
      const center = [side*(column + (random()-.5)*2.2), height + (random()-.5)*2.4, depth - random()*4.0];
      const color = palette[(wave*3 + i + (side > 0 ? 2 : 0)) % palette.length];
      particles.push({ origin:[side*x,.27,z], vector:center, color, time:time-ascent, span:ascent, kind:1 });
      for (let star=0;star<stars;star++) {
        const angle = tau*star/stars + (random()-.5)*.14;
        const ring = star%5 ? .77 + random()*.27 : .22 + random()*.54;
        const radius = (size + random()*1.65)*ring;
        particles.push({
          origin:center, vector:[Math.cos(angle)*radius, Math.sin(angle)*radius, (random()-.5)*6.3],
            color:star%11===0 ? palette[4] : color, time,
            span:Math.min(fireworkDuration - time, 1.55+random()*.52), kind:0,
        });
      }
    }
  }
  linkedHearts(particles, quality, random);
  particles.push(...messageSparks(quality, random));
  return particles.sort((a, b) => a.time - b.time);
}

function drawSparks(particles, clock, tails) {
  const origins=[], vectors=[], colors=[], moments=[], offsets=[];
  for (const {origin,vector,color,time,span,kind} of particles) {
    for (let i=0;i<(tails ? 2 : 1);i++) {
      origins.push(...origin);
      vectors.push(...vector);
      colors.push(color.r,color.g,color.b);
      moments.push(time,span,kind);
      offsets.push(i * (kind===1 ? .18 : .12));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(origins,3));
  geometry.setAttribute('flight',new THREE.Float32BufferAttribute(vectors,3));
  geometry.setAttribute('tint',new THREE.Float32BufferAttribute(colors,3));
  geometry.setAttribute('moment',new THREE.Float32BufferAttribute(moments,3));
  geometry.setAttribute('lag',new THREE.Float32BufferAttribute(offsets,1));
  const material = new THREE.ShaderMaterial({
    uniforms:{ clock },
    defines:tails ? { TRAIL:1 } : {},
    transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, toneMapped:false,
    vertexShader:`
      uniform float clock;
      attribute vec3 flight,tint,moment;
      attribute float lag;
      varying vec3 hue;
      varying float brightness;
      void main() {
        float age = clock - moment.x;
        float kind = moment.z;
        if (age < 0. || age > moment.y || (kind < 1.5 && clock >= ${fireworkDuration.toFixed(1)})) {
          gl_Position = vec4(2.,2.,2.,1.);
          gl_PointSize = 1.;
          hue = vec3(0.);
          brightness = 0.;
          return;
        }
        float stepTime = max(0., age - lag);
        float seed = fract(sin(dot(flight,vec3(14.23,83.17,19.36)))*4127.34);
        vec3 point = position;
        hue = tint;
        if (kind < .5) {
          point += flight * (1. - exp(-2.15*stepTime)) - vec3(0.,.95*stepTime*stepTime,0.);
          brightness = smoothstep(.0,.10,age)*(1.-smoothstep(moment.y*.43,moment.y,age));
          brightness *= .72 + .28*cos(clock*21. + seed*61.);
        } else if (kind < 1.5) {
          float climb = stepTime/moment.y;
          point = mix(position,flight,climb) + vec3(sin(climb*3.14)*.31,0.,0.);
          hue = mix(tint,vec3(1.,.81,.47),.61);
          brightness = (.63 + seed*.27)*smoothstep(0.,.1,climb);
        } else if (kind < 2.5) {
          float bloom = .80 + .20*smoothstep(0.,.40,stepTime);
          point += flight*bloom + vec3(.38*sin(seed*72.+stepTime*2.2), -.11*stepTime*stepTime,0.);
          brightness = (.76 + .24*sin(clock*12.5+seed*43.))*(1.-smoothstep(3.15,moment.y,age));
        } else {
          float gather = smoothstep(0.,.72,stepTime);
          float fade = smoothstep(moment.y-1.45,moment.y,age);
          vec3 spread = vec3(3.4*sin(seed*153.),2.7*cos(seed*121.),3.6*sin(seed*187.));
          vec4 center = projectionMatrix * modelViewMatrix * vec4(position,1.);
          float room = .88*center.w - abs(center.x);
          float width = abs(projectionMatrix[0][0]) * length(modelMatrix[0].xyz) * ${messageWidth / 2 + 3.4};
          float fit = clamp(room/width,.30,1.);
          point += fit * (flight + (1.-gather)*spread)
            + vec3(.07*sin(clock*5.+seed*61.),-.40*fade,0.);
          brightness = smoothstep(0.,.15,stepTime)*(1.-fade)*(.76+.24*sin(clock*13.+seed*47.));
        }
        vec4 view = modelViewMatrix*vec4(point,1.);
        gl_Position = projectionMatrix*view;
        float distanceToSpark = max(10.,-view.z/length(modelMatrix[0].xyz));
        gl_PointSize = clamp(1.6 + (332.+140.*seed)*(.44+.56*brightness)/distanceToSpark,1.6,11.);
        if (kind > 2.5) gl_PointSize *= .85;
        else if (kind > 1.5) gl_PointSize *= 1.25;
        brightness *= 1.-min(.92,lag*4.1);
      }`,
    fragmentShader:`
      varying vec3 hue;
      varying float brightness;
      void main() {
        #ifdef TRAIL
        gl_FragColor = vec4(hue*1.24,min(1.,brightness*1.19)*.80);
        #else
        float r = length(gl_PointCoord*2.-1.);
        float core = .80*(1.-smoothstep(.09,.51,r)) + .27*(1.-smoothstep(.26,.99,r));
        gl_FragColor = vec4(mix(hue*1.33,vec3(1.55),.32*(1.-smoothstep(.08,.35,r))),min(1.,brightness*1.65)*core);
        #endif
        #include <colorspace_fragment>
      }`,
  });
  const sparks = tails ? new THREE.LineSegments(geometry,material) : new THREE.Points(geometry,material);
  sparks.name = tails ? 'summer-firework-trails' : 'summer-firework-stars';
  sparks.frustumCulled = false;
  return sparks;
}

export function addSummerFireworks(parent, quality, audio) {
  const root = new THREE.Group();
  root.name = 'summer-fireworks';
  root.visible = false;
  parent.add(root);
  const clock = { value:-1 };
  let startedAt = null;
  const particles = choreography(quality);
  const sound = createFireworkSound(audio);
  const trails = drawSparks(particles,clock,true), stars = drawSparks(particles,clock,false);
  root.add(trails, stars);
  const moments = stars.geometry.getAttribute('moment');
  function firstParticleAt(time) {
    let start = 0, end = moments.count;
    while (start < end) {
      const middle = (start + end) >>> 1;
      if (moments.getX(middle) < time) start = middle + 1;
      else end = middle;
    }
    return start;
  }
  function showParticles() {
    const time = clock.value;
    const windowStart = time >= messageStart ? messageStart : time >= fireworkDuration ? fireworkDuration : time - burstLifetime;
    const start = firstParticleAt(windowStart);
    const count = firstParticleAt(time + .00001) - start;
    stars.geometry.setDrawRange(start, count);
    trails.geometry.setDrawRange(start * 2, count * 2);
  }
  function stop() {
    sound.stop();
    startedAt = null;
    root.visible = false;
    clock.value = -1;
  }
  return {
    get active() { return startedAt !== null; },
    start(now = performance.now()) {
      if (startedAt !== null) return false;
      startedAt = now;
      sound.prepare();
      root.visible = true;
      clock.value = 0;
      showParticles();
      return true;
    },
    update(now = performance.now()) {
      if (startedAt === null) return;
      clock.value = (now - startedAt) * .001;
      if (clock.value >= showDuration) stop();
      else {
        showParticles();
        sound.update();
      }
    },
    stop,
    get phase() {
      if (clock.value < 0) return 'idle';
      if (clock.value < fireworkDuration) return 'show';
      return clock.value < messageStart ? 'heart' : 'message';
    },
  };
}
