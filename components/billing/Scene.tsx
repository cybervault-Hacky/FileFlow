"use client";
/**
 * Ported from olivierlarose/creative-404 `src/components/Scene.jsx`
 * (the real reference file, adapted to TypeScript + React 19).
 *
 * An orthographic black Canvas (zoom 800, as in the original) holding
 * the glass shards + 3D "404" from Model.tsx, and one directional
 * light at the original position/intensity.
 *
 * Adaptation (verified in browser QA): the original city-preset
 * Environment downloads an HDR from a CDN at runtime. When that
 * fetch is blocked/offline it fails (observed in QA: the HDR fetch
 * rejected), leaving the transmission shards near-black and logging
 * a page error. It is
 * replaced here with an equivalent LOCAL environment — drei
 * `Environment` + `Lightformer` panels rendered into an env map on
 * the device — so the shards get the same city-light reflections and
 * refractions with zero network dependency and no console errors.
 *
 * See components/billing/ATTRIBUTION.md for source + licence note.
 */
import { Environment, Lightformer } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { Suspense, type ReactElement } from "react";
import Model from "./Model";

export default function Scene({
  subtitle,
  reduced = false,
}: {
  subtitle: string;
  reduced?: boolean;
}): ReactElement {
  return (
    <Canvas
      orthographic
      style={{ background: "black" }}
      camera={{ position: [0, 0, 1], zoom: 800 }}
      dpr={[1, 1.75]}
      gl={{ antialias: true }}
    >
      <Suspense fallback={null}>
        <Model subtitle={subtitle} reduced={reduced} />
      </Suspense>
      <directionalLight intensity={3} position={[0, 0.1, 1]} />
      <Environment resolution={256}>
        <group rotation={[-Math.PI / 3, 0, 1]}>
          <Lightformer form="circle" intensity={10} position={[0, 5, -9]} scale={2} />
          <Lightformer
            form="rect"
            intensity={4}
            position={[-5, 1, -1]}
            scale={[3, 2]}
            color="#9db9ff"
          />
          <Lightformer
            form="rect"
            intensity={4}
            position={[5, -1, -1]}
            scale={[3, 2]}
            color="#ffffff"
          />
          <Lightformer
            form="rect"
            intensity={3}
            position={[0, -5, 0]}
            scale={[5, 3]}
            color="#8e4ec6"
          />
          <Lightformer
            form="circle"
            intensity={6}
            position={[5, 5, -9]}
            scale={1.5}
            color="#38bdf8"
          />
        </group>
      </Environment>
    </Canvas>
  );
}
