// A lightweight Cα cartoon viewer. Coordinates are in ångströms.
// Only deposited HELIX / SHEET annotations and explicit ligand bonds are drawn.
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const scale = (a, b) => [a[0] * b, a[1] * b, a[2] * b]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a) => scale(a, 1 / (Math.sqrt(dot(a, a)) || 1))
const mix = (a, b, t) => add(scale(a, 1 - t), scale(b, t))
const limit = (v, a, b) => Math.max(a, Math.min(b, v))
const project = (v, t) => unit(sub(v, scale(t, dot(t, v))))
const dist = (a, b) => Math.sqrt(dot(sub(a, b), sub(a, b)))
const rotate = (vec, axis, r) =>
  add(
    add(scale(vec, Math.cos(r)), scale(cross(axis, vec), Math.sin(r))),
    scale(axis, dot(vec, axis) * (1 - Math.cos(r))),
  )

export function parsePDB(text, showSTI = false, allowedChains = null) {
  const helices = [],
    sheets = [],
    chains = new Map(),
    atoms = new Map(),
    bonds = []
  let title = "",
    resolution = "",
    method = "",
    code = "",
    ended = false
  for (const line of text.split(/\r?\n/)) {
    const tag = line.slice(0, 6).trim()
    if (tag === "HEADER") code = line.slice(62, 66).trim()
    if (tag === "TITLE") title += line.slice(10).trim() + " "
    if (tag === "EXPDTA") method = line.slice(10).trim()
    if (line.startsWith("REMARK   2 RESOLUTION."))
      resolution = line.match(/\d+\.\d+(?=\s+ANGSTROMS)/)?.[0] || ""
    if (tag === "HELIX") helices.push([line[19], +line.slice(21, 25), +line.slice(33, 37)])
    if (tag === "SHEET") sheets.push([line[21], +line.slice(22, 26), +line.slice(33, 37)])
    if (tag === "ENDMDL") ended = true
    if (tag === "CONECT" && showSTI) {
      const [a, ...cs] = line
        .slice(6)
        .match(/.{1,5}/g)
        .map(Number)
      for (const b of new Set(cs))
        if (a < b && atoms.has(a) && atoms.has(b)) bonds.push([atoms.get(a), atoms.get(b)])
    }
    if (ended || !["ATOM", "HETATM"].includes(tag) || ![" ", "A", "1"].includes(line[16])) continue
    const chain = line[21],
      xyz = [30, 38, 46].map((n) => Number.parseFloat(line.slice(n, n + 8)))
    if (xyz.some((x) => !Number.isFinite(x) || Math.abs(x) > 1e5)) continue
    if (tag === "HETATM" && showSTI && line.slice(17, 20) === "STI" && chain === "A")
      atoms.set(+line.slice(6, 11), xyz)
    if (tag !== "ATOM" || line.slice(12, 16).trim() !== "CA") continue
    if (!chains.has(chain)) chains.set(chain, [])
    chains.get(chain).push({ point: xyz, id: +line.slice(22, 26) })
  }
  const entry = [...chains]
    .filter(([chain]) => !allowedChains || allowedChains.includes(chain))
    .sort((a, b) => b[1].length - a[1].length)[0]
  if (!entry || entry[1].length < 4 || entry[1].length > 3500 || helices.length + sheets.length > 5000)
    throw Error("structure")
  const [chain, residues] = entry
  for (const r of residues) {
    const inside = ([c, start, end]) => chain === c && r.id >= start && r.id <= end
    r.type = helices.some(inside) ? "h" : sheets.some(inside) ? "s" : "l"
  }
  if (
    !residues.some(
      (r, i) =>
        i && dist(r.point, residues[i - 1].point) < 4.6 && dist(r.point, residues[i - 1].point) > 2,
    )
  )
    throw Error("structure")
  return {
    chain: chain.trim() || "–",
    residues,
    atoms: [...atoms.values()],
    bonds,
    code: code.slice(0, 4),
    title: title.trim().slice(0, 180),
    method: method.slice(0, 60),
    resolution,
  }
}
const colors = [
  [207, 77, 46],
  [246, 113, 43],
  [254, 159, 55],
  [255, 184, 102],
  [245, 124, 91],
  [214, 86, 83],
  [177, 67, 83],
]
const ligandColor = [48, 181, 147]
function color(t) {
  const p = t * (colors.length - 1),
    i = Math.floor(p)
  return mix(colors[i], colors[i + 1] || colors[i], p - i)
}
function spline(a, b, c, d, t) {
  const t2 = t * t,
    t3 = t * t2
  return a.map(
    (v, i) =>
      0.5 *
      (v * (-t + 2 * t2 - t3) +
        b[i] * (2 - 5 * t2 + 3 * t3) +
        c[i] * (t + 4 * t2 - 3 * t3) +
        d[i] * (-t2 + t3)),
  )
}

