import type { WebGLRenderer } from 'three'
import type { OnsetResult } from '../audio/OnsetResult'
import { BackSide, BoxGeometry, BufferGeometry, Color, DepthTexture, DoubleSide, Float32BufferAttribute, Mesh, PerspectiveCamera, Scene, ShaderMaterial, WebGLRenderTarget } from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { BaseScene } from '../core/Scene'
import { motionFragment, motionVertex, skyFragment, skyVertex, terrainFragment, terrainVertex } from '../shaders/foldedInterstate'

const BIOMES = ['valley', 'alpine', 'ocean', 'mine', 'forest'] as const
const LENGTH = 240
const PERIOD = LENGTH * BIOMES.length
const STEP = 2
const HALF_WIDTH = 86
const DRAW_DISTANCE = 240

function elevation(x: number, z: number) {
  const t = z * Math.PI * 2 / LENGTH
  const ridge = 3 * Math.sin(x * 0.18 + t * 3) + 2 * Math.cos(x * 0.35 - t * 7)
  const coast = 4 * Math.sin(t * 4 + x * 0.06) + Math.sin(t * 15 + x)
  const distance = Math.abs(x)
  const valley = Math.max(0, distance - 9) * (0.09 + 0.02 * (ridge + coast))
  const section = (z + PERIOD) % PERIOD
  const blend = Math.min(1, (section % LENGTH) / 24, (LENGTH - section % LENGTH) / 24)
  let height = valley
  switch (BIOMES[Math.floor(section / LENGTH)]) {
    case 'forest':
      height = Math.min(1, (distance - 3) / 10) * (ridge + coast * 0.5 + 3)
      break
    case 'alpine':
      height = distance * 0.24 + ridge + coast - 5
      break
    case 'ocean':
      height = -5
      break
  }
  return Math.max(-5, Math.floor(valley + blend * (height - valley)))
}

