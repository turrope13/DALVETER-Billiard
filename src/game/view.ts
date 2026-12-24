import { updateGuideData } from "./guide-distance";
import * as THREE from "three";
import { GraphicsPause, guardControls, pauseDecision, type GraphicsState } from "./context-pause";
import { FALLBACK_TABLE_FONTS, type TableFontFamilies } from "./table-fonts";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { chooseShot, type PlannedShot } from "./ai";
import { prepareRivalShotWithEightGuard as prepareRivalShot } from "./rival-prepare";
import { createBrowserSafetyClient } from "./ai-safety-client";
import { createAudio } from "./audio";
import { ballTint, RACK_MARK_QUATERNION } from "./ball-appearance";
import { EYE_BACK, EYE_FOV, EYE_HEIGHT, eyeShift, overviewFrame, type Rect } from "./camera-frame";
import { creditClubPots, pocketAt } from "./callshot";
import { applyCue as playCue } from "./cue-stats";
import { comebackAvailable, refundStake } from "./comeback";
import { DAILY_HINT, dailyBalls, dailyGoal } from "./daily";
import { restoreBalls, snapshotBalls, type BallSnap } from "./history";
import { buyHint, HINT_COST, hintLine } from "./hint";
import { kitchenRect } from "./kitchen";
import { pocketName } from "./names";
import { spawnPop, tickPops, type PotPop } from "./pot-pop";
import { createQualitySession, initializeMenuQuality, readGlBudgetLimit, releaseLostShadow, isMenuQuality, type MenuQuality } from "./menu-quality";
import { pixelRatioCap, qualityFor, shadowMapSize } from "./quality";
import { canReplayFrom, frameLerp, recordFrame, type ReplayTape } from "./replay";
import { spinOffset } from "./spin-dot";
import { trailOpacity } from "./trail-style";
import { handoff, otherSeat, seatGroupNote, seatLabel, type Seat } from "./hotseat";
import { judgeNine, lowestUp, rackNine, spotNine } from "./nine";
import {
  BALL_R,
  HEAD_STRING,
  FOOT_X,
  TABLE_L,
  TABLE_W,
  aimCast,
  canPlace,
  findCuePlacement,
  makeTrack,
  moving,
  rackBalls,
  spotEight,
  step,
  strike,
  type Ball,
  type ShotTrack,
} from "./physics";
import { judge, type Group } from "./rules";
import { FELTS, STAKE, tableApi, useGame, type CueId, type FeltId, type TableApi, type TableMode } from "./store";


const CUE_LOOK: Record<CueId, { shaft: string; butt: string; wrap: string }> = {
  ash: { shaft: "#e7d3a4", butt: "#6a3d22", wrap: "#2a2118" },
  brass: { shaft: "#f0e2c4", butt: "#8a6230", wrap: "#c6a15b" },
  ebony: { shaft: "#ddd4c6", butt: "#141414", wrap: "#2c2c2c" },
  ivory: { shaft: "#f6f0e4", butt: "#d9c7a4", wrap: "#1c1c1c" },
};

type Phase = "attract" | "aim" | "shot" | "hand" | "ai" | "over" | "stroke" | "pass" | "replay";

