import type { Rect } from './cell-geometry.js'

export const MOST_SHAPES = 12
const TEXELS_PER_UNIT = 1

type Oklch = readonly [lightness: number, chroma: number, hue: number]

interface Palette {
  readonly body: Oklch
  readonly rim: Oklch
  readonly shadow: Oklch
  readonly bounce: Oklch
}

const LIGHT: Palette = {
  body: [0.86, 0.095, 355],
  rim: [0.64, 0.19, 355],
  shadow: [0.62, 0.17, 355],
  bounce: [0.96, 0.05, 355],
}

const DARK: Palette = {
  body: [0.76, 0.12, 355],
  rim: [0.58, 0.18, 355],
  shadow: [0.1, 0.03, 355],
  bounce: [0.96, 0.05, 355],
}

const CANDY = {
  goo: { blur: 12, gain: 28, offset: -13 },
  height: { blur: 7 },
  shadow: { drop: 9, opacity: 0.26 },
  rim: { erode: 6, blur: 9, opacity: 0.82 },
  glint: { surfaceScale: 9, constant: 1.2, exponent: 30, azimuth: 225, elevation: 38 },
  bounce: { surfaceScale: 6, constant: 0.6, exponent: 14, azimuth: 45, elevation: 24 },
} as const

const SOBEL_GAIN = 2
const SIGNED_GAIN = 4
const REFERENCE_DEVICE_PIXELS = 2

const float = (value: number) => value.toFixed(6)

function halfway(azimuth: number, elevation: number): string {
  const turn = (azimuth * Math.PI) / 180
  const rise = (elevation * Math.PI) / 180
  const vector = [Math.cos(turn) * Math.cos(rise), Math.sin(turn) * Math.cos(rise), Math.sin(rise) + 1]
  const length = Math.hypot(...vector)
  return `vec3(${vector.map((value) => float(value / length)).join(', ')})`
}

const VERTEX = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }`

const HEADER = `#version 300 es
precision highp float;
uniform sampler2D source;
uniform vec2 capacity;
uniform vec2 along;
out vec4 color;
float shaped(float goo) { return clamp(${float(CANDY.goo.gain)} * goo + ${float(CANDY.goo.offset)}, 0.0, 1.0); }
vec4 read(float offset) { return texture(source, (gl_FragCoord.xy + along * offset) / capacity); }`

const MASK = `${HEADER}
uniform vec4 boxes[${MOST_SHAPES}];
uniform vec4 turns[${MOST_SHAPES}];
uniform int count;
uniform vec2 field;
void main() {
  vec2 point = field + gl_FragCoord.xy / ${float(TEXELS_PER_UNIT)};
  float nearest = 1e4;
  for (int index = 0; index < count; index++) {
    vec4 box = boxes[index];
    vec4 turn = turns[index];
    vec2 local = point - box.xy;
    local = vec2(turn.x * local.x + turn.y * local.y, turn.x * local.y - turn.y * local.x);
    float radius = min(turn.z, min(box.z, box.w));
    vec2 corner = abs(local) - box.zw + radius;
    nearest = min(nearest, length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0) - radius);
  }
  color = vec4(clamp(0.5 - nearest * ${float(TEXELS_PER_UNIT)}, 0.0, 1.0));
}`

function gaussian(blur: number, gather: string, finish: string, even: string): string {
  const sigma = blur * TEXELS_PER_UNIT
  const spacing = Math.ceil(sigma)
  const probes = Math.ceil((sigma * 3) / spacing)
  const reach = probes * spacing
  return `${HEADER}
const float SIGMA = ${float(sigma)};
void main() {
  vec4 middle = read(0.0);
  bool still = true;
  for (int probe = -${probes}; probe <= ${probes}; probe++) {
    still = still && all(lessThan(abs(read(float(probe * ${spacing})) - middle), vec4(1e-4)));
  }
  if (still) {
    ${even}
    return;
  }
  vec4 sum = vec4(0.0);
  float total = 0.0;
  for (int tap = -${reach}; tap <= ${reach}; tap++) {
    float offset = float(tap);
    float weight = exp(-0.5 * offset * offset / (SIGMA * SIGMA));
    float slope = weight * offset / (SIGMA * SIGMA);
    ${gather}
    total += weight;
  }
  ${finish}
}`
}

function smooth(blur: number): string {
  const sigma = blur * TEXELS_PER_UNIT
  const spacing = Math.ceil(sigma)
  const probes = Math.ceil((sigma * 3) / spacing)
  const pairs = Math.ceil((probes * spacing) / 2)
  return `${HEADER}