// Sweep a smooth elliptical cross section along each continuous segment.
function meshFor(model, mode, ligand) {
  const vertices = [],
    indices = []
  const ring = (p, axis, normal, w, h, col, previous, n) => {
    const start = vertices.length / 9
    for (let j = 0; j < n; j++) {
      const a = (j * 2 * Math.PI) / n,
        c = Math.cos(a),
        s = Math.sin(a)
      const position = add(p, add(scale(axis, w * c), scale(normal, h * s)))
      const norm = unit(add(scale(axis, c / w), scale(normal, s / h)))
      vertices.push(...position, ...norm, ...col)
      if (previous) {
        const u = start + j,
          v = start + ((j + 1) % n)
        indices.push(u, v, u - n, u - n, v, v - n)
      }
    }
  }
  const sphere = (v, r, col, n = 12) => {
    for (let j = 0; j <= n; j++) {
      const a = (j / n - 0.5) * Math.PI,
        rad = Math.max(0.0001, r * Math.cos(a)),
        z = r * Math.sin(a)
      const start = vertices.length / 9
      for (let k = 0; k < n; k++) {
        const b = (k * 2 * Math.PI) / n,
          d = [rad * Math.cos(b), rad * Math.sin(b), z]
        vertices.push(...add(v, d), ...unit(d), ...col)
        if (j) {
          const x = start + k,
            y = start + ((k + 1) % n)
          indices.push(x, y, x - n, x - n, y, y - n)
        }
      }
    }
  }
  const residues = model.residues,
    detail = residues.length > 900 ? 3 : 7,
    n = detail > 3 ? 12 : 7
  let segments = []
  for (const [i, res] of residues.entries()) {
    if (!i || dist(res.point, residues[i - 1].point) > 4.6) segments.push([])
    segments.at(-1).push({ ...res, offset: i })
  }
  for (const segment of segments) {
    if (segment.length < 2) continue
    const at = (i) => segment[limit(i, 0, segment.length - 1)]
    const points = segment.map(({ point, type }, i) =>
      mode === "ribbon" && type === "s"
        ? mix(point, mix(at(i - 1).point, at(i + 1).point, 0.5), 0.6)
        : point,
    )
    const p = (i) => points[limit(i, 0, points.length - 1)]
    const curve = (x) => {
      const i = Math.floor(x)
      return spline(p(i - 1), p(i), p(i + 1), p(i + 2), x - i)
    }
    let axis = [0, 1, 0]
    for (let step = 0; step <= (points.length - 1) * detail; step++) {
      const x = step / detail,
        i = Math.floor(x),
        u = x - i,
        center = curve(x)
      const t = unit(sub(curve(x + 0.02), curve(x - 0.02)))
      let prev = project(axis, t)
      if (dot(prev, prev) < 0.1) prev = project([1, 0, 0], t)
      const type = at(Math.round(x)).type
      let a = prev
      if (mode === "ribbon" && type === "h") {
        a = project(sub(curve(Math.min(points.length - 1, x + 1.9)), curve(Math.max(0, x - 1.9))), t)
      } else if (mode === "ribbon" && type === "s") {
        const dir = (k) => unit(sub(mix(at(k - 1).point, at(k + 1).point, 0.5), at(k).point))
        const l = dir(i),
          r = dir(i + 1)
        a = project(cross(t, mix(l, scale(r, dot(l, r) < 0 ? -1 : 1), u)), t)
      }
      axis = unit(mix(prev, scale(a, dot(a, prev) < 0 ? -1 : 1), 0.4))
      const side = unit(cross(t, axis))
      const width = (k) =>
        at(k).type === "h" ? 1.68 : at(k).type === "s" ? (at(k + 1).type === "s" ? 1.34 : 2.12) : 0.39
      const ribbon = mode === "ribbon",
        w = ribbon ? width(i) * (1 - u) + width(i + 1) * u : 0.53
      ring(
        center,
        axis,
        side,
        w,
        ribbon ? Math.max(0.18, 0.46 - 0.17 * w) : w,
        color((segment[0].offset + x) / (residues.length - 1)),
        step,
        n,
      )
    }
  }
  if (ligand) {
    for (const [a, b] of model.bonds) {
      const d = unit(sub(b, a)),
        u = unit(cross(d, Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])),
        v = cross(d, u)
      ring(a, u, v, 0.27, 0.27, ligandColor, false, 10)
      ring(b, u, v, 0.27, 0.27, ligandColor, true, 10)
    }
    for (const a of model.atoms) sphere(a, 0.58, ligandColor)
  }
  return [new Float32Array(vertices), new Uint32Array(indices)]
}

