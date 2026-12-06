"use client";

import { useEffect, useRef, useState } from "react";

export type VaultPulseMode = "idle" | "scan" | "attack";

interface BoundOrderVault3DProps {
  selectedOrderId: string;
  order01Authorized: boolean;
  order02Authorized: boolean;
  externalPulse?: { mode: VaultPulseMode; nonce: number } | null;
  onTriggerRealAttack?: () => void;
}

export function BoundOrderVault3D({
  selectedOrderId,
  order01Authorized,
  order02Authorized,
  externalPulse,
}: BoundOrderVault3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [webglReady, setWebglReady] = useState(false);
  const [fallbackMode, setFallbackMode] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [hudEvent, setHudEvent] = useState<{
    mode: VaultPulseMode;
    label: string;
  }>({ mode: "idle", label: "ISOLATED VAULT NOMINAL" });

  // Live reactive refs for the animation loop (zero re-mounts on prop change)
  const stateRef = useRef({
    selectedOrderId,
    order01Authorized,
    order02Authorized,
    targetFocusAngle: selectedOrderId === "order-02" ? Math.PI * 0.55 : -Math.PI * 0.22,
    attackPulse: 0,
    scanPulse: 0,
    pointerX: 0,
    pointerY: 0,
    isDragging: false,
    dragStartX: 0,
    dragStartY: 0,
    userRotY: 0,
    userRotX: 0.14,
    velY: 0,
    velX: 0,
    visible: true,
  });

  useEffect(() => {
    stateRef.current.selectedOrderId = selectedOrderId;
    stateRef.current.order01Authorized = order01Authorized;
    stateRef.current.order02Authorized = order02Authorized;
    stateRef.current.targetFocusAngle =
      selectedOrderId === "order-02" ? Math.PI * 0.62 : -Math.PI * 0.24;
    // Trigger subtle confirmation scan sweep when user switches orders
    if (stateRef.current.scanPulse < 0.35) {
      stateRef.current.scanPulse = 0.55;
    }
  }, [selectedOrderId, order01Authorized, order02Authorized]);

  const firePulse = (mode: VaultPulseMode) => {
    if (mode === "attack") {
      stateRef.current.attackPulse = 1.0;
      stateRef.current.velY += 0.08;
      setHudEvent({
        mode: "attack",
        label: "ROGUE WRITE BLOCKED · EAC 0x4b27a133",
      });
      window.setTimeout(() => {
        setHudEvent((prev) =>
          prev.mode === "attack"
            ? { mode: "idle", label: "ISOLATED VAULT NOMINAL" }
            : prev
        );
      }, 3000);
    } else if (mode === "scan") {
      stateRef.current.scanPulse = 1.0;
      setHudEvent({
        mode: "scan",
        label: "3-SIGNAL TELEMETRY SWEEP ACTIVE",
      });
      window.setTimeout(() => {
        setHudEvent((prev) =>
          prev.mode === "scan"
            ? { mode: "idle", label: "ISOLATED VAULT NOMINAL" }
            : prev
        );
      }, 1900);
    }
  };

  useEffect(() => {
    if (!externalPulse || externalPulse.mode === "idle") return;
    firePulse(externalPulse.mode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalPulse?.nonce]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let disposed = false;
    let rafId = 0;
    let cleanupFn: (() => void) | null = null;

    async function initThree() {
      try {
        const THREE = await import("three");
        const { RoomEnvironment } = await import(
          "three/examples/jsm/environments/RoomEnvironment.js"
        );
        if (disposed || !container || !canvas) return;

        const renderer = new THREE.WebGLRenderer({
          canvas,
          antialias: true,
          alpha: true,
          powerPreference: "high-performance",
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.18;

        const scene = new THREE.Scene();
        const pmrem = new THREE.PMREMGenerator(renderer);
        const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        scene.environment = envTex;

        const camera = new THREE.PerspectiveCamera(35, 16 / 9, 0.1, 100);
        camera.position.set(0, 0.25, 7.0);

        // Studio PBR Lighting
        const ambient = new THREE.AmbientLight(0xdff5ec, 0.5);
        scene.add(ambient);

        const keyLight = new THREE.DirectionalLight(0xfffdf6, 2.2);
        keyLight.position.set(4, 5, 5);
        scene.add(keyLight);

        const emeraldRim = new THREE.PointLight(0x25c38c, 5.5, 14);
        emeraldRim.position.set(-3.2, 2.2, 2.5);
        scene.add(emeraldRim);

        const threatLight = new THREE.PointLight(0xf97066, 0, 14);
        threatLight.position.set(3.2, -1.2, 3.0);
        scene.add(threatLight);

        // Root Interactive Assembly
        const vaultRoot = new THREE.Group();
        scene.add(vaultRoot);

        // 1. Central ENSv2 Root Core (Machined Obsidian Icosahedron + Wireframe Cage)
        const coreGeo = new THREE.IcosahedronGeometry(0.76, 0);
        const coreMat = new THREE.MeshPhysicalMaterial({
          color: 0x162426,
          metalness: 0.88,
          roughness: 0.18,
          clearcoat: 1.0,
          clearcoatRoughness: 0.12,
          emissive: 0x0b7a54,
          emissiveIntensity: 0.32,
        });
        const coreMesh = new THREE.Mesh(coreGeo, coreMat);
        vaultRoot.add(coreMesh);

        const cageGeo = new THREE.IcosahedronGeometry(0.92, 0);
        const cageEdges = new THREE.EdgesGeometry(cageGeo);
        const cageMat = new THREE.LineBasicMaterial({
          color: 0x25c38c,
          transparent: true,
          opacity: 0.65,
        });
        const cageLines = new THREE.LineSegments(cageEdges, cageMat);
        vaultRoot.add(cageLines);

        // Inner luminous heart
        const heartGeo = new THREE.OctahedronGeometry(0.36, 0);
        const heartMat = new THREE.MeshBasicMaterial({
          color: 0x25c38c,
          transparent: true,
          opacity: 0.85,
        });
        const heartMesh = new THREE.Mesh(heartGeo, heartMat);
        vaultRoot.add(heartMesh);

        // 2. Outer Owner-Locked Containment Gimbal Ring (Brushed Titanium + 24 Precision Ticks)
        const outerGroup = new THREE.Group();
        vaultRoot.add(outerGroup);

        const outerRingGeo = new THREE.TorusGeometry(1.78, 0.055, 16, 72);
        const outerRingMat = new THREE.MeshPhysicalMaterial({
          color: 0x243336,
          metalness: 0.92,
          roughness: 0.22,
          clearcoat: 0.8,
          emissive: 0x0b7a54,
          emissiveIntensity: 0.08,
        });
        const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
        outerGroup.add(outerRing);

        // 24 precision machined radial lock ticks around outer ring
        const tickGeo = new THREE.BoxGeometry(0.03, 0.14, 0.06);
        const tickMat = new THREE.MeshStandardMaterial({
          color: 0x98b5ae,
          metalness: 0.85,
          roughness: 0.25,
        });
        for (let i = 0; i < 24; i++) {
          const a = (i / 24) * Math.PI * 2;
          const tick = new THREE.Mesh(tickGeo, tickMat);
          const r = 1.9;
          tick.position.set(Math.cos(a) * r, Math.sin(a) * r, 0);
          tick.rotation.z = a - Math.PI / 2;
          outerGroup.add(tick);
        }

        // 3. Middle 3-Signal AI Scanner Ring
        const midRingGeo = new THREE.TorusGeometry(1.42, 0.028, 12, 64);
        const midRingMat = new THREE.MeshStandardMaterial({
          color: 0xd4e2de,
          metalness: 0.9,
          roughness: 0.18,
          emissive: 0x25c38c,
          emissiveIntensity: 0.2,
        });
        const midRing = new THREE.Mesh(midRingGeo, midRingMat);
        midRing.rotation.x = Math.PI * 0.34;
        vaultRoot.add(midRing);

        // 4. Inner Emerald Cryptographic Halo
        const innerRingGeo = new THREE.TorusGeometry(1.12, 0.018, 12, 64);
        const innerRingMat = new THREE.MeshBasicMaterial({
          color: 0x25c38c,
          transparent: true,
          opacity: 0.72,
        });
        const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
        innerRing.rotation.y = Math.PI * 0.28;
        vaultRoot.add(innerRing);

        // 5. Twin Orbiting Subname Vault Chambers (order-01 & order-02)
        const createOrderSatellite = (orbitX: number, orbitY: number, orbitZ: number) => {
          const satGroup = new THREE.Group();
          satGroup.position.set(orbitX, orbitY, orbitZ);

          const prismGeo = new THREE.OctahedronGeometry(0.32, 0);
          const prismMat = new THREE.MeshPhysicalMaterial({
            color: 0x25c38c,
            metalness: 0.25,
            roughness: 0.12,
            transmission: 0.45,
            thickness: 0.6,
            clearcoat: 1.0,
            emissive: 0x0b7a54,
            emissiveIntensity: 0.65,
          });
          const prism = new THREE.Mesh(prismGeo, prismMat);
          satGroup.add(prism);

          const satHaloGeo = new THREE.TorusGeometry(0.46, 0.018, 10, 36);
          const satHaloMat = new THREE.MeshBasicMaterial({
            color: 0x25c38c,
            transparent: true,
            opacity: 0.7,
          });
          const satHalo = new THREE.Mesh(satHaloGeo, satHaloMat);
          satHalo.rotation.x = Math.PI * 0.42;
          satGroup.add(satHalo);

          // Glowing tether line from origin to satellite
          const tetherPoints = [
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(orbitX, orbitY, orbitZ),
          ];
          const tetherGeo = new THREE.BufferGeometry().setFromPoints(tetherPoints);
          const tetherMat = new THREE.LineBasicMaterial({
            color: 0x25c38c,
            transparent: true,
            opacity: 0.55,
          });
          const tether = new THREE.Line(tetherGeo, tetherMat);
          vaultRoot.add(tether);
          vaultRoot.add(satGroup);

          return { satGroup, prism, prismMat, satHalo, satHaloMat, tetherGeo, tetherMat };
        };

        const sat01 = createOrderSatellite(-1.88, 0.34, 0.72);
        const sat02 = createOrderSatellite(1.88, -0.28, -0.68);

        // 6. Kinetic Shockwave Ring (for Deflect Rogue Attack & 3-Signal Sweep)
        const pulseGeo = new THREE.TorusGeometry(1.0, 0.032, 12, 64);
        const pulseMat = new THREE.MeshBasicMaterial({
          color: 0x25c38c,
          transparent: true,
          opacity: 0,
        });
        const pulseRing = new THREE.Mesh(pulseGeo, pulseMat);
        vaultRoot.add(pulseRing);

        // 7. Ambient Precision Micro-Particles (85 crisp orbital motes)
        const particleCount = 85;
        const positions = new Float32Array(particleCount * 3);
        for (let i = 0; i < particleCount; i++) {
          const r = 2.1 + Math.random() * 1.9;
          const theta = Math.random() * Math.PI * 2;
          const phi = Math.acos(2 * Math.random() - 1);
          positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
          positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta) * 0.65;
          positions[i * 3 + 2] = r * Math.cos(phi);
        }
        const particleGeo = new THREE.BufferGeometry();
        particleGeo.setAttribute(
          "position",
          new THREE.BufferAttribute(positions, 3)
        );
        const particleMat = new THREE.PointsMaterial({
          color: 0x6ce3b7,
          size: 0.032,
          transparent: true,
          opacity: 0.55,
        });
        const particles = new THREE.Points(particleGeo, particleMat);
        scene.add(particles);

        // Resize handling
        const resize = () => {
          if (!container) return;
          const w = Math.max(container.clientWidth, 1);
          const h = Math.max(container.clientHeight, 1);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h, false);
        };
        resize();
        const ro = new ResizeObserver(resize);
        ro.observe(container);

        // Pause GPU when scrolled out of viewport
        const io = new IntersectionObserver(
          (entries) => {
            stateRef.current.visible = Boolean(entries[0]?.isIntersecting);
          },
          { threshold: 0.05 }
        );
        io.observe(container);

        setWebglReady(true);

        const startTimeMs = performance.now();
        let lastTimeMs = startTimeMs;
        const emeraldColor = new THREE.Color(0x25c38c);
        const emeraldEmissive = new THREE.Color(0x0b7a54);
        const crimsonColor = new THREE.Color(0xf97066);
        const crimsonEmissive = new THREE.Color(0xb42318);

        const renderFrame = () => {
          if (disposed) return;
          rafId = window.requestAnimationFrame(renderFrame);
          const nowMs = performance.now();
          const dt = Math.min((nowMs - lastTimeMs) / 1000, 0.05);
          lastTimeMs = nowMs;
          if (!stateRef.current.visible) return;

          const elapsed = (nowMs - startTimeMs) / 1000;
          const st = stateRef.current;

          // Smooth orbital velocity decay + gentle cursor parallax
          if (!st.isDragging) {
            st.velY *= 0.93;
            st.velX *= 0.93;
            st.userRotY += st.velY;
            st.userRotX += st.velX;
            // Gentle spring return on X pitch
            st.userRotX += (0.14 - st.userRotX) * 0.025;
          }

          const targetY =
            st.targetFocusAngle + st.userRotY + st.pointerX * 0.34;
          const targetX = st.userRotX - st.pointerY * 0.24;

          vaultRoot.rotation.y += (targetY - vaultRoot.rotation.y) * 0.075;
          vaultRoot.rotation.x += (targetX - vaultRoot.rotation.x) * 0.075;

          // Gyroscope continuous motion
          const speed = reducedMotion ? 0.08 : 1;
          coreMesh.rotation.y += dt * 0.32 * speed;
          coreMesh.rotation.x += dt * 0.14 * speed;
          cageLines.rotation.y -= dt * 0.22 * speed;
          cageLines.rotation.z += dt * 0.1 * speed;
          heartMesh.rotation.y += dt * 0.9 * speed;

          outerGroup.rotation.z += dt * 0.16 * speed;
          midRing.rotation.y += dt * (0.42 + st.scanPulse * 2.4) * speed;
          midRing.rotation.x = Math.PI * 0.34 + Math.sin(elapsed * 0.7) * 0.12;
          innerRing.rotation.z -= dt * (0.55 + st.scanPulse * 1.8) * speed;

          particles.rotation.y += dt * 0.045 * speed;

          // Live satellite animations & authorization states
          const updateSat = (
            sat: typeof sat01,
            baseAngle: number,
            isAuth: boolean,
            isSelected: boolean
          ) => {
            const orbitSpeed = isAuth ? 0.35 * speed : 0.03 * speed;
            const angle = baseAngle + elapsed * orbitSpeed;
            const radius = isSelected ? 1.98 : 1.78;
            const x = Math.cos(angle) * radius;
            const z = Math.sin(angle) * radius;
            const y = Math.sin(elapsed * 1.1 + baseAngle) * 0.26;

            sat.satGroup.position.set(x, y, z);
            sat.prism.rotation.y += dt * (isAuth ? 1.25 : 0.15) * speed;
            sat.prism.rotation.x += dt * 0.55 * speed;
            sat.satHalo.rotation.z += dt * (isSelected ? 1.6 : 0.6) * speed;

            const scaleTarget = isSelected ? 1.18 : 0.88;
            sat.satGroup.scale.lerp(
              new THREE.Vector3(scaleTarget, scaleTarget, scaleTarget),
              0.08
            );

            sat.prismMat.color.lerp(isAuth ? emeraldColor : crimsonColor, 0.1);
            sat.prismMat.emissive.lerp(
              isAuth ? emeraldEmissive : crimsonEmissive,
              0.1
            );
            sat.prismMat.emissiveIntensity = isSelected ? 0.95 : 0.45;
            sat.satHaloMat.color.copy(isAuth ? emeraldColor : crimsonColor);
            sat.satHaloMat.opacity = isSelected ? 0.92 : 0.38;

            // Update tether vertex to live satellite position
            const posAttr = sat.tetherGeo.attributes.position as InstanceType<
              typeof THREE.BufferAttribute
            >;
            posAttr.setXYZ(1, x, y, z);
            posAttr.needsUpdate = true;
            sat.tetherMat.color.copy(isAuth ? emeraldColor : crimsonColor);
            sat.tetherMat.opacity = isSelected ? 0.72 : 0.26;
          };

          updateSat(
            sat01,
            Math.PI * 0.85,
            st.order01Authorized,
            st.selectedOrderId === "order-01"
          );
          updateSat(
            sat02,
            -Math.PI * 0.15,
            st.order02Authorized,
            st.selectedOrderId === "order-02"
          );

          // Kinetic Shield Deflection Impulse (Rogue Attack)
          if (st.attackPulse > 0.005) {
            st.attackPulse = Math.max(0, st.attackPulse - dt * 0.45);
            const p = 1 - st.attackPulse;
            pulseRing.scale.setScalar(1.0 + p * 1.75);
            pulseRing.rotation.x = Math.PI * 0.12;
            pulseMat.color.copy(crimsonColor);
            pulseMat.opacity = st.attackPulse * 0.95;

            // Physical recoil shake on Owner Containment Ring
            const recoil = Math.sin(p * Math.PI * 6) * st.attackPulse * 0.09;
            vaultRoot.position.x = recoil;
            outerRingMat.emissive.copy(crimsonEmissive);
            outerRingMat.emissiveIntensity = 0.2 + st.attackPulse * 1.4;
            threatLight.intensity = st.attackPulse * 6.5;
          } else if (st.scanPulse > 0.005) {
            st.scanPulse = Math.max(0, st.scanPulse - dt * 0.85);
            const p = 1 - st.scanPulse;
            pulseRing.scale.setScalar(0.85 + p * 1.65);
            pulseRing.rotation.x = Math.PI * 0.5;
            pulseRing.position.y = -0.8 + p * 1.6;
            pulseMat.color.copy(emeraldColor);
            pulseMat.opacity = st.scanPulse * 0.85;
            vaultRoot.position.x = 0;
            outerRingMat.emissive.copy(emeraldEmissive);
            outerRingMat.emissiveIntensity = 0.1 + st.scanPulse * 0.55;
            threatLight.intensity = 0;
          } else {
            pulseMat.opacity = 0;
            pulseRing.position.y = 0;
            vaultRoot.position.x *= 0.85;
            outerRingMat.emissive.lerp(emeraldEmissive, 0.08);
            outerRingMat.emissiveIntensity = 0.08;
            threatLight.intensity = 0;
          }

          renderer.render(scene, camera);
        };

        renderFrame();

        cleanupFn = () => {
          window.cancelAnimationFrame(rafId);
          ro.disconnect();
          io.disconnect();
          pmrem.dispose();
          envTex.dispose();
          coreGeo.dispose();
          coreMat.dispose();
          cageGeo.dispose();
          cageEdges.dispose();
          cageMat.dispose();
          heartGeo.dispose();
          heartMat.dispose();
          outerRingGeo.dispose();
          outerRingMat.dispose();
          tickGeo.dispose();
          tickMat.dispose();
          midRingGeo.dispose();
          midRingMat.dispose();
          innerRingGeo.dispose();
          innerRingMat.dispose();
          pulseGeo.dispose();
          pulseMat.dispose();
          particleGeo.dispose();
          particleMat.dispose();
          renderer.dispose();
        };
      } catch {
        if (!disposed) {
          setFallbackMode(true);
        }
      }
    }

    void initThree();

    return () => {
      disposed = true;
      cleanupFn?.();
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    stateRef.current.pointerX = nx;
    stateRef.current.pointerY = ny;

    if (stateRef.current.isDragging) {
      const dx = e.clientX - stateRef.current.dragStartX;
      const dy = e.clientY - stateRef.current.dragStartY;
      stateRef.current.dragStartX = e.clientX;
      stateRef.current.dragStartY = e.clientY;
      stateRef.current.velY = dx * 0.008;
      stateRef.current.velX = dy * 0.006;
      stateRef.current.userRotY += dx * 0.011;
      stateRef.current.userRotX = Math.max(
        -0.75,
        Math.min(0.85, stateRef.current.userRotX + dy * 0.008)
      );
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    stateRef.current.isDragging = true;
    stateRef.current.dragStartX = e.clientX;
    stateRef.current.dragStartY = e.clientY;
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    stateRef.current.isDragging = false;
    setDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={() => {
        stateRef.current.pointerX = 0;
        stateRef.current.pointerY = 0;
        stateRef.current.isDragging = false;
        setDragging(false);
      }}
      className={`vault-viewport relative h-[245px] w-full select-none overflow-hidden bg-[#0E1718] sm:h-[268px] ${
        dragging ? "cursor-grabbing" : "cursor-grab"
      }`}
    >
      {/* Subtle Radial Telemetry Reticle Behind 3D Canvas */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            hudEvent.mode === "attack"
              ? "radial-gradient(circle at 50% 48%, rgba(249,112,102,0.22) 0%, rgba(14,23,24,0.2) 55%, #0B1213 100%)"
              : "radial-gradient(circle at 50% 48%, rgba(37,195,140,0.18) 0%, rgba(14,23,24,0.2) 56%, #0B1213 100%)",
          transition: "background 400ms ease",
        }}
      />

      {/* Precision SVG Architectural Reticle Overlay */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-25"
        viewBox="0 0 480 268"
        fill="none"
      >
        <circle
          cx="240"
          cy="132"
          r="94"
          stroke="#25C38C"
          strokeWidth="0.7"
          strokeDasharray="2 5"
        />
        <line x1="240" y1="16" x2="240" y2="34" stroke="#6CE3B7" strokeWidth="0.9" />
        <line x1="240" y1="230" x2="240" y2="248" stroke="#6CE3B7" strokeWidth="0.9" />
        <line x1="36" y1="132" x2="54" y2="132" stroke="#6CE3B7" strokeWidth="0.9" />
        <line x1="426" y1="132" x2="444" y2="132" stroke="#6CE3B7" strokeWidth="0.9" />
      </svg>

      {/* Real-Time WebGL PBR 3D Canvas */}
      {!fallbackMode && (
        <canvas
          ref={canvasRef}
          aria-label="Interactive 3D BoundOrder isolated subname vault"
          className={`relative z-10 h-full w-full transition-opacity duration-500 ${
            webglReady ? "opacity-100" : "opacity-0"
          }`}
        />
      )}

      {/* Clean Architectural Static SVG Fallback (shown before WebGL mounts or if unsupported) */}
      {(!webglReady || fallbackMode) && (
        <div
          aria-hidden="true"
          className="absolute inset-0 z-0 flex items-center justify-center"
        >
          <svg viewBox="0 0 240 240" className="h-44 w-44" fill="none">
            <circle cx="120" cy="120" r="82" stroke="#2C4244" strokeWidth="4" />
            <circle
              cx="120"
              cy="120"
              r="58"
              stroke="#25C38C"
              strokeWidth="1.5"
              strokeDasharray="4 4"
            />
            <polygon
              points="120,76 156,102 142,146 98,146 84,102"
              fill="#162426"
              stroke="#25C38C"
              strokeWidth="1.8"
            />
          </svg>
        </div>
      )}

      {/* Top HUD Telemetry Bar */}
      <div className="pointer-events-none absolute inset-x-3.5 top-3 z-20 flex items-center justify-between gap-2 font-mono text-[10px]">
        <span
          className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-semibold tracking-[0.06em] backdrop-blur-sm transition-colors ${
            hudEvent.mode === "attack"
              ? "border-[#F97066]/60 bg-[#3B1412]/80 text-[#FCA5A5]"
              : hudEvent.mode === "scan"
                ? "border-[#25C38C]/60 bg-[#0B2E22]/85 text-[#7AEBC2]"
                : "border-[#25C38C]/30 bg-[#0E1718]/75 text-[#B8D4CC]"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              hudEvent.mode === "attack"
                ? "animate-ping bg-[#F97066]"
                : "bg-[#25C38C]"
            }`}
          />
          {hudEvent.label}
        </span>

        <span className="hidden rounded border border-white/12 bg-[#0E1718]/70 px-2 py-0.5 text-[9px] uppercase tracking-[0.12em] text-[#9EB2B0] backdrop-blur-sm sm:inline-block">
          {dragging ? "360° Orbit Active" : "Drag to Orbit · 3D"}
        </span>
      </div>

      {/* Bottom Interactive Kinetic Controls (Instant Futuristic Feedback) */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute inset-x-3.5 bottom-3 z-20 flex flex-wrap items-center justify-between gap-2"
      >
        <div className="font-mono text-[10px] text-[#8FA5A2]">
          Focus:{" "}
          <span className="font-semibold text-white">{selectedOrderId}</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => firePulse("scan")}
            className="tactile-press rounded border border-[#25C38C]/40 bg-[#0F2A22]/90 px-2.5 py-1 font-mono text-[10px] font-semibold text-[#7AEBC2] backdrop-blur-sm transition hover:border-[#25C38C] hover:bg-[#133A2E]"
          >
            Pulse Scan
          </button>
          <button
            type="button"
            onClick={() => firePulse("attack")}
            className="tactile-press rounded border border-[#F97066]/45 bg-[#2E1312]/90 px-2.5 py-1 font-mono text-[10px] font-semibold text-[#FCA5A5] backdrop-blur-sm transition hover:border-[#F97066] hover:bg-[#441816]"
          >
            Deflect Attack
          </button>
        </div>
      </div>
    </div>
  );
}