const float SIGMA = ${float(sigma)};
void main() {
  float middle = read(0.0).r;
  bool still = true;
  for (int probe = -${probes}; probe <= ${probes}; probe++) {
    still = still && abs(read(float(probe * ${spacing})).r - middle) < 1e-4;
  }
  if (still) {
    color = vec4(middle);
    return;
  }
  float sum = middle;
  float total = 1.0;
  for (int pair = 1; pair <= ${pairs}; pair++) {
    float near = float(2 * pair - 1);
    float far = near + 1.0;
    float nearWeight = exp(-0.5 * near * near / (SIGMA * SIGMA));
    float farWeight = exp(-0.5 * far * far / (SIGMA * SIGMA));
    float weight = nearWeight + farWeight;
    float offset = (near * nearWeight + far * farWeight) / weight;
    sum += weight * (read(offset).r + read(-offset).r);
    total += 2.0 * weight;
  }
  color = vec4(sum / total);
}`
}

const SHAPE_ACROSS = gaussian(
  CANDY.height.blur,
  'float shape = shaped(read(offset).r); sum.rg += vec2(weight, slope) * shape;',
  `color = vec4(sum.r / total, 0.5 + ${float(SIGNED_GAIN)} * sum.g / total, 0.0, 0.0);`,
  'color = vec4(shaped(middle.r), 0.5, 0.0, 0.0);',
)
const HEIGHT = gaussian(
  CANDY.height.blur,
  `vec4 value = read(offset); sum.rgb += vec3(weight * value.r, weight * (value.g - 0.5) / ${float(SIGNED_GAIN)}, slope * value.r);`,
  `color = vec4(sum.r / total, 0.5 + ${float(SIGNED_GAIN)} * sum.gb / total, 0.0);`,
  'color = vec4(middle.rg, 0.5, 0.0);',
)
const GOO = smooth(CANDY.goo.blur)
const SOFT = smooth(CANDY.rim.blur)

const ERODE = `${HEADER}
uniform bool fromGoo;
void main() {
  float least = 1.0;
  for (int tap = -${CANDY.rim.erode * TEXELS_PER_UNIT}; tap <= ${CANDY.rim.erode * TEXELS_PER_UNIT}; tap++) {
    float value = read(float(tap)).r;
    least = min(least, fromGoo ? shaped(value) : value);
  }
  color = vec4(least);
}`

const COMPOSITE = `#version 300 es
precision highp float;
const vec3 GLINT = ${halfway(CANDY.glint.azimuth, CANDY.glint.elevation)};
const vec3 BOUNCE = ${halfway(CANDY.bounce.azimuth, CANDY.bounce.elevation)};
const float CONTOUR = ${float((0.5 - CANDY.goo.offset) / CANDY.goo.gain)};
uniform sampler2D goo;
uniform sampler2D height;
uniform sampler2D soft;
uniform vec2 capacity;
uniform vec2 field;
uniform vec2 origin;
uniform float unit;
uniform float rows;
uniform float lighting;
uniform float body;
uniform vec3 bodyColor;
uniform vec3 rimColor;
uniform vec3 shadowColor;
uniform vec3 bounceColor;
out vec4 color;

vec2 at(vec2 point) { return (point - field) * ${float(TEXELS_PER_UNIT)} / capacity; }
vec4 over(vec4 top, vec4 below) { return top + below * (1.0 - top.a); }