export type TableRuntime = (() => void) & { resumeGraphics: () => boolean };
export function startTable(
  canvas: HTMLCanvasElement,
  fonts: TableFontFamilies = FALLBACK_TABLE_FONTS,
  onGraphicsState: (state: GraphicsState) => void = () => {},
): TableRuntime {
  const audio = createAudio();
  audio.setVolume(useGame.getState().volume);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0x12110f, 1);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#12110f");
  scene.fog = new THREE.Fog("#12110f", 5.2, 10);
  // RoomEnvironment is intentionally bright; scene-wide IBL controls inherited materials.
  scene.environmentIntensity = 0.22;

  function makeEnvironment() {
    const generator = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    try { return generator.fromScene(room, 0.045); }
    finally { room.dispose(); generator.dispose(); }
  }
  let environmentTarget: ReturnType<typeof makeEnvironment> | null = makeEnvironment();
  scene.environment = environmentTarget.texture;
  function releaseEnvironment() {
    const old = environmentTarget;
    environmentTarget = null;
    scene.environment = null;
    old?.dispose();
  }

  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 40);
  camera.position.set(0.2, 1.7, 2.15);

  const hemi = new THREE.HemisphereLight(0xd7e2dc, 0x2a1c12, 0.35);
  scene.add(hemi);
  const spot = new THREE.SpotLight(0xfff1dc, 18, 9, 0.82, 0.55, 1.2);
  spot.position.set(0.05, 2.7, 0.15);
  spot.castShadow = true;
  // Preserve the original startup choice and three-argument product entry point.
  const standardShadow = shadowMapSize(qualityFor(typeof window === "undefined" ? 390 : window.innerWidth, navigator.hardwareConcurrency || 8));
  const rememberedChoice=useGame.getState().menuQuality;
  // A new runtime can be mounted in the same page (e.g. a startup retry). The
  // transient selector survives it, but budgets must belong to this actual GL.
  const initialQuality=initializeMenuQuality(rememberedChoice,{
    width:canvas.clientWidth,height:canvas.clientHeight,devicePixelRatio:window.devicePixelRatio || 1,
    logicalCores:navigator.hardwareConcurrency,
  },()=>readGlBudgetLimit(renderer.getContext()));
  let qualitySession=initialQuality.session;
  const initialShadow=qualitySession?.shadowMapSize ?? standardShadow;
  renderer.shadowMap.enabled=spot.castShadow=initialShadow!==0;
  if (initialShadow) spot.shadow.mapSize.set(initialShadow,initialShadow);
  spot.shadow.bias = -0.0002;
  spot.shadow.normalBias = 0.02;
  spot.shadow.camera.near = 0.6;
  spot.shadow.camera.far = 6.5;
  scene.add(spot);
  scene.add(spot.target);
  const fill = new THREE.PointLight(0xffc99a, 2.4, 8, 2);
  fill.position.set(-1.4, 1.15, 1.1);
  scene.add(fill);
  const rim = new THREE.PointLight(0x9eb4c4, 1.5, 7, 2);
  rim.position.set(1.5, 0.9, -1.3);
  scene.add(rim);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(7, 48),
    new THREE.MeshStandardMaterial({ color: "#1a1410", roughness: 0.92, metalness: 0.02 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.12;
  floor.receiveShadow = true;
  scene.add(floor);

  function clothMap() {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const g = c.getContext("2d")!;
    const img = g.createImageData(256, 256);
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) {
        const i = (y * 256 + x) * 4;
        const weave = (x + y * 3) % 5 === 0 ? 10 : 0;
        const n = 214 + ((x * 13 + y * 7) % 19) - 9 + weave;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = n;
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 2);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  const feltMat = new THREE.MeshStandardMaterial({
    color: "#0c6a45",
    map: clothMap(),
    roughness: 0.9,
    metalness: 0,
  });
  const felt = new THREE.Mesh(new THREE.BoxGeometry(TABLE_L, 0.05, TABLE_W), feltMat);
  felt.position.y = -0.025;
  felt.receiveShadow = true;
  scene.add(felt);

  const wood = new THREE.MeshStandardMaterial({ color: "#4a2e1c", roughness: 0.55, metalness: 0.08 });
  const woodDark = new THREE.MeshStandardMaterial({ color: "#2a1a12", roughness: 0.7, metalness: 0.05 });
  const brass = new THREE.MeshStandardMaterial({ color: "#c6a15b", roughness: 0.32, metalness: 0.72 });
  const pocketMat = new THREE.MeshStandardMaterial({ color: "#020202", roughness: 0.9, metalness: 0 });

  function addBox(w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
    return m;
  }

  const railH = 0.064;
  const railY = railH / 2;
  const railT = 0.085;
  const mouth = 0.15;
  const segL = (TABLE_L - mouth) / 2 - 0.01;
  const segX = mouth / 2 + segL / 2;
  for (const s of [1, -1]) {
    addBox(segL, railH, railT, -segX, railY, s * (TABLE_W / 2 + railT / 2), wood);
    addBox(segL, railH, railT, segX, railY, s * (TABLE_W / 2 + railT / 2), wood);
  }
  const shortL = TABLE_W - 0.2;
  for (const s of [1, -1]) {
    addBox(railT, railH, shortL, s * (TABLE_L / 2 + railT / 2), railY, 0, wood);
  }
  addBox(TABLE_L + 0.36, 0.08, TABLE_W + 0.36, 0, -0.07, 0, woodDark);

  const mark = new THREE.MeshBasicMaterial({ color: 0xf3e6c8, transparent: true, opacity: 0.65, toneMapped: false });
  const kitchen = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.0012, TABLE_W - 0.05), mark);
  kitchen.position.set(HEAD_STRING, 0.001, 0);
  scene.add(kitchen);
  const zone = kitchenRect();
  const kitchenZone = new THREE.Mesh(
    new THREE.PlaneGeometry(Math.max(0.05, zone.w), Math.max(0.05, zone.d)),
    new THREE.MeshBasicMaterial({ color: 0xf3e6c8, transparent: true, opacity: 0.16, depthWrite: false }),
  );
  kitchenZone.rotation.x = -Math.PI / 2;
  kitchenZone.position.set(zone.x, 0.004, zone.z);
  kitchenZone.visible = false;
  scene.add(kitchenZone);
  for (const x of [HEAD_STRING, FOOT_X]) {
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.011, 24), mark);
    dot.rotation.x = -Math.PI / 2;
    dot.position.set(x, 0.0015, 0);
    scene.add(dot);
  }

  const pockets = [
    [-TABLE_L / 2 - 0.012, -TABLE_W / 2 - 0.012, 0.07],
    [TABLE_L / 2 + 0.012, -TABLE_W / 2 - 0.012, 0.07],
    [-TABLE_L / 2 - 0.012, TABLE_W / 2 + 0.012, 0.07],
    [TABLE_L / 2 + 0.012, TABLE_W / 2 + 0.012, 0.07],
    [0, -TABLE_W / 2 - 0.02, 0.06],
    [0, TABLE_W / 2 + 0.02, 0.06],
  ];
  const flashes: { mesh: THREE.Mesh; life: number }[] = [];
  for (const [x, z, r] of pockets) {
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(r!, r! * 0.86, 0.06, 28), pocketMat);
    hole.position.set(x!, -0.02, z!);
    scene.add(hole);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r! + 0.004, 0.006, 8, 28), brass);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x!, 0.008, z!);
    scene.add(ring);
    const flash = new THREE.Mesh(
      new THREE.RingGeometry(r! * 0.5, r! * 1.35, 28),
      new THREE.MeshBasicMaterial({
        color: 0xf3e6c8,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    flash.rotation.x = -Math.PI / 2;
    flash.position.set(x!, 0.018, z!);
    flash.visible = false;
    scene.add(flash);
    flashes.push({ mesh: flash, life: 0 });
  }

  const dia = new THREE.OctahedronGeometry(0.014, 0);
  for (const z of [1, -1]) {
    for (const x of [-0.96, -0.62, -0.3, 0.3, 0.62, 0.96]) {
      const m = new THREE.Mesh(dia, brass);
      m.position.set(x, railH + 0.004, z * (TABLE_W / 2 + railT * 0.55));
      m.scale.y = 0.35;
      scene.add(m);
    }
  }

  const plaqueCanvas = document.createElement("canvas");
  plaqueCanvas.width = 512;
  plaqueCanvas.height = 128;
  const pg = plaqueCanvas.getContext("2d")!;
  pg.fillStyle = "#3a2416";
  pg.fillRect(0, 0, 512, 128);
  pg.fillStyle = "#e6c98a";
  pg.font = `600 54px ${fonts.plaque}`;
  pg.textAlign = "center";
  pg.textBaseline = "middle";
  pg.fillText("DALVETER", 256, 64);
  const plaqueMap = new THREE.CanvasTexture(plaqueCanvas);
  plaqueMap.colorSpace = THREE.SRGBColorSpace;
  const plaque = new THREE.Mesh(
    new THREE.BoxGeometry(0.62, 0.01, 0.16),
    new THREE.MeshStandardMaterial({ map: plaqueMap, roughness: 0.55, metalness: 0.2 }),
  );
  plaque.rotation.x = -Math.PI / 2;
  plaque.position.set(0, 0.012, -(TABLE_W / 2 + 0.16));
  scene.add(plaque);

  function paintBall(n: number) {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 256;
    const g = c.getContext("2d")!;
    const stripe = n > 8;
    const color = ballTint(n);
    if (n === 8) {
      g.fillStyle = "#121212";
      g.fillRect(0, 0, 512, 256);
    } else if (!stripe) {
      g.fillStyle = color;
      g.fillRect(0, 0, 512, 256);
    } else {
      g.fillStyle = "#f4f1ea";
      g.fillRect(0, 0, 512, 256);
      g.fillStyle = color;
      g.fillRect(0, 78, 512, 100);
    }
    const drawCircle = (x: number) => {
      g.fillStyle = n === 8 ? "#f4f0e6" : "#f7f4ee";
      g.beginPath();
      g.arc(x, 128, 52, 0, Math.PI * 2);
      g.fill();
      g.lineWidth = 3;
      g.strokeStyle = "rgba(0,0,0,0.25)";
      g.stroke();
      g.fillStyle = "#161616";
      g.font = `700 60px ${fonts.ball}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(String(n), x, 132);
    };
    drawCircle(256);
    drawCircle(0);
    drawCircle(512);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  const ballGeo = new THREE.SphereGeometry(BALL_R, 32, 20);
  const ballMeshes: THREE.Mesh[] = [];
  const rackMarkRotation=new THREE.Quaternion(...RACK_MARK_QUATERNION);
  const ballMats: THREE.MeshStandardMaterial[] = [];
  for (let id = 0; id < 16; id++) {
    let mat: THREE.MeshStandardMaterial;
    if (id === 0) {
      mat = new THREE.MeshStandardMaterial({
        color: "#fbfaf6",
        roughness: 0.22,
        metalness: 0.08,
      });
    } else {
      mat = new THREE.MeshStandardMaterial({
        map: paintBall(id),
        roughness: 0.28,
        metalness: 0.06,
      });
    }
    const mesh = new THREE.Mesh(ballGeo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.y = BALL_R;
    if(id!==0)mesh.quaternion.copy(rackMarkRotation);
    scene.add(mesh);
    ballMeshes.push(mesh);
    ballMats.push(mat);
  }

  const shadowCanvas = document.createElement("canvas");
  shadowCanvas.width = 64;
  shadowCanvas.height = 64;
  const sctx = shadowCanvas.getContext("2d")!;
  const grad = sctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, "rgba(0,0,0,0.55)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 64, 64);
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  const shadowGeo = new THREE.PlaneGeometry(BALL_R * 3.1, BALL_R * 3.1);
  const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });
  const shadowMeshes: THREE.Mesh[] = [];
  for (let id = 0; id < 16; id++) {
    const s = new THREE.Mesh(shadowGeo, shadowMat);
    s.rotation.x = -Math.PI / 2;
    s.position.y = 0.003;
    scene.add(s);
    shadowMeshes.push(s);
  }

  const cue = new THREE.Group();
  const shaftMat = new THREE.MeshStandardMaterial({ color: "#e7d3a4", roughness: 0.4, metalness: 0.05 });
  const buttMat = new THREE.MeshStandardMaterial({ color: "#6a3d22", roughness: 0.45, metalness: 0.08 });
  const wrapMat = new THREE.MeshStandardMaterial({ color: "#2a2118", roughness: 0.6, metalness: 0.1 });
  const tipMat = new THREE.MeshStandardMaterial({ color: "#2f6ea5", roughness: 0.35, metalness: 0.05 });
  const ferruleMat = new THREE.MeshStandardMaterial({ color: "#f3efe6", roughness: 0.3, metalness: 0.02 });
  function cyl(r: number, len: number, mat: THREE.Material, x: number) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 16), mat);
    m.rotation.z = Math.PI / 2;
    m.position.x = x;
    m.castShadow = true;
    cue.add(m);
  }
  cyl(0.0054, 0.86, shaftMat, -0.45);
  cyl(0.0105, 0.28, buttMat, -1.02);
  cyl(0.0112, 0.09, wrapMat, -0.86);
  cyl(0.0056, 0.02, ferruleMat, -0.012);
  cyl(0.0052, 0.012, tipMat, 0.004);
  scene.add(cue);

  const spinMark = new THREE.Mesh(
    new THREE.SphereGeometry(0.006, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xc45a4a }),
  );
  spinMark.visible = false;
  scene.add(spinMark);

  let pops: PotPop[] = [];
  const popSprites: THREE.Sprite[] = [];
  const popTex = new Map<number, THREE.CanvasTexture>();
  function labelTex(n: number) {
    const cached = popTex.get(n);
    if (cached) return cached;
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 64;
    const g = c.getContext("2d")!;
    g.fillStyle = "#f3e6c8";
    g.font = `700 48px ${fonts.ball}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(String(n), 64, 34);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    popTex.set(n, tex);
    return tex;
  }
  for (let i = 0; i < 4; i++) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ transparent: true, depthWrite: false, color: 0xffffff, toneMapped: false }),
    );
    sprite.visible = false;
    sprite.scale.set(0.16, 0.08, 1);
    scene.add(sprite);
    popSprites.push(sprite);
  }

  const guideGeo = new THREE.BufferGeometry();
  const guidePts = new Float32Array(9 * 3);
  const guideLineDistances = new Float32Array(guidePts.length / 3);
  const guideDistances = new THREE.BufferAttribute(guideLineDistances, 1);
  guideGeo.setAttribute("position", new THREE.BufferAttribute(guidePts, 3));
  guideGeo.setAttribute("lineDistance", guideDistances);
  guideGeo.setDrawRange(0,3);
  const guide = new THREE.Line(
    guideGeo,
    new THREE.LineDashedMaterial({
      color: 0xffefc9,
      transparent: true,
      opacity: 1,
      dashSize: 0.035,
      gapSize: 0.02,
      toneMapped: false,
    }),
  );
  guide.frustumCulled = false;
  scene.add(guide);

  const ghost = new THREE.Mesh(
    new THREE.SphereGeometry(BALL_R, 20, 14),
    new THREE.MeshBasicMaterial({ color: 0xf0ddb0, transparent: true, opacity: 0.28, depthWrite: false }),
  );
  ghost.visible = false;
  scene.add(ghost);

  const TRAIL_N = 14;
  const trailHist: { x: number; z: number }[][] = [];
  const trailGeos: THREE.BufferGeometry[] = [];
  const trails: THREE.Line[] = [];
  for (let id = 0; id < 16; id++) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(TRAIL_N * 3), 3));
    const line = new THREE.Line(
      geo,
      new THREE.LineBasicMaterial({
        color: id === 0 ? 0xf3e6c8 : 0xe7c98a,
        transparent: true,
        opacity: trailOpacity(id),
        depthWrite: false,
        toneMapped: false,
      }),
    );
    line.frustumCulled = false;
    line.visible = false;
    scene.add(line);
    trails.push(line);
    trailGeos.push(geo);
    trailHist.push([]);
  }

  let balls = rackBalls();
  let phase: Phase = "attract";
  let mode: TableMode | null = null;
  let angle = 0;
  let power = 0;
  let cuePull = 0;
  let cueThrust = 0;
  let strokeT = 0;
  let strokeReducedMotion = false;
  let strokePower = 0;
  let strokeSide = 0;
  let strokeFollow = 0;
  let spinSide = 0;
  let spinFollow = 0;
  let turn: "you" | "rival" = "you";
  let open = true;
  let yourGroup: Group | null = null;
  let isBreak = true;
  let kitchenOnly = false;
  let shot: ShotTrack = makeTrack();
  let acc = 0;
  let shotTime = 0;
  let shotTicks = 0;
  let life = 0;
  const safetyClient = createBrowserSafetyClient();
  let showCue = false;
  let trauma = 0;
  let aimPocket = -1;
  let undoSnap: BallSnap[] | null = null;
  let tape: ReplayTape = [];
  let replayT = 0;
  let called: number | null = null;
  let seat: Seat = 0;
  let groups: [Group | null, Group | null] = [null, null];
  let dailyShots = 0;
  let strokeFromYou = true;
  let passHand: "anywhere" | "kitchen" | null = null;
  const replayMat = new THREE.MeshBasicMaterial({
    color: 0xf3e6c8,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });
  const replayGhosts: THREE.Mesh[] = [];
  for (let id = 0; id < 16; id++) {
    const ghostBall = new THREE.Mesh(ballGeo, replayMat);
    ghostBall.visible = false;
    scene.add(ghostBall);
    replayGhosts.push(ghostBall);
  }
  let shakeOn = useGame.getState().shake;
  let cameraMode = useGame.getState().camera;
  // A MediaQueryList's matches value follows live preference changes. Read
  // its current value without installing a render-lifetime event listener.
  const reducedMotionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const prefersReducedMotion = () => reducedMotionQuery?.matches ?? false;
  let lastHit = 0;
  let lastCushion = 0;
  let lastPotted = 0;
  const dropping = new Map<number, number>();
  let clock = performance.now();
  let raf = 0;
  let dead = false;
  const graphics = new GraphicsPause();
  let pendingRival: { ballInHand: boolean; kitchen: boolean; cue: Ball; angle: number } | null = null;

  const keys = new Set<string>();
  let dragging = false;
  let pointerId = -1;
  let pointerLife = -1;
  let pointerPhase: Phase | null = null;
  let startHandX = 0;
  let startHandZ = 0;
  let angle0 = 0;
  let origin: { x: number; z: number; dragged: boolean } | null = null;
  let spaceCharge = false;
  let handX = 0;
  let handZ = 0;

  const raycaster = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const ndc = new THREE.Vector2();
  const hitPoint = new THREE.Vector3();
  const desired = new THREE.Vector3();
  const look = new THREE.Vector3(0, 0, 0);
  const lookTarget = new THREE.Vector3();
  const qAxis = new THREE.Vector3();
  const qDelta = new THREE.Quaternion();

  function applyFelt(id: FeltId) {
    const item = FELTS.find((f) => f.id === id);
    feltMat.color.set(item?.color ?? "#0c6a45");
  }
  function applyCue(id: CueId) {
    const look = CUE_LOOK[id];
    shaftMat.color.set(look.shaft);
    buttMat.color.set(look.butt);
    wrapMat.color.set(look.wrap);
  }
  applyFelt(useGame.getState().felt);
  applyCue(useGame.getState().cue);

  const surface = canvas.parentElement ?? document.body;
  let geometryKey = "", layoutDirty = true, layoutPending = true;
  let area = overviewFrame(1,1,[],TABLE_L,TABLE_W);
  let eyeOffset: [number,number] = [0,0];
  let screenW = 0, screenH = 0, lastDpr = 0;
  let lensKey = "";
  const watched = new Set<Element>();
  const ro = new ResizeObserver(() => { layoutDirty = true; });
  ro.observe(canvas);
  // Ignore animation style writes to the power gauge; only geometry-affecting structural
  // changes and sizes of actual HUD occluders invalidate this bounded computation.
  const mo = new MutationObserver(records => {
    if (records.some(r => r.attributeName!=="style" || !(r.target instanceof Element) || r.target.id!=="dv-power")) layoutDirty=true;
  });
  mo.observe(surface,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:["class","hidden","style","data-camera-occluder"]});
  function refreshLayout(force = false, restoring = false) {
    // The frame polls native context loss before and after rendering. A clean
    // layout has no work; only query WebGL when a layout pass is necessary.
    if (dead || (!force && !layoutDirty) || (!graphics.running && !restoring)) return;
    if (renderer.getContext().isContextLost()) return;
    layoutDirty = false;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1,canvas.clientWidth), h = Math.max(1,canvas.clientHeight);
    const ratio = qualitySession?.plan(canvas.clientWidth,canvas.clientHeight,window.devicePixelRatio || 1,
      restoring ? readGlBudgetLimit(renderer.getContext()) : undefined);
    if (ratio === null) {
      // Retain the last valid buffer while a hidden/zero-sized surface cannot be measured.
      // Resume never publishes a generation whose original shadow target exceeds restored caps.
      if (restoring) throw new Error("Cannot restore selected graphics budget");
      return;
    }
    const dpr = ratio ?? pixelRatioCap(qualityFor(w,navigator.hardwareConcurrency || 8),window.devicePixelRatio || 1);
    const nodes = new Set(surface.querySelectorAll("[data-camera-occluder], .foul-banner"));
    for (const n of watched) if (!nodes.has(n)) { ro.unobserve(n); watched.delete(n); }
    const rects: Rect[] = [];
    for (const n of nodes) {
      if (!watched.has(n)) { ro.observe(n); watched.add(n); }
      const r=n.getBoundingClientRect();
      if (r.width && r.height && getComputedStyle(n).visibility === "visible")
        rects.push([r.left-rect.left,r.top-rect.top,r.right-rect.left,r.bottom-rect.top]);
    }
    const key=[rect.left,rect.top,w,h,...rects.flat()].join(",");
    if (w!==screenW || h!==screenH || dpr!==lastDpr) {
      if (qualitySession) renderer.setDrawingBufferSize(w,h,dpr);
      else { renderer.setPixelRatio(dpr); renderer.setSize(w,h,false); }
      screenW=w; screenH=h; lastDpr=dpr; lensKey="";
    }
    if (key===geometryKey) return;
    if (geometryKey && graphics.running && !restoring) cancelCameraInputs();
    geometryKey=key; layoutPending=true;
    area=overviewFrame(w,h,rects,TABLE_L,TABLE_W);
    eyeOffset=eyeShift(w,h,area.safe,BALL_R);
  }
  function setLens(fov:number,dx:number,dy:number) {
    const key=[fov,dx,dy,screenW,screenH].join(",");
    if (key===lensKey) return;
    lensKey=key;
    camera.fov=fov;
    // Off-axis frustum: shift the image without tilting the table or skewing raycasts.
    camera.setViewOffset(screenW,screenH,-dx,-dy,screenW,screenH);
  }
  function cancelCameraInputs() {
    cancelCanvasGesture();
    resetKeyboard();
    surface.dispatchEvent(new Event("dv-camera-layout",{bubbles:true}));
  }
  function inputGeometry(e:Event) {
    if (dead || !graphics.running) return;
    if (renderer.getContext().isContextLost()) { pauseGraphics(); return; }
    refreshLayout(true);
    // A changed layout has no rendered coordinate system until the next frame.
    const gameKey=e instanceof KeyboardEvent && ["Space","ArrowLeft","ArrowRight"].includes(e.code) && !isUiTarget(e.target);
    if (layoutPending && ((e.type==="pointerdown" && e.target===canvas) || (e.type==="keydown" && gameKey))) e.stopImmediatePropagation();
  }
  for(const name of ["pointerdown","pointerup","keydown","keyup"]) window.addEventListener(name,inputGeometry,true);
  refreshLayout();

  function cueBall() {
    return balls[0]!;
  }

  function pocketNear(x: number, z: number): number {
    let best = -1;
    let bestD = 0.17 * 0.17;
    for (let i = 0; i < pockets.length; i++) {
      const px = pockets[i]![0]!;
      const pz = pockets[i]![1]!;
      const d = (x - px) * (x - px) + (z - pz) * (z - pz);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  function popPocket(x: number, z: number) {
    const i = pocketNear(x, z);
    if (i >= 0) flashes[i]!.life = 1;
  }

  function tickFlashes(dt: number) {
    for (let i = 0; i < flashes.length; i++) {
      const f = flashes[i]!;
      if (i === aimPocket) f.life = Math.max(f.life, 0.72);
      else f.life = Math.max(0, f.life - dt * 1.8);
      const mat = f.mesh.material as THREE.MeshBasicMaterial;
      if (f.life <= 0.02) {
        f.mesh.visible = false;
        continue;
      }
      f.mesh.visible = true;
      mat.opacity = Math.min(0.9, f.life);
      const s = 1 + (1 - Math.min(1, f.life)) * 0.35;
      f.mesh.scale.setScalar(s);
    }
  }

  function clearTrails() {
    for (let i = 0; i < trails.length; i++) {
      trailHist[i]!.length = 0;
      trails[i]!.visible = false;
    }
  }

  function updateTrails() {
    const show = phase === "shot";
    for (const b of balls) {
      const hist = trailHist[b.id]!;
      const line = trails[b.id]!;
      if (!show || b.potted) {
        hist.length = 0;
        line.visible = false;
        continue;
      }
      const sp = Math.hypot(b.vx, b.vz);
      if (sp > 0.08) {
        const last = hist[hist.length - 1];
        if (!last || (b.x - last.x) ** 2 + (b.z - last.z) ** 2 > 0.028 ** 2) {
          hist.push({ x: b.x, z: b.z });
          if (hist.length > TRAIL_N) hist.shift();
        }
      } else if (hist.length) {
        hist.shift();
      }
      if (hist.length < 2) {
        line.visible = false;
        continue;
      }
      const attr = line.geometry.getAttribute("position") as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < hist.length; i++) {
        arr[i * 3] = hist[i]!.x;
        arr[i * 3 + 1] = 0.012;
        arr[i * 3 + 2] = hist[i]!.z;
      }
      attr.needsUpdate = true;
      line.geometry.setDrawRange(0, hist.length);
      line.visible = true;
    }
  }

  function publish(hud: string, sub: string, foulNotice: string | null = null) {
    const down = balls.filter((b) => b.potted && b.id !== 0).map((b) => b.id);
    useGame.getState().patch({
      hud,
      sub,
      foulNotice,
      turn,
      phase: phase === "stroke" ? "aim" : phase,
      yourGroup,
      mode,
      down,
      screen: phase === "attract" ? useGame.getState().screen : "table",
    });
    const bar = document.getElementById("dv-power");
    if (bar) { const scale=`scaleY(${power})`; if (bar.style.transform!==scale) bar.style.transform=scale; }
  }

  function tablePoint(ev: PointerEvent): { x: number; z: number } | null {
    const rect = canvas.getBoundingClientRect();
    ndc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.ray.intersectPlane(plane, hitPoint);
    if (!hit) return null;
    return { x: hit.x, z: hit.z };
  }

  function updateGuide() {
    const cueB = cueBall();
    const attr = guide.geometry.getAttribute("position") as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const hide = phase !== "aim" && phase !== "stroke" && phase !== "ai";
    guide.visible = !hide;
    if (hide) {
      ghost.visible = false;
      aimPocket = -1;
      return;
    }
    aimPocket = -1;
    const cast = aimCast(balls, cueB.x, cueB.z, angle, 0);
    const ax = Math.cos(angle);
    const az = Math.sin(angle);
    let x2 = cueB.x + ax * 1.3;
    let z2 = cueB.z + az * 1.3;
    let x3 = x2;
    let z3 = z2;
    if (cast.kind === "ball") {
      x2 = cast.x;
      z2 = cast.z;
      const obj = balls.find((b) => b.id === cast.id)!;
      const dx = obj.x - cast.x;
      const dz = obj.z - cast.z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = dx / len;
      const nz = dz / len;
      const next = aimCast(balls, obj.x, obj.z, Math.atan2(nz, nx), obj.id);
      const travel = next.kind === "none" ? 0.9 : Math.min(next.t, 2.2);
      x3 = obj.x + nx * travel;
      z3 = obj.z + nz * travel;
      if (next.kind === "rail") {
        const pk = pocketNear(next.x, next.z);
        if (pk >= 0) aimPocket = pk;
      }
    } else if (cast.kind === "rail") {
      x2 = cast.x;
      z2 = cast.z;
      const dot = ax * cast.nx + az * cast.nz;
      const rx = ax - 2 * dot * cast.nx;
      const rz = az - 2 * dot * cast.nz;
      x3 = cast.x + rx * 0.85;
      z3 = cast.z + rz * 0.85;
      const pk = pocketNear(cast.x, cast.z);
      if (pk >= 0) aimPocket = pk;
    }
    const y = BALL_R * 0.35;
    const pts = [cueB.x, y, cueB.z, x2, y, z2, x3, y, z3];
    if (updateGuideData(arr,guideLineDistances,pts)) {
      attr.needsUpdate = true;
      guideDistances.needsUpdate = true;
    }
    if (cast.kind === "ball") {
      ghost.visible = true;
      ghost.position.set(cast.x, BALL_R, cast.z);
    } else {
      ghost.visible = false;
    }
    if (called !== null && useGame.getState().callPocket && (mode === "eight" || mode === "hotseat")) {
      aimPocket = called;
    }
  }

  function placeCueVisual() {
    const b = cueBall();
    const pullDist = Math.max(0, cuePull) * 0.5;
    const back = BALL_R + 0.012 + pullDist * (1 - cueThrust);
    cue.visible = showCue && !b.potted && (phase === "aim" || phase === "ai" || phase === "stroke");
    cue.position.set(b.x - Math.cos(angle) * back, BALL_R, b.z - Math.sin(angle) * back);
    cue.rotation.set(0, -angle, 0);
    const tip = spinOffset(spinSide, spinFollow);
    const ax = Math.cos(angle);
    const az = Math.sin(angle);
    spinMark.visible = cue.visible && (Math.abs(spinSide) > 0.04 || Math.abs(spinFollow) > 0.04);
    spinMark.position.set(b.x + ax * -tip.z + -az * tip.x, BALL_R * 1.15, b.z + az * -tip.z + ax * tip.x);
  }

  function buzz(pattern: number | number[]) {
    if (!useGame.getState().haptic) return;
    try {
      navigator.vibrate?.(pattern);
    } catch {
      /* some webviews throw */
    }
  }

  function syncBalls(dt: number) {
    if (phase === "replay") {
      for (const mesh of ballMeshes) mesh.visible = false;
      for (const sh of shadowMeshes) sh.visible = false;
      return;
    }
    for (const b of balls) {
      const mesh = ballMeshes[b.id]!;
      if (b.potted) {
        if (!dropping.has(b.id)) dropping.set(b.id, 0);
        const t = Math.min(1, (dropping.get(b.id) ?? 0) + dt);
        dropping.set(b.id, t);
        mesh.visible = t < 1;
        mesh.position.set(b.x, BALL_R - t * t * 0.42, b.z);
        const sh = shadowMeshes[b.id]!;
        sh.visible = t < 0.7;
        sh.position.set(b.x, 0.003, b.z);
      } else {
        dropping.delete(b.id);
        mesh.visible = true;
        mesh.position.set(b.x, BALL_R, b.z);
        const sh = shadowMeshes[b.id]!;
        sh.visible = true;
        sh.position.set(b.x, 0.003, b.z);
        const sp = Math.hypot(b.vx, b.vz);
        if (sp > 0.02) {
          qAxis.set(b.vz, 0, -b.vx).normalize();
          qDelta.setFromAxisAngle(qAxis, (sp * dt) / BALL_R);
          mesh.quaternion.premultiply(qDelta);
        }
      }
    }
  }

  function juiceFromShot() {
    if (shot.hit > lastHit + 0.55) {
      audio.collide(shot.hit);
      trauma = Math.min(0.3, trauma + Math.min(0.1, shot.hit * 0.015));
    }
    if (shot.cushion > lastCushion + 0.35) audio.rail(shot.cushion);
    if (shot.potted.length > lastPotted) {
      for (let i = lastPotted; i < shot.potted.length; i++) {
        const id = shot.potted[i]!;
        const b = balls.find((ball) => ball.id === id);
        if (b) {
          popPocket(b.x, b.z);
          if (b.id !== 0) pops = [...pops, spawnPop(b.id, b.x, b.z)].slice(-4);
        }
      }
      audio.pocket();
      buzz(20);
      trauma = Math.min(0.3, trauma + 0.1);
    }
    lastHit = shot.hit;
    lastCushion = shot.cushion;
    lastPotted = shot.potted.length;
  }

  function endMatch(youWin: boolean, detail: string) {
    phase = "over";
    showCue = false;
    const stake = useGame.getState().stakeOn && (mode === "eight" || mode === "nine");
    const delta = youWin ? (stake ? STAKE * 2 : 70) : stake ? -STAKE : 0;
    if (youWin) audio.win();
    else audio.lose();
    useGame.getState().applyResult(youWin, delta, detail);
  }

  function finishShot() {
    if (phase !== "shot") return;
    if (mode === "eight" || mode === "hotseat") applyCalledPots();
    called = null;
    if (mode === "practice") {
      const cueB = cueBall();
      if (cueB.potted && !placeCueAfter(null, { x: HEAD_STRING, z: 0.04 })) return;
      phase = "aim";
      showCue = true;
      turn = "you";
      publish("Тренировка", "Стол ваш. Бейте спокойно.");
      return;
    }
    if (mode === "daily") {
      finishDaily();
      return;
    }
    if (mode === "nine") {
      finishNine();
      return;
    }
    if (mode === "hotseat") {
      finishHotseat();
      return;
    }
    const shooterGroup: Group | null = open ? null : turn === "you" ? yourGroup : yourGroup === "solids" ? "stripes" : yourGroup === "stripes" ? "solids" : null;
    const verdict = judge({
      isBreak,
      open,
      group: open ? null : shooterGroup,
      balls,
      firstHit: shot.firstHit,
      potted: shot.potted,
      cuePotted: shot.cuePotted,
      railAfter: shot.railAfter,
    });
    if (verdict.foul) buzz([12, 40, 18]);
    if (verdict.spotEight) spotEight(balls);
    if (verdict.assign) {
      yourGroup = turn === "you" ? verdict.assign : verdict.assign === "solids" ? "stripes" : "solids";
      open = false;
    }
    const youAreShooter = turn === "you";
    if (verdict.win || verdict.loss) {
      const youWin = (verdict.win && youAreShooter) || (verdict.loss && !youAreShooter);
      endMatch(youWin, verdict.message);
      return;
    }
    const cueB = cueBall();
    if (verdict.continueTurn) {
      isBreak = false;
      if (cueB.potted && !placeCueAfter(null, { x: HEAD_STRING, z: 0 })) return;
      phase = turn === "you" ? "aim" : "ai";
      showCue = turn === "you";
      publish(turn === "you" ? "Ваш ход" : "Ход клуба", verdict.message);
      if (turn === "rival") planRival(false, false);
      return;
    }
    turn = turn === "you" ? "rival" : "you";
    isBreak = false;
    kitchenOnly = verdict.ballInHand === "kitchen";
    if (!placeCueAfter(verdict.ballInHand)) return;
    if (turn === "you" && verdict.ballInHand) {
      phase = "hand";
      showCue = false;
      handX = cueB.x;
      handZ = cueB.z;
      publish("Биток в руке", kitchenOnly ? "Поставьте биток за линией дома" : "Поставьте биток куда угодно", verdict.foul ? verdict.message : null);
      return;
    }
    if (turn === "rival") {
      phase = "ai";
      showCue = false;
      publish("Ход клуба", verdict.message, verdict.foul ? verdict.message : null);
      planRival(!!verdict.ballInHand, kitchenOnly);
      return;
    }
    phase = "aim";
    showCue = true;
    publish("Ваш ход", verdict.message, verdict.foul ? verdict.message : null);
  }

  function applyCalledPots() {
    if (!useGame.getState().callPocket) return;
    if (mode !== "eight" && mode !== "hotseat") return;
    shot.potted = creditClubPots(balls, shot.potted, called);
  }

  function placeCueAfter(hand: "anywhere" | "kitchen" | null, preferred?: { x: number; z: number }): boolean {
    const cueB = cueBall();
    if (!cueB.potted && !hand) return true;
    kitchenOnly = hand === "kitchen";
    const position = findCuePlacement(balls, kitchenOnly, preferred ?? cueB);
    if (!position) {
      phase = "over";
      showCue = false;
      power = 0;
      publish("Партия остановлена", "Не найдена допустимая позиция битка. Вернитесь в меню.");
      return false;
    }
    cueB.x = position.x;
    cueB.z = position.z;
    cueB.potted = false;
    cueB.vx = 0;
    cueB.vz = 0;
    cueB.spin = 0;
    cueB.follow = 0;
    return true;
  }

  function finishDaily() {
    const cueB = cueBall();
    if (cueB.potted && !placeCueAfter(null, { x: HEAD_STRING, z: 0.04 })) return;
    if (dailyGoal(balls)) {
      const best = useGame.getState().dailyBest;
      const better = best === 0 || dailyShots < best;
      if (better) useGame.getState().setDailyBest(dailyShots);
      endMatch(true, `${dailyShots} уд.${better ? " Рекорд." : ""}`);
      return;
    }
    phase = "aim";
    showCue = true;
    turn = "you";
    publish("Стол дня", `${dailyShots} уд. · ${DAILY_HINT}`);
  }

  function finishNine() {
    const verdict = judgeNine({
      balls,
      firstHit: shot.firstHit,
      potted: shot.potted,
      cuePotted: shot.cuePotted,
      railAfter: shot.railAfter,
    });
    if (verdict.foul) buzz([12, 40, 18]);
    if (verdict.spotNine) spotNine(balls);
    const youAreShooter = turn === "you";
    if (verdict.win) {
      endMatch(youAreShooter, verdict.message);
      return;
    }
    isBreak = false;
    if (verdict.continueTurn) {
      const cueB = cueBall();
      if (cueB.potted && !placeCueAfter(null, { x: 0, z: 0.12 })) return;
      phase = turn === "you" ? "aim" : "ai";
      showCue = turn === "you";
      const low = lowestUp(balls);
      publish(turn === "you" ? "Ваш ход" : "Ход клуба", low ? `${verdict.message}. Дальше шар ${low}` : verdict.message);
      if (turn === "rival") planRival(false, false);
      return;
    }
    turn = turn === "you" ? "rival" : "you";
    if (!placeCueAfter(verdict.ballInHand)) return;
    if (turn === "you" && verdict.ballInHand) {
      phase = "hand";
      showCue = false;
      handX = cueBall().x;
      handZ = cueBall().z;
      publish("Биток в руке", "Поставьте биток куда угодно", verdict.foul ? verdict.message : null);
      return;
    }
    if (turn === "rival") {
      phase = "ai";
      showCue = false;
      publish("Ход клуба", verdict.message, verdict.foul ? verdict.message : null);
      planRival(!!verdict.ballInHand, false);
      return;
    }
    phase = "aim";
    showCue = true;
    const low = lowestUp(balls);
    publish("Ваш ход", low ? `${verdict.message}. Бейте шар ${low}` : verdict.message, verdict.foul ? verdict.message : null);
  }

  function endHot(title: string, detail: string) {
    phase = "over";
    showCue = false;
    useGame.getState().patch({
      result: { win: true, title, detail, delta: 0 },
      hud: title,
      sub: detail,
      foulNotice: null,
      phase: "over",
      screen: "table",
    });
  }

  function finishHotseat() {
    const shooter = seat;
    const verdict = judge({
      isBreak,
      open,
      group: open ? null : groups[shooter],
      balls,
      firstHit: shot.firstHit,
      potted: shot.potted,
      cuePotted: shot.cuePotted,
      railAfter: shot.railAfter,
    });
    if (verdict.foul) buzz([12, 40, 18]);
    if (verdict.spotEight) spotEight(balls);
    if (verdict.assign) {
      groups[shooter] = verdict.assign;
      groups[otherSeat(shooter)] = verdict.assign === "solids" ? "stripes" : "solids";
      open = false;
    }
    if (verdict.win) {
      endHot(`${seatLabel(shooter)} победил`, verdict.message);
      return;
    }
    if (verdict.loss) {
      endHot(`${seatLabel(otherSeat(shooter))} победил`, verdict.message);
      return;
    }
    isBreak = false;
    if (verdict.continueTurn) {
      if (!placeCueAfter(null)) return;
      phase = "aim";
      showCue = true;
      turn = "you";
      yourGroup = groups[seat];
      publish(seatLabel(seat), verdict.message);
      return;
    }
    seat = otherSeat(seat);
    yourGroup = groups[seat];
    passHand = verdict.ballInHand;
    if (!placeCueAfter(verdict.ballInHand)) return;
    phase = "pass";
    showCue = false;
    turn = "you";
    publish(handoff(seat), verdict.message || seatGroupNote(groups[seat], seat), verdict.foul ? verdict.message : null);
  }

  function showRack() {
    const live = new Set(balls.map((b) => b.id));
    for (let id = 0; id < ballMeshes.length; id++) {
      const on = live.has(id);
      ballMeshes[id]!.visible = on;
      shadowMeshes[id]!.visible = on;
    }
  }

  function fire() {
    if (!graphics.running || phase !== "aim" || turn !== "you") return;
    if ((mode === "eight" || mode === "hotseat") && useGame.getState().callPocket && called === null) {
      publish("Назовите лузу", "Коснитесь лузы, потом бейте.");
      power = 0;
      cuePull = 0;
      return;
    }
    if (power < 0.08) {
      power = 0;
      cuePull = 0;
      return;
    }
    audio.unlock();
    beginStroke(power, true);
  }

  function beginStroke(shotPower: number, fromYou: boolean) {
    phase = "stroke";
    // A preference change applies to the next stroke, not halfway through the
    // current cue swing: never rewind or stretch an already committed stroke.
    strokeReducedMotion = prefersReducedMotion();
    strokeT = 0;
    strokePower = Math.max(0, Math.min(1, shotPower));
    strokeSide = fromYou ? spinSide : 0;
    strokeFollow = fromYou ? spinFollow : 0;
    strokeFromYou = fromYou;
    cuePull = strokePower;
    cueThrust = 0;
    power = strokePower;
    showCue = true;
  }

  function tickStroke(dt: number) {
    const hold = strokeReducedMotion ? 0.02 : 0.1;
    const swing = strokeReducedMotion ? 0.05 : 0.13;
    strokeT += dt;
    cuePull = strokePower;
    if (strokeT < hold) {
      cueThrust = 0;
      return;
    }
    if (strokeT < hold + swing) {
      const k = (strokeT - hold) / swing;
      cueThrust = k * k;
      return;
    }
    audio.cue(strokePower);
    buzz(strokePower > 0.72 ? 26 : 14);
    shot = makeTrack();
    lastHit = 0;
    lastCushion = 0;
    lastPotted = 0;
    clearTrails();
    aimPocket = -1;
    if (mode === "practice" || mode === "daily") undoSnap = snapshotBalls(balls);
    if (mode === "daily") dailyShots += 1;
    tape = [];
    let ang = angle;
    let pow = strokePower;
    let side = strokeSide;
    let follow = strokeFollow;
    if (strokeFromYou) {
      const shaped = playCue(
        { angle, power: strokePower, spin: strokeSide, follow: strokeFollow },
        useGame.getState().cue,
      );
      ang = shaped.angle;
      pow = shaped.power;
      side = shaped.spin;
      follow = shaped.follow;
    }
    strike(cueBall(), ang, pow, side, follow);
    pendingRival = null;
    shotTicks = 0;
    recordFrame(tape, balls, 0);
    phase = "shot";
    shotTime = 0;
    acc = 0;
    showCue = false;
    power = 0;
    cuePull = 0;
    cueThrust = 0;
    publish(turn === "you" ? "Удар" : "Ход клуба", turn === "you" ? "Шары идут" : "Клуб ударил");
  }

  function planRival(ballInHand: boolean, kitchen: boolean) {
    pendingRival = { ballInHand, kitchen, cue: { ...cueBall() }, angle };
    scheduleRival(ballInHand, kitchen);
  }

  function scheduleRival(ballInHand: boolean, kitchen: boolean) {
    const token = life;
    const applyPlan = (plan: PlannedShot | null, calledPocket: number | null = null) => {
      if (dead || token !== life || phase !== "ai" || turn !== "rival" || !graphics.running || renderer.getContext().isContextLost()) return;
      if (!plan || (ballInHand && (!plan.place || !canPlace(balls, plan.place.x, plan.place.z, kitchen)))) {
        phase = "over";
        showCue = false;
        power = 0;
        publish("Партия остановлена", "Не найдена допустимая позиция для удара. Вернитесь в меню.");
        return;
      }
      const mustCall = mode === "eight" && useGame.getState().callPocket;
      if (mustCall && (calledPocket === null || !Number.isInteger(calledPocket) || calledPocket < 0 || calledPocket > 5)) {
        // Match the human requirement: an invalid or absent call cannot authorize an AI stroke.
        called = null;
        phase = "over";
        showCue = false;
        power = 0;
        publish("Партия остановлена", "Клуб не смог заказать лузу. Вернитесь в меню.");
        return;
      }
      if (plan.place) {
        const cueB = cueBall();
        cueB.potted = false;
        cueB.vx = 0;
        cueB.vz = 0;
        cueB.x = plan.place.x;
        cueB.z = plan.place.z;
      }
      called = mustCall ? calledPocket : null;
      if (called !== null) {
        const s = useGame.getState();
        publish("Ход клуба", `Клуб заказал: ${pocketName(called)}`, s.foulNotice);
      }
      const from = angle;
      const target = plan.angle;
      const t0 = performance.now();
      showCue = true;
      const glide = () => {
        if (dead || token !== life || phase !== "ai" || turn !== "rival" || !graphics.running || renderer.getContext().isContextLost()) return;
        const k = Math.min(1, (performance.now() - t0) / 680);
        const e = 1 - (1 - k) ** 3;
        const d = Math.atan2(Math.sin(target - from), Math.cos(target - from));
        // Interpolate the visual wrap only; the worker validated the exact target angle.
        angle = k < 1 ? from + d * e : target;
        power = plan.power * e;
        if (k < 1) requestAnimationFrame(glide);
        else {
          window.setTimeout(() => {
            if (dead || token !== life || phase !== "ai" || turn !== "rival" || !graphics.running || renderer.getContext().isContextLost()) return;
            beginStroke(plan.power, false);
          }, 120);
        }
      };
      requestAnimationFrame(glide);
    };
    window.setTimeout(() => {
      if (dead || token !== life || phase !== "ai" || turn !== "rival" || !graphics.running || renderer.getContext().isContextLost()) return;
      const group: Group | null = open ? null : yourGroup === "solids" ? "stripes" : yourGroup === "stripes" ? "solids" : null;
      const only = mode === "nine" ? (lowestUp(balls) ?? undefined) : undefined;
      const prepared = prepareRivalShot(balls, mode === "nine" ? null : group, mode === "nine" ? true : open, ballInHand, kitchen, useGame.getState().difficulty, mode === "nine", only);
      if (prepared.kind === "ready") { applyPlan(prepared.plan, prepared.calledPocket); return; }
      if (prepared.kind === "guard-eight") {
        // The worker has no authority to invent or reshape a stroke. On an
        // unsupported mode or any uncertain result, the saved original pair
        // is the fallback; a superseded generation cannot strike at all.
        if (mode !== "eight") { applyPlan(prepared.original.plan, prepared.original.calledPocket); return; }
        void safetyClient.compareEight(prepared.balls, prepared.group, prepared.original, prepared.alternative).then(result => {
          if (!safetyClient.isLatest(result.requestId)) return;
          applyPlan(result.shot.plan, result.shot.calledPocket);
        });
        return;
      }
      void safetyClient.search(prepared.balls, prepared.level, prepared.fallback, prepared.verifyDirect).then(result => {
        if (!safetyClient.isLatest(result.requestId)) return;
        applyPlan(result.plan);
      });
    }, 560);
  }

  function begin(next: TableMode) {
    if (!graphics.running) return;
    pendingRival = null;
    audio.unlock();
    const s = useGame.getState();
    if ((next === "eight" || next === "nine") && s.stakeOn && s.coins < STAKE) {
      useGame.getState().patch({ stakeOn: false });
    }
    life++;
    safetyClient.cancel();
    const today = new Date().toISOString().slice(0, 10);
    balls = next === "nine" ? rackNine() : next === "daily" ? dailyBalls(today) : rackBalls();
    for(const [id,mesh] of ballMeshes.entries()) { if(id===0)mesh.quaternion.identity();else mesh.quaternion.copy(rackMarkRotation); }
    for (const ghostBall of replayGhosts) ghostBall.visible = false;
    showRack();
    dropping.clear();
    clearTrails();
    aimPocket = -1;
    undoSnap = null;
    tape = [];
    called = null;
    seat = 0;
    groups = [null, null];
    dailyShots = 0;
    passHand = null;
    mode = next;
    phase = "aim";
    turn = "you";
    open = next === "eight" || next === "hotseat";
    yourGroup = null;
    isBreak = next === "eight" || next === "nine" || next === "hotseat";
    kitchenOnly = false;
    angle = next === "nine" ? 0 : 0.015;
    power = 0;
    cuePull = 0;
    cueThrust = 0;
    strokeT = 0;
    resetKeyboard();
    if (next === "eight" || next === "hotseat" || next === "nine") {
      phase = "hand";
      kitchenOnly = true;
      showCue = false;
      handX = balls[0]!.x;
      handZ = balls[0]!.z;
      const title = next === "nine" ? "Девятка" : next === "hotseat" ? seatLabel(0) : "Разбой";
      const sub =
        next === "nine"
          ? "Биток в доме. Первым бейте единицу."
          : "Поставьте биток за линией дома и отпустите.";
      publish(title, sub);
    } else if (next === "daily") {
      phase = "aim";
      showCue = true;
      publish("Стол дня", DAILY_HINT);
    } else {
      phase = "aim";
      showCue = true;
      publish("Тренировка", "Линия показывает ход шара. Свет у лузы — он туда идёт.");
    }
    shot = makeTrack();
    useGame.getState().patch({
      screen: "table",
      result: null,
      mode: next,
      yourGroup: null,
      phase,
      turn: "you",
      comebackUsed: false,
    });
  }

  function selectMenuQuality(choice: MenuQuality) {
    // Both the live engine and the UI snapshot must agree; retained callbacks cannot
    // change render resources during gameplay, a draw, or a suspended GL generation.
    const state=useGame.getState();
    if (dead || !graphics.running || renderer.getContext().isContextLost() || state.graphicsPaused ||
        phase !== "attract" || mode !== null || state.screen !== "menu" || state.phase !== "attract" || state.mode !== null ||
        !isMenuQuality(choice) || choice===state.menuQuality) return;
    const next=choice==="standard" ? null : createQualitySession(choice,{
      width:canvas.clientWidth,height:canvas.clientHeight,devicePixelRatio:window.devicePixelRatio || 1,
      logicalCores:navigator.hardwareConcurrency,limit:readGlBudgetLimit(renderer.getContext()),
    });
    if (choice!=="standard" && !next) return;
    const size=next?.shadowMapSize ?? standardShadow;
    // Three 0.188 resizes its own shadow target when mapSize changes. Never dispose
    // or replace the renderer/canvas/target here. Low suppresses the realtime pass;
    // a previously allocated target may remain cached until the context is released.
    renderer.shadowMap.enabled=spot.castShadow=size!==0;
    if (size) spot.shadow.mapSize.set(size,size);
    qualitySession=next;
    lastDpr=0; layoutDirty=true;
    state.patch({menuQuality:choice});
  }

  const actions: TableApi = {
    selectMenuQuality,
    startEight: () => begin("eight"),
    startNine: () => begin("nine"),
    startPractice: () => begin("practice"),
    startDaily: () => begin("daily"),
    startHotseat: () => begin("hotseat"),
    backToMenu: () => {
      pendingRival = null;
      resetKeyboard();
      life++;
      safetyClient.cancel();
      called = null;
      phase = "attract";
      mode = null;
      showCue = false;
      power = 0;
      cuePull = 0;
      cueThrust = 0;
      balls = rackBalls();
      dropping.clear();
      for (const [id,mesh] of ballMeshes.entries()) {
        mesh.visible = true;
        if(id===0)mesh.quaternion.identity();else mesh.quaternion.copy(rackMarkRotation);
      }
      useGame.getState().patch({
        screen: "menu",
        phase: "attract",
        result: null,
        mode: null,
        hud: "DALVETER",
        sub: "",
        foulNotice: null,
      });
    },
    nudge: (dir) => {
      if (phase === "aim" && turn === "you") angle += dir * 0.012;
    },
    setSpin: (side, follow) => {
      if (phase === "stroke") return;
      spinSide = Math.max(-1, Math.min(1, side));
      spinFollow = Math.max(-1, Math.min(1, follow));
    },
    setPower: (v) => {
      if (phase !== "aim" || turn !== "you" || spaceCharge) return;
      power = Math.max(0, Math.min(1, v));
    },
    releaseShot: () => {
      if (spaceCharge) return;
      fire();
    },
    rerack: () => {
      if (mode === "practice" || mode === "daily" || mode === "nine") begin(mode);
    },
    undo: () => {
      if (!undoSnap || (mode !== "practice" && mode !== "daily")) return;
      if (phase === "shot" || phase === "stroke" || phase === "replay") return;
      resetKeyboard();
      restoreBalls(balls, undoSnap);
      if (mode === "daily" && dailyShots > 0) dailyShots -= 1;
      phase = "aim";
      showCue = true;
      turn = "you";
      showRack();
      publish(mode === "daily" ? "Стол дня" : "Тренировка", mode === "daily" ? `${dailyShots} уд.` : "Удар отменён");
    },
    replay: () => {
      if (tape.length < 2 || !canReplayFrom(phase, turn)) return;
      resetKeyboard();
      replayT = 0;
      phase = "replay";
      showCue = false;
      publish("Повтор", "Шары проходят удар ещё раз");
    },
    hint: () => {
      if (phase !== "aim" || turn !== "you") return;
      const paid = buyHint(useGame.getState().coins);
      if (!paid.ok) {
        publish(useGame.getState().hud, hintLine(false));
        return;
      }
      const only = mode === "nine" ? (lowestUp(balls) ?? undefined) : undefined;
      const group: Group | null =
        mode === "hotseat" ? groups[seat] : open ? null : yourGroup;
      const plan = chooseShot(balls, mode === "nine" ? null : group, mode === "nine" ? true : open, false, false, only);
      if (!plan) { publish("Подсказка", "Нет доступного удара"); return; }
      useGame.getState().grantCoins(-HINT_COST);
      angle = plan.angle;
      publish("Подсказка", hintLine(true));
    },
    ready: () => {
      if (phase !== "pass") return;
      turn = "you";
      if (passHand) {
        phase = "hand";
        showCue = false;
        handX = cueBall().x;
        handZ = cueBall().z;
        publish(seatLabel(seat), passHand === "kitchen" ? "Биток за линией дома" : "Поставьте биток", useGame.getState().foulNotice);
        passHand = null;
        return;
      }
      phase = "aim";
      showCue = true;
      publish(seatLabel(seat), seatGroupNote(groups[seat], seat));
    },
    comeback: () => {
      const s = useGame.getState();
      if (!s.result || !comebackAvailable(!s.result.win, s.stakeOn, s.comebackUsed)) return;
      const coins = refundStake(s.coins, STAKE);
      useGame.getState().patch({
        coins,
        comebackUsed: true,
        result: { ...s.result, delta: 0, detail: `${s.result.detail} Ставка возвращена.` },
      });
      useGame.getState().grantCoins(0);
    },
  };

  function exposeActions() {
    const guarded: TableApi = guardControls(actions, () =>
      !dead && graphics.running && tableApi.current === guarded && !renderer.getContext().isContextLost());
    tableApi.current = guarded;
  }
  exposeActions();

  function onKeyDown(e: KeyboardEvent) {
    if (!graphics.running || isUiTarget(e.target) || phase !== "aim" || turn !== "you") return;
    if (e.code !== "Space" && e.code !== "ArrowLeft" && e.code !== "ArrowRight") return;
    e.preventDefault();
    keys.add(e.code);
    if (e.code === "Space") {
      if (e.repeat || spaceCharge) return;
      power = 0;
      spaceCharge = true;
      audio.unlock();
    }
  }
  function onKeyUp(e: KeyboardEvent) {
    if (!graphics.running) { resetKeyboard(); return; }
    keys.delete(e.code);
    if (e.code === "Space" && spaceCharge) {
      spaceCharge = false;
      if (phase === "aim" && turn === "you" && !isUiTarget(e.target)) fire();
      else power = 0;
    }
  }
  function isUiTarget(target: EventTarget | null): boolean {
    const el = target as Element | null;
    return !!el && typeof el.closest === "function" && !!el.closest("button,input,textarea,select,a,[contenteditable=true],[role=button]");
  }
  function resetKeyboard() {
    keys.clear();
    if (spaceCharge) power = 0;
    spaceCharge = false;
  }

  function onPointerDown(e: PointerEvent) {
    if (!graphics.running) return;
    if (dragging && (pointerLife !== life || pointerPhase !== phase || turn !== "you")) clearPointer();
    if (dragging || !e.isPrimary || e.button !== 0) return;
    if (phase !== "aim" && phase !== "hand") return;
    if (turn !== "you") return;
    const p = tablePoint(e);
    if (!p) return;
    try { canvas.setPointerCapture(e.pointerId); } catch { return; }
    audio.unlock();
    dragging = true;
    pointerId = e.pointerId;
    pointerLife = life;
    pointerPhase = phase;
    origin = { ...p, dragged: false };
    angle0 = angle;
    startHandX = cueBall().x;
    startHandZ = cueBall().z;
    if (phase === "hand" && canPlace(balls, p.x, p.z, kitchenOnly)) {
      handX = p.x;
      handZ = p.z;
      cueBall().x = p.x;
      cueBall().z = p.z;
    }
  }
  function clearPointer() {
    const id = pointerId;
    dragging = false;
    pointerId = -1;
    pointerLife = -1;
    pointerPhase = null;
    origin = null;
    try { if (id >= 0 && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id); } catch { /* capture was released */ }
  }
  function currentPointer(e: PointerEvent): boolean {
    if (!graphics.running || !dragging || e.pointerId !== pointerId) return false;
    if (pointerLife !== life || pointerPhase !== phase || turn !== "you") {
      clearPointer();
      return false;
    }
    return true;
  }
  function onPointerMove(e: PointerEvent) {
    if (!currentPointer(e) || !origin) return;
    const p = tablePoint(e);
    if (!p) return;
    if (phase === "hand") {
      if (canPlace(balls, p.x, p.z, kitchenOnly)) {
        handX = p.x;
        handZ = p.z;
        cueBall().x = p.x;
        cueBall().z = p.z;
      }
      return;
    }
    if (phase !== "aim") return;
    const dx = p.x - origin.x;
    const dz = p.z - origin.z;
    // Once a gesture becomes an aim drag, returning near its origin cannot turn it into a tap.
    if (Math.hypot(dx, dz) >= 0.05) origin.dragged = true;
    aimDrag(dx, dz);
  }
  function aimDrag(dx: number, dz: number) {
    const perp = dx * -Math.sin(angle0) + dz * Math.cos(angle0);
    angle = angle0 + perp * 1.15;
  }
  function onPointerUp(e: PointerEvent) {
    if (!currentPointer(e)) return;
    const startOrigin = origin;
    const p = tablePoint(e);
    clearPointer();
    if (phase === "hand") {
      if (p && canPlace(balls, p.x, p.z, kitchenOnly)) {
        cueBall().x = p.x;
        cueBall().z = p.z;
      } else {
        if (!canPlace(balls, handX, handZ, kitchenOnly)) return;
        cueBall().x = handX;
        cueBall().z = handZ;
      }
      phase = "aim";
      showCue = true;
      publish("Ваш ход", "Крутите прицел. Если луза загорелась — шар идёт в неё.");
      return;
    }
    if (phase === "aim" && startOrigin && p) {
      const dx = p.x - startOrigin.x;
      const dz = p.z - startOrigin.z;
      if (startOrigin.dragged || Math.hypot(dx, dz) >= 0.05) {
        // Use the final coordinates even when the last pointermove was coalesced.
        aimDrag(dx, dz);
        return;
      }
      if ((mode === "eight" || mode === "hotseat") && useGame.getState().callPocket) {
        const pocket = pocketAt(p.x, p.z);
        if (pocket >= 0) {
          angle = angle0; // A deliberate call is not a change of heading.
          called = pocket;
          publish(pocketName(pocket), "Шар в другую лузу не считается.");
          return;
        }
      }
      const c = cueBall();
      const cx = p.x - c.x;
      const cz = p.z - c.z;
      if (cx * cx + cz * cz > 0.08 * 0.08) angle = Math.atan2(cz, cx);
    }
  }
  function cancelCanvasGesture() {
    if (!dragging || pointerLife !== life || pointerPhase !== phase || turn !== "you") { clearPointer(); return; }
    if (phase === "hand") {
      handX = startHandX;
      handZ = startHandZ;
      cueBall().x = startHandX;
      cueBall().z = startHandZ;
    } else if (phase === "aim") {
      angle = angle0;
    }
    clearPointer();
  }
  function onPointerCancel(e: PointerEvent) {
    if (currentPointer(e)) cancelCanvasGesture();
  }

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("lostpointercapture", onPointerCancel);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", resetKeyboard);
  const onVis = () => {
    if (document.visibilityState === "visible") audio.unlock();
    else resetKeyboard();
  };
  document.addEventListener("visibilitychange", onVis);

  const unsub = useGame.subscribe((s, prev) => {
    if (s.felt !== prev.felt) applyFelt(s.felt);
    if (s.cue !== prev.cue) applyCue(s.cue);
    if (s.volume !== prev.volume) audio.setVolume(s.volume);
    shakeOn = s.shake;
    if (cameraMode!==s.camera) {
      if (graphics.running) cancelCameraInputs();
      layoutPending=true;
    }
    cameraMode = s.camera;
  });

  // These are the geometries this runtime explicitly disposes at teardown.
  // BufferGeometry.dispose detaches the current renderer's GPU caches; CPU
  // attributes (including live guide/trail arrays) remain available for reuse.
  function disposeExplicitGeometries() {
    ballGeo.dispose();
    guideGeo.dispose();
    for (const geo of trailGeos) geo.dispose();
    felt.geometry.dispose();
  }

  function pauseGraphics() {
    if (dead) return;
    if (graphics.lost()) {
      // Undo only the uncommitted drag/aiming preview; never roll back a fired shot.
      cancelCanvasGesture();
      resetKeyboard();
      layoutDirty=layoutPending=true;
      life++;
      // Terminate pending worker and invalidate all already resolved async plans.
      safetyClient.cancel();
      cancelAnimationFrame(raf);
      raf = 0;
      const decision = pauseDecision(phase, strokeFromYou);
      if (decision.cancelRival) {
        // This rival stroke has not reached physics; its provisional call is revoked
        // with the plan. Human calls and already-fired shots retain their call.
        if (called !== null) useGame.getState().patch({ hud: "Ход клуба", sub: "Клуб выбирает удар." });
        called = null;
        if (pendingRival) {
          Object.assign(cueBall(), pendingRival.cue);
          angle = pendingRival.angle;
        }
      }
      phase = decision.phase;
      if (decision.discardStroke) {
        strokeT = strokePower = strokeSide = strokeFollow = 0;
      }
      if (phase === "aim" || phase === "ai") {
        power = cuePull = cueThrust = 0;
        showCue = phase === "aim" && turn === "you";
      }
      tableApi.current = null;
      useGame.getState().patch({ graphicsPaused: true, phase });
      const bar = document.getElementById("dv-power");
      if (bar) bar.style.transform = "scaleY(0)";
    }
    // Dispose old GL names while the old native context is still lost. Disposing
    // them AFTER native restore raises INVALID_OPERATION on the new GPU generation.
    releaseEnvironment();
    releaseLostShadow(spot.shadow,renderer.getContext().isContextLost());
    onGraphicsState(graphics.state);
  }
  function onContextLost(event: Event) {
    event.preventDefault();
    // A render-loop pause or synthetic event does not own a lost GL generation.
    // Detach its dispose listeners before Three installs new ones on restore.
    if (!dead && event.isTrusted && renderer.getContext().isContextLost()) disposeExplicitGeometries();
    pauseGraphics();
  }
  function onContextRestored() {
    if (!dead && graphics.nativeRestored()) onGraphicsState(graphics.state);
  }
  function resumeGraphics(): boolean {
    if (dead || graphics.state !== "restore-ready" || renderer.getContext().isContextLost()) return false;
    if (phase === "ai" && !pendingRival) return false;
    try {
      // GPU-only environment target must be rebuilt; CPU game state is intact.
      if (!environmentTarget) environmentTarget = makeEnvironment();
      scene.environment = environmentTarget.texture;
      lastDpr=0; lensKey=""; layoutDirty=layoutPending=true;
      refreshLayout(true,true);
      syncBalls(0);
      updateGuide();
      placeCueVisual();
      kitchenZone.visible=phase==="hand" && kitchenOnly;
      placeCamera(performance.now(),0);
      renderer.render(scene, camera);
      if (renderer.getContext().isContextLost()) { pauseGraphics(); return false; }
    } catch { return false; }
    if (!graphics.resume()) return false;
    layoutPending=false;
    clock = performance.now();
    exposeActions();
    useGame.getState().patch({ graphicsPaused: false });
    onGraphicsState(graphics.state);
    if (phase === "ai" && pendingRival) planRival(pendingRival.ballInHand, pendingRival.kitchen);
    raf = requestAnimationFrame(frame);
    return true;
  }
  canvas.addEventListener("webglcontextlost", onContextLost);
  canvas.addEventListener("webglcontextrestored", onContextRestored);

  function placeCamera(now:number,dt:number) {
    const cueB = cueBall();
    const ax = Math.cos(angle);
    const az = Math.sin(angle);
    const reduceMotion = prefersReducedMotion();
    if (reduceMotion && (phase === "attract" || phase === "over")) {
      // A fixed, composed view, including the first frame and context restore:
      // no automatic orbit, eased drift or residual shake.
      camera.position.set(0,1.62,1.85);
      look.set(0,0,0);
      setLens(32,0,0);
    } else if (phase === "attract" || phase === "over") {
      const t = now * 0.00018;
      desired.set(Math.sin(t)*1.85,1.62,Math.cos(t)*1.85);
      lookTarget.set(0,0,0);
      setLens(32,0,0);
      const k=1-Math.exp(-5*dt);
      camera.position.lerp(desired,k);
      look.lerp(lookTarget,k);
    } else if (cameraMode==="eye" && phase!=="hand" && phase!=="shot" && phase!=="replay") {
      // Do not move the raycasting frame during a captured aim drag or power pull.
      // Eye height and lens are unchanged. Only the screen-space offset uses the HUD.
      if (!dragging || layoutPending) {
        camera.position.set(cueB.x-ax*EYE_BACK,EYE_HEIGHT,cueB.z-az*EYE_BACK);
        look.set(cueB.x+ax*1.45,.025,cueB.z+az*1.45);
      }
      setLens(EYE_FOV,eyeOffset[0],eyeOffset[1]);
    } else {
      camera.position.set(...area.position);
      look.set(0,0,0);
      setLens(area.fov,area.shiftX,area.shiftY);
    }
    camera.lookAt(look);
    // Retain residual feedback outside interactive/eye views; never move the ray frame mid-gesture.
    if (shakeOn && !reduceMotion && trauma>0 && (phase==="ai" || phase==="pass" || phase==="over") && cameraMode!=="eye") {
      const strength=trauma*trauma;
      camera.position.x+=Math.sin(now*.05)*.012*strength;
      camera.position.y+=Math.cos(now*.041)*.008*strength;
    }
    camera.updateMatrixWorld();
    trauma=Math.max(0,trauma-dt*(phase==="shot"?4:1.7));
  }

  function frame(now: number) {
    if (dead || !graphics.running) return;
    if (renderer.getContext().isContextLost()) { pauseGraphics(); return; }
    refreshLayout();
    if (dragging && (pointerLife!==life || pointerPhase!==phase || turn!=="you")) clearPointer();
    // A RAF timestamp can precede the performance.now() sampled at startup
    // or explicit graphics resume. Do not age effects backwards or rewind time.
    const dt = Math.max(0, Math.min(0.05, (now - clock) / 1000));
    clock = Math.max(clock, now);
    if (phase === "aim" && turn === "you") {
      if (keys.has("ArrowLeft")) angle -= dt * 0.9;
      if (keys.has("ArrowRight")) angle += dt * 0.9;
      if (spaceCharge) power = Math.min(1, power + dt * 0.55);
    }
    if (phase === "aim" || phase === "ai") {
      cuePull = power;
      cueThrust = 0;
    }
    if (phase === "stroke") tickStroke(dt);

    if (phase === "shot") {
      shotTime += dt;
      acc += dt;
      let n = 0;
      const budget = Math.min(36, Math.ceil(dt / (1 / 240)) + 2);
      let settled = false;
      while (acc >= 1 / 240 && n < budget) {
        const asleep = step(balls, 1 / 240, shot);
        recordFrame(tape, balls, ++shotTicks);
        juiceFromShot();
        acc -= 1 / 240;
        n++;
        if (asleep && !moving(balls)) {
          settled = true;
          break;
        }
      }
      if (shotTime > 12) {
        for (const b of balls) {
          b.vx = 0;
          b.vz = 0;
        }
        settled = true;
      }
      if (settled) {
        acc = 0;
        shotTime = 0;
        recordFrame(tape, balls, shotTicks, true);
        finishShot();
      }
    }

    if (phase === "replay") {
      replayT += dt * 0.5;
      const sample = frameLerp(tape, Math.min(1, replayT));
      if (sample) {
        for (const s of sample) {
          const mesh = replayGhosts[s.id];
          if (!mesh) continue;
          mesh.visible = !s.potted;
          mesh.position.set(s.x, BALL_R, s.z);
        }
      }
      if (replayT >= 1.05) {
        for (const mesh of replayGhosts) mesh.visible = false;
        phase = "aim";
        showCue = true;
        publish(useGame.getState().hud === "Повтор" ? "Ваш ход" : useGame.getState().hud, "Можно бить");
      }
    }

    refreshLayout(); // Phase/HUD may have changed during the engine update.
    syncBalls(dt);
    updateTrails();
    tickFlashes(dt);
    pops = tickPops(pops, dt);
    for (let i = 0; i < popSprites.length; i++) {
      const pop = pops[i];
      const sprite = popSprites[i]!;
      const mat = sprite.material as THREE.SpriteMaterial;
      if (!pop) {
        sprite.visible = false;
        continue;
      }
      sprite.visible = true;
      mat.map = labelTex(pop.id);
      mat.opacity = pop.life;
      sprite.position.set(pop.x, 0.09 + (1 - pop.life) * 0.16, pop.z);
    }
    updateGuide();
    placeCueVisual();
    kitchenZone.visible = phase === "hand" && kitchenOnly;

    placeCamera(now,dt);
    const bar = document.getElementById("dv-power");
    if (bar) { const scale=`scaleY(${power})`; if (bar.style.transform!==scale) bar.style.transform=scale; }
    renderer.render(scene, camera);
    if (renderer.getContext().isContextLost()) { pauseGraphics(); return; }
    layoutPending=false;
    w.__frames = (w.__frames ?? 0) + 1;
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  const w = window as unknown as { __dalveter?: Record<string, unknown>; __frames?: number };
  w.__frames = 0;
  w.__dalveter = {
    get phase() {
      return phase;
    },
    get moving() {
      return moving(balls);
    },
    get shotTime() {
      return shotTime;
    },
    speeds() {
      return balls.map((b) => (b.potted ? -1 : Number(Math.hypot(b.vx, b.vz).toFixed(3))));
    },
  };

  // Only after successful initialization publish a fallback preference; a
  // failed setup must never claim that a budget has actually been applied.
  if (initialQuality.choice!==rememberedChoice) useGame.getState().patch({menuQuality:initialQuality.choice});
  return Object.assign(() => {
    dead = true;
    life++;
    safetyClient.cancel();
    cancelAnimationFrame(raf);
    ro.disconnect();
    mo.disconnect();
    for (const name of ["pointerdown","pointerup","keydown","keyup"]) window.removeEventListener(name,inputGeometry,true);
    unsub();
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerup", onPointerUp);
    canvas.removeEventListener("pointercancel", onPointerCancel);
    canvas.removeEventListener("lostpointercapture", onPointerCancel);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", resetKeyboard);
    document.removeEventListener("visibilitychange", onVis);
    canvas.removeEventListener("webglcontextlost", onContextLost);
    canvas.removeEventListener("webglcontextrestored", onContextRestored);
    tableApi.current = null;
    if (useGame.getState().graphicsPaused) useGame.getState().patch({ graphicsPaused: false });
    disposeExplicitGeometries();
    releaseEnvironment();
    renderer.dispose();
  }, { resumeGraphics });
}