function buildSection(start: number) {
  const geometry = new BufferGeometry()
  const biome = BIOMES[start / LENGTH]
  const positions: number[] = []
  const colours: number[] = []
  const indices: number[] = []
  const colour = new Color()

  // A rectangle has one constant coordinate.
  function face(x: number, y: number, z: number, X: number, Y: number, Z: number, hex: number, shade = 1) {
    const n = positions.length / 3
    positions.push(x, y, z, X, y, x === X ? Z : z, X, Y, Z, x, Y, x === X ? z : Z)
    colour.setHex(hex).multiplyScalar(shade)
    for (let i = 0; i < 4; i++)
      colours.push(colour.r, colour.g, colour.b)
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3)
  }

  function box(x: number, y: number, z: number, size: number, height: number, hex: number) {
    const r = size / 2
    for (const s of [-r, r]) {
      face(x + s, y, z - r, x + s, y + height, z + r, hex, 0.76)
      face(x - r, y, z + s, x + r, y + height, z + s, hex, 0.87)
      face(x - r, y + height * (s > 0 ? 1 : 0), z - r, x + r, y + height * (s > 0 ? 1 : 0), z + r, hex)
    }
  }

  function tree(x: number, y: number, z: number) {
    box(x, y, z, 0.48, 2.5, 0x60452D)
    if (biome === 'alpine') {
      for (let level = 0; level < 3; level++) {
        const width = 2.5 - level * 0.75
        box(x, y + 1 + level, z, width, 0.8, 0x135456)
        box(x, y + 1.8 + level, z, width, 0.25, 0xF2FCFF)
      }
      return
    }
    box(x, y + 1.7, z, 2.6, 1.7, 0x217840)
    box(x, y + 3.4, z, 1.8, 0.8, 0x65AB33)
  }

  for (let z = start; z < start + LENGTH; z += STEP) {
    const end = z + STEP
    const local = z - start
    const tunnel = biome === 'mine' && local >= 16 && local < LENGTH - 16
    const meadow = biome === 'valley' || biome === 'forest' || biome === 'mine'
    const water = biome === 'alpine' ? 0x69CEED : 0x1268AB
    const ground = meadow ? 0 : -5
    const floor = tunnel ? 0x48332A : meadow ? 0x73CE3A : water
    for (const sign of [-1, 1])
      face((meadow ? 0.54 : 0) * sign, ground, z, 2 * sign, ground, end, floor)
    if (z === LENGTH || z === BIOMES.indexOf('mine') * LENGTH)
      face(-2, -5, z, 2, 0, z, 0x69677A)
    face(-0.54, 0, z, 0.54, 0, end, meadow && !tunnel ? 0x9ABA50 : 0xDFA856)
    for (let tie = z; tie < end; tie += 0.5)
      face(-0.5, 0.01, tie, 0.5, 0.01, tie + 0.14, 0xA77E4A)
    if (tunnel)
      face(-3, 5, z, 3, 5, end, 0x292734)
    for (const sign of [-1, 1]) {
      face(0.43 * sign, 0.02, z, 0.54 * sign, 0.02, end, 0xEFFAFF)
      face(0.36 * sign, 0.02, z, 0.43 * sign, 0.02, end, 0x705946)
      face(0.54 * sign, 0, z, 0.54 * sign, -0.23, end, 0x51453C)

      if (tunnel) {
        if (local === 16) {
          for (let x = 3; x < 43; x += 2) {
            const top = 6 + Math.floor((43 - x) * 0.23 + Math.sin(x))
            face(x * sign, -5, z, (x + 2) * sign, top, z, 0x666878)
            face(x * sign, top, z, (x + 2) * sign, top + 1, z, 0x73CE3A)
          }
          face(0, 5, z, 3 * sign, 16, z, 0x666878)
        }
        face(2 * sign, 0, z, 3 * sign, 0, end, 0x48332A)
        face(3 * sign, -0.06, z, 3 * sign, 5, end, z % 4 ? 0x434353 : 0x363648)
        if (local % 16 === 0) {
          box(2.7 * sign, -0.06, z, 0.5, 5, 0x744528)
          box(2.37 * sign, 2.5, z, 0.32, 0.54, 0xFFCA63)
          face(0, 4.5, z, 3 * sign, 5, z, 0x744528)
        }
        continue
      }

      for (let i = 2; i < HALF_WIDTH; i += STEP) {
        const x = i * sign
        const X = x + STEP * sign
        const mid = (x + X) / 2
        const h = elevation(mid, z)
        const seed = Math.sin(mid * 127.1 + z * 311.7) * 43758.545
        const noise = seed - Math.floor(seed)
        const trackside = i === 2 && (biome === 'valley' || biome === 'forest') && noise > 0.974
        const planted = trackside || (h > -3 && i > 6 && noise > (biome === 'forest' ? 0.76 : 0.94))
        let surface = h === -4 ? 0xEFD59A : 0x73CE3A
        if (biome === 'alpine')
          surface = 0xE9F7FF
        face(x, h, z, X, h, end, h === -5 ? water : surface, planted ? 0.52 : 0.84 + noise * 0.21)

        for (const s of [-1, 1]) {
          const edge = s === 1 ? X : x
          const low = Math.abs(edge) === 2 ? ground : Math.abs(edge) === HALF_WIDTH ? -8 : elevation(mid + s * STEP * sign, z)
          const back = elevation(mid, z + s * STEP)
          const depth = s === 1 ? end : z
          // Unit steps keep shared edges aligned after nonlinear deformation.
          for (let y = Math.min(low, back); y < h; y++) {
            let rock = y < h - 2 ? 0x69677A : 0x956346
            if (biome === 'alpine')
              rock = y === h - 1 ? 0xB7D9EF : 0x66799D
            if (y >= low)
              face(edge, y, z, edge, y + 1, end, rock)
            if (y >= back)
              face(x, y, depth, X, y + 1, depth, rock, 0.86)
          }
        }
        if (planted)
          tree(mid, h, z + 1)
        if (biome === 'ocean' && local >= 24 && local <= LENGTH - 24 && i % 10 === 8 && z % 12 === 0 && noise > 0.48) {
          const top = Math.floor(2 + 20 * (noise - 0.48))
          box(mid, top - 5, z, 2, 2, 0x626075)
          box(mid, top - 3, z, 4, 2, 0x956346)
          box(mid, top - 1, z, 6, 1, 0x76C542)
          tree(mid, top, z)
        }
      }
    }
  }
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 3))
  geometry.setIndex(indices)
  return geometry
}