void main() {
  vec2 point = origin + vec2(gl_FragCoord.x, rows - gl_FragCoord.y) * unit;
  float level = texture(goo, at(point)).r;
  float fill = clamp((level - CONTOUR) / max(fwidth(level), 1e-4) + 0.5, 0.0, 1.0);
  vec2 rise = (texture(height, at(point)).gb - 0.5) / ${float(SIGNED_GAIN)} * ${float(TEXELS_PER_UNIT)} * lighting;
  vec3 glintNormal = normalize(vec3(${float(-SOBEL_GAIN * CANDY.glint.surfaceScale)} * rise, 1.0));
  vec3 bounceNormal = normalize(vec3(${float(-SOBEL_GAIN * CANDY.bounce.surfaceScale)} * rise, 1.0));
  float glint = fill * clamp(${float(CANDY.glint.constant)} * pow(max(dot(glintNormal, GLINT), 0.0), ${float(CANDY.glint.exponent)}), 0.0, 1.0);
  vec3 bounce = fill * clamp(bounceColor * ${float(CANDY.bounce.constant)} * pow(max(dot(bounceNormal, BOUNCE), 0.0), ${float(CANDY.bounce.exponent)}), 0.0, 1.0);
  float rim = ${float(CANDY.rim.opacity)} * fill * (1.0 - texture(soft, at(point)).r);
  float dropped = texture(height, at(point - vec2(0.0, ${float(CANDY.shadow.drop)}))).r;
  color = vec4(shadowColor, 1.0) * ${float(CANDY.shadow.opacity)} * dropped;
  color = over(vec4(bodyColor, 1.0) * body * fill, color);
  color = over(vec4(rimColor, 1.0) * rim, color);
  color = over(vec4(bounce, max(bounce.r, max(bounce.g, bounce.b))), color);
  color = over(vec4(glint), color);
}`

function srgb([lightness, chroma, hue]: Oklch): [number, number, number] {
  const angle = (hue * Math.PI) / 180
  const a = chroma * Math.cos(angle)
  const b = chroma * Math.sin(angle)
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3
  const linear = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ] as const
  const [red, green, blue] = linear.map((value) => {
    const clamped = Math.min(1, Math.max(0, value))
    return clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055
  })
  return [red ?? 0, green ?? 0, blue ?? 0]
}

export interface Gel {
  readonly boxes: Float32Array
  readonly turns: Float32Array
  readonly count: number
  readonly field: Rect
  readonly origin: readonly [number, number]
  readonly unit: number
  readonly scale: number
  readonly body: number
  readonly dark: boolean
  readonly scissor: readonly [left: number, top: number, width: number, height: number]
}

function link(gl: WebGL2RenderingContext, fragment: string) {
  const program = gl.createProgram()
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(kind)
    if (!shader) return undefined
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.bindAttribLocation(program, 0, 'corner')
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn(
      'A candy shader did not link.',
      gl.getProgramInfoLog(program),
      ...(gl.getAttachedShaders(program)?.map((shader) => gl.getShaderInfoLog(shader)) ?? []),
    )
    return undefined
  }
  const locations = new Map<string, WebGLUniformLocation | null>()
  const at = (name: string) => {
    if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name))
    return locations.get(name) ?? null
  }
  return { program, at }
}

type Linked = NonNullable<ReturnType<typeof link>>

interface Target {
  readonly texture: WebGLTexture
  readonly framebuffer: WebGLFramebuffer
}

function setUp(gl: WebGL2RenderingContext) {
  const floats = Boolean(gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float'))
  const mask = link(gl, MASK)
  const goo = link(gl, GOO)
  const across = link(gl, SHAPE_ACROSS)
  const height = link(gl, HEIGHT)
  const erode = link(gl, ERODE)
  const soft = link(gl, SOFT)
  const composite = link(gl, COMPOSITE)
  if (!mask || !goo || !across || !height || !erode || !soft || !composite) return undefined
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  gl.clearColor(0, 0, 0, 0)
  return { mask, goo, across, height, erode, soft, composite, floats }
}

function target(gl: WebGL2RenderingContext, width: number, height: number, floats: boolean): Target {
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  if (floats) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null)
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  const framebuffer = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
  return { texture, framebuffer }
}

export function createCandy(canvas: HTMLCanvasElement, restored: () => void) {
  if (!('WebGL2RenderingContext' in window)) return undefined
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'low-power',
  })
  if (!gl) return undefined
  let programs = setUp(gl)
  if (!programs) return undefined
  let targets: Target[] = []
  let capacity = { w: 0, h: 0 }
  let colored: boolean | undefined
  canvas.addEventListener('webglcontextlost', (event) => event.preventDefault())
  canvas.addEventListener('webglcontextrestored', () => {
    programs = setUp(gl)
    targets = []
    capacity = { w: 0, h: 0 }
    colored = undefined
    restored()
  })

  const reserve = (width: number, height: number) => {
    if (!programs || (width <= capacity.w && height <= capacity.h)) return
    for (const old of targets) {
      gl.deleteTexture(old.texture)
      gl.deleteFramebuffer(old.framebuffer)
    }
    capacity = { w: Math.ceil(Math.max(width, capacity.w) * 1.1), h: Math.ceil(Math.max(height, capacity.h) * 1.1) }
    const { floats } = programs
    targets = Array.from({ length: 4 }, () => target(gl, capacity.w, capacity.h, floats))
  }

  const run = (
    program: Linked,
    into: Target,
    source: Target | undefined,
    along: readonly [number, number],
    used: { readonly w: number; readonly h: number },
    prepare: () => void = () => {},
  ) => {
    // biome-ignore lint/correctness/useHookAtTopLevel: WebGL's useProgram binds a GL program; it is not a React hook.
    gl.useProgram(program.program)
    prepare()
    gl.bindFramebuffer(gl.FRAMEBUFFER, into.framebuffer)
    gl.disable(gl.SCISSOR_TEST)
    gl.viewport(0, 0, capacity.w, capacity.h)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.enable(gl.SCISSOR_TEST)
    gl.scissor(0, 0, used.w, used.h)
    gl.viewport(0, 0, used.w, used.h)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, source?.texture ?? null)
    gl.uniform1i(program.at('source'), 0)
    gl.uniform2f(program.at('capacity'), capacity.w, capacity.h)
    gl.uniform2f(program.at('along'), along[0], along[1])
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  const finish = (composite: Linked, gel: Gel, goo: Target, height: Target, soft: Target) => {
    // biome-ignore lint/correctness/useHookAtTopLevel: WebGL's useProgram binds a GL program; it is not a React hook.
    gl.useProgram(composite.program)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    const [left, top, width, rows] = gel.scissor
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.enable(gl.SCISSOR_TEST)
    gl.scissor(left, canvas.height - top - rows, width, rows)
    for (const [index, name, from] of [
      [0, 'goo', goo],
      [1, 'height', height],
      [2, 'soft', soft],
    ] as const) {
      gl.activeTexture(gl.TEXTURE0 + index)
      gl.bindTexture(gl.TEXTURE_2D, from.texture)
      gl.uniform1i(composite.at(name), index)
    }
    if (colored !== gel.dark) {
      const palette = gel.dark ? DARK : LIGHT
      gl.uniform3fv(composite.at('bodyColor'), srgb(palette.body))
      gl.uniform3fv(composite.at('rimColor'), srgb(palette.rim))
      gl.uniform3fv(composite.at('shadowColor'), srgb(palette.shadow))
      gl.uniform3fv(composite.at('bounceColor'), srgb(palette.bounce))
      colored = gel.dark
    }
    gl.uniform2f(composite.at('capacity'), capacity.w, capacity.h)
    gl.uniform2f(composite.at('field'), gel.field.x, gel.field.y)
    gl.uniform2f(composite.at('origin'), gel.origin[0], gel.origin[1])
    gl.uniform1f(composite.at('unit'), gel.unit)
    gl.uniform1f(composite.at('rows'), canvas.height)
    gl.uniform1f(composite.at('lighting'), 1 / (REFERENCE_DEVICE_PIXELS * gel.scale))
    gl.uniform1f(composite.at('body'), gel.body)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  return {
    reserve(field: Rect) {
      reserve(Math.ceil(field.w * TEXELS_PER_UNIT), Math.ceil(field.h * TEXELS_PER_UNIT))
    },
    paint(gel: Gel) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.disable(gl.SCISSOR_TEST)
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clear(gl.COLOR_BUFFER_BIT)
      if (!programs || gl.isContextLost() || gel.count === 0) return
      const used = {
        w: Math.max(1, Math.ceil(gel.field.w * TEXELS_PER_UNIT)),
        h: Math.max(1, Math.ceil(gel.field.h * TEXELS_PER_UNIT)),
      }
      reserve(used.w, used.h)
      const [first, second, third, fourth] = targets
      if (!first || !second || !third || !fourth) return
      const { mask, goo, across, height, erode, soft, composite } = programs
      run(mask, first, undefined, [0, 0], used, () => {
        gl.uniform4fv(mask.at('boxes'), gel.boxes)
        gl.uniform4fv(mask.at('turns'), gel.turns)
        gl.uniform1i(mask.at('count'), gel.count)
        gl.uniform2f(mask.at('field'), gel.field.x, gel.field.y)
      })
      run(goo, second, first, [1, 0], used)
      run(goo, first, second, [0, 1], used)
      run(across, second, first, [1, 0], used)
      run(height, third, second, [0, 1], used)
      run(erode, second, first, [1, 0], used, () => gl.uniform1i(erode.at('fromGoo'), 1))
      run(erode, fourth, second, [0, 1], used, () => gl.uniform1i(erode.at('fromGoo'), 0))
      run(soft, second, fourth, [1, 0], used)
      run(soft, fourth, second, [0, 1], used)
      finish(composite, gel, first, third, fourth)
    },
  }
}

export type Candy = NonNullable<ReturnType<typeof createCandy>>
