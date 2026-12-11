import type { WebGLRenderer } from 'three'
import type { OnsetResult } from '../audio/OnsetResult'
import { BackSide, BoxGeometry, Color, DoubleSide, Float32BufferAttribute, InstancedBufferGeometry, Mesh, PerspectiveCamera, Scene, ShaderMaterial } from 'three'
import { BaseScene } from '../core/Scene'
import { skyFragment, skyVertex, terrainFragment, terrainVertex } from '../shaders/foldedInterstate'

const PERIOD = 384
const STEP = 2

function elevation(x: number, z: number) {
  const t = z * Math.PI * 2 / PERIOD
  const ridge = 3 * Math.sin(x * 0.18 + t * 3) + 2 * Math.cos(x * 0.35 - t * 7)
  const coast = 4 * Math.sin(t * 4 + x * 0.06) + Math.sin(t * 15 + x)
  return Math.max(-5, Math.floor(ridge + coast + Math.min(4, Math.abs(x) * 0.27) - 4))
}

// Bake only exposed faces. Two consecutive instances keep the wrap behind
// the camera without stretching triangles across the end of the route.
function buildRoute() {
  const geometry = new InstancedBufferGeometry()
  geometry.instanceCount = 2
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

  for (let z = 0; z < PERIOD; z += STEP) {
    const end = z + STEP
    face(-2, -5, z, 2, -5, end, 0x125789)
    face(-0.54, 0, z, 0.54, 0, end, 0xD6AA70, z % 4 ? 0.94 : 1)
    for (const sign of [-1, 1]) {
      face(0.43 * sign, 0.02, z, 0.54 * sign, 0.02, end, 0xEFFAFF)
      face(0.36 * sign, 0.01, z, 0.43 * sign, 0.01, end, 0x705946)
      face(0.54 * sign, 0, z, 0.54 * sign, -0.23, end, 0x51453C)

      for (let i = 2; i < 54; i += STEP) {
        const x = i * sign
        const X = x + STEP * sign
        const mid = (x + X) / 2
        const h = elevation(mid, z)
        const seed = Math.sin(mid * 127.1 + z * 311.7) * 43758.545
        const noise = seed - Math.floor(seed)
        const tree = h > -3 && i > 6 && noise > 0.913 && end < PERIOD
        const hex = h === -5 ? 0x197CAF : h === -4 ? 0xEFD59A : 0x76C542
        face(x, h, z, X, h, end, hex, tree ? 0.52 : 0.84 + noise * 0.21)

        for (const s of [-1, 1]) {
          const edge = s === 1 ? X : x
          const low = Math.abs(edge) === 2 ? -5 : Math.abs(edge) === 54 ? -8 : elevation(mid + s * STEP * sign, z)
          const back = elevation(mid, z + s * STEP)
          const depth = s === 1 ? end : z
          // Unit steps keep shared edges aligned after nonlinear deformation.
          for (let y = low; y < h; y++)
            face(edge, y, z, edge, y + 1, end, y < h - 2 ? 0x69677A : 0x956346, y === h - 1 ? 0.82 : 1)
          for (let y = back; y < h; y++)
            face(x, y, depth, X, y + 1, depth, y < h - 2 ? 0x626075 : 0x895B42, y === h - 1 ? 0.82 : 1)
        }
        if (tree) {
          box(mid, h, z + 1, 0.48, 2.5, 0x60452D)
          box(mid, h + 1.7, z + 1, 2, 1.7, 0x217840)
          box(mid, h + 3.4, z + 1, 1.4, 0.8, 0x439943)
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
  private camera = new PerspectiveCamera(79, window.innerWidth / window.innerHeight, 0.05, 155)
  private uniforms = {
    travel: { value: 0 },
    period: { value: PERIOD },
    phase: { value: 0 },
    energy: { value: 0 },
  }

  constructor(renderer: WebGLRenderer) {
    super(renderer)
    this.camera.position.y = 2.55
    this.camera.rotation.x = -0.075
  }

  update(delta: number, audio: OnsetResult) {
    const dt = Math.min(delta, 0.1)
    const u = this.uniforms
    u.travel.value = (u.travel.value + dt * (9 + 158 * audio.flux)) % PERIOD
    u.phase.value += dt * (0.16 + 2.6 * audio.meanFlux)
    u.energy.value = Math.min(1, audio.meanFlux * 3.5)
  }

  render() {
    if (!this.scene.children.length) {
      const route = new Mesh(buildRoute(), new ShaderMaterial({
        uniforms: this.uniforms,
        vertexColors: true,
        side: DoubleSide,
        vertexShader: terrainVertex,
        fragmentShader: terrainFragment,
      }))
      route.frustumCulled = false
      const sky = new Mesh(new BoxGeometry(100, 100, 100), new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        vertexShader: skyVertex,
        fragmentShader: skyFragment,
      }))
      this.scene.add(route, sky)
    }
    this.renderer.render(this.scene, this.camera)
  }

  resize() {
    this.renderer.setSize(window.innerWidth, window.innerHeight)
    this.camera.aspect = window.innerWidth / window.innerHeight
    this.camera.updateProjectionMatrix()
    this.render()
  }

  dispose() {
    for (const mesh of this.scene.children) {
      if (mesh instanceof Mesh) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
    }
    this.scene.clear()
  }
}