export class FoldedInterstateScene extends BaseScene {
  private scene = new Scene()
  private sections: Mesh[] = []
  private camera = new PerspectiveCamera(86, window.innerWidth / window.innerHeight, 0.05, DRAW_DISTANCE)
  private frame = new WebGLRenderTarget(1, 1, { depthTexture: new DepthTexture(1, 1) })
  private shutterTravel = { value: 0 }
  private motion = new FullScreenQuad(new ShaderMaterial({
    uniforms: {
      image: { value: this.frame.texture },
      depth: { value: this.frame.depthTexture },
      near: { value: this.camera.near },
      far: { value: this.camera.far },
      shutterTravel: this.shutterTravel,
    },
    vertexShader: motionVertex,
    fragmentShader: motionFragment,
    depthTest: false,
    depthWrite: false,
  }))

  private uniforms = {
    travel: { value: 0 },
    drawDistance: { value: DRAW_DISTANCE },
    sectionLength: { value: LENGTH },
    mineCenter: { value: (BIOMES.indexOf('mine') + 0.5) * LENGTH },
    phase: { value: 0 },
    energy: { value: 0 },
  }

  constructor(renderer: WebGLRenderer) {
    super(renderer)
    this.camera.position.y = 2.15
  }

  update(delta: number, audio: OnsetResult) {
    const dt = Math.min(delta, 0.1)
    const u = this.uniforms
    const level = Math.max(0, audio.meanFlux - 0.008)
    // Let sustained music carry the bend without reshaping the banks on each kick.
    const drive = level / (level + 0.1)
    const speed = 36 + 60 * drive
    u.travel.value = (u.travel.value + dt * speed) % PERIOD
    this.shutterTravel.value = speed / 90
    u.phase.value += dt * 0.35 * drive
    u.energy.value = 0.72 * level / Math.hypot(level, 0.035)
  }

  render() {
    if (!this.scene.children.length) {
      const material = new ShaderMaterial({
        uniforms: this.uniforms,
        vertexColors: true,
        side: DoubleSide,
        vertexShader: terrainVertex,
        fragmentShader: terrainFragment,
      })
      this.sections = BIOMES.map((_, i) => {
        const section = new Mesh(buildSection(i * LENGTH), material)
        section.frustumCulled = false
        return section
      })
      const sky = new Mesh(new BoxGeometry(100, 100, 100), new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        vertexShader: skyVertex,
        fragmentShader: skyFragment,
      }))
      this.scene.add(...this.sections, sky)
    }
    const travel = this.uniforms.travel.value
    this.sections.forEach((section, i) => {
      section.position.z = (i + 1) * LENGTH <= travel ? -PERIOD : 0
      section.visible = i * LENGTH - section.position.z - travel < DRAW_DISTANCE
    })
    // XR supplies its own per-eye projection and framebuffer.
    if (this.renderer.xr.isPresenting || !this.shutterTravel.value) {
      this.renderer.render(this.scene, this.camera)
      return
    }
    const canvas = this.renderer.domElement
    this.frame.setSize(canvas.width, canvas.height)
    this.renderer.setRenderTarget(this.frame)
    this.renderer.render(this.scene, this.camera)
    this.renderer.setRenderTarget(null)
    this.motion.render(this.renderer)
  }

  resize() {
    this.renderer.setSize(window.innerWidth, window.innerHeight)
    this.camera.aspect = window.innerWidth / window.innerHeight
    this.camera.updateProjectionMatrix()
    this.render()
  }

  dispose() {
    this.frame.dispose()
    this.motion.material.dispose()
    this.motion.dispose()
    for (const mesh of this.scene.children) {
      if (mesh instanceof Mesh) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
    }
    this.scene.clear()
    this.sections = []
  }
}
