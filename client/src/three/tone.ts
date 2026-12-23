import * as THREE from 'three';

/** A film curve that keeps lac reds and turmeric yellows rich without burning them: AgX with a fuller look. */
let done = false;
export function installTone(): void {
  if (done) return; done = true;
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\( vec3 color \) \{ return color; \}/, /* glsl */`
vec3 tmContrast(vec3 x){vec3 x2=x*x,x4=x2*x2;return 15.5*x4*x2-40.14*x4*x+31.96*x4-6.868*x2*x+.4298*x2+.1191*x-.00232;}
vec3 CustomToneMapping(vec3 color){
  const mat3 IN=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
  const mat3 OUT=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);
  color*=toneMappingExposure;color=IN*color;color=clamp((log2(max(color,1e-10))+12.47393)/16.500069,0.,1.);color=tmContrast(color);
  color=pow(max(color,0.),vec3(1.24));float l=dot(color,vec3(.2126,.7152,.0722));color=l+1.12*(color-l);
  color=OUT*color;color=pow(max(color,0.),vec3(2.2));return clamp(color*1.08,0.,1.);
}`);
}
