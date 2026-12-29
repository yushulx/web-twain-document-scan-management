/*
 * Procedural 3D High-Speed Duplex ADF Mailroom Workstation Scene.
 *
 * Built entirely from Three.js primitives and CanvasTextures — no external GLB
 * models required. Physical paper conservation is strictly modeled:
 *   - Every scanned sheet exits the ADF rollers and stacks directly in the
 *     scanner's own front output catch tray (blanks & separators included).
 *   - Luminous digital transfer pulses travel along the USB-3 data cable from
 *     the scanner to the 3D widescreen operator workstation monitor on the
 *     right, where DWT software sorts the digital images into case folders.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const FOLDER_SPECS = [
    { key: 'CLM-1042', label: 'CLM-1042', sub: 'AUTO COLLISION', accent: '#0f9b8e', accentHex: 0x0f9b8e },
    { key: 'CLM-2088', label: 'CLM-2088', sub: 'OUTPATIENT MED', accent: '#d97706', accentHex: 0xd97706 },
    { key: 'CLM-3195', label: 'CLM-3195', sub: 'WATER DAMAGE', accent: '#3b82f6', accentHex: 0x3b82f6 },
    { key: 'UNCLASSIFIED', label: 'EXTRA / OTHER', sub: 'UNCLASSIFIED', accent: '#64748b', accentHex: 0x64748b }
];

const CAMERA_PRESETS = {
    overview: { pos: new THREE.Vector3(0.35, 4.15, 6.85), target: new THREE.Vector3(0.35, 0.95, 0.05) },
    optics: { pos: new THREE.Vector3(-2.95, 2.05, 2.30), target: new THREE.Vector3(-1.35, 1.05, 0.15) },
    monitor: { pos: new THREE.Vector3(1.45, 1.65, 3.35), target: new THREE.Vector3(2.10, 1.32, -0.25) }
};

const MAX_OUTPUT_SHEET_MESHES = 24;
const SHEET_TEX_W = 256;
const SHEET_TEX_H = 330;

function makeScaledCanvas(sourceCanvas, fallbackTitle = 'SHEET') {
    const c = document.createElement('canvas');
    c.width = SHEET_TEX_W;
    c.height = SHEET_TEX_H;
    drawIntoFixedCanvas(c, sourceCanvas || makeDummySheetCanvas(fallbackTitle));
    return c;
}

function drawIntoFixedCanvas(targetCanvas, sourceCanvas) {
    if (!targetCanvas || !sourceCanvas) return;
    const ctx = targetCanvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetCanvas.width, targetCanvas.height);
    ctx.drawImage(sourceCanvas, 0, 0, targetCanvas.width, targetCanvas.height);
}

function makeDeskTexture() {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 1024;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(0, 0, 1024, 1024);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 1024; i += 32) {
        ctx.beginPath();
        ctx.moveTo(i, 0); ctx.lineTo(i, 1024); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i); ctx.lineTo(1024, i); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 1024; i += 128) {
        ctx.beginPath();
        ctx.moveTo(i, 0); ctx.lineTo(i, 1024); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i); ctx.lineTo(1024, i); ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 2);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

function makeRollerTexture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#475569';
    for (let x = 0; x < 256; x += 24) ctx.fillRect(x, 0, 10, 64);
    ctx.fillStyle = '#0f172a';
    for (let y = 0; y < 64; y += 16) ctx.fillRect(0, y, 256, 4);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

function makeKeyboardTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 176;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, 512, 176);
    const rows = [14, 14, 13, 12, 8];
    const startY = 16;
    const rowH = 26;
    rows.forEach((cols, r) => {
        const y = startY + r * (rowH + 4);
        let x = 16 + (r === 2 ? 8 : r === 3 ? 16 : 0);
        const usableW = 480 - (x - 16);
        const gap = 4;
        if (r === 4) {
            const widths = [46, 46, 46, 178, 46, 36, 36, 36];
            widths.forEach(w => {
                ctx.fillStyle = '#334155';
                ctx.fillRect(x, y, w - 4, rowH);
                x += w;
            });
            return;
        }
        const kw = (usableW - gap * (cols - 1)) / cols;
        for (let i = 0; i < cols; i++) {
            ctx.fillStyle = '#334155';
            ctx.fillRect(x, y, kw, rowH);
            x += kw + gap;
        }
    });
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

function drawLcdCanvas(canvas, state, line1, line2) {
    const ctx = canvas.getContext('2d');
    const bgMap = { idle: '#0b2228', scanning: '#083344', jam: '#450a0a', done: '#052e16' };
    const fgMap = { idle: '#67e8f9', scanning: '#5eead4', jam: '#fca5a5', done: '#86efac' };
    ctx.fillStyle = bgMap[state] || bgMap.idle;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = fgMap[state] || fgMap.idle;
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);

    ctx.fillStyle = fgMap[state] || fgMap.idle;
    ctx.font = 'bold 28px Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(String(line1 || 'READY').slice(0, 18), 20, 48);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 18px Consolas, monospace';
    ctx.fillText(String(line2 || 'DWT 19.5.2 STANDBY').slice(0, 26), 20, 84);
}

function makeDummySheetCanvas(title = 'CLAIM PACKET') {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 330;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 256, 330);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(16, 16, 224, 34);
    ctx.fillStyle = '#0f9b8e';
    ctx.fillRect(16, 46, 224, 5);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.fillText(title, 26, 37);
    ctx.fillStyle = '#cbd5e1';
    for (let y = 76; y < 270; y += 22) {
        ctx.fillRect(20, y, y % 44 === 0 ? 180 : 212, 8);
    }
    return c;
}

function makeMiniThumb(sourceCanvas) {
    if (!sourceCanvas) return null;
    const c = document.createElement('canvas');
    c.width = 72;
    c.height = 94;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(sourceCanvas, 0, 0, c.width, c.height);
    return c;
}

function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

export class AdfMailroomScene {
    constructor(canvas, options = {}) {
        this.canvas = canvas;
        this.onContextLost = typeof options.onContextLost === 'function' ? options.onContextLost : () => {};
        this.onContextRestored = typeof options.onContextRestored === 'function' ? options.onContextRestored : () => {};
        this.disposed = false;
        this.contextLost = false;
        this.scannerState = 'idle';
        this.cisPulseFront = 0;
        this.cisPulseBack = 0;
        this.jamResolver = null;
        this.isJammed = false;
        this.sheetActive = false;
        this.sheetBuckle = 0;
        this.cameraTransition = null;
        this.clock = new THREE.Clock();
        this.rafId = null;

        this.outputMeshes = [];
        this.outputCount = 0;
        this.pulses = [];
        this.sharedOutputGeo = new THREE.PlaneGeometry(1.12, 1.42);
        this.monitorDirty = false;
        this.monitorState = this._createInitialMonitorState(false);

        this.renderer = new THREE.WebGLRenderer({
            canvas,
            antialias: true,
            alpha: false,
            preserveDrawingBuffer: false,
            powerPreference: 'default'
        });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.12;

        this._handleContextLost = (ev) => {
            ev.preventDefault();
            this.contextLost = true;
            if (this.rafId !== null) {
                cancelAnimationFrame(this.rafId);
                this.rafId = null;
            }
            this.onContextLost();
        };
        this._handleContextRestored = () => {
            if (this.disposed) return;
            this.contextLost = false;
            this._markAllTexturesDirty();
            this.resize();
            this.onContextRestored();
            this._animate();
        };
        canvas.addEventListener('webglcontextlost', this._handleContextLost, false);
        canvas.addEventListener('webglcontextrestored', this._handleContextRestored, false);

        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x0f172a);
        this.scene.fog = new THREE.Fog(0x0f172a, 14, 28);

        this.camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 60);
        this.camera.position.copy(CAMERA_PRESETS.overview.pos);

        this.controls = new OrbitControls(this.camera, canvas);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.06;
        this.controls.target.copy(CAMERA_PRESETS.overview.target);
        this.controls.minDistance = 2.2;
        this.controls.maxDistance = 13.5;
        this.controls.maxPolarAngle = Math.PI * 0.485;
        this.controls.addEventListener('start', () => { this.cameraTransition = null; });

        this._buildLights();
        this._buildEnvironment();
        this._buildScanner();
        this._buildWorkstationMonitor();
        this._buildDataCable();
        this._buildActiveSheet();
        this._buildFeedCurve();

        this._drawMonitorScreen();
        this.resize();
        if (typeof ResizeObserver === 'function' && canvas.parentElement) {
            this._resizeObserver = new ResizeObserver(() => this.resize());
            this._resizeObserver.observe(canvas.parentElement);
        }
        this._animate();
    }

    _markAllTexturesDirty() {
        [this.lcdTex, this.monitorTex, this.stackTopTex, this.activeFrontTex, this.activeBackTex].forEach(t => {
            if (t) t.needsUpdate = true;
        });
        this.outputMeshes.forEach(({ tex }) => { if (tex) tex.needsUpdate = true; });
        this.monitorDirty = true;
    }

    _createInitialMonitorState(connected) {
        const folders = {};
        FOLDER_SPECS.forEach(spec => {
            folders[spec.key] = {
                spec,
                count: 0,
                thumbs: [],
                ocrSummary: '',
                highlightUntil: 0
            };
        });
        return {
            connected: Boolean(connected),
            kept: 0,
            blanksDropped: 0,
            physicalOut: 0,
            incoming: [],
            folders,
            ticker: 'Standby — physical sheets stack in ADF output tray; digital pages sort here.'
        };
    }

    _buildLights() {
        const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.95);
        this.scene.add(hemi);

        const key = new THREE.DirectionalLight(0xfff7ed, 2.0);
        key.position.set(4.5, 8.5, 5.5);
        key.castShadow = true;
        key.shadow.mapSize.set(1024, 1024);
        key.shadow.camera.near = 1;
        key.shadow.camera.far = 22;
        key.shadow.camera.left = -7;
        key.shadow.camera.right = 7;
        key.shadow.camera.top = 5;
        key.shadow.camera.bottom = -5;
        key.shadow.bias = -0.0005;
        this.scene.add(key);

        const rim = new THREE.DirectionalLight(0x38bdf8, 0.85);
        rim.position.set(-5.5, 4.0, -5.0);
        this.scene.add(rim);

        this.cisFrontLight = new THREE.PointLight(0x2dd4bf, 0.5, 3.2);
        this.cisFrontLight.position.set(-1.35, 1.25, 0.17);
        this.scene.add(this.cisFrontLight);

        this.cisBackLight = new THREE.PointLight(0xfbbf24, 0.35, 3.0);
        this.cisBackLight.position.set(-1.35, 0.85, 0.07);
        this.scene.add(this.cisBackLight);

        this.jamLight = new THREE.PointLight(0xef4444, 0, 3.8);
        this.jamLight.position.set(-1.35, 1.4, 0.42);
        this.scene.add(this.jamLight);
    }

    _buildEnvironment() {
        const desk = new THREE.Mesh(
            new THREE.BoxGeometry(14.5, 0.32, 7.6),
            new THREE.MeshStandardMaterial({ map: makeDeskTexture(), roughness: 0.78, metalness: 0.08 })
        );
        desk.position.set(0.2, -0.16, 0.25);
        desk.receiveShadow = true;
        this.scene.add(desk);

        const trim = new THREE.Mesh(
            new THREE.BoxGeometry(14.5, 0.03, 0.04),
            new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.4 })
        );
        trim.position.set(0.2, 0.005, 4.03);
        this.scene.add(trim);

        const backWall = new THREE.Mesh(
            new THREE.PlaneGeometry(30, 12),
            new THREE.MeshStandardMaterial({ color: 0x111a2b, roughness: 0.95, metalness: 0.02 })
        );
        backWall.position.set(0.2, 5.2, -3.5);
        backWall.receiveShadow = true;
        this.scene.add(backWall);
    }

    _buildScanner() {
        this.scannerGroup = new THREE.Group();
        this.scannerGroup.position.set(-1.35, 0, 0.15);
        this.scene.add(this.scannerGroup);

        const chassisMat = new THREE.MeshStandardMaterial({ color: 0x1e2532, roughness: 0.42, metalness: 0.36 });
        const metalMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.28, metalness: 0.78 });
        const orangeMat = new THREE.MeshStandardMaterial({ color: 0xfe8e14, roughness: 0.35, metalness: 0.15 });

        const base = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.46, 1.55), chassisMat);
        base.position.set(0, 0.23, 0);
        base.castShadow = true;
        base.receiveShadow = true;
        this.scannerGroup.add(base);

        const sideGeo = new THREE.BoxGeometry(0.28, 0.92, 1.38);
        const leftCheek = new THREE.Mesh(sideGeo, chassisMat);
        leftCheek.position.set(-1.03, 0.88, -0.05);
        leftCheek.castShadow = true;
        leftCheek.receiveShadow = true;
        this.scannerGroup.add(leftCheek);

        const rightCheek = new THREE.Mesh(sideGeo, chassisMat);
        rightCheek.position.set(1.03, 0.88, -0.05);
        rightCheek.castShadow = true;
        rightCheek.receiveShadow = true;
        this.scannerGroup.add(rightCheek);

        [-1.175, 1.175].forEach(x => {
            const strip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.08, 1.24), orangeMat);
            strip.position.set(x, 0.62, -0.04);
            this.scannerGroup.add(strip);
        });

        // USB-3 port collar on right side cheek
        const usbPort = new THREE.Mesh(
            new THREE.BoxGeometry(0.06, 0.10, 0.16),
            new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.3, metalness: 0.4 })
        );
        usbPort.position.set(1.18, 0.34, -0.25);
        this.scannerGroup.add(usbPort);

        const frontFace = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.34, 0.22), chassisMat);
        frontFace.position.set(0, 0.44, 0.72);
        frontFace.castShadow = true;
        this.scannerGroup.add(frontFace);

        const brandBar = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.045, 0.025), orangeMat);
        brandBar.position.set(0, 0.61, 0.82);
        this.scannerGroup.add(brandBar);

        this.lcdCanvas = document.createElement('canvas');
        this.lcdCanvas.width = 400;
        this.lcdCanvas.height = 112;
        drawLcdCanvas(this.lcdCanvas, 'idle', 'READY', 'DWT 19.5.2 STANDBY');
        this.lcdTex = new THREE.CanvasTexture(this.lcdCanvas);
        this.lcdTex.colorSpace = THREE.SRGBColorSpace;
        const lcdMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(0.84, 0.235),
            new THREE.MeshBasicMaterial({ map: this.lcdTex })
        );
        lcdMesh.position.set(-0.42, 0.42, 0.845);
        this.scannerGroup.add(lcdMesh);

        this.ledMat = new THREE.MeshStandardMaterial({
            color: 0x22c55e,
            emissive: 0x22c55e,
            emissiveIntensity: 1.4,
            roughness: 0.2
        });
        const led = new THREE.Mesh(new THREE.SphereGeometry(0.048, 16, 16), this.ledMat);
        led.position.set(0.86, 0.43, 0.84);
        this.scannerGroup.add(led);

        const acrylicMat = new THREE.MeshPhysicalMaterial({
            color: 0x1e293b,
            transparent: true,
            opacity: 0.27,
            roughness: 0.14,
            metalness: 0.08,
            clearcoat: 1.0,
            clearcoatRoughness: 0.08,
            depthWrite: false
        });
        const cover = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.14, 1.06), acrylicMat);
        cover.position.set(0, 1.24, -0.05);
        cover.rotation.x = 0.22;
        this.scannerGroup.add(cover);

        const rearBar = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.12, 0.16), metalMat);
        rearBar.position.set(0, 1.32, -0.62);
        rearBar.castShadow = true;
        this.scannerGroup.add(rearBar);

        const rollerTex = makeRollerTexture();
        const rollerMat = new THREE.MeshStandardMaterial({ map: rollerTex, roughness: 0.72, metalness: 0.1 });
        this.rollers = [];
        [
            { y: 1.15, z: -0.34, r: 0.085 },
            { y: 0.90, z: -0.08, r: 0.075 },
            { y: 0.80, z: 0.24, r: 0.075 },
            { y: 0.64, z: 0.46, r: 0.068 }
        ].forEach(rc => {
            const rMesh = new THREE.Mesh(new THREE.CylinderGeometry(rc.r, rc.r, 1.66, 20), rollerMat);
            rMesh.rotation.z = Math.PI / 2;
            rMesh.position.set(0, rc.y, rc.z);
            rMesh.castShadow = true;
            this.scannerGroup.add(rMesh);
            this.rollers.push(rMesh);
        });

        this.cisFrontMat = new THREE.MeshStandardMaterial({
            color: 0x2dd4bf, emissive: 0x2dd4bf, emissiveIntensity: 0.65, roughness: 0.15
        });
        const cisFront = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.055, 0.06), this.cisFrontMat);
        cisFront.position.set(0, 1.04, 0.10);
        this.scannerGroup.add(cisFront);

        this.cisBackMat = new THREE.MeshStandardMaterial({
            color: 0xfbbf24, emissive: 0xfbbf24, emissiveIntensity: 0.45, roughness: 0.15
        });
        const cisBack = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.055, 0.06), this.cisBackMat);
        cisBack.position.set(0, 0.72, 0.02);
        this.scannerGroup.add(cisBack);

        // Input Hopper Tray
        const hopperTray = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.045, 1.62), metalMat);
        hopperTray.position.set(0, 1.68, -1.16);
        hopperTray.rotation.x = -0.82;
        hopperTray.castShadow = true;
        hopperTray.receiveShadow = true;
        this.scannerGroup.add(hopperTray);

        [-0.70, 0.70].forEach(gx => {
            const guide = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.16, 1.1), chassisMat);
            guide.position.set(gx, 1.64, -1.04);
            guide.rotation.x = -0.82;
            this.scannerGroup.add(guide);
        });

        this.hopperStackGroup = new THREE.Group();
        this.hopperStackGroup.position.set(0, 1.72, -1.12);
        this.hopperStackGroup.rotation.x = -0.82;
        this.scannerGroup.add(this.hopperStackGroup);

        this.stackBaseMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.88 });
        this.stackTopCanvas = makeDummySheetCanvas('CLAIMS STACK');
        this.stackTopTex = new THREE.CanvasTexture(this.stackTopCanvas);
        this.stackTopTex.colorSpace = THREE.SRGBColorSpace;
        this.stackTopMat = new THREE.MeshStandardMaterial({ map: this.stackTopTex, roughness: 0.78 });

        this.stackBodyMesh = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.16, 1.48), this.stackBaseMat);
        this.stackBodyMesh.castShadow = true;
        this.hopperStackGroup.add(this.stackBodyMesh);

        this.stackTopMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.17, 1.47), this.stackTopMat);
        this.stackTopMesh.rotation.x = -Math.PI / 2;
        this.stackTopMesh.position.y = 0.085;
        this.hopperStackGroup.add(this.stackTopMesh);

        // Front Output Catch Tray
        const outTray = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.05, 1.75), metalMat);
        outTray.position.set(0, 0.16, 1.56);
        outTray.rotation.x = 0.14;
        outTray.castShadow = true;
        outTray.receiveShadow = true;
        this.scannerGroup.add(outTray);

        const outStop = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.12, 0.05), chassisMat);
        outStop.position.set(0, 0.09, 2.42);
        this.scannerGroup.add(outStop);

        // Physical Output Catch Tray Paper Stack (all real sheets land & stay right here!)
        this.outputStackGroup = new THREE.Group();
        this.outputStackGroup.position.set(0, 0.20, 1.56);
        this.outputStackGroup.rotation.x = 0.14;
        this.scannerGroup.add(this.outputStackGroup);
    }

    _buildWorkstationMonitor() {
        this.monitorGroup = new THREE.Group();
        this.monitorGroup.position.set(2.15, 0, -0.25);
        this.monitorGroup.rotation.y = -0.24;
        this.scene.add(this.monitorGroup);

        const darkMat = new THREE.MeshStandardMaterial({ color: 0x18202d, roughness: 0.44, metalness: 0.35 });
        const aluMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.30, metalness: 0.72 });

        // Stand base & neck
        const standBase = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.06, 0.78), aluMat);
        standBase.position.set(0, 0.03, -0.10);
        standBase.castShadow = true;
        standBase.receiveShadow = true;
        this.monitorGroup.add(standBase);

        const standNeck = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.15, 0.10), aluMat);
        standNeck.position.set(0, 0.60, -0.26);
        standNeck.castShadow = true;
        this.monitorGroup.add(standNeck);

        // Widescreen monitor chassis
        const bezel = new THREE.Mesh(new THREE.BoxGeometry(3.42, 2.12, 0.09), darkMat);
        bezel.position.set(0, 1.44, -0.14);
        bezel.castShadow = true;
        bezel.receiveShadow = true;
        this.monitorGroup.add(bezel);

        // Subtle power LED on lower right bezel
        const pwrLed = new THREE.Mesh(
            new THREE.SphereGeometry(0.022, 10, 10),
            new THREE.MeshBasicMaterial({ color: 0x2dd4bf })
        );
        pwrLed.position.set(1.52, 0.44, -0.09);
        this.monitorGroup.add(pwrLed);

        // High-res live CanvasTexture screen
        this.monitorCanvas = document.createElement('canvas');
        this.monitorCanvas.width = 1024;
        this.monitorCanvas.height = 620;
        this.monitorTex = new THREE.CanvasTexture(this.monitorCanvas);
        this.monitorTex.colorSpace = THREE.SRGBColorSpace;
        this.monitorTex.minFilter = THREE.LinearFilter;
        this.monitorTex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

        const screen = new THREE.Mesh(
            new THREE.PlaneGeometry(3.24, 1.96),
            new THREE.MeshBasicMaterial({ map: this.monitorTex })
        );
        screen.position.set(0, 1.46, -0.092);
        this.monitorGroup.add(screen);

        // Subtle desk pad + compact keyboard + mouse in front of monitor
        const pad = new THREE.Mesh(
            new THREE.BoxGeometry(2.65, 0.015, 0.92),
            new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.92, metalness: 0.05 })
        );
        pad.position.set(0.08, 0.008, 1.15);
        pad.receiveShadow = true;
        this.monitorGroup.add(pad);

        const kbTex = makeKeyboardTexture();
        const keyboard = new THREE.Mesh(
            new THREE.BoxGeometry(1.48, 0.045, 0.50),
            [darkMat, darkMat, new THREE.MeshStandardMaterial({ map: kbTex, roughness: 0.6 }), darkMat, darkMat, darkMat]
        );
        keyboard.position.set(-0.22, 0.038, 1.16);
        keyboard.castShadow = true;
        this.monitorGroup.add(keyboard);

        const mouse = new THREE.Mesh(
            new THREE.BoxGeometry(0.24, 0.055, 0.36),
            darkMat
        );
        mouse.position.set(0.88, 0.04, 1.18);
        mouse.castShadow = true;
        this.monitorGroup.add(mouse);
    }

    _buildDataCable() {
        // World-space curve from scanner's right USB-3 port to monitor's rear I/O panel
        this.cableCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(-0.18, 0.34, -0.10),
            new THREE.Vector3(0.22, 0.045, -0.18),
            new THREE.Vector3(0.85, 0.035, -0.52),
            new THREE.Vector3(1.68, 0.055, -0.78),
            new THREE.Vector3(2.12, 0.72, -0.58)
        ]);
        const cable = new THREE.Mesh(
            new THREE.TubeGeometry(this.cableCurve, 36, 0.028, 10, false),
            new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55, metalness: 0.25 })
        );
        cable.castShadow = true;
        this.scene.add(cable);

        // Glowing connector collars for clear scanner -> workstation relationship
        const collarMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0ea5e9, emissiveIntensity: 0.5 });
        const startPt = this.cableCurve.getPointAt(0);
        const startCollar = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 12), collarMat);
        startCollar.position.copy(startPt);
        this.scene.add(startCollar);
    }

    _buildActiveSheet() {
        const segW = 8;
        const segH = 26;
        this.sheetGeoFront = new THREE.PlaneGeometry(1.12, 1.42, segW, segH);
        this.sheetGeoBack = new THREE.PlaneGeometry(1.12, 1.42, segW, segH);
        this.sheetBasePos = this.sheetGeoFront.attributes.position.array.slice();

        this.activeFrontCanvas = makeScaledCanvas(null, 'FRONT');
        this.activeBackCanvas = makeScaledCanvas(null, 'BACK');
        this.activeFrontTex = new THREE.CanvasTexture(this.activeFrontCanvas);
        this.activeFrontTex.colorSpace = THREE.SRGBColorSpace;
        this.activeBackTex = new THREE.CanvasTexture(this.activeBackCanvas);
        this.activeBackTex.colorSpace = THREE.SRGBColorSpace;

        this.activeSheetFront = new THREE.Mesh(
            this.sheetGeoFront,
            new THREE.MeshStandardMaterial({ map: this.activeFrontTex, roughness: 0.72, side: THREE.FrontSide })
        );
        this.activeSheetBack = new THREE.Mesh(
            this.sheetGeoBack,
            new THREE.MeshStandardMaterial({ map: this.activeBackTex, roughness: 0.72, side: THREE.BackSide })
        );
        this.activeSheetFront.visible = false;
        this.activeSheetBack.visible = false;
        this.activeSheetFront.castShadow = true;
        this.scannerGroup.add(this.activeSheetFront);
        this.scannerGroup.add(this.activeSheetBack);
    }

    _buildFeedCurve() {
        this.feedCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(0, 2.38, -1.72),
            new THREE.Vector3(0, 1.72, -1.04),
            new THREE.Vector3(0, 1.15, -0.34),
            new THREE.Vector3(0, 0.90, 0.05),
            new THREE.Vector3(0, 0.56, 0.54),
            new THREE.Vector3(0, 0.28, 1.15),
            new THREE.Vector3(0, 0.20, 1.62)
        ]);
    }

    _deformActiveSheet(headT, buckleAmt) {
        const sheetSpan = 0.34;
        const posF = this.sheetGeoFront.attributes.position;
        const posB = this.sheetGeoBack.attributes.position;
        const tmpPt = new THREE.Vector3();
        const tmpTan = new THREE.Vector3();
        const normal = new THREE.Vector3();
        const right = new THREE.Vector3(1, 0, 0);

        for (let i = 0; i < posF.count; i++) {
            const x = this.sheetBasePos[i * 3];
            const yLocal = this.sheetBasePos[i * 3 + 1];
            const frac = (0.71 - yLocal) / 1.42;
            const rawT = headT - (1 - frac) * sheetSpan;
            const t = Math.max(0, Math.min(1, rawT));

            this.feedCurve.getPointAt(t, tmpPt);
            this.feedCurve.getTangentAt(t, tmpTan);
            normal.crossVectors(tmpTan, right).normalize();

            if (rawT < 0) tmpPt.addScaledVector(tmpTan, rawT * 4.2);
            else if (rawT > 1) tmpPt.addScaledVector(tmpTan, (rawT - 1) * 4.2);

            const buckle = buckleAmt > 0
                ? Math.sin(frac * Math.PI * 3.5) * buckleAmt * 0.16 * Math.sin(frac * Math.PI)
                : 0;

            const px = x;
            const py = tmpPt.y + normal.y * (0.015 + buckle);
            const pz = tmpPt.z + normal.z * (0.015 + buckle);
            posF.setXYZ(i, px, py + normal.y * 0.0025, pz + normal.z * 0.0025);
            posB.setXYZ(i, px, py - normal.y * 0.0025, pz - normal.z * 0.0025);
        }
        posF.needsUpdate = true;
        posB.needsUpdate = true;
        this.sheetGeoFront.computeVertexNormals();
        this.sheetGeoBack.computeVertexNormals();
    }

    _stackPhysicalOutputSheet(canvas) {
        this.outputCount += 1;
        this.monitorState.physicalOut = this.outputCount;
        this.monitorDirty = true;

        const idx = this.outputMeshes.length;
        const jitterX = (((idx * 7) % 5) - 2) * 0.007;
        const jitterZ = (((idx * 13) % 5) - 2) * 0.008;
        const jitterYaw = (((idx * 11) % 7) - 3) * 0.008;

        const scaledCanvas = makeScaledCanvas(canvas, 'SCANNED');
        const tex = new THREE.CanvasTexture(scaledCanvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78, side: THREE.DoubleSide });
        const mesh = new THREE.Mesh(this.sharedOutputGeo, mat);
        mesh.rotation.set(-Math.PI / 2, 0, jitterYaw);
        mesh.receiveShadow = true;

        if (idx >= MAX_OUTPUT_SHEET_MESHES) {
            const oldest = this.outputMeshes.shift();
            this.outputStackGroup.remove(oldest.mesh);
            oldest.mesh.material.dispose();
            if (oldest.tex) oldest.tex.dispose();
        }
        const stackHeight = this.outputMeshes.length * 0.009;
        mesh.position.set(jitterX, stackHeight, jitterZ);
        this.outputStackGroup.add(mesh);
        this.outputMeshes.push({ mesh, tex });
    }

    triggerDataPulse(colorHex = 0x2dd4bf) {
        const mesh = new THREE.Mesh(
            new THREE.SphereGeometry(0.058, 12, 12),
            new THREE.MeshBasicMaterial({ color: colorHex })
        );
        mesh.position.copy(this.cableCurve.getPointAt(0));
        this.scene.add(mesh);
        this.pulses.push({ mesh, t: 0, duration: 0.42 });
    }

    _drawMonitorScreen() {
        const c = this.monitorCanvas;
        const ctx = c.getContext('2d');
        const st = this.monitorState;
        const now = performance.now();

        // Dark workstation OS shell
        ctx.fillStyle = '#0b1220';
        ctx.fillRect(0, 0, c.width, c.height);

        // Top Title Bar
        ctx.fillStyle = '#111c30';
        ctx.fillRect(0, 0, c.width, 62);
        ctx.fillStyle = '#fe8e14';
        ctx.fillRect(0, 60, c.width, 3);

        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 23px "Open Sans", Arial, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('CLAIMS MAILROOM WORKSTATION', 24, 39);

        // Mode badge
        const badgeText = st.connected ? 'DWT 19.5.2 LIVE' : 'PREVIEW MODE';
        const badgeColor = st.connected ? '#10b981' : '#f59e0b';
        ctx.fillStyle = badgeColor;
        roundRectPath(ctx, 430, 17, 176, 28, 14);
        ctx.fill();
        ctx.fillStyle = '#082018';
        ctx.font = 'bold 14px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(badgeText, 518, 36);

        // Top counters
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '600 15px Consolas, monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`OUT:${st.physicalOut}  KEPT:${st.kept}  BLANKS:${st.blanksDropped}`, c.width - 24, 37);

        // Left panel: INCOMING STREAM
        roundRectPath(ctx, 20, 82, 268, 480, 10);
        ctx.fillStyle = '#131f33';
        ctx.fill();
        ctx.strokeStyle = '#25344f';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#94a3b8';
        ctx.font = 'bold 14px Consolas, monospace';
        ctx.textAlign = 'left';
        ctx.fillText('INCOMING USB-3 STREAM', 36, 110);

        if (!st.incoming.length) {
            ctx.fillStyle = '#64748b';
            ctx.font = '15px "Open Sans", Arial, sans-serif';
            ctx.fillText('Waiting for sheets…', 36, 170);
            ctx.font = '13px "Open Sans", Arial, sans-serif';
            ctx.fillText('Physical paper stays stacked', 36, 210);
            ctx.fillText('in the ADF output catch tray.', 36, 232);
        } else {
            st.incoming.slice(0, 2).forEach((item, idx) => {
                const y = 132 + idx * 210;
                roundRectPath(ctx, 34, y, 240, 194, 8);
                ctx.fillStyle = '#0f172a';
                ctx.fill();
                ctx.strokeStyle = item.isBlankDropped ? '#dc2626' : item.isSeparator ? '#d97706' : '#0f9b8e';
                ctx.lineWidth = 2;
                ctx.stroke();

                if (item.thumb) {
                    ctx.drawImage(item.thumb, 48, y + 14, 102, 134);
                }
                ctx.fillStyle = '#f8fafc';
                ctx.font = 'bold 13px "Open Sans", Arial, sans-serif';
                ctx.fillText(String(item.title || 'Page').slice(0, 14), 160, y + 36);
                ctx.fillStyle = '#94a3b8';
                ctx.font = '12px Consolas, monospace';
                ctx.fillText(item.isBlankDropped ? 'DROPPED' : item.isSeparator ? 'SEPARATOR' : 'KEPT', 160, y + 60);
                if (item.deskewDeg !== null && item.deskewDeg !== undefined) {
                    ctx.fillText(`Δ ${Number(item.deskewDeg).toFixed(1)}°`, 160, y + 84);
                }
                ctx.fillStyle = item.isBlankDropped ? '#fca5a5' : item.isSeparator ? '#fde68a' : '#5eead4';
                ctx.font = 'bold 11px Consolas, monospace';
                const tagText = item.isBlankDropped ? 'BLANK PURGED' : `→ ${item.targetFolder}`;
                ctx.fillText(tagText.slice(0, 16), 48, y + 174);
            });
        }

        // Right panel: 2x2 DIGITAL CASE FOLDERS
        ctx.fillStyle = '#94a3b8';
        ctx.font = 'bold 14px Consolas, monospace';
        ctx.textAlign = 'left';
        ctx.fillText('DIGITAL CASE FOLDERS (DWT BUFFER)', 312, 110);

        FOLDER_SPECS.forEach((spec, idx) => {
            const col = idx % 2;
            const row = Math.floor(idx / 2);
            const fx = 308 + col * 354;
            const fy = 128 + row * 222;
            const fw = 338;
            const fh = 206;
            const folder = st.folders[spec.key];
            const lit = folder.highlightUntil > now;

            roundRectPath(ctx, fx, fy, fw, fh, 10);
            ctx.fillStyle = lit ? '#162742' : '#131f33';
            ctx.fill();
            ctx.strokeStyle = lit ? spec.accent : '#25344f';
            ctx.lineWidth = lit ? 4 : 2;
            ctx.stroke();

            // Folder accent top strip
            ctx.fillStyle = spec.accent;
            roundRectPath(ctx, fx, fy, fw, 42, 10);
            ctx.fill();
            ctx.fillRect(fx, fy + 24, fw, 18);

            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 19px Consolas, monospace';
            ctx.textAlign = 'left';
            ctx.fillText(spec.label, fx + 14, fy + 28);

            ctx.font = 'bold 16px Consolas, monospace';
            ctx.textAlign = 'right';
            ctx.fillText(`${folder.count}p`, fx + fw - 14, fy + 27);

            // Mini thumbnails inside folder
            if (!folder.thumbs.length) {
                ctx.fillStyle = '#64748b';
                ctx.font = '13px "Open Sans", Arial, sans-serif';
                ctx.textAlign = 'left';
                ctx.fillText(spec.sub, fx + 14, fy + 74);
                ctx.fillText('Empty digital folder', fx + 14, fy + 102);
            } else {
                folder.thumbs.slice(-3).forEach((thumb, ti) => {
                    ctx.drawImage(thumb, fx + 14 + ti * 78, fy + 54, 68, 88);
                });
            }

            // OCR summary & PDF/A badge
            ctx.fillStyle = '#e2e8f0';
            ctx.font = '600 12px Consolas, monospace';
            ctx.textAlign = 'left';
            ctx.fillText((folder.ocrSummary || spec.sub).slice(0, 28), fx + 14, fy + 174);

            ctx.fillStyle = '#1e293b';
            roundRectPath(ctx, fx + fw - 84, fy + 158, 70, 24, 5);
            ctx.fill();
            ctx.fillStyle = st.connected ? '#5eead4' : '#94a3b8';
            ctx.font = 'bold 11px Consolas, monospace';
            ctx.textAlign = 'center';
            ctx.fillText('PDF/A-3b', fx + fw - 49, fy + 174);
        });

        // Bottom Status Bar
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, c.height - 44, c.width, 44);
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(0, c.height - 44); ctx.lineTo(c.width, c.height - 44); ctx.stroke();

        ctx.fillStyle = '#cbd5e1';
        ctx.font = '13px Consolas, monospace';
        ctx.textAlign = 'left';
        ctx.fillText(String(st.ticker || '').slice(0, 74), 22, c.height - 17);

        ctx.fillStyle = '#5eead4';
        ctx.textAlign = 'right';
        ctx.fillText('LOCAL 127.0.0.1 · 0 B UPLOADED', c.width - 22, c.height - 17);

        this.monitorTex.needsUpdate = true;
    }

    setMonitorConnected(connected) {
        this.monitorState.connected = Boolean(connected);
        this.monitorState.ticker = connected
            ? 'DWT 19.5.2 connected — ready for real LoadImageFromBinary / AcquireImageAsync.'
            : 'Preview mode — connect DWT Service for real SDK processing.';
        this.monitorDirty = true;
    }

    addDigitalRecord({ canvas, targetFolder = 'UNCLASSIFIED', title = 'Page', isBlankDropped = false, isSeparator = false, deskewDeg = null, ocrSummary = '', connected = this.monitorState.connected }) {
        this.monitorState.connected = Boolean(connected);
        const thumb = makeMiniThumb(canvas);
        const pulseColor = isBlankDropped ? 0xef4444 : isSeparator ? 0xfbbf24 : 0x2dd4bf;
        this.triggerDataPulse(pulseColor);

        this.monitorState.incoming.unshift({
            thumb,
            title,
            targetFolder,
            isBlankDropped,
            isSeparator,
            deskewDeg
        });
        if (this.monitorState.incoming.length > 4) this.monitorState.incoming.pop();

        if (isBlankDropped) {
            this.monitorState.blanksDropped += 1;
            this.monitorState.ticker = `IsBlankImageAsync → dropped digital blank (${title}) | physical sheet stays in output tray`;
        } else {
            this.monitorState.kept += 1;
            const folderKey = this.monitorState.folders[targetFolder] ? targetFolder : 'UNCLASSIFIED';
            const folder = this.monitorState.folders[folderKey];
            folder.count += 1;
            if (thumb) folder.thumbs.push(thumb);
            if (folder.thumbs.length > 4) folder.thumbs.shift();
            if (ocrSummary) folder.ocrSummary = ocrSummary;
            folder.highlightUntil = performance.now() + 1400;
            this.monitorState.ticker = isSeparator
                ? `BarcodeReader → split at ${title} → route ${folderKey}`
                : `TagImages → filed "${title}" into digital folder ${folderKey}`;
        }
        this.monitorDirty = true;
    }

    clearDesk() {
        this.outputMeshes.forEach(({ mesh, tex }) => {
            this.outputStackGroup.remove(mesh);
            mesh.material.dispose();
            if (tex) tex.dispose();
        });
        this.outputMeshes = [];
        this.outputCount = 0;

        this.pulses.forEach(p => {
            this.scene.remove(p.mesh);
            p.mesh.geometry.dispose();
            p.mesh.material.dispose();
        });
        this.pulses = [];

        this.monitorState = this._createInitialMonitorState(this.monitorState.connected);
        this.monitorDirty = true;
    }

    setStackCount(count, previewCanvas = null) {
        const clamped = Math.max(0, Math.floor(count));
        if (clamped === 0) {
            this.hopperStackGroup.visible = false;
            return;
        }
        this.hopperStackGroup.visible = true;
        const height = Math.min(0.46, 0.035 + clamped * 0.028);
        this.stackBodyMesh.scale.y = height / 0.16;
        this.stackBodyMesh.position.y = height / 2;
        this.stackTopMesh.position.y = height + 0.004;

        if (previewCanvas && this.stackTopCanvas) {
            drawIntoFixedCanvas(this.stackTopCanvas, previewCanvas);
            this.stackTopTex.needsUpdate = true;
        }
    }

    setScannerStatus(state, line1, line2) {
        this.scannerState = state || 'idle';
        drawLcdCanvas(this.lcdCanvas, this.scannerState, line1, line2);
        this.lcdTex.needsUpdate = true;
        if (this.scannerState === 'idle') {
            this.ledMat.color.setHex(0x22c55e);
            this.ledMat.emissive.setHex(0x22c55e);
        } else if (this.scannerState === 'scanning') {
            this.ledMat.color.setHex(0x2dd4bf);
            this.ledMat.emissive.setHex(0x2dd4bf);
        } else if (this.scannerState === 'jam') {
            this.ledMat.color.setHex(0xef4444);
            this.ledMat.emissive.setHex(0xef4444);
        } else if (this.scannerState === 'done') {
            this.ledMat.color.setHex(0x38bdf8);
            this.ledMat.emissive.setHex(0x38bdf8);
        }
    }

    resolveJam() {
        if (this.jamResolver) {
            const fn = this.jamResolver;
            this.jamResolver = null;
            this.isJammed = false;
            this.sheetBuckle = 0;
            this.jamLight.intensity = 0;
            fn();
        }
    }

    animateFeedSheet({ frontCanvas, backCanvas, ppm = 60, jamMidway = false, onMidScan = null, shouldPause = null }) {
        return new Promise((resolve) => {
            if (this.disposed) { resolve({ jammed: false }); return; }

            if (frontCanvas && this.activeFrontCanvas) {
                drawIntoFixedCanvas(this.activeFrontCanvas, frontCanvas);
                this.activeFrontTex.needsUpdate = true;
            }
            if (backCanvas && this.activeBackCanvas) {
                drawIntoFixedCanvas(this.activeBackCanvas, backCanvas);
                this.activeBackTex.needsUpdate = true;
            }

            this.sheetActive = true;
            this.sheetBuckle = 0;
            this.activeSheetFront.visible = true;
            this.activeSheetBack.visible = true;

            const speedScale = Math.max(20, Math.min(100, ppm)) / 60;
            const durationSec = 1.05 / speedScale;
            let progress = 0;
            let midFired = false;
            let didJam = false;
            let lastTime = performance.now();

            const step = (now) => {
                if (this.disposed) { resolve({ jammed: didJam }); return; }
                const dt = Math.min(0.05, (now - lastTime) / 1000);
                lastTime = now;

                if (shouldPause && shouldPause()) {
                    requestAnimationFrame(step);
                    return;
                }

                if (this.isJammed) {
                    this.sheetBuckle = Math.min(1, this.sheetBuckle + dt * 4.5);
                    this._deformActiveSheet(progress, this.sheetBuckle);
                    requestAnimationFrame(step);
                    return;
                }

                progress += dt / durationSec;

                if (progress > 0.28 && progress < 0.78) {
                    this.cisPulseFront = 1.0;
                    this.cisPulseBack = 0.95;
                }

                if (!midFired && progress >= 0.56) {
                    midFired = true;
                    if (jamMidway && !didJam) {
                        didJam = true;
                        this.isJammed = true;
                        this.setScannerStatus('jam', 'DOUBLE-FEED JAM', 'CLICK TO RESUME');
                        if (typeof onMidScan === 'function') onMidScan({ jammed: true });
                        this.jamResolver = () => {
                            this.setScannerStatus('scanning', 'RESUMING FEED', `${ppm} PPM DUPLEX`);
                            requestAnimationFrame(step);
                        };
                        this._deformActiveSheet(progress, 0.45);
                        requestAnimationFrame(step);
                        return;
                    }
                    if (typeof onMidScan === 'function') onMidScan({ jammed: false });
                }

                this._deformActiveSheet(progress, 0);

                if (progress >= 1.18) {
                    this.sheetActive = false;
                    this.activeSheetFront.visible = false;
                    this.activeSheetBack.visible = false;
                    this._stackPhysicalOutputSheet(frontCanvas);
                    resolve({ jammed: didJam });
                    return;
                }
                requestAnimationFrame(step);
            };
            requestAnimationFrame(step);
        });
    }

    setCameraPreset(preset) {
        const target = CAMERA_PRESETS[preset];
        if (!target) return;
        this.cameraTransition = {
            fromPos: this.camera.position.clone(),
            toPos: target.pos.clone(),
            fromTarget: this.controls.target.clone(),
            toTarget: target.target.clone(),
            t: 0
        };
    }

    captureViewportPng() {
        if (this.monitorDirty) {
            this._drawMonitorScreen();
            this.monitorDirty = false;
        }
        this.renderer.render(this.scene, this.camera);
        return this.canvas.toDataURL('image/png');
    }

    resize() {
        const parent = this.canvas.parentElement;
        if (!parent || this.disposed || this.contextLost) return;
        const w = parent.clientWidth;
        const h = parent.clientHeight;
        if (w < 10 || h < 10) return;
        this.renderer.setSize(w, h, false);
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
    }

    _animate() {
        if (this.disposed || this.contextLost) return;
        this.rafId = requestAnimationFrame(() => this._animate());

        const dt = Math.min(0.05, this.clock.getDelta());
        const elapsed = this.clock.elapsedTime;
        const now = performance.now();

        if (this.scannerState === 'scanning' && !this.isJammed) {
            this.rollers.forEach((r, idx) => { r.rotation.x += dt * (idx % 2 === 0 ? 9.5 : 8.2); });
        }

        this.cisPulseFront = Math.max(0, this.cisPulseFront - dt * 2.8);
        this.cisPulseBack = Math.max(0, this.cisPulseBack - dt * 2.8);
        this.cisFrontMat.emissiveIntensity = 0.45 + this.cisPulseFront * 2.4;
        this.cisBackMat.emissiveIntensity = 0.30 + this.cisPulseBack * 2.2;
        this.cisFrontLight.intensity = 0.35 + this.cisPulseFront * 2.1;
        this.cisBackLight.intensity = 0.20 + this.cisPulseBack * 1.8;

        if (this.isJammed) {
            const strobe = 0.5 + 0.5 * Math.sin(elapsed * 10);
            this.ledMat.emissiveIntensity = 0.6 + strobe * 2.6;
            this.jamLight.intensity = 0.4 + strobe * 2.4;
        } else {
            this.ledMat.emissiveIntensity = this.scannerState === 'scanning' ? 1.8 : 1.15;
            this.jamLight.intensity = 0;
        }

        // Update digital packets racing along USB-3 cable
        for (let i = this.pulses.length - 1; i >= 0; i--) {
            const p = this.pulses[i];
            p.t += dt / p.duration;
            if (p.t >= 1) {
                this.scene.remove(p.mesh);
                p.mesh.geometry.dispose();
                p.mesh.material.dispose();
                this.pulses.splice(i, 1);
            } else {
                p.mesh.position.copy(this.cableCurve.getPointAt(p.t));
            }
        }

        // Clear expired folder highlights cleanly
        Object.values(this.monitorState.folders).forEach(f => {
            if (f.highlightUntil > 0 && now >= f.highlightUntil) {
                f.highlightUntil = 0;
                this.monitorDirty = true;
            }
        });
        if (this.monitorDirty) {
            this._drawMonitorScreen();
            this.monitorDirty = false;
        }

        if (this.cameraTransition) {
            this.cameraTransition.t = Math.min(1, this.cameraTransition.t + dt * 2.1);
            const ease = 1 - Math.pow(1 - this.cameraTransition.t, 3);
            this.camera.position.lerpVectors(this.cameraTransition.fromPos, this.cameraTransition.toPos, ease);
            this.controls.target.lerpVectors(this.cameraTransition.fromTarget, this.cameraTransition.toTarget, ease);
            if (this.cameraTransition.t >= 1) this.cameraTransition = null;
        }

        this.controls.update();
        try {
            this.renderer.render(this.scene, this.camera);
        } catch (err) {
            console.error('[ADF Mailroom] WebGL render error:', err);
            this.contextLost = true;
            if (this.rafId !== null) {
                cancelAnimationFrame(this.rafId);
                this.rafId = null;
            }
            this.onContextLost();
        }
    }

    dispose() {
        this.disposed = true;
        if (this.rafId !== null) cancelAnimationFrame(this.rafId);
        if (this._resizeObserver) this._resizeObserver.disconnect();
        this.canvas.removeEventListener('webglcontextlost', this._handleContextLost, false);
        this.canvas.removeEventListener('webglcontextrestored', this._handleContextRestored, false);
        this.clearDesk();
        if (this.sharedOutputGeo) this.sharedOutputGeo.dispose();
        this.controls.dispose();
        this.renderer.dispose();
    }
}
