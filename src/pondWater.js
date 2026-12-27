// Ponds, lakes and the river are painted blue on the ground of each street tile.
// This turns that paint into water, in the same draw call as the ground: ripples
// that drift with the wind, the sky and the sun in them, and paler shallows.
// The Swan Lake and the fountains have mirrors of their own above the ground.
export const pondGLSL = `
  uniform float pondTime;
  // Three slow swells and two quick ripples that cross them. A pixel that is
  // wider than a wave can't show it, so waves fade out one by one far away.
  vec2 pondSlope(vec2 p,float px){
    float t=pondTime;
    vec2 q=p+.7*vec2(sin(p.y*.31+t*.21),cos(p.x*.27-t*.17));
    vec2 s=vec2(0.);
    s+=vec2(.80,.60)*cos(dot(q,vec2(.80,.60))*1.3+t*1.05)*.040*(1.-smoothstep(1.2,2.4,px));
    s+=vec2(-.45,.89)*cos(dot(q,vec2(-.45,.89))*2.3+t*1.45+sin(q.x*.6))*.044*(1.-smoothstep(.7,1.4,px));
    s+=vec2(.97,-.24)*cos(dot(q,vec2(.97,-.24))*4.1-t*1.9+1.4*sin(q.y*.9+t*.3))*.046*(1.-smoothstep(.4,.8,px));
    s+=vec2(.31,.95)*cos(dot(q,vec2(.31,.95))*8.7+t*2.9+1.7*sin(q.x*1.3-t*.4))*.036*(1.-smoothstep(.18,.36,px));
    s+=vec2(-.83,.56)*cos(dot(q,vec2(-.83,.56))*15.+t*4.1+2.*sin(q.y*2.1+t*.5))*.026*(1.-smoothstep(.1,.2,px));
    // Gusts leave smooth and ruffled stretches side by side.
    return s*(.45+1.1*meadowNoise(p*.09+vec2(t*.05,-t*.03)));
  }
  float pondPaint(vec3 c){
    return smoothstep(1.6,3.,c.g/max(c.r,.001))*smoothstep(.98,1.08,c.b/max(c.g,.001));
  }
`

// After the colour of the ground. base is the paint, map the whole painted tile.
export const pondColorGLSL = `
  float pond=pondPaint(base), pondIce=winter*.85;
  vec2 pondWave=vec2(0.);
  if(pond>0.){
    pondWave=pondSlope(streetUV,groundPixel(streetUV))*(1.-pondIce);
    // The blurred tile tells how near the shore is.
    float open=smoothstep(.25,.95,pondPaint(textureLod(map,vMapUv,3.6).rgb));
    vec3 bed=vec3(.078,.150,.108)*(.75+.5*meadowNoise(streetUV*2.3+pondWave*5.));
    vec3 deep=vec3(.010,.098,.105);
    vec3 water=mix(bed,deep,.35+.65*open);
    // Light gathers in moving lines on the bottom of the shallows.
    float net=1.-abs(sin(streetUV.x*2.7+pondWave.y*46.)+sin(streetUV.y*3.1+pondWave.x*46.))*.5;
    water+=vec3(.075,.085,.055)*pow(net,7.)*(1.-open)*(1.-pondIce);
    water=mix(water,vec3(.42,.52,.58)*(.85+.3*meadowNoise(streetUV*.8)),pondIce);
    diffuseColor.rgb=mix(diffuseColor.rgb,water,pond);
  }
`
export const pondRoughnessGLSL = `
  // Waves too small to see make the far water a little dull.
  roughnessFactor=mix(roughnessFactor,mix(.07+.16*smoothstep(.05,.8,groundPixel(streetUV)),.4,pondIce),pond);
`
// The ground lies flat enough here for the wave to be added in the world.
export const pondNormalGLSL = `
  if(pond>0.){
    vec3 rippled=normalize((viewMatrix*vec4(normalize(vec3(-pondWave.x,1.,-pondWave.y)),0.)).xyz);
    normal=normalize(mix(normal,rippled,pond));
  }
`

// A low stone edge around the small pools, painted with the tile. Lakes and
// the river have natural banks.
export function paintPond(c, pts, trace) {
  let area = 0
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) area += pts[j].x * pts[i].z - pts[i].x * pts[j].z
  const small = Math.abs(area) / 2 <= 1500
  const edge = (width, color) => {
    trace(c, pts, true)
    c.lineWidth = width
    c.strokeStyle = color
    c.stroke()
  }
  if (small) edge(1.1, '#a79c90'), edge(0.86, '#cbbfb0')
  trace(c, pts, true)
  c.fillStyle = '#4397a4'
  c.fill()
  // Wet stone. Without it the blend of stone and water would pass for grass.
  if (small) edge(0.34, '#4c5a60')
}
