export const terrainVertex = /* glsl */ `
  uniform float travel;
  uniform float period;
  uniform float phase;
  uniform float energy;
  varying vec3 tint;
  varying vec3 world;

  void main() {
    float d = position.z + float(gl_InstanceID) * period - travel;
    vec2 p = position.xy;
    // Keep the guideway rigid. Curl each bank into an arc, then twist
    // the entire cross-section about the line of flight.
    if (abs(p.x) >= 2.0) {
      float side = sign(p.x);
      float span = abs(p.x) - 2.0;
      float wave = sin(phase + d * .032 + side * 1.1);
      float curvature = .015 + .012 * wave + .004 * energy;
      float a = span * curvature;
      float radius = 1.0 / curvature;
      p = vec2(side * (2.0 + (radius - p.y) * sin(a)),
               radius * (1.0 - cos(a)) + p.y * cos(a));
      float roll = .42 * sin(.69 * phase + .024 * d)
                 + .16 * sin(phase * 1.24 - d * .042);
      roll *= smoothstep(0., 26., span);
      p = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * p;
      // Stretch after the bend so the inner banks stay joined to the water.
      p.x += side * .25 * max(0., abs(p.x) - 2.0);
    }
    world = vec3(p, -d);
    tint = color;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.);
  }
`

export const terrainFragment = /* glsl */ `
  varying vec3 tint;
  varying vec3 world;

  void main() {
    vec3 normal = normalize(cross(dFdx(world), dFdy(world)));
    float light = max(0., dot(normal, normalize(vec3(.55, .85, -.35))));
    vec3 lit = tint * (vec3(.32,.42,.58) + vec3(1.02,.98,.82) * light);
    float haze = smoothstep(43., 152., length(world));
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
    float sun = max(0., dot(ray, normalize(vec3(.65,.45,-1.))));
    sky += vec3(1.,.92,.72) * (.46 * pow(sun, 16.) + 2. * pow(sun, 370.));
    gl_FragColor = vec4(sky, 1.);
    #include <colorspace_fragment>
  }
`
