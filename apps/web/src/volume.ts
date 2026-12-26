import * as T from 'three'

// Integrate a short ray through a unit sphere. The low resolution noise volume
// is reused for all grenades. Limit fill cost to the projected smoke bounds.
export function smokeVolume() {
  const data = new Uint8Array(32 ** 3)
  let seed = 17
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    data[i] = seed >>> 24
  }
  const map = new T.Data3DTexture(data, 32, 32, 32)
  map.format = T.RedFormat
  map.minFilter = map.magFilter = T.LinearFilter
  map.wrapS = map.wrapT = map.wrapR = T.RepeatWrapping
  map.needsUpdate = true
  const material = new T.ShaderMaterial({
    uniforms: { field: { value: map }, time: { value: 0 }, fade: { value: 1 } },
    transparent: true,
    depthWrite: false,
    side: T.BackSide,
    glslVersion: T.GLSL3,
    vertexShader: `
     out vec3 eye;
     out vec3 endPoint;
     void main(){
       eye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;
       endPoint=position;
       gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
     }`,
    fragmentShader: `
     precision highp sampler3D;
     uniform sampler3D field;
     uniform float time,fade;
     in vec3 eye;
     in vec3 endPoint;
     out vec4 color;
     void main(){
       vec3 dir=normalize(endPoint-eye);
       float t=-dot(dir,eye);
       float radius=sqrt(max(0.,1.-dot(eye+t*dir,eye+t*dir)));
       float start=max(0.,t-radius);
       float stepSize=(t+radius-start)/12.;
       float opacity=0.;
       float light=0.;
       for(int i=0;i<12;i++){
         vec3 p=eye+dir*(start+(float(i)+.5)*stepSize);
         vec3 uv=p*.13-vec3(.014,.055,.012)*time;
         float d=.7*texture(field,uv).r+.3*texture(field,uv*2.7).r;
         float a=(1.-opacity)*stepSize*3.4*smoothstep(.2,.8,d)*(1.-smoothstep(.5,1.,length(p)));
         light+=a*(.58+.25*p.y-.14*d);
         opacity+=a;
       }
       color=vec4(vec3(.93,.97,1.)*light/max(.001,opacity),opacity*fade);
       color=linearToOutputTexel(color);
     }`,
  })
  const mesh = new T.Mesh(new T.SphereGeometry(1, 20, 14), material)
  mesh.visible = false
  return mesh
}
