import { EffectComposer, N8AO, SMAA, ToneMapping, SelectiveBloom } from '@react-three/postprocessing';
import { ToneMappingMode, BlendFunction } from 'postprocessing';
import { useStatusLights } from '../units/shared/statusLight';

// dev only: lets the look be compared live from the console (window.__tm.mode = 7)
const devRef = import.meta.env.DEV
  ? (e: unknown) => {
      if (e) (window as unknown as { __tm: unknown }).__tm = e;
    }
  : undefined;

export function Post({ quality }: { quality: 'high' | 'low' }) {
  const lights = useStatusLights();
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      <N8AO
        halfRes
        aoRadius={0.4}
        distanceFalloff={0.6}
        intensity={quality === 'high' ? 0.9 : 0.7}
        aoSamples={quality === 'high' ? 12 : 8}
        denoiseSamples={4}
        denoiseRadius={8}
        quality={quality === 'high' ? 'medium' : 'performance'}
      />
      <SelectiveBloom
        selection={lights}
        selectionLayer={11}
        intensity={0.9}
        luminanceThreshold={0.0}
        luminanceSmoothing={0.2}
        mipmapBlur
        radius={0.55}
        blendFunction={BlendFunction.ADD}
      />
      <ToneMapping ref={devRef} mode={ToneMappingMode.ACES_FILMIC} />
      <SMAA />
    </EffectComposer>
  );
}
