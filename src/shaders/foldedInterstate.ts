export const terrainVertex = /* glsl */ `
  uniform float travel;
  uniform float sectionLength;
  uniform float mineCenter;
  uniform float phase;
  uniform float energy;
  varying vec3 tint;
  varying vec3 world;
  varying float mine;

  void main() {
    float d = position.z - modelMatrix[3].z - travel;
    vec2 p = position.xy;
    mine = smoothstep(0., 15., .5 * sectionLength - abs(position.z - mineCenter));
    // Shape the banks first so stretching them doesn't amplify the wave.
    if (energy > 0.0 && abs(p.x) >= 2.0 && mine < 1.) {
      float side = sign(p.x);
      float span = abs(p.x) - 2.0;
      float strength = energy * (1. - mine);
      float curvature = .028 * strength;
      float a = span * curvature;
      float radius = 1.0 / curvature;
      p = vec2(side * (2.0 + (radius - p.y) * sin(a)),
               radius * (1.0 - cos(a)) + p.y * cos(a));
    }
    float bank = smoothstep(3., 24., abs(position.x));
    float motion = bank * energy * (1. - mine);
    p.x *= 1. + .95 * smoothstep(6., 54., abs(position.x));
    p.y *= 1. + .85 * motion;

    // Translate rather than rotate: equal travel across each bank, no long lever at the edge.
    float sway = sin(.69 * phase + .009 * d);
    float swell = sin(phase * 6. + d * .042 + sign(position.x) * .85);
    p += motion * vec2(8. * sway, 12. * swell);
    world = vec3(p, -d);
    tint = color;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
  }
`

export const terrainFragment = /* glsl */ `
  uniform float travel;
  uniform float drawDistance;
  varying float mine;
  varying vec3 tint;
  varying vec3 world;

  void main() {
    vec3 normal = normalize(cross(dFdx(world), dFdy(world)));
    float light = max(0., dot(normal, normalize(vec3(.55, .85, -.35))));
    vec3 lit = tint * (vec3(.32,.42,.58) + vec3(1.02,.98,.82) * light);
    if (mine > 0.) {
      vec3 lamp = vec3(abs(world.x) - 2.37, world.y - 2.77, mod(travel - world.z + 8., 16.) - 8.);
      float glow = 1. / (.06 + dot(lamp, lamp));
      lit = mix(lit, tint * (vec3(.04,.06,.12) + vec3(4.,1.65,.45) * glow), mine);
    }
    float haze = smoothstep(68., drawDistance - 4., length(world));
    gl_FragColor = vec4(mix(lit, vec3(.66,.84,1.), haze), 1.);
    #include <colorspace_fragment>
  }
`

export const skyVertex = /* glsl */ `
  varying vec3 direction;
  void main() {
    direction = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    gl_Position.z = gl_Position.w;
  }
`

export const skyFragment = /* glsl */ `
  varying vec3 direction;
  void main() {
    vec3 ray = normalize(direction);
    float h = smoothstep(0., .85, abs(ray.y));
    vec3 sky = mix(vec3(.66,.84,1.), vec3(.026,.19,.68), sqrt(h));
    if (ray.y > .08) {
      vec2 cell = floor(ray.xz / ray.y * vec2(3., 6.));
      float cloud = fract(sin(dot(cell, vec2(43.17, 17.53))) * 937.52);
      sky = mix(sky, vec3(1.), step(.84, cloud) * smoothstep(.08, .38, ray.y) * .83);
    }
    float sun = max(0., dot(ray, normalize(vec3(.65,.45,-1.))));
    sky += vec3(1.,.92,.72) * (.46 * pow(sun, 16.) + 2. * pow(sun, 370.));
    gl_FragColor = vec4(sky, 1.);
    #include <colorspace_fragment>
  }
`

export const motionVertex = /* glsl */ `
  varying vec2 screenUV;
  void main() {
    screenUV = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`

export const motionFragment = /* glsl */ `
  uniform sampler2D image;
  uniform sampler2D depth;
  uniform float near;
  uniform float far;
  uniform float shutterTravel;
  varying vec2 screenUV;

  void main() {
    // Forward motion expands the image about the rail's vanishing point.
    float z = texture2D(depth, screenUV).r;
    float inverseDistance = (1. - z) / near + z / far;
    vec2 streak = (screenUV - .5) * min(.28, shutterTravel * inverseDistance);
    vec3 sum = vec3(0.);
    for (int i = 0; i < 12; i++) {
      float t = (float(i) + .5) / 12. - .5;
      sum += texture2D(image, screenUV + t * streak).rgb;
    }
    gl_FragColor = vec4(sum / 12., 1.);
    #include <colorspace_fragment>
  }
`
