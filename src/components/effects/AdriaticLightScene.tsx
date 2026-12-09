import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { Color, ShaderMaterial } from "three";

const vertexShader = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;
const fragmentShader = `
varying vec2 vUv;
uniform float uTime;
uniform float uAspect;
uniform vec3 uPetrol;
uniform vec3 uSand;
uniform vec3 uPearl;
void main() {
  vec2 p = (vUv - .5) * vec2(uAspect, 1.0);
  float t = uTime * .34;
  float threads = 0.0;
  float glow = 0.0;
  float crest = .5 + .5 * sin(p.x * 1.32 - t * 1.55);
  for (int i = 0; i < 7; i++) {
    float f = float(i);
    float curve = .16 * sin(p.x * 1.7 + t + f * .17)
                + .045 * sin(p.x * 3.4 - t * .75 + f * .31)
                - .15 + f * .048;
    float d = abs(p.y - curve);
    float accent = 1.0 - step(.1, mod(f, 3.0));
    float softness = max(fwidth(p.y) * (1.45 + accent * .45), .0035);
    threads += exp(-pow(d / softness, 2.0)) * (.40 + accent * .16 + crest * .20);
    glow += exp(-d * 36.0) * (.040 + crest * .032);
  }
  float edge = smoothstep(0.0, .14, vUv.x) * smoothstep(0.0, .14, 1.0 - vUv.x);
  float vertical = smoothstep(0.0, .18, vUv.y) * smoothstep(0.0, .22, 1.0 - vUv.y);
  float quietCenter = .23 + .77 * smoothstep(.08, .31, abs(vUv.x - .5));
  float span = p.x / max(uAspect * .47, .6);
  float reach = exp(-(span * span * span * span));
  float alpha = clamp((threads + glow) * edge * vertical * quietCenter * reach, 0.0, .68);
  vec3 tint = mix(uPetrol, uSand, smoothstep(.14, .86, vUv.x + .11 * sin(t)));
  vec3 color = mix(tint, uPearl, .04 + .15 * crest);
  gl_FragColor = vec4(color, alpha);
  #include <colorspace_fragment>
}`;

function LightSurface({ active }: { active: boolean }) {
  const { size, invalidate } = useThree();
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
        uniforms: {
          uTime: { value: 0 },
          uAspect: { value: 1 },
          uPetrol: { value: new Color("#2d817d") },
          uSand: { value: new Color("#bb9967") },
          uPearl: { value: new Color("#e8eee4") },
        },
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => {
    const syncPalette = () => {
      const host = document.querySelector('.adriatic-light');
      if (!host) return;
      const style = getComputedStyle(host);
      const dark = document.documentElement.dataset.theme === 'dark';
      const colors = [
        ['uPetrol','--wave-teal','#2d817d'],
        ['uSand','--wave-sand','#bb9967'],
        ['uPearl','--wave-pearl','#e8eee4'],
      ];
      for (const [uniform,token,light] of colors) {
        const color = dark ? style.getPropertyValue(token).trim() : light;
        if (color) (material.uniforms[uniform].value as Color).set(color);
      }
      invalidate();
    };
    syncPalette();
    const observer = new MutationObserver(syncPalette);
    observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
    return () => observer.disconnect();
  }, [material,invalidate]);
  useEffect(() => {
    material.uniforms.uAspect.value = size.width / Math.max(size.height, 1);
    invalidate();
  }, [size.width, size.height, material, invalidate]);
  useFrame((_, delta) => {
    if (active) material.uniforms.uTime.value += Math.min(delta, 0.06);
  });
  useEffect(() => {
    if (!active) return;
    let timer: number;
    const next = () => {
      invalidate();
      timer = window.setTimeout(next, 1000 / 24);
    };
    next();
    return () => window.clearTimeout(timer);
  }, [active, invalidate]);
  return (
    <mesh material={material} frustumCulled={false}>
      <planeGeometry args={[2, 2]} />
    </mesh>
  );
}

export default function AdriaticLightScene({
  active,
  onReady,
}: {
  active: boolean;
  onReady: () => void;
}) {
  return (
    <Canvas
      className="adriatic-light-canvas"
      dpr={1}
      frameloop="demand"
      gl={{ alpha: true, antialias: false, powerPreference: "low-power" }}
      camera={{ position: [0, 0, 1] }}
      style={{ pointerEvents: "none" }}
      onCreated={onReady}
    >
      <LightSurface active={active} />
    </Canvas>
  );
}
