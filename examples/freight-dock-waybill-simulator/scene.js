/*
 * Procedural 3D Freight Dock Waybill & Stamp Scanner Bay Scene.
 * Visual sibling to warehouse-drone-barcode-simulator: industrial steel bench,
 * safety-yellow dock edge stripe, pallet silhouettes in dark warehouse backdrop,
 * ruggedized safety-orange ADF scanner with physical catch tray (zero flying
 * paper!) and Ethernet/USB-3 cable pulsing to the 3D Rugged WMS Monitor.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const CAMERA_PRESETS = {
    overview: { pos: new THREE.Vector3(0.45, 4.10, 6.85), target: new THREE.Vector3(0.25, 0.85, 0.0) },
    optics: { pos: new THREE.Vector3(-2.90, 2.00, 2.40), target: new THREE.Vector3(-1.35, 0.90, 0.15) },
    monitor: { pos: new THREE.Vector3(1.55, 1.65, 3.30), target: new THREE.Vector3(2.15, 1.32, -0.25) }
};

function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function makeScaledTex(src) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 330;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
    if (src) ctx.drawImage(src, 0, 0, c.width, c.height);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

export class FreightDockScene {
    constructor(canvas, options = {}) {
        this.canvas = canvas; this.onContextLost = typeof options.onContextLost === 'function' ? options.onContextLost : () => {}; this.onContextRestored = typeof options.onContextRestored === 'function' ? options.onContextRestored : () => {};
        this.disposed = false; this.contextLost = false; this.rafId = null; this.clock = new THREE.Clock();
        this.cameraTransition = null; this.pulses = []; this.activeFeed = null;
        this.outputMeshes = []; this.monitorDirty = false;
        this.monitorState = { connected: false, shipments: {}, blanks: 0, cropped: 0, ticker: 'Dock Bay #4 ready — feed waybill stack.' };

        this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        this.renderer.shadowMap.enabled = true; this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this._handleContextLost = (ev) => { ev.preventDefault(); this.contextLost = true; if (this.rafId !== null) { cancelAnimationFrame(this.rafId); this.rafId = null; } this.onContextLost(); };
        this._handleContextRestored = () => { if (this.disposed) return; this.contextLost = false; if (this.monitorTex) this.monitorTex.needsUpdate = true; this.outputMeshes.forEach(x => { if (x.tex) x.tex.needsUpdate = true; }); this.monitorDirty = true; this.resize(); this.onContextRestored(); this._animate(); };
        canvas.addEventListener('webglcontextlost', this._handleContextLost, false);
        canvas.addEventListener('webglcontextrestored', this._handleContextRestored, false);
        this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x111821);
        this.scene.fog = new THREE.Fog(0x111821, 13, 27);

        this.camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 60);
        this.camera.position.copy(CAMERA_PRESETS.overview.pos);
        this.controls = new OrbitControls(this.camera, canvas);
        this.controls.enableDamping = true; this.controls.target.copy(CAMERA_PRESETS.overview.target);
        this.controls.maxPolarAngle = Math.PI * 0.485;
        this.controls.addEventListener('start', () => { this.cameraTransition = null; });

        this._buildLights();
        this._buildDockEnvironment();
        this._buildRuggedScanner();
        this._buildMonitor();
        this._buildCable();
        this._drawMonitor();
        this.resize();
        if (typeof ResizeObserver === 'function' && canvas.parentElement) { this._resizeObserver = new ResizeObserver(() => this.resize()); this._resizeObserver.observe(canvas.parentElement); }
        this._animate();
    }

    _buildLights() {
        this.scene.add(new THREE.HemisphereLight(0xfde68a, 0x1e293b, 0.85));
        const key = new THREE.DirectionalLight(0xfffbeb, 2.0); key.position.set(4.5, 8.5, 5.5); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); this.scene.add(key);
        this.cisLight = new THREE.PointLight(0xf59e0b, 0.4, 3.2); this.cisLight.position.set(-1.35, 1.0, 0.3); this.scene.add(this.cisLight);
    }

    _buildDockEnvironment() {
        // Steel receiving bench
        const bench = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.32, 7.6), new THREE.MeshStandardMaterial({ color: 0x262d36, roughness: 0.65, metalness: 0.35 }));
        bench.position.set(0.2, -0.16, 0.25); bench.receiveShadow = true; this.scene.add(bench);

        // Safety-yellow hazard edge stripe
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.025, 0.14), new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5 }));
        stripe.position.set(0.2, 0.008, 3.96); this.scene.add(stripe);

        // Subtle background pallet cartons tying visually to Warehouse Drone Simulator
        const boxMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.9 });
        [[-4.2, -2.5, 1.4], [-2.5, -2.7, 1.1], [4.6, -2.4, 1.6]].forEach(([x, z, h]) => {
            const box = new THREE.Mesh(new THREE.BoxGeometry(1.3, h, 1.1), boxMat);
            box.position.set(x, h / 2 - 0.1, z); this.scene.add(box);
        });
    }

    _buildRuggedScanner() {
        this.scanner = new THREE.Group(); this.scanner.position.set(-1.35, 0, 0.10); this.scene.add(this.scanner);
        const steel = new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.45, metalness: 0.55 });
        const orange = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4, metalness: 0.15 });
        const body = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.90, 1.58), steel); body.position.set(0, 0.45, 0); body.castShadow = true; body.receiveShadow = true; this.scanner.add(body);

        // Safety bumpers
        [-1.21, 1.21].forEach(x => { const b = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.94, 1.62), orange); b.position.set(x, 0.47, 0); this.scanner.add(b); });

        // Translucent top + glowing amber scan bar
        const cover = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.12, 1.02), new THREE.MeshPhysicalMaterial({ color: 0x1e293b, transparent: true, opacity: 0.28, roughness: 0.15, depthWrite: false }));
        cover.position.set(0, 0.98, 0); this.scanner.add(cover);
        this.cisBar = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.05, 0.07), new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 0.6 }));
        this.cisBar.position.set(0, 0.92, 0.08); this.scanner.add(this.cisBar);

        const hopper = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.04, 1.55), steel); hopper.position.set(0, 1.48, -1.04); hopper.rotation.x = -0.82; this.scanner.add(hopper);
        const tray = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.05, 1.75), steel); tray.position.set(0, 0.14, 1.58); tray.rotation.x = 0.10; tray.receiveShadow = true; this.scanner.add(tray);
        this.outputStack = new THREE.Group(); this.outputStack.position.set(0, 0.18, 1.58); this.outputStack.rotation.x = 0.10; this.scanner.add(this.outputStack);

        this.animMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 1.38), new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
        this.animMesh.visible = false; this.scanner.add(this.animMesh);
    }

    _buildMonitor() {
        this.monitorGroup = new THREE.Group(); this.monitorGroup.position.set(2.15, 0, -0.25); this.monitorGroup.rotation.y = -0.24; this.scene.add(this.monitorGroup);
        const dark = new THREE.MeshStandardMaterial({ color: 0x1a1f28, roughness: 0.48, metalness: 0.4 });
        const orange = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 });
        const base = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.06, 0.78), dark); base.position.set(0, 0.03, -0.10); this.monitorGroup.add(base);
        const neck = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.15, 0.10), dark); neck.position.set(0, 0.60, -0.26); this.monitorGroup.add(neck);
        const bezel = new THREE.Mesh(new THREE.BoxGeometry(3.48, 2.18, 0.10), dark); bezel.position.set(0, 1.44, -0.14); this.monitorGroup.add(bezel);
        const topTrim = new THREE.Mesh(new THREE.BoxGeometry(3.50, 0.05, 0.12), orange); topTrim.position.set(0, 2.54, -0.14); this.monitorGroup.add(topTrim);

        this.monitorCanvas = document.createElement('canvas'); this.monitorCanvas.width = 1024; this.monitorCanvas.height = 620;
        this.monitorTex = new THREE.CanvasTexture(this.monitorCanvas); this.monitorTex.colorSpace = THREE.SRGBColorSpace;
        const scr = new THREE.Mesh(new THREE.PlaneGeometry(3.24, 1.96), new THREE.MeshBasicMaterial({ map: this.monitorTex }));
        scr.position.set(0, 1.46, -0.088); this.monitorGroup.add(scr);
    }

    _buildCable() {
        this.cableCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.10, 0.24, -0.35), new THREE.Vector3(0.60, 0.04, -0.62), new THREE.Vector3(1.5, 0.04, -0.78), new THREE.Vector3(2.12, 0.72, -0.58)]);
        this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(this.cableCurve, 30, 0.032, 10, false), new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.6 })));
    }

    _drawMonitor() {
        const c = this.monitorCanvas, ctx = c.getContext('2d'), st = this.monitorState;
        ctx.fillStyle = '#0d1218'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.fillStyle = '#1b222c'; ctx.fillRect(0, 0, c.width, 64);
        ctx.fillStyle = '#f59e0b'; ctx.fillRect(0, 62, c.width, 3);
        ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 22px "Open Sans", Arial, sans-serif';
        ctx.fillText('FREIGHT DOCK #4 — WMS TERMINAL', 24, 40);
        roundRect(ctx, 445, 18, 176, 28, 14); ctx.fillStyle = st.connected ? '#10b981' : '#f59e0b'; ctx.fill();
        ctx.fillStyle = '#082018'; ctx.font = 'bold 14px Consolas, monospace'; ctx.textAlign = 'center';
        ctx.fillText(st.connected ? 'DWT 19.5.2 LIVE' : 'PREVIEW MODE', 533, 37); ctx.textAlign = 'left';

        const keys = Object.keys(st.shipments);
        if (!keys.length) {
            ctx.fillStyle = '#64748b'; ctx.font = '18px Consolas, monospace';
            ctx.fillText('Awaiting waybill & POD batch…', 44, 160);
            ctx.font = '14px Arial, sans-serif';
            ctx.fillText('Physical NCR & thermal sheets remain stacked in the dock scanner tray.', 44, 198);
        } else {
            keys.slice(0, 3).forEach((k, i) => {
                const sh = st.shipments[k];
                const y = 94 + i * 150;
                roundRect(ctx, 26, y, 972, 132, 10); ctx.fillStyle = '#161e29'; ctx.fill(); ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 2; ctx.stroke();
                ctx.fillStyle = '#fde68a'; ctx.font = 'bold 24px Consolas, monospace'; ctx.fillText(k, 50, y + 44);
                ctx.fillStyle = '#cbd5e1'; ctx.font = '16px Consolas, monospace';
                ctx.fillText(`PAGES: ${sh.pages}   PIECES: ${sh.pieces || '—'}   WEIGHT: ${sh.weight || '—'}   SIGNER: ${sh.signer || '—'}`, 50, y + 84);
                ctx.fillStyle = '#5eead4'; ctx.font = 'bold 14px Consolas, monospace';
                ctx.fillText('MULTIPART PACKAGE READY (metadata JSON + PDF/A-3b)', 50, y + 114);
            });
        }
        ctx.fillStyle = '#090d12'; ctx.fillRect(0, c.height - 44, c.width, 44);
        ctx.fillStyle = '#cbd5e1'; ctx.font = '13px Consolas, monospace'; ctx.fillText(String(st.ticker).slice(0, 68), 24, c.height - 17);
        ctx.fillStyle = '#fde68a'; ctx.textAlign = 'right'; ctx.fillText(`CROPPED:${st.cropped}  BLANKS:${st.blanks}`, c.width - 24, c.height - 17); ctx.textAlign = 'left';
        this.monitorTex.needsUpdate = true;
    }

    animateFeed(canvas) {
        return new Promise(resolve => {
            const tex = makeScaledTex(canvas);
            this.animMesh.material.map = tex; this.animMesh.material.needsUpdate = true; this.animMesh.visible = true;
            this.activeFeed = { t: 0, dur: 0.65, tex, canvas, resolve };
        });
    }
    _stackOutput(canvas) {
        const tex = makeScaledTex(canvas);
        const m = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 1.36), new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide }));
        m.rotation.set(-Math.PI / 2, 0, ((this.outputMeshes.length % 5) - 2) * 0.014);
        m.position.set(0, this.outputMeshes.length * 0.012, 0);
        this.outputStack.add(m); this.outputMeshes.push({ m, tex });
    }
    updateMonitor(patch) { Object.assign(this.monitorState, patch); this.monitorDirty = true; }
    triggerPulse(col = 0xfbbf24) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 10), new THREE.MeshBasicMaterial({ color: col })); m.position.copy(this.cableCurve.getPointAt(0)); this.scene.add(m); this.pulses.push({ mesh: m, t: 0, dur: 0.42 }); }
    clearDesk() { this.outputMeshes.forEach(x => { this.outputStack.remove(x.m); x.m.geometry.dispose(); x.m.material.dispose(); x.tex.dispose(); }); this.outputMeshes = []; this.updateMonitor({ shipments: {}, blanks: 0, cropped: 0, ticker: 'Dock Bay #4 cleared.' }); }
    setCameraPreset(name) { const p = CAMERA_PRESETS[name]; if (!p) return; this.cameraTransition = { fromPos: this.camera.position.clone(), toPos: p.pos.clone(), fromTarget: this.controls.target.clone(), toTarget: p.target.clone(), t: 0 }; }
    captureViewportPng() { if (this.monitorDirty) { this._drawMonitor(); this.monitorDirty = false; } this.renderer.render(this.scene, this.camera); return this.canvas.toDataURL('image/png'); }
    resize() { const p = this.canvas.parentElement; if (!p || this.disposed || this.contextLost) return; const w = p.clientWidth, h = p.clientHeight; if (w < 10 || h < 10) return; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }

    _animate() {
        if (this.disposed || this.contextLost) return; this.rafId = requestAnimationFrame(() => this._animate());
        const dt = Math.min(0.05, this.clock.getDelta());
        if (this.activeFeed) {
            const a = this.activeFeed; a.t += dt / a.dur;
            this.animMesh.position.set(0, 1.45 - a.t * 1.25, -0.95 + a.t * 2.55);
            this.animMesh.rotation.set(-Math.PI / 2 + (1 - a.t) * 0.85, 0, 0);
            this.cisLight.intensity = 2.6;
            if (a.t >= 1) {
                this.animMesh.visible = false; this.cisLight.intensity = 0.4;
                this._stackOutput(a.canvas); a.tex.dispose(); this.triggerPulse(0xfbbf24);
                const r = a.resolve; this.activeFeed = null; r();
            }
        }
        for (let i = this.pulses.length - 1; i >= 0; i--) {
            const p = this.pulses[i]; p.t += dt / p.dur;
            if (p.t >= 1) { this.scene.remove(p.mesh); p.mesh.geometry.dispose(); p.mesh.material.dispose(); this.pulses.splice(i, 1); }
            else p.mesh.position.copy(this.cableCurve.getPointAt(p.t));
        }
        if (this.monitorDirty) { this._drawMonitor(); this.monitorDirty = false; }
        if (this.cameraTransition) {
            this.cameraTransition.t = Math.min(1, this.cameraTransition.t + dt * 2.2);
            const e = 1 - Math.pow(1 - this.cameraTransition.t, 3);
            this.camera.position.lerpVectors(this.cameraTransition.fromPos, this.cameraTransition.toPos, e);
            this.controls.target.lerpVectors(this.cameraTransition.fromTarget, this.cameraTransition.toTarget, e);
            if (this.cameraTransition.t >= 1) this.cameraTransition = null;
        }
        this.controls.update();
        try { this.renderer.render(this.scene, this.camera); }
        catch (err) { console.error('[Freight Dock] WebGL render error:', err); this.contextLost = true; if (this.rafId !== null) { cancelAnimationFrame(this.rafId); this.rafId = null; } this.onContextLost(); }
    }
    dispose() { this.disposed = true; if (this.rafId !== null) cancelAnimationFrame(this.rafId); if (this._resizeObserver) this._resizeObserver.disconnect(); this.canvas.removeEventListener('webglcontextlost', this._handleContextLost, false); this.canvas.removeEventListener('webglcontextrestored', this._handleContextRestored, false); this.clearDesk(); this.controls.dispose(); this.renderer.dispose(); }
}