// Software depth buffer keeps the viewer available in browsers without WebGL.
function raster(canvas, mesh, axes, center, scale, fast) {
  const dpr = fast ? 0.8 : Math.min(2.3, Math.max(1.7, window.devicePixelRatio))
  const width = Math.floor(canvas.clientWidth * dpr),
    height = Math.floor(canvas.clientHeight * dpr)
  if (!width || !height) return
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  const ctx = canvas.getContext("2d"),
    image = ctx.createImageData(width, height),
    pixels = image.data
  const [source, index] = mesh,
    screen = new Float32Array((source.length / 9) * 6)
  const [x, y, z] = axes,
    k = scale * dpr
  const depths = new Float32Array(width * height).fill(-Infinity)
  for (let i = 0, j = 0; i < source.length; i += 9, j += 6) {
    const a = source[i] - center[0],
      b = source[i + 1] - center[1],
      c = source[i + 2] - center[2]
    const nx = source[i + 3],
      ny = source[i + 4],
      nz = source[i + 5]
    screen[j] = (a * x[0] + b * x[1] + c * x[2]) * k + width / 2
    screen[j + 1] = height / 2 - (a * y[0] + b * y[1] + c * y[2]) * k
    const depth = a * z[0] + b * z[1] + c * z[2]
    screen[j + 2] = depth
    const vx = nx * x[0] + ny * x[1] + nz * x[2],
      vy = nx * y[0] + ny * y[1] + nz * y[2],
      vz = nx * z[0] + ny * z[1] + nz * z[2]
    const light = Math.max(0, -0.39 * vx + 0.52 * vy + 0.76 * vz),
      shine = Math.pow(Math.max(0, -0.2 * vx + 0.28 * vy + 0.938 * vz), 20)
    const ambient = limit(0.93 + depth * 0.012, 0.56, 1.14)
    const brightness = (0.33 + 0.64 * light + 0.16 * Math.abs(vz)) * ambient
    const gloss = (shine * 83 + 24 * (1 - Math.abs(vz))) * ambient
    for (let t = 3; t < 6; t++) screen[j + t] = source[i + t + 3] * brightness + gloss
  }
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 6,
      b = index[i + 1] * 6,
      c = index[i + 2] * 6
    const ax = screen[a],
      ay = screen[a + 1],
      bx = screen[b],
      by = screen[b + 1],
      cx = screen[c],
      cy = screen[c + 1]
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
      x1 = Math.min(width - 1, Math.max(ax, bx, cx))
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))),
      y1 = Math.min(height - 1, Math.max(ay, by, cy))
    const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    if (x0 > x1 || y0 > y1 || Math.abs(det) < 0.00001) continue
    const du = (by - cy) / det,
      dv = (cy - ay) / det,
      su = (cx - bx) / det,
      sv = (ax - cx) / det
    for (let y = y0; y <= y1; y++) {
      let u = du * (x0 - cx) + su * (y - cy),
        v = dv * (x0 - cx) + sv * (y - cy)
      for (let x = x0; x <= x1; x++, u += du, v += dv) {
        if (u < 0 || v < 0 || u + v > 1) continue
        const w = 1 - u - v,
          o = y * width + x,
          d = u * screen[a + 2] + v * screen[b + 2] + w * screen[c + 2]
        if (d <= depths[o]) continue
        depths[o] = d
        for (let t = 0; t < 3; t++)
          pixels[o * 4 + t] = u * screen[a + 3 + t] + v * screen[b + 3 + t] + w * screen[c + 3 + t]
        pixels[o * 4 + 3] = 255
      }
    }
  }
  ctx.putImageData(image, 0, 0)
}

