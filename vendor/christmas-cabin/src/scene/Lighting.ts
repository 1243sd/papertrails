/**
 * 环境光与环境贴图。
 * 环境贴图用一个“暗室 + 几块暖/冷色发光板”的小场景经 PMREM 预计算一次，
 * 让黄铜、金饰、玻璃有可信的暖色反射，又不会把暗调画面冲亮。
 */
import * as THREE from 'three';
import { onDaylight } from '../app/daylight';

export function setupLighting(scene: THREE.Scene, renderer: THREE.WebGLRenderer): void {
  // 室内环境底光：暖琥珀（天光一侧也是暖的：屋里唯一的“天”是被火光和灯光照暖的天花板）
  const hemi = new THREE.HemisphereLight('#4a3426', '#2a160c', 0.55);
  scene.add(hemi);

  // 房间右半边的暖色溢光（不投影）：照出红丝绒窗帘的褶皱、窗下角落和茶几背光面，
  // 让“窗外冷蓝极光 vs 屋内暖火光”的对比成立；放在房间中右上方，离左侧书架（桌面图标区）很远
  const fill = new THREE.PointLight('#ff9a52', 2.6, 7.5, 1.2);
  fill.position.set(2.3, 2.0, -1.0);
  scene.add(fill);

  // 白天的主光：画面外、镜头身后左上方一扇窗进来的天光。
  // 用光照探针（球谐）而不是平行光：只有漫反射、没有高光——大窗户是面光源，不会在木器上打出一条锐利的高光
  //（平行光的高光会把胡桃木粗糙度图里的年轮放大成一片灰色水波纹）。不投影；夜里强度 0，夜景不变
  const DAY_DIR = new THREE.Vector3(-3.6, 3.8, 8.7).normalize();
  const dayBasis = new Array<number>(9);
  THREE.SphericalHarmonics3.getBasisAt(DAY_DIR, dayBasis);
  const dayProbe = new THREE.LightProbe(new THREE.SphericalHarmonics3(), 0);
  const setDayColor = (c: THREE.Color) => dayProbe.sh.coefficients.forEach((v, i) => v.set(c.r * dayBasis[i], c.g * dayBasis[i], c.b * dayBasis[i]));
  scene.add(dayProbe);

  const env = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(10, 6, 10), new THREE.MeshBasicMaterial({ color: '#0b0705', side: THREE.BackSide }));
  env.add(room);
  const panel = (color: THREE.ColorRepresentation, intensity: number, w: number, h: number, pos: [number, number, number], lookAt: [number, number, number]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.lookAt(...lookAt);
    env.add(m);
  };
  panel('#ff7a2a', 6, 2.2, 1.2, [0, -1.6, -4.8], [0, 0, 0]); // 炉火
  panel('#ffb45a', 3, 2, 3, [-4.8, 0, -2], [0, 0, 0]); // 圣诞树
  panel('#5a7aff', 0.5, 1.6, 2.4, [4.8, 0.8, -3], [0, 0, 0]); // 窗
  panel('#ffcf8a', 1.6, 4, 0.6, [0, 2.9, 0], [0, 0, 0]); // 顶部暖反射

  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(env, 0.04);
  scene.environment = rt.texture;
  scene.environmentIntensity = 0.42;
  pmrem.dispose();
  // 一天的光：白天环境底光变成从窗户漫进来的柔和天光，暖色溢光和环境反射随之调整（夜里 = 原来的数值）
  onDaylight((d) => {
    hemi.color.copy(d.hemiSky);
    hemi.groundColor.copy(d.hemiGround);
    hemi.intensity = d.hemiI;
    fill.intensity = 2.6 * d.fill;
    scene.environmentIntensity = d.env;
    setDayColor(d.dayColor);
    dayProbe.intensity = d.dayLight;
  });
  env.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
}
