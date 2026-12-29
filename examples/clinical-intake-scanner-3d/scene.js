/*
 * Procedural 3D Hospital Zero-Cloud Intake Station Scene.
 * Dual-path scanner: front horizontal plastic insurance-card slot + top ADF
 * document hopper, physical cards/forms staying in their own trays, USB-3 cable
 * pulse and 3D EHR Reception Monitor with 0 B Cloud Upload telemetry.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const CAMERA_PRESETS = {
    overview: { pos: new THREE.Vector3(0.45, 4.05, 6.8), target: new THREE.Vector3(0.25, 0.82, 0.0) },
    cardslot: { pos: new THREE.Vector3(-2.65, 1.85, 2.85), target: new THREE.Vector3(-1.35, 0.65, 0.45) },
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

export class ClinicalIntakeScene {
    constructor(canvas, options = {}) {
        this.canvas = canvas; this.onContextLost = typeof options.onContextLost === 'function' ? options.onContextLost : () => {}; this.onContextRestored = typeof options.onContextRestored === 'function' ? options.onContextRestored : () => {};
        this.disposed = false; this.contextLost = false; this.rafId = null; this.clock = new THREE.Clock();
        this.cameraTransition = null; this.pulses = []; this.activeAnim = null;
        this.outputMeshes = []; this.monitorDirty = false;
        this.monitorState = { connected: false, name: '—', mrn: '—', memberId: '—', labOrder: '—', counts: { INSURANCE: 0, LAB: 0, CLINICAL: 0, CONSENT: 0 }, blanks: 0, ticker: 'Ready — 127.0.0.1 local service, 0 B cloud upload.' };

        this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        this.renderer.shadowMap.enabled = true; this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this._handleContextLost = (ev) => { ev.preventDefault(); this.contextLost = true; if (this.rafId !== null) { cancelAnimationFrame(this.rafId); this.rafId = null; } this.onContextLost(); };
        this._handleContextRestored = () => { if (this.disposed) return; this.contextLost = false; if (this.monitorTex) this.monitorTex.needsUpdate = true; this.outputMeshes.forEach(x => { if (x.tex) x.tex.needsUpdate = true; }); this.monitorDirty = true; this.resize(); this.onContextRestored(); this._animate(); };
        canvas.addEventListener('webglcontextlost', this._handleContextLost, false);
        canvas.addEventListener('webglcontextrestored', this._handleContextRestored, false);
        this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x0c1922);
        this.scene.fog = new THREE.Fog(0x0c1922, 14, 28);

        this.camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 60);
        this.camera.position.copy(CAMERA_PRESETS.overview.pos);
        this.controls = new OrbitControls(this.camera, canvas);
        this.controls.enableDamping = true; this.controls.target.copy(CAMERA_PRESETS.overview.target);
        this.controls.maxPolarAngle = Math.PI * 0.485;
        this.controls.addEventListener('start', () => { this.cameraTransition = null; });

        this._buildLights();
        this._buildDeskAndScanner();
        this._buildMonitor();
        this._buildCable();
        this._drawMonitor();
        this.resize();
        if (typeof ResizeObserver === 'function' && canvas.parentElement) { this._resizeObserver = new ResizeObserver(() => this.resize()); this._resizeObserver.observe(canvas.parentElement); }
        this._animate();
    }

    _buildLights() {
        this.scene.add(new THREE.HemisphereLight(0xccfbf1, 0x0f172a, 0.95));
        const key = new THREE.DirectionalLight(0xffffff, 2.0); key.position.set(4.5, 8.5, 5.5); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); this.scene.add(key);
        this.slotLight = new THREE.PointLight(0x14b8a6, 0.6, 3.0); this.slotLight.position.set(-1.35, 0.9, 0.9); this.scene.add(this.slotLight);
    }

    _buildDeskAndScanner() {
        const desk = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.32, 7.6), new THREE.MeshStandardMaterial({ color: 0x1e2c36, roughness: 0.72 }));
        desk.position.set(0.2, -0.16, 0.25); desk.receiveShadow = true; this.scene.add(desk);

        this.scanner = new THREE.Group(); this.scanner.position.set(-1.35, 0, 0.10); this.scene.add(this.scanner);
        const white = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.36, metalness: 0.12 });
        const teal = new THREE.MeshStandardMaterial({ color: 0x0d9488, roughness: 0.35, metalness: 0.18 });
        const dark = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 });

        // Medical-white & teal dual-path body
        const body = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.96, 1.56), white); body.position.set(0, 0.48, 0); body.castShadow = true; body.receiveShadow = true; this.scanner.add(body);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(2.28, 0.10, 1.58), teal); cap.position.set(0, 0.98, 0); this.scanner.add(cap);

        // Front horizontal thick plastic card slot
        const cardSlot = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.08, 0.12), dark); cardSlot.position.set(0, 0.38, 0.78); this.scanner.add(cardSlot);
        const slotLed = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.025, 0.02), new THREE.MeshBasicMaterial({ color: 0x2dd4bf })); slotLed.position.set(0, 0.45, 0.80); this.scanner.add(slotLed);

        // Top rear ADF hopper
        const hopper = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.04, 1.48), dark); hopper.position.set(0, 1.48, -0.98); hopper.rotation.x = -0.82; this.scanner.add(hopper);

        // Physical front catch tray where all cards & sheets stay stacked
        const tray = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.05, 1.72), dark); tray.position.set(0, 0.14, 1.58); tray.rotation.x = 0.10; tray.receiveShadow = true; this.scanner.add(tray);
        this.outputStack = new THREE.Group(); this.outputStack.position.set(0, 0.18, 1.58); this.outputStack.rotation.x = 0.10; this.scanner.add(this.outputStack);

        // Moving animated card/sheet plane
        this.animMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 1.38), new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
        this.animMesh.visible = false; this.scanner.add(this.animMesh);
    }

    _buildMonitor() {
        this.monitorGroup = new THREE.Group(); this.monitorGroup.position.set(2.15, 0, -0.25); this.monitorGroup.rotation.y = -0.24; this.scene.add(this.monitorGroup);
        const dark = new THREE.MeshStandardMaterial({ color: 0x18202d, roughness: 0.4 });
        const alu = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.7 });
        const base = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.06, 0.78), alu); base.position.set(0, 0.03, -0.10); this.monitorGroup.add(base);
        const neck = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.15, 0.10), alu); neck.position.set(0, 0.60, -0.26); this.monitorGroup.add(neck);
        const bezel = new THREE.Mesh(new THREE.BoxGeometry(3.42, 2.12, 0.09), dark); bezel.position.set(0, 1.44, -0.14); this.monitorGroup.add(bezel);
        this.monitorCanvas = document.createElement('canvas'); this.monitorCanvas.width = 1024; this.monitorCanvas.height = 620;
        this.monitorTex = new THREE.CanvasTexture(this.monitorCanvas); this.monitorTex.colorSpace = THREE.SRGBColorSpace;
        const scr = new THREE.Mesh(new THREE.PlaneGeometry(3.24, 1.96), new THREE.MeshBasicMaterial({ map: this.monitorTex }));
        scr.position.set(0, 1.46, -0.092); this.monitorGroup.add(scr);
    }

    _buildCable() {
        this.cableCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.22, 0.25, -0.35), new THREE.Vector3(0.55, 0.04, -0.62), new THREE.Vector3(1.5, 0.04, -0.78), new THREE.Vector3(2.12, 0.72, -0.58)]);
        this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(this.cableCurve, 30, 0.028, 10, false), new THREE.MeshStandardMaterial({ color: 0x0f172a })));
    }

    _drawMonitor() {
        const c = this.monitorCanvas, ctx = c.getContext('2d'), st = this.monitorState;
        ctx.fillStyle = '#07151c'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.fillStyle = '#0d3b38'; ctx.fillRect(0, 0, c.width, 64);
        ctx.fillStyle = '#14b8a6'; ctx.fillRect(0, 62, c.width, 3);
        ctx.fillStyle = '#ffffff'; ctx.font = 'bold 22px "Open Sans", Arial, sans-serif';
        ctx.fillText('CLINICAL ZERO-CLOUD EHR INTAKE', 24, 40);
        roundRect(ctx, 430, 18, 250, 28, 14); ctx.fillStyle = '#10b981'; ctx.fill();
        ctx.fillStyle = '#052e16'; ctx.font = 'bold 13px Consolas, monospace'; ctx.textAlign = 'center';
        ctx.fillText('LOCAL 127.0.0.1 · 0 B CLOUD', 555, 37); ctx.textAlign = 'left';

        roundRect(ctx, 24, 86, 480, 466, 10); ctx.fillStyle = '#0d222b'; ctx.fill(); ctx.strokeStyle = '#115e59'; ctx.stroke();
        ctx.fillStyle = '#5eead4'; ctx.font = 'bold 15px Consolas, monospace'; ctx.fillText('PATIENT EHR AUTO-FILL', 46, 118);
        [['Patient Name', st.name], ['Medical Record #', st.mrn], ['Insurance ID', st.memberId], ['Lab Order (DM)', st.labOrder], ['Blanks Dropped', String(st.blanks)]].forEach(([k, v], i) => {
            const y = 172 + i * 74;
            ctx.fillStyle = '#94a3b8'; ctx.font = '14px Arial, sans-serif'; ctx.fillText(k, 46, y);
            ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 22px Consolas, monospace'; ctx.fillText(v, 46, y + 30);
        });

        roundRect(ctx, 526, 86, 474, 466, 10); ctx.fillStyle = '#0d222b'; ctx.fill(); ctx.strokeStyle = '#115e59'; ctx.stroke();
        ctx.fillStyle = '#5eead4'; ctx.font = 'bold 15px Consolas, monospace'; ctx.fillText('LOCAL INTAKE PACKET (PDF/A-3b)', 548, 118);
        [['INSURANCE', st.counts.INSURANCE, '#0d9488'], ['LAB', st.counts.LAB, '#3b82f6'], ['CLINICAL', st.counts.CLINICAL, '#f59e0b'], ['CONSENT', st.counts.CONSENT, '#8b5cf6']].forEach(([lbl, n, col], i) => {
            const y = 160 + i * 94;
            roundRect(ctx, 550, y, 426, 74, 8); ctx.fillStyle = '#112c38'; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.stroke();
            ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 20px Consolas, monospace'; ctx.fillText(lbl, 576, y + 45);
            ctx.textAlign = 'right'; ctx.fillStyle = col; ctx.fillText(`${n} page(s)`, 952, y + 45); ctx.textAlign = 'left';
        });

        ctx.fillStyle = '#041016'; ctx.fillRect(0, c.height - 44, c.width, 44);
        ctx.fillStyle = '#cbd5e1'; ctx.font = '13px Consolas, monospace'; ctx.fillText(String(st.ticker).slice(0, 76), 24, c.height - 17);
        this.monitorTex.needsUpdate = true;
    }

    animateFeed(canvas, isCard) {
        return new Promise(resolve => {
            const tex = makeScaledTex(canvas);
            this.animMesh.material.map = tex; this.animMesh.material.needsUpdate = true;
            this.animMesh.scale.set(isCard ? 0.65 : 1, isCard ? 0.48 : 1, 1);
            this.animMesh.visible = true;
            this.activeAnim = { t: 0, dur: isCard ? 0.55 : 0.72, isCard, tex, canvas, resolve };
        });
    }
    _stackOutput(canvas, isCard) {
        const tex = makeScaledTex(canvas);
        const m = new THREE.Mesh(new THREE.PlaneGeometry(isCard ? 0.72 : 1.06, isCard ? 0.48 : 1.36), new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide }));
        m.rotation.set(-Math.PI / 2, 0, ((this.outputMeshes.length % 5) - 2) * 0.015);
        m.position.set(0, this.outputMeshes.length * 0.012, isCard ? 0.35 : 0);
        this.outputStack.add(m); this.outputMeshes.push({ m, tex });
    }
    updateMonitor(patch) { Object.assign(this.monitorState, patch); this.monitorDirty = true; }
    triggerPulse(col = 0x2dd4bf) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 10), new THREE.MeshBasicMaterial({ color: col })); m.position.copy(this.cableCurve.getPointAt(0)); this.scene.add(m); this.pulses.push({ mesh: m, t: 0, dur: 0.42 }); }
    clearDesk() { this.outputMeshes.forEach(x => { this.outputStack.remove(x.m); x.m.geometry.dispose(); x.m.material.dispose(); x.tex.dispose(); }); this.outputMeshes = []; this.updateMonitor({ name: '—', mrn: '—', memberId: '—', labOrder: '—', counts: { INSURANCE: 0, LAB: 0, CLINICAL: 0, CONSENT: 0 }, blanks: 0, ticker: 'Ready — 0 B uploaded.' }); }
    setCameraPreset(name) { const p = CAMERA_PRESETS[name]; if (!p) return; this.cameraTransition = { fromPos: this.camera.position.clone(), toPos: p.pos.clone(), fromTarget: this.controls.target.clone(), toTarget: p.target.clone(), t: 0 }; }
    captureViewportPng() { if (this.monitorDirty) { this._drawMonitor(); this.monitorDirty = false; } this.renderer.render(this.scene, this.camera); return this.canvas.toDataURL('image/png'); }
    resize() { const p = this.canvas.parentElement; if (!p || this.disposed || this.contextLost) return; const w = p.clientWidth, h = p.clientHeight; if (w < 10 || h < 10) return; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }

    _animate() {
        if (this.disposed || this.contextLost) return; this.rafId = requestAnimationFrame(() => this._animate());
        const dt = Math.min(0.05, this.clock.getDelta());
        if (this.activeAnim) {
            const a = this.activeAnim; a.t += dt / a.dur;
            if (a.isCard) {
                this.animMesh.position.set(0, 0.36 - a.t * 0.12, 0.25 + a.t * 1.45);
                this.animMesh.rotation.set(-Math.PI / 2, 0, 0);
            } else {
                this.animMesh.position.set(0, 1.45 - a.t * 1.25, -0.95 + a.t * 2.55);
                this.animMesh.rotation.set(-Math.PI / 2 + (1 - a.t) * 0.9, 0, 0);
            }
            this.slotLight.intensity = 2.4;
            if (a.t >= 1) {
                this.animMesh.visible = false; this.slotLight.intensity = 0.6;
                this._stackOutput(a.canvas, a.isCard); a.tex.dispose();
                this.triggerPulse(0x2dd4bf);
                const r = a.resolve; this.activeAnim = null; r();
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
        catch (err) { console.error('[Clinical Intake] WebGL render error:', err); this.contextLost = true; if (this.rafId !== null) { cancelAnimationFrame(this.rafId); this.rafId = null; } this.onContextLost(); }
    }
    dispose() { this.disposed = true; if (this.rafId !== null) cancelAnimationFrame(this.rafId); if (this._resizeObserver) this._resizeObserver.disconnect(); this.canvas.removeEventListener('webglcontextlost', this._handleContextLost, false); this.canvas.removeEventListener('webglcontextrestored', this._handleContextRestored, false); this.clearDesk(); this.controls.dispose(); this.renderer.dispose(); }
}
