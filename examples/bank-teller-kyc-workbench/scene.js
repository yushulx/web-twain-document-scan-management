/*
 * Procedural 3D Bank Teller Flatbed Scanner & KYC Workstation Scene.
 *
 * Physical realism: documents stay placed on the A4 glass platen while a
 * hinged scanner lid opens/closes (or stays half-open to cast dark borders),
 * a glowing CCD optical bar sweeps underneath the glass, and digital data
 * pulses race across the USB-3 cable to the 3D Teller Monitor.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const CAMERA_PRESETS = {
    overview: { pos: new THREE.Vector3(0.45, 4.15, 6.70), target: new THREE.Vector3(0.25, 0.72, 0.0) },
    platen: { pos: new THREE.Vector3(-1.35, 3.35, 2.35), target: new THREE.Vector3(-1.35, 0.45, 0.12) },
    monitor: { pos: new THREE.Vector3(1.55, 1.65, 3.30), target: new THREE.Vector3(2.15, 1.32, -0.25) }
};

function makeDeskTexture() {
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 1024;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#1d2633';
    ctx.fillRect(0, 0, 1024, 1024);
    ctx.strokeStyle = 'rgba(148,163,184,0.08)';
    for (let i = 0; i <= 1024; i += 32) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 1024); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(1024, i); ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 2);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

export class BankFlatbedScene {
    constructor(canvas, options = {}) {
        this.canvas = canvas;
        this.onContextLost = typeof options.onContextLost === 'function' ? options.onContextLost : () => {};
        this.onContextRestored = typeof options.onContextRestored === 'function' ? options.onContextRestored : () => {};
        this.disposed = false;
        this.contextLost = false;
        this.rafId = null;
        this.clock = new THREE.Clock();
        this.cameraTransition = null;
        this.pulses = [];
        this.scanSweep = null;
        this.targetLidAngle = 0.92; // open enough to clearly see documents on glass
        this.currentLidAngle = 0.92;

        this.monitorState = {
            connected: false,
            docTitle: 'ID Card (Front + Back)',
            redactedCount: 0,
            cropped: false,
            deskewed: false,
            sizes: { rgb: 0, gray: 0, bw: 0 },
            thumb: null,
            encrypted: false,
            ticker: 'Place document on A4 glass platen and click Scan Flatbed.'
        };
        this.monitorDirty = false;

        this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.12;
        this._handleContextLost = (ev) => { ev.preventDefault(); this.contextLost = true; if (this.rafId !== null) { cancelAnimationFrame(this.rafId); this.rafId = null; } this.onContextLost(); };
        this._handleContextRestored = () => { if (this.disposed) return; this.contextLost = false; [this.platenTex, this.monitorTex].forEach(t => { if (t) t.needsUpdate = true; }); this.monitorDirty = true; this.resize(); this.onContextRestored(); this._animate(); };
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
        this.controls.minDistance = 2.0;
        this.controls.maxDistance = 13.5;
        this.controls.maxPolarAngle = Math.PI * 0.485;
        this.controls.addEventListener('start', () => { this.cameraTransition = null; });

        this._buildLights();
        this._buildEnvironment();
        this._buildFlatbed();
        this._buildMonitor();
        this._buildCable();
        this._drawMonitor();

        this.resize();
        if (typeof ResizeObserver === 'function' && canvas.parentElement) { this._resizeObserver = new ResizeObserver(() => this.resize()); this._resizeObserver.observe(canvas.parentElement); }
        this._animate();
    }

    _buildLights() {
        this.scene.add(new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.95));
        const key = new THREE.DirectionalLight(0xfff7ed, 2.0);
        key.position.set(4.5, 8.5, 5.5);
        key.castShadow = true;
        key.shadow.mapSize.set(1024, 1024);
        this.scene.add(key);
        const rim = new THREE.DirectionalLight(0x38bdf8, 0.85);
        rim.position.set(-5.5, 4.0, -5.0);
        this.scene.add(rim);

        this.ccdLight = new THREE.PointLight(0x22d3ee, 0, 3.0);
        this.ccdLight.position.set(-1.35, 0.55, 0.12);
        this.scene.add(this.ccdLight);
    }

    _buildEnvironment() {
        const desk = new THREE.Mesh(
            new THREE.BoxGeometry(14.5, 0.32, 7.6),
            new THREE.MeshStandardMaterial({ map: makeDeskTexture(), roughness: 0.78, metalness: 0.08 })
        );
        desk.position.set(0.2, -0.16, 0.25);
        desk.receiveShadow = true;
        this.scene.add(desk);

        const wall = new THREE.Mesh(
            new THREE.PlaneGeometry(30, 12),
            new THREE.MeshStandardMaterial({ color: 0x111a2b, roughness: 0.95 })
        );
        wall.position.set(0.2, 5.2, -3.5);
        this.scene.add(wall);
    }

    _buildFlatbed() {
        this.flatbedGroup = new THREE.Group();
        this.flatbedGroup.position.set(-1.35, 0, 0.12);
        this.scene.add(this.flatbedGroup);

        const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1e2532, roughness: 0.42, metalness: 0.35 });
        const trimMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.30, metalness: 0.75 });
        const orangeMat = new THREE.MeshStandardMaterial({ color: 0xfe8e14, roughness: 0.35 });

        // Flatbed scanner chassis
        const base = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.44, 3.25), bodyMat);
        base.position.set(0, 0.22, 0);
        base.castShadow = true;
        base.receiveShadow = true;
        this.flatbedGroup.add(base);

        // Front control strip & brand accent
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.05, 0.03), orangeMat);
        stripe.position.set(0, 0.26, 1.63);
        this.flatbedGroup.add(stripe);

        const bezel = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.04, 3.06), trimMat);
        bezel.position.set(0, 0.45, 0);
        this.flatbedGroup.add(bezel);

        // Dark optical cavity beneath glass
        const cavity = new THREE.Mesh(
            new THREE.PlaneGeometry(2.04, 2.66),
            new THREE.MeshBasicMaterial({ color: 0x0b1220 })
        );
        cavity.rotation.x = -Math.PI / 2;
        cavity.position.set(0, 0.455, 0);
        this.flatbedGroup.add(cavity);

        // Sweeping CCD scan bar under the glass
        this.ccdBarMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x22d3ee, emissiveIntensity: 0.25 });
        this.ccdBar = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.04, 0.08), this.ccdBarMat);
        this.ccdBar.position.set(0, 0.468, -1.24);
        this.flatbedGroup.add(this.ccdBar);

        // Placed document preview texture on A4 glass platen (fixed backing canvas for instant r188 updates)
        this.platenCanvas = document.createElement('canvas');
        this.platenCanvas.width = 850; this.platenCanvas.height = 1100;
        const dctx = this.platenCanvas.getContext('2d');
        dctx.fillStyle = '#ffffff'; dctx.fillRect(0, 0, 850, 1100);
        this.platenTex = new THREE.CanvasTexture(this.platenCanvas);
        this.platenTex.colorSpace = THREE.SRGBColorSpace;
        this.platenTex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
        this.platenDoc = new THREE.Mesh(
            new THREE.PlaneGeometry(1.98, 2.56),
            new THREE.MeshBasicMaterial({ map: this.platenTex, side: THREE.DoubleSide })
        );
        this.platenDoc.rotation.x = -Math.PI / 2;
        this.platenDoc.position.set(0, 0.482, 0);
        this.flatbedGroup.add(this.platenDoc);

        // Subtle clear glass plate on top
        const glass = new THREE.Mesh(
            new THREE.PlaneGeometry(2.08, 2.68),
            new THREE.MeshPhysicalMaterial({ color: 0xdbeafe, transparent: true, opacity: 0.05, roughness: 0.08, clearcoat: 0.35, depthWrite: false })
        );
        glass.rotation.x = -Math.PI / 2;
        glass.position.set(0, 0.488, 0);
        this.flatbedGroup.add(glass);

        // Hinged scanner lid pivoting around rear edge
        this.lidPivot = new THREE.Group();
        this.lidPivot.position.set(0, 0.46, -1.56);
        this.flatbedGroup.add(this.lidPivot);

        const lid = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.12, 3.16), bodyMat);
        lid.position.set(0, 0.06, 1.58);
        lid.castShadow = true;
        this.lidPivot.add(lid);

        const lidPad = new THREE.Mesh(
            new THREE.PlaneGeometry(2.06, 2.66),
            new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.92 })
        );
        lidPad.rotation.x = Math.PI / 2;
        lidPad.position.set(0, -0.002, 1.58);
        this.lidPivot.add(lidPad);

        this.lidPivot.rotation.x = -this.currentLidAngle;
    }

    _buildMonitor() {
        this.monitorGroup = new THREE.Group();
        this.monitorGroup.position.set(2.15, 0, -0.25);
        this.monitorGroup.rotation.y = -0.24;
        this.scene.add(this.monitorGroup);

        const darkMat = new THREE.MeshStandardMaterial({ color: 0x18202d, roughness: 0.44, metalness: 0.35 });
        const aluMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.30, metalness: 0.72 });

        const base = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.06, 0.78), aluMat);
        base.position.set(0, 0.03, -0.10);
        base.castShadow = true; base.receiveShadow = true;
        this.monitorGroup.add(base);

        const neck = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.15, 0.10), aluMat);
        neck.position.set(0, 0.60, -0.26);
        neck.castShadow = true;
        this.monitorGroup.add(neck);

        const bezel = new THREE.Mesh(new THREE.BoxGeometry(3.42, 2.12, 0.09), darkMat);
        bezel.position.set(0, 1.44, -0.14);
        bezel.castShadow = true;
        this.monitorGroup.add(bezel);

        this.monitorCanvas = document.createElement('canvas');
        this.monitorCanvas.width = 1024;
        this.monitorCanvas.height = 620;
        this.monitorTex = new THREE.CanvasTexture(this.monitorCanvas);
        this.monitorTex.colorSpace = THREE.SRGBColorSpace;
        this.monitorTex.minFilter = THREE.LinearFilter;
        this.monitorTex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
        const screen = new THREE.Mesh(new THREE.PlaneGeometry(3.24, 1.96), new THREE.MeshBasicMaterial({ map: this.monitorTex }));
        screen.position.set(0, 1.46, -0.092);
        this.monitorGroup.add(screen);
    }

    _buildCable() {
        this.cableCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(-0.08, 0.24, -0.45),
            new THREE.Vector3(0.45, 0.04, -0.58),
            new THREE.Vector3(1.25, 0.04, -0.78),
            new THREE.Vector3(2.12, 0.72, -0.58)
        ]);
        const cable = new THREE.Mesh(
            new THREE.TubeGeometry(this.cableCurve, 32, 0.028, 10, false),
            new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55 })
        );
        this.scene.add(cable);
    }

    _drawMonitor() {
        const c = this.monitorCanvas;
        const ctx = c.getContext('2d');
        const st = this.monitorState;

        ctx.fillStyle = '#0b1220'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.fillStyle = '#111c30'; ctx.fillRect(0, 0, c.width, 62);
        ctx.fillStyle = '#fe8e14'; ctx.fillRect(0, 60, c.width, 3);

        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 23px "Open Sans", Arial, sans-serif';
        ctx.fillText('BANK TELLER KYC WORKBENCH', 24, 39);

        ctx.fillStyle = st.connected ? '#10b981' : '#f59e0b';
        roundRect(ctx, 415, 17, 176, 28, 14); ctx.fill();
        ctx.fillStyle = '#082018';
        ctx.font = 'bold 14px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(st.connected ? 'DWT 19.5.2 LIVE' : 'PREVIEW MODE', 503, 36);
        ctx.textAlign = 'left';

        // Left thumbnail preview
        roundRect(ctx, 24, 86, 330, 468, 10);
        ctx.fillStyle = '#131f33'; ctx.fill();
        ctx.strokeStyle = '#25344f'; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 14px Consolas, monospace';
        ctx.fillText('CAPTURED PLATEN IMAGE', 42, 116);
        if (st.thumb) {
            ctx.drawImage(st.thumb, 46, 134, 286, 370);
        } else {
            ctx.fillStyle = '#475569'; ctx.font = '15px Arial, sans-serif';
            ctx.fillText('Awaiting flatbed scan…', 90, 320);
        }
        ctx.fillStyle = '#e2e8f0'; ctx.font = 'bold 13px Consolas, monospace';
        ctx.fillText(String(st.docTitle).slice(0, 28), 42, 534);

        // Right panel: Security & Bit-Depth bars
        roundRect(ctx, 378, 86, 622, 232, 10);
        ctx.fillStyle = '#131f33'; ctx.fill(); ctx.strokeStyle = '#25344f'; ctx.stroke();
        ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 14px Consolas, monospace';
        ctx.fillText('KYC SECURITY & PERMANENT REDACTION CHECKLIST', 400, 116);

        const checks = [
            ['Auto-Deskew (GetSkewAngle)', st.deskewed ? 'COMPLETE' : 'PENDING', st.deskewed ? '#10b981' : '#64748b'],
            ['Glass Border Trim (Crop)', st.cropped ? 'TRIMMED' : 'FULL A4', st.cropped ? '#10b981' : '#64748b'],
            ['Permanent PII Erase()', st.redactedCount > 0 ? `${st.redactedCount} ZONE(S)` : 'NONE', st.redactedCount > 0 ? '#ef4444' : '#64748b'],
            ['AES-256-GCM Envelope', st.encrypted ? 'SEALED' : 'UNSEALED', st.encrypted ? '#38bdf8' : '#64748b']
        ];
        checks.forEach(([label, val, col], i) => {
            const ry = 152 + i * 38;
            ctx.fillStyle = '#e2e8f0'; ctx.font = '600 17px "Open Sans", Arial, sans-serif';
            ctx.fillText(label, 402, ry);
            ctx.fillStyle = col;
            roundRect(ctx, 790, ry - 20, 180, 28, 6); ctx.fill();
            ctx.fillStyle = '#0f172a'; ctx.font = 'bold 13px Consolas, monospace'; ctx.textAlign = 'center';
            ctx.fillText(val, 880, ry - 1);
            ctx.textAlign = 'left';
        });

        // Bottom right: real bit-depth file size bars
        roundRect(ctx, 378, 336, 622, 218, 10);
        ctx.fillStyle = '#131f33'; ctx.fill(); ctx.strokeStyle = '#25344f'; ctx.stroke();
        ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 14px Consolas, monospace';
        ctx.fillText('BIT-DEPTH FILE SIZE COMPARISON (BYTES)', 400, 366);

        const maxBytes = Math.max(1, st.sizes.rgb, st.sizes.gray, st.sizes.bw);
        [
            ['RGB 24-bit', st.sizes.rgb, '#3b82f6'],
            ['Gray 8-bit', st.sizes.gray, '#0f9b8e'],
            ['B&W 1-bit', st.sizes.bw, '#fe8e14']
        ].forEach(([lbl, bytes, col], i) => {
            const y = 404 + i * 48;
            ctx.fillStyle = '#cbd5e1'; ctx.font = 'bold 14px Consolas, monospace';
            ctx.fillText(lbl, 402, y + 18);
            const bw = bytes > 0 ? Math.max(18, (bytes / maxBytes) * 320) : 0;
            ctx.fillStyle = '#1e293b'; ctx.fillRect(520, y, 320, 26);
            if (bw) { ctx.fillStyle = col; ctx.fillRect(520, y, bw, 26); }
            ctx.fillStyle = '#f8fafc'; ctx.textAlign = 'right';
            ctx.fillText(bytes > 0 ? `${(bytes / 1024).toFixed(1)} KB` : '—', 974, y + 18);
            ctx.textAlign = 'left';
        });

        ctx.fillStyle = '#0f172a'; ctx.fillRect(0, c.height - 44, c.width, 44);
        ctx.fillStyle = '#cbd5e1'; ctx.font = '13px Consolas, monospace';
        ctx.fillText(String(st.ticker).slice(0, 72), 24, c.height - 17);
        ctx.fillStyle = '#5eead4'; ctx.textAlign = 'right';
        ctx.fillText('LOCAL 127.0.0.1 · PIXEL ERASE', c.width - 24, c.height - 17);
        ctx.textAlign = 'left';

        this.monitorTex.needsUpdate = true;
    }

    setLidOpen(halfOpen) {
        this.targetLidAngle = halfOpen ? 0.56 : 0.96;
    }

    setPlatenCanvas(canvas) {
        if (!canvas || !this.platenCanvas) return;
        const ctx = this.platenCanvas.getContext('2d');
        ctx.clearRect(0, 0, this.platenCanvas.width, this.platenCanvas.height);
        ctx.drawImage(canvas, 0, 0, this.platenCanvas.width, this.platenCanvas.height);
        this.platenTex.needsUpdate = true;
    }

    updateMonitor(patch) {
        if (patch.thumbCanvas) {
            const tc = document.createElement('canvas');
            tc.width = 286; tc.height = 370;
            tc.getContext('2d').drawImage(patch.thumbCanvas, 0, 0, 286, 370);
            this.monitorState.thumb = tc;
        }
        Object.keys(patch).forEach(k => {
            if (k !== 'thumbCanvas') this.monitorState[k] = patch[k];
        });
        this.monitorDirty = true;
    }

    triggerDataPulse(colorHex = 0x22d3ee) {
        const mesh = new THREE.Mesh(
            new THREE.SphereGeometry(0.056, 12, 12),
            new THREE.MeshBasicMaterial({ color: colorHex })
        );
        mesh.position.copy(this.cableCurve.getPointAt(0));
        this.scene.add(mesh);
        this.pulses.push({ mesh, t: 0, dur: 0.42 });
    }

    animateScanSweep() {
        return new Promise((resolve) => {
            this.scanSweep = { t: 0, dur: 1.05, resolve };
        });
    }

    setCameraPreset(name) {
        const target = CAMERA_PRESETS[name];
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
        if (this.monitorDirty) { this._drawMonitor(); this.monitorDirty = false; }
        this.renderer.render(this.scene, this.camera);
        return this.canvas.toDataURL('image/png');
    }

    resize() {
        const p = this.canvas.parentElement;
        if (!p || this.disposed || this.contextLost) return;
        const w = p.clientWidth, h = p.clientHeight;
        if (w < 10 || h < 10) return;
        this.renderer.setSize(w, h, false);
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
    }

    _animate() {
        if (this.disposed || this.contextLost) return;
        this.rafId = requestAnimationFrame(() => this._animate());
        const dt = Math.min(0.05, this.clock.getDelta());

        this.currentLidAngle += (this.targetLidAngle - this.currentLidAngle) * Math.min(1, dt * 6);
        this.lidPivot.rotation.x = -this.currentLidAngle;

        if (this.scanSweep) {
            this.scanSweep.t += dt / this.scanSweep.dur;
            const z = -1.24 + Math.min(1, this.scanSweep.t) * 2.48;
            this.ccdBar.position.z = z;
            this.ccdLight.position.z = 0.12 + z;
            this.ccdBarMat.emissiveIntensity = 3.2;
            this.ccdLight.intensity = 2.6;
            if (this.scanSweep.t >= 1) {
                const done = this.scanSweep.resolve;
                this.scanSweep = null;
                this.ccdBarMat.emissiveIntensity = 0.25;
                this.ccdLight.intensity = 0;
                this.triggerDataPulse(0x22d3ee);
                done();
            }
        }

        for (let i = this.pulses.length - 1; i >= 0; i--) {
            const p = this.pulses[i];
            p.t += dt / p.dur;
            if (p.t >= 1) {
                this.scene.remove(p.mesh); p.mesh.geometry.dispose(); p.mesh.material.dispose();
                this.pulses.splice(i, 1);
            } else {
                p.mesh.position.copy(this.cableCurve.getPointAt(p.t));
            }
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
        catch (err) { console.error('[Bank KYC] WebGL render error:', err); this.contextLost = true; if (this.rafId !== null) { cancelAnimationFrame(this.rafId); this.rafId = null; } this.onContextLost(); }
    }

    dispose() {
        this.disposed = true;
        if (this.rafId !== null) cancelAnimationFrame(this.rafId);
        if (this._resizeObserver) this._resizeObserver.disconnect();
        this.canvas.removeEventListener('webglcontextlost', this._handleContextLost, false);
        this.canvas.removeEventListener('webglcontextrestored', this._handleContextRestored, false);
        this.controls.dispose();
        this.renderer.dispose();
    }
}
