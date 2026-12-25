"use client";
/**
 * Ported from olivierlarose/creative-404 `src/components/Model.jsx`
 * (the real reference files, adapted to TypeScript + React 19).
 *
 * Loads the reference's actual glass-shard model
 * (`public/medias/shards.glb`, copied byte-for-byte), floats every
 * shard mesh with drei `Float`, refracts it with
 * `MeshTransmissionMaterial`, and renders the reference's 3D
 * typography ("404" + subtitle) with drei `Text`.
 *
 * Adaptations vs the original file:
 * - The leva dev-control panel is not shipped; its original default
 *   values (thickness 0.275, ior 1.8, chromaticAberration 0.75) are
 *   used directly as material props. Resolution is raised 300 -> 1024
 *   so the refraction stays crisp on large fullscreen displays, and
 *   envMapIntensity is lifted so the local environment gleams.
 * - The group is shifted up by 27% of the visible world height
 *   (computed from size/zoom: world height = px / zoom for the
 *   orthographic camera) from the exact centre, so FileFlow's
 *   bottom-anchored DOM copy never collides with the 3D "404" —
 *   on desktop or mobile. (viewport.height proved unreliable on
 *   first render in browser QA; size/zoom is exact and reactive.)
 * - The original pointed at `/fonts/PPNeueMontreal-Bold.otf`, which
 *   does not exist in the reference repo; the font file it actually
 *   ships (`PPNeueMontreal-Regular.ttf`, copied byte-for-byte) is used.
 * - The subtitle text is a prop so the billing route and the real
 *   404 route can share this scene ("The link is broken" is the
 *   reference's own subtitle).
 * - `reduced` zeroes the Float motion for prefers-reduced-motion.
 *
 * See components/billing/ATTRIBUTION.md for source + licence note.
 */
import {
  Float,
  MeshTransmissionMaterial,
  Text,
  useGLTF,
} from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import type { ReactElement } from "react";

const FONT_SRC = "/fonts/PPNeueMontreal-Regular.ttf";
const SHARDS_SRC = "/medias/shards.glb";

interface ShardMeshData {
  [key: string]: unknown;
}

interface GltfScene {
  nodes: { Scene: { children: ShardMeshData[] } };
}

export default function Model({
  subtitle,
  reduced = false,
}: {
  subtitle: string;
  reduced?: boolean;
}): ReactElement {
  const viewport = useThree((s) => s.viewport);
  const size = useThree((s) => s.size);
  const camera = useThree((s) => s.camera);
  const { nodes } = useGLTF(SHARDS_SRC) as unknown as GltfScene;

  const zoom = (camera as { zoom?: number }).zoom || 800;
  const up = (size.height / zoom) * 0.27;

  return (
    <group scale={viewport.width / 1.5} position={[0, up, 0]}>
      {nodes.Scene.children.map((mesh, i) => (
        <Mesh key={i} data={mesh} reduced={reduced} />
      ))}
      <Font subtitle={subtitle} />
    </group>
  );
}

function Font({ subtitle }: { subtitle: string }): ReactElement {
  const textOption = {
    color: "white",
    anchorX: "center",
    anchorY: "middle",
  } as const;
  return (
    <group>
      <Text font={FONT_SRC} position={[0, 0, -0.1]} fontSize={0.4} {...textOption}>404</Text>
      <Text font={FONT_SRC} position={[0, -0.15, -0.1]} fontSize={0.03} {...textOption}>
        {subtitle}
      </Text>
    </group>
  );
}

function Mesh({
  data,
  reduced,
}: {
  data: ShardMeshData;
  reduced: boolean;
}): ReactElement {
  return (
    <Float
      speed={reduced ? 0 : 1}
      rotationIntensity={reduced ? 0 : 1}
      floatIntensity={reduced ? 0 : 1}
    >
      <mesh {...(data as object)}>
        <MeshTransmissionMaterial
          roughness={0}
          transmission={0.99}
          thickness={0.275}
          ior={1.8}
          chromaticAberration={0.75}
          resolution={1024}
          envMapIntensity={1.6}
        />
      </mesh>
    </Float>
  );
}

// Same-origin asset: start fetching as soon as this module loads.
useGLTF.preload(SHARDS_SRC);
