"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";

type ButterflyProps = {
  reducedMotion: boolean;
};

function createLineGeometry(points: Array<[number, number, number]>) {
  return new THREE.BufferGeometry().setFromPoints(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
}

function createSegmentGeometry(points: Array<[number, number, number]>) {
  const segments = points.slice(1).flatMap((point, index) => [points[index], point]);
  return createLineGeometry(segments);
}

function createWingGeometry(direction: 1 | -1) {
  const points: THREE.Vector3[] = [];
  const addCurve = (start: THREE.Vector3, controlA: THREE.Vector3, controlB: THREE.Vector3, end: THREE.Vector3) => {
    for (let index = 0; index < 18; index += 1) {
      const progress = index / 18;
      const inverse = 1 - progress;
      points.push(
        new THREE.Vector3(
          inverse ** 3 * start.x + 3 * inverse ** 2 * progress * controlA.x + 3 * inverse * progress ** 2 * controlB.x + progress ** 3 * end.x,
          inverse ** 3 * start.y + 3 * inverse ** 2 * progress * controlA.y + 3 * inverse * progress ** 2 * controlB.y + progress ** 3 * end.y,
          0
        )
      );
    }
  };

  addCurve(
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(direction * 0.28, 0.04, 0),
    new THREE.Vector3(direction * 0.86, 0.18, 0),
    new THREE.Vector3(direction * 1.08, 0.72, 0)
  );
  addCurve(
    new THREE.Vector3(direction * 1.08, 0.72, 0),
    new THREE.Vector3(direction * 1.25, 1.12, 0),
    new THREE.Vector3(direction * 1.08, 1.64, 0),
    new THREE.Vector3(direction * 0.7, 1.86, 0)
  );
  addCurve(
    new THREE.Vector3(direction * 0.7, 1.86, 0),
    new THREE.Vector3(direction * 0.32, 1.8, 0),
    new THREE.Vector3(direction * 0.06, 1.32, 0),
    new THREE.Vector3(direction * 0.02, 0.74, 0)
  );
  addCurve(
    new THREE.Vector3(direction * 0.02, 0.74, 0),
    new THREE.Vector3(direction * 0.01, 0.36, 0),
    new THREE.Vector3(direction * 0.01, 0.12, 0),
    new THREE.Vector3(0, 0, 0)
  );

  return new THREE.BufferGeometry().setFromPoints(points);
}

function createEllipseGeometry(radiusX: number, radiusY: number, centerY: number, z: number) {
  const points = Array.from({ length: 32 }, (_, index) => {
    const angle = (index / 32) * Math.PI * 2;
    return new THREE.Vector3(Math.cos(angle) * radiusX, centerY + Math.sin(angle) * radiusY, z);
  });

  return new THREE.BufferGeometry().setFromPoints(points);
}

function Butterfly({ reducedMotion }: ButterflyProps) {
  const butterfly = useRef<THREE.Group>(null);
  const leftWing = useRef<THREE.Group>(null);
  const rightWing = useRef<THREE.Group>(null);
  const leftWingGeometry = useMemo(() => createWingGeometry(-1), []);
  const rightWingGeometry = useMemo(() => createWingGeometry(1), []);
  const leftWingVein = useMemo(() => createSegmentGeometry([[0, 0.12, 0.03], [-0.34, 0.72, 0.03], [-0.78, 1.48, 0.03]]), []);
  const rightWingVein = useMemo(() => createSegmentGeometry([[0, 0.12, 0.03], [0.34, 0.72, 0.03], [0.78, 1.48, 0.03]]), []);
  const abdomenGeometry = useMemo(() => createEllipseGeometry(0.1, 0.4, -0.08, 0.18), []);
  const headGeometry = useMemo(() => createEllipseGeometry(0.13, 0.13, 0.28, 0.2), []);
  const leftAntenna = useMemo(() => createSegmentGeometry([[-0.06, 0.38, 0.22], [-0.13, 0.56, 0.22], [-0.16, 0.68, 0.22]]), []);
  const rightAntenna = useMemo(() => createSegmentGeometry([[0.06, 0.38, 0.22], [0.13, 0.56, 0.22], [0.16, 0.68, 0.22]]), []);

  useFrame(({ clock }) => {
    if (!butterfly.current || !leftWing.current || !rightWing.current) return;

    const time = clock.getElapsedTime();
    const flap = reducedMotion ? 0.08 : Math.sin(time * 7.5) * 0.32;

    leftWing.current.rotation.x = -0.18 - flap;
    rightWing.current.rotation.x = 0.18 + flap;

    if (!reducedMotion) {
      butterfly.current.position.x = Math.sin(time * 0.42) * 0.7;
      butterfly.current.position.y = Math.sin(time * 0.72) * 0.18 + 0.12;
      butterfly.current.position.z = Math.cos(time * 0.34) * 0.18;
      butterfly.current.rotation.y = Math.sin(time * 0.6) * 0.14;
      butterfly.current.rotation.z = Math.sin(time * 0.48) * 0.06;
    }
  });

  return (
    <group ref={butterfly} scale={0.92} rotation={[0.02, -0.1, -0.04]}>
      <group ref={leftWing} position={[-0.04, 0.08, 0]}>
        <lineLoop geometry={leftWingGeometry}>
          <lineBasicMaterial color="#742c47" opacity={0.95} transparent />
        </lineLoop>
        <lineSegments geometry={leftWingVein}>
          <lineBasicMaterial color="#d4b48c" opacity={0.85} transparent />
        </lineSegments>
      </group>

      <group ref={rightWing} position={[0.04, 0.08, 0]}>
        <lineLoop geometry={rightWingGeometry}>
          <lineBasicMaterial color="#742c47" opacity={0.95} transparent />
        </lineLoop>
        <lineSegments geometry={rightWingVein}>
          <lineBasicMaterial color="#d4b48c" opacity={0.85} transparent />
        </lineSegments>
      </group>

      <lineLoop geometry={abdomenGeometry}>
        <lineBasicMaterial color="#2b2528" opacity={0.95} transparent />
      </lineLoop>
      <lineLoop geometry={headGeometry}>
        <lineBasicMaterial color="#3d1728" opacity={0.95} transparent />
      </lineLoop>
      <lineSegments geometry={leftAntenna}>
        <lineBasicMaterial color="#5a1e2d" opacity={0.95} transparent />
      </lineSegments>
      <lineSegments geometry={rightAntenna}>
        <lineBasicMaterial color="#5a1e2d" opacity={0.95} transparent />
      </lineSegments>
    </group>
  );
}

export function ButterflyScene() {
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotionPreference = () => setReducedMotion(mediaQuery.matches);

    updateMotionPreference();
    mediaQuery.addEventListener("change", updateMotionPreference);

    return () => mediaQuery.removeEventListener("change", updateMotionPreference);
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-0 overflow-hidden rounded-[32px]">
      <Canvas
        camera={{ fov: 35, position: [0, 0, 7] }}
        dpr={[1, 1.5]}
        gl={{ alpha: true, antialias: true }}
      >
        <Butterfly reducedMotion={reducedMotion} />
      </Canvas>
    </div>
  );
}
