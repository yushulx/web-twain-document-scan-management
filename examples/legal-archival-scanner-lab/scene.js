/*
 * Procedural 3D Overhead Book Cradle & Legal Dossier Scanner Scene.
 * Warm archival desk, angled V-cradle holding an open thick bound contract
 * with dynamic CanvasTexture pages, twin overhead LED copy-stand arms, sweeping
 * laser scan bar, USB-3 cable pulse and 3D Archival Monitor.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const CAMERA_PRESETS = {
    overview: { pos: new THREE.Vector3(0.4, 4.1, 6.8), target: new THREE.Vector3(0.25, 0.85, 0.0) },
    cradle: { pos: new THREE.Vector3(-1.35, 3.25, 2.35), target: new THREE.Vector3(-1.35, 0.50, 0.08) },
    monitor: { pos: new THREE.Vector3(1.55, 1.65, 3.30), target: new THREE.Vector3(2.15, 1.32, -0.25) }
};

function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

export class LegalArchivalScene {
    constructor(canvas, options = {}) {
        this.canvas = canvas; this.onContextLost = typeof options.onContextLost === 'function' ? options.onContextLost : () => {}; this.onContextRestored = typeof options.onContextRestored === 'function' ? options.onContextRestored : () => {};
        this.disposed = false; this.contextLost = false; this.rafId = null; this.clock = new THREE.Clock();
        this.cameraTransition = null; this.pulses = []; this.sweep = null; this.monitorDirty = false;
        this.monitorState = { connected: false, pageCount: 0, exhibits: ['EXH-A'], searchHits: 0, sealWarning: false, thumb: null, ticker: 'Open bound dossier on cradle and click Scan Overhead.' };

        this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        this.renderer.shadowMap.enabled = true;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.15;
        this._handleContextLost = (ev) => { ev.preventDefault(); this.contextLost = true; if (this.rafId !== null) { cancelAnimationFrame(this.rafId); this.rafId = null; } this.onContextLost(); };
        this._handleContextRestored = () => { if (this.disposed) return; this.contextLost = false; [this.bookTex, this.monitorTex].forEach(t => { if (t) t.needsUpdate = true; }); this.monitorDirty = true; this.resize(); this.onContextRestored(); this._animate(); };
        canvas.addEventListener('webglcontextlost', this._handleContextLost, false);
        canvas.addEventListener('webglcontextrestored', this._handleContextRestored, false);

        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x14171f);
        this.scene.fog = new THREE.Fog(0x14171f, 14, 28);

        this.camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 60);
        this.camera.position.copy(CAMERA_PRESETS.overview.pos);
        this.controls = new OrbitControls(this.camera, canvas);
        this.controls.enableDamping = true; this.controls.target.copy(CAMERA_PRESETS.overview.target);
        this.controls.maxPolarAngle = Math.PI * 0.485;
        this.controls.addEventListener('start', () => { this.cameraTransition = null; });

        this._buildLights();
        this._buildDeskAndCradle();
        this._buildMonitor();
        this._buildCable();
        this._drawMonitor();
        this.resize();
        if (typeof ResizeObserver === 'function' && canvas.parentElement) { this._resizeObserver = new ResizeObserver(() => this.resize()); this._resizeObserver.observe(canvas.parentElement); }
        this._animate();
    }

    _buildLights() {
        this.scene.add(new THREE.HemisphereLight(0xfef3c7, 0x1e293b, 0.9));
        const key = new THREE.DirectionalLight(0xfffbeb, 2.0);
        key.position.set(4.5, 8.5, 5.5); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
        this.scene.add(key);
        this.laserLight = new THREE.PointLight(0xfe8e14, 0.25, 3.2);
        this.laserLight.position.set(-1.35, 1.4, 0.1);
        this.scene.add(this.laserLight);
    }

    _buildDeskAndCradle() {
        const desk = new THREE.Mesh(
            new THREE.BoxGeometry(14.5, 0.32, 7.6),
            new THREE.MeshStandardMaterial({ color: 0x2a211b, roughness: 0.78 })
        );
        desk.position.set(0.2, -0.16, 0.25); desk.receiveShadow = true;
        this.scene.add(desk);

        this.cradle = new THREE.Group();
        this.cradle.position.set(-1.35, 0, 0.10);
        this.scene.add(this.cradle);

        const metal = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.35, metalness: 0.7 });
        const dark = new THREE.MeshStandardMaterial({ color: 0x1e2532, roughness: 0.45, metalness: 0.3 });

        // Base mat & overhead gantry arm
        const mat = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.14, 2.5), dark);
        mat.position.set(0, 0.07, 0); mat.receiveShadow = true; mat.castShadow = true;
        this.cradle.add(mat);

        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.55, 0.20), metal);
        pillar.position.set(0, 1.32, -1.16); pillar.castShadow = true;
        this.cradle.add(pillar);

        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.14, 1.38), metal);
        arm.position.set(0, 2.52, -0.52); arm.castShadow = true;
        this.cradle.add(arm);

        const camHead = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.22, 0.42), dark);
        camHead.position.set(0, 2.40, 0.05); camHead.castShadow = true;
        this.cradle.add(camHead);

        const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.12, 0.10, 20), new THREE.MeshStandardMaterial({ color: 0x0ea5e9, metalness: 0.8, roughness: 0.15 }));
        lens.position.set(0, 2.26, 0.05);
        this.cradle.add(lens);

        // Sweeping overhead scan line
        this.scanPlane = new THREE.Mesh(
            new THREE.PlaneGeometry(2.68, 0.05),
            new THREE.MeshBasicMaterial({ color: 0xfe8e14, transparent: true, opacity: 0.0, side: THREE.DoubleSide })
        );
        this.scanPlane.rotation.x = -Math.PI / 2;
        this.scanPlane.position.set(0, 0.42, -0.8);
        this.cradle.add(this.scanPlane);

        // Thick open bound book on cradle
        this.bookCover = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.08, 2.02), new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.72 }));
        this.bookCover.position.set(0, 0.18, 0.06); this.bookCover.castShadow = true;
        this.cradle.add(this.bookCover);

        this.bookBlock = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.20, 1.88), new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.9 }));
        this.bookBlock.position.set(0, 0.28, 0.06); this.bookBlock.castShadow = true;
        this.cradle.add(this.bookBlock);

        this.bookCanvas = document.createElement('canvas'); this.bookCanvas.width = 700; this.bookCanvas.height = 490;
        this.bookCanvas.getContext('2d').fillStyle = '#fef3c7'; this.bookCanvas.getContext('2d').fillRect(0, 0, 700, 490);
        this.bookTex = new THREE.CanvasTexture(this.bookCanvas); this.bookTex.colorSpace = THREE.SRGBColorSpace;
        this.pageTop = new THREE.Mesh(new THREE.PlaneGeometry(2.56, 1.86), new THREE.MeshBasicMaterial({ map: this.bookTex }));
        this.pageTop.rotation.x = -Math.PI / 2; this.pageTop.position.set(0, 0.386, 0.06);
        this.cradle.add(this.pageTop);
    }

    _buildMonitor() {
        this.monitorGroup = new THREE.Group();
        this.monitorGroup.position.set(2.15, 0, -0.25);
        this.monitorGroup.rotation.y = -0.24;
        this.scene.add(this.monitorGroup);

        const dark = new THREE.MeshStandardMaterial({ color: 0x18202d, roughness: 0.44 });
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
        this.cableCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(-0.05, 0.18, -0.55), new THREE.Vector3(0.65, 0.04, -0.78),
            new THREE.Vector3(1.55, 0.04, -0.82), new THREE.Vector3(2.12, 0.72, -0.58)
        ]);
        this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(this.cableCurve, 30, 0.028, 10, false), new THREE.MeshStandardMaterial({ color: 0x0f172a })));
    }

    _drawMonitor() {
        const c = this.monitorCanvas, ctx = c.getContext('2d'), st = this.monitorState;
        ctx.fillStyle = '#0f131b'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.fillStyle = '#1b2230'; ctx.fillRect(0, 0, c.width, 62);
        ctx.fillStyle = '#fe8e14'; ctx.fillRect(0, 60, c.width, 3);
        ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 22px "Open Sans", Arial, sans-serif';
        ctx.fillText('LEGAL ARCHIVAL & BOOK SCANNER LAB', 24, 39);
        ctx.fillStyle = st.connected ? '#10b981' : '#f59e0b';
        roundRect(ctx, 470, 17, 176, 28, 14); ctx.fill();
        ctx.fillStyle = '#082018'; ctx.font = 'bold 14px Consolas, monospace'; ctx.textAlign = 'center';
        ctx.fillText(st.connected ? 'DWT 19.5.2 LIVE' : 'PREVIEW MODE', 558, 36);
        ctx.textAlign = 'left';

        roundRect(ctx, 24, 86, 560, 466, 10); ctx.fillStyle = '#161e2e'; ctx.fill(); ctx.strokeStyle = '#293548'; ctx.stroke();
        ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 14px Consolas, monospace';
        ctx.fillText('OVERHEAD CAPTURE / SPREAD PREVIEW', 42, 116);
        if (st.thumb) ctx.drawImage(st.thumb, 46, 134, 516, 362);

        roundRect(ctx, 606, 86, 394, 466, 10); ctx.fillStyle = '#161e2e'; ctx.fill(); ctx.strokeStyle = '#293548'; ctx.stroke();
        ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 14px Consolas, monospace';
        ctx.fillText('ARCHIVE TELEMETRY', 628, 116);
        [
            ['DWT Buffer Pages', String(st.pageCount)],
            ['Exhibits Tagged', st.exhibits.join(', ') || '—'],
            ['Full-Text Hits', String(st.searchHits)],
            ['Red Seal Status', st.sealWarning ? 'WASHED (B&W!)' : 'PRESERVED (RGB)'],
            ['Archive Format', 'PDF/A-3b Searchable']
        ].forEach(([k, v], i) => {
            const y = 166 + i * 64;
            ctx.fillStyle = '#94a3b8'; ctx.font = '14px Arial, sans-serif'; ctx.fillText(k, 628, y);
            ctx.fillStyle = (k === 'Red Seal Status' && st.sealWarning) ? '#fca5a5' : '#f8fafc';
            ctx.font = 'bold 20px Consolas, monospace'; ctx.fillText(v, 628, y + 28);
        });

        ctx.fillStyle = '#0f172a'; ctx.fillRect(0, c.height - 44, c.width, 44);
        ctx.fillStyle = '#cbd5e1'; ctx.font = '13px Consolas, monospace';
        ctx.fillText(String(st.ticker).slice(0, 78), 24, c.height - 17);
        this.monitorTex.needsUpdate = true;
    }

    setBookCanvas(canvas) {
        if (!canvas || !this.bookCanvas) return;
        const ctx = this.bookCanvas.getContext('2d');
        const tw = this.bookCanvas.width, th = this.bookCanvas.height;
        ctx.fillStyle = '#2d241c'; ctx.fillRect(0, 0, tw, th);
        const s = Math.min(tw / canvas.width, th / canvas.height);
        const dw = Math.round(canvas.width * s), dh = Math.round(canvas.height * s);
        ctx.drawImage(canvas, Math.round((tw - dw) / 2), Math.round((th - dh) / 2), dw, dh);
        this.bookTex.needsUpdate = true;
    }
    setBookThickness(gutterPct) {
        const sc = 0.55 + (gutterPct / 100) * 1.15;
        this.bookBlock.scale.y = sc;
        if (this.pageTop) this.pageTop.position.y = 0.28 + (0.20 * sc) / 2 + 0.004;
    }
    updateMonitor(patch) {
        if (patch.thumbCanvas) {
            const tc = document.createElement('canvas'); tc.width = 516; tc.height = 362;
            const ctx = tc.getContext('2d');
            ctx.fillStyle = '#1e293b'; ctx.fillRect(0, 0, tc.width, tc.height);
            const src = patch.thumbCanvas;
            const s = Math.min(tc.width / src.width, tc.height / src.height);
            const dw = Math.round(src.width * s), dh = Math.round(src.height * s);
            ctx.drawImage(src, Math.round((tc.width - dw) / 2), Math.round((tc.height - dh) / 2), dw, dh);
            this.monitorState.thumb = tc;
        }
        Object.keys(patch).forEach(k => { if (k !== 'thumbCanvas') this.monitorState[k] = patch[k]; });
        this.monitorDirty = true;
    }
    triggerPulse(colorHex = 0xfe8e14) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 10), new THREE.MeshBasicMaterial({ color: colorHex }));
        m.position.copy(this.cableCurve.getPointAt(0)); this.scene.add(m);
        this.pulses.push({ mesh: m, t: 0, dur: 0.44 });
    }
    animateScan() { return new Promise(resolve => { this.sweep = { t: 0, dur: 0.95, resolve }; }); }
    setCameraPreset(name) {
        const p = CAMERA_PRESETS[name]; if (!p) return;
        this.cameraTransition = { fromPos: this.camera.position.clone(), toPos: p.pos.clone(), fromTarget: this.controls.target.clone(), toTarget: p.target.clone(), t: 0 };
    }
    captureViewportPng() { if (this.monitorDirty) { this._drawMonitor(); this.monitorDirty = false; } this.renderer.render(this.scene, this.camera); return this.canvas.toDataURL('image/png'); }
    resize() { const p = this.canvas.parentElement; if (!p || this.disposed || this.contextLost) return; const w = p.clientWidth, h = p.clientHeight; if (w < 10 || h < 10) return; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }

    _animate() {
        if (this.disposed || this.contextLost) return;
        this.rafId = requestAnimationFrame(() => this._animate());
        const dt = Math.min(0.05, this.clock.getDelta());
        if (this.sweep) {
            this.sweep.t += dt / this.sweep.dur;
            this.scanPlane.position.z = -0.82 + Math.min(1, this.sweep.t) * 1.76;
            this.scanPlane.material.opacity = 0.85; this.laserLight.intensity = 2.6;
            if (this.sweep.t >= 1) {
                const done = this.sweep.resolve; this.sweep = null;
                this.scanPlane.material.opacity = 0; this.laserLight.intensity = 0.25;
                this.triggerPulse(0xfe8e14); done();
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
        catch (err) { console.error('[Legal Lab] WebGL render error:', err); this.contextLost = true; if (this.rafId !== null) { cancelAnimationFrame(this.rafId); this.rafId = null; } this.onContextLost(); }
    }
    dispose() { this.disposed = true; if (this.rafId !== null) cancelAnimationFrame(this.rafId); if (this._resizeObserver) this._resizeObserver.disconnect(); this.canvas.removeEventListener('webglcontextlost', this._handleContextLost, false); this.canvas.removeEventListener('webglcontextrestored', this._handleContextRestored, false); this.controls.dispose(); this.renderer.dispose(); }
}