export function viewer(canvas, model) {
  let axes,
    center,
    size,
    zoom,
    drag,
    frame,
    timer,
    mode = "ribbon",
    ligand = true
  let mesh = meshFor(model, mode, ligand)
  const draw = (fast = false) => {
    if (frame) cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() =>
      raster(
        canvas,
        mesh,
        axes,
        center,
        zoom * Math.min((canvas.clientHeight - 69) / size[1], (canvas.clientWidth - 84) / size[0]),
        fast,
      ),
    )
    clearTimeout(timer)
    if (fast) timer = setTimeout(() => draw(), 140)
  }
  const reset = () => {
    const x = unit(model.atoms.length ? [0.16, -0.04, -0.99] : [1, 0, 0])
    const z = unit(cross(x, model.atoms.length ? [0.93, -0.36, 0.1] : [0, 1, 0]))
    axes = [x, unit(cross(z, x)), z]
    center = [0, 0, 0]
    size = axes.map((axis) => {
      const values = model.residues.map((r) => dot(r.point, axis))
      const lo = Math.min(...values),
        hi = Math.max(...values)
      center = add(center, scale(axis, (lo + hi) / 2))
      return hi - lo + 3
    })
    zoom = 1
    draw()
  }
  const turn = (dx, dy) => {
    axes = axes.map((a) => rotate(a, axes[1], dx * 0.009))
    axes = axes.map((a) => rotate(a, axes[0], dy * 0.009))
    draw(true)
  }
  const resize = (f) => {
    zoom = limit(zoom * f, 0.45, 4.5)
    draw()
  }
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    drag = [e.clientX, e.clientY]
  }
  canvas.onpointermove = (e) => {
    if (drag) {
      turn(e.clientX - drag[0], e.clientY - drag[1])
      drag = [e.clientX, e.clientY]
    }
  }
  canvas.onlostpointercapture = () => {
    drag = null
    draw()
  }
  canvas.onwheel = (e) => {
    if (!e.ctrlKey) {
      e.preventDefault()
      resize(Math.exp(-e.deltaY * 0.001))
    }
  }
  canvas.onkeydown = (e) => {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
      e.preventDefault()
      turn({ ArrowLeft: -16, ArrowRight: 16 }[e.key] || 0, { ArrowUp: -16, ArrowDown: 16 }[e.key] || 0)
    }
  }
  const observer = new ResizeObserver(() => draw())
  observer.observe(canvas)
  reset()
  return {
    reset,
    resize,
    turn,
    set: (style, show) => {
      mode = style
      ligand = show
      mesh = meshFor(model, mode, ligand)
      draw()
    },
    dispose: () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      clearTimeout(timer)
    },
  }
}
