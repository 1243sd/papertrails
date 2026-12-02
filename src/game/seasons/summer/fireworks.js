import * as THREE from 'three';

const fireworkDuration = 30;
const finaleDuration = 6;
const tau = Math.PI * 2;
const palette = ['#ffc879','#ff9fce','#b7caff','#d4affe','#fff3c8','#8ee8e1'].map(shade => new THREE.Color(shade));
const launchSites = [
  [17.4,-65.8], [23.7,-66.2], [27.7,-58.1], [29.8,-64.8],
];

function choreography(quality) {
  let seed = 90713;
  function random() {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const particles = [];
  const stars = quality === 'low' ? 90 : 122;
  for (let round = 0; round < 12; round++) {
    for (const side of [-1,1]) {
      const salvos = round % 3 === 0 || round >= 10 ? 3 : 2;
      for (let i = 0; i < salvos; i++) {
        const [x,z] = launchSites[(round + i) % launchSites.length];
        const ascent = .78 + random() * .48;
        const time = .96 + round * 2.36 + .28*i + (side > 0 ? .13 : 0) + random()*.20;
        const center = [side*(17 + i*9 + random()*6), 19 + random()*8 + (i%2)*5, -111 - (i*13 + random()*15)];
        const color = palette[(round*3 + i + (side > 0 ? 2 : 0)) % palette.length];
        particles.push({ origin:[side*x,.27,z], vector:center, color, time:time-ascent, span:ascent, kind:1 });
        for (let star=0;star<stars;star++) {
          const angle = tau*star/stars + (random()-.5)*.14;
          const ring = star%5 ? .77 + random()*.27 : .22 + random()*.54;
          const radius = (6.25+i*1.5+random()*3.1)*ring;
          particles.push({
            origin:center, vector:[Math.cos(angle)*radius, Math.sin(angle)*radius, (random()-.5)*6.3],
            color:star%11===0 ? palette[4] : color, time, span:1.55+random()*.52, kind:0,
          });
        }
      }
    }
  }
  const heartStars = quality === 'low' ? 300 : 440;
  for (let i=0;i<heartStars;i++) {
    const a = i * tau / heartStars, ring = .97 + (random()-.5)*.11;
    const x = 16 * Math.sin(a)**3;
    const y = 13*Math.cos(a) - 5*Math.cos(2*a) - 2*Math.cos(3*a) - Math.cos(4*a);
    particles.push({
      origin:[0,34.5,-140], vector:[x*.94*ring, (y+2.0)*.93*ring, (random()-.5)*1.85],
      color:palette[i%11===0 ? 4 : i%5===0 ? 0 : 1], time:fireworkDuration,
      span:4.25+random()*1.75, kind:2,
    });
  }
  return particles;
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
        } else {
          float bloom = .80 + .20*smoothstep(0.,.40,stepTime);
          point += flight*bloom + vec3(.38*sin(seed*72.+stepTime*2.2), -.11*stepTime*stepTime,0.);
          brightness = (.76 + .24*sin(clock*12.5+seed*43.))*(1.-smoothstep(3.15,moment.y,age));
        }
        vec4 view = modelViewMatrix*vec4(point,1.);
        gl_Position = projectionMatrix*view;
        float distanceToSpark = max(10.,-view.z/length(modelMatrix[0].xyz));
        gl_PointSize = clamp(1.6 + (332.+140.*seed)*(.44+.56*brightness)/distanceToSpark,1.6,11.);
        if (kind > 1.5) gl_PointSize *= 1.25;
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

export function addSummerFireworks(parent, quality) {
  const root = new THREE.Group();
  root.name = 'summer-fireworks';
  root.visible = false;
  parent.add(root);
  const clock = { value:-1 };
  let startedAt = null;
  const particles = choreography(quality);
  root.add(drawSparks(particles,clock,true), drawSparks(particles,clock,false));
  function stop() {
    startedAt = null;
    root.visible = false;
    clock.value = -1;
  }
  return {
    get active() { return startedAt !== null; },
    start(now = performance.now()) {
      if (startedAt !== null) return false;
      startedAt = now;
      root.visible = true;
      clock.value = 0;
      return true;
    },
    update(now = performance.now()) {
      if (startedAt === null) return;
      clock.value = (now - startedAt) * .001;
      if (clock.value >= fireworkDuration + finaleDuration) stop();
    },
    stop,
    get phase() { return clock.value < 0 ? 'idle' : clock.value < fireworkDuration ? 'show' : 'heart'; },
  };
}
