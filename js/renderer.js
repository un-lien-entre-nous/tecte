const VERT_SRC = `#version 300 es
in vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

uniform vec2 u_resolution;
uniform vec3 u_gridFrame;     // offsetX, offsetY, cellSizePx (en píxeles físicos)
uniform ivec2 u_gridDims;     // cols, rows
uniform sampler2D u_grid;     // RGBA = pesos de las 4 placas de tinta 100% planas

uniform vec3 u_paper;
uniform vec3 u_dot;
uniform vec3 u_plate0;
uniform vec3 u_plate1;
uniform vec3 u_plate2;
uniform vec3 u_plate3;
// 6 colores de contraste exactos por par: [0x1, 0x2, 0x3, 1x2, 1x3, 2x3]
uniform vec3 u_pairContrasts[6];
uniform float u_skew;         // Inclinación cursiva óptica (0.0 = recta, ~0.24 = cursiva)

out vec4 outColor;

float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}

float segDist(vec2 p, vec2 a, vec2 b) {
  vec2 v = b - a;
  vec2 w = p - a;
  float t = clamp(dot(w, v) / dot(v, v), 0.0, 1.0);
  return length(w - v * t);
}

vec4 fetchCell(int r, int c) {
  if (r < 0 || r >= u_gridDims.y || c < 0 || c >= u_gridDims.x) {
    return vec4(0.0);
  }
  return texelFetch(u_grid, ivec2(c, r), 0);
}

vec4 bridgeFactor(vec4 wPair) {
  return smoothstep(vec4(0.42), vec4(0.82), wPair);
}

/**
 * Encuentra cuál de los 6 pares de placas (0..5) tiene la mayor intersección
 * real en este hueco y devuelve su fuerza de solapamiento.
 */
void findDominantPair(vec4 w, out float bestOv, out int bestPairIdx) {
  float pairs[6] = float[6](
    min(w.r, w.g), // 0: 0×1
    min(w.r, w.b), // 1: 0×2
    min(w.r, w.a), // 2: 0×3
    min(w.g, w.b), // 3: 1×2
    min(w.g, w.a), // 4: 1×3
    min(w.b, w.a)  // 5: 2×3
  );
  bestOv = 0.0;
  bestPairIdx = 0;
  for (int i = 0; i < 6; i++) {
    if (pairs[i] > bestOv) {
      bestOv = pairs[i];
      bestPairIdx = i;
    }
  }
}

void main() {
  vec2 fragPx = vec2(gl_FragCoord.x, u_resolution.y - gl_FragCoord.y);
  float cellPx = u_gridFrame.z;
  vec2 g = (fragPx - u_gridFrame.xy) / cellPx;

  // 1. Trama halftone plana y traslúcida a pantalla completa
  vec2 cellFract = fract(g) - 0.5;
  float dDot = length(cellFract);
  float aa = max(0.018, 0.9 / cellPx);
  float dotMask = 1.0 - smoothstep(0.185 - aa, 0.185 + aa, dDot);

  vec3 paperDotted = mix(u_paper, u_dot, dotMask);

  // Coordenada inclinada para la tinta (mantiene la trama de fondo ortogonal)
  float midY = float(u_gridDims.y) * 0.5;
  vec2 sg = vec2(g.x - (midY - g.y) * u_skew, g.y);

  if (
    sg.x < -1.5 ||
    sg.y < -1.5 ||
    sg.x > float(u_gridDims.x) + 1.5 ||
    sg.y > float(u_gridDims.y) + 1.5
  ) {
    outColor = vec4(paperDotted, 1.0);
    return;
  }

  // 2. Evaluación SDF independiente por placa + detección exacta del par en cruce
  ivec2 base = ivec2(floor(sg));
  vec4 minD = vec4(10.0);
  float minDOverlap = 10.0;
  int overlapPairIdx = 0;

  const float R_DOT = 0.565;
  const float R_ORTH = 0.505;
  const float R_DIAG = 0.405;
  const float K_SMIN = 0.14;

  for (int dr = -1; dr <= 1; dr++) {
    int r = base.y + dr;
    if (r < 0 || r >= u_gridDims.y) continue;

    for (int dc = -1; dc <= 1; dc++) {
      int c = base.x + dc;
      if (c < 0 || c >= u_gridDims.x) continue;

      vec4 w = fetchCell(r, c);
      vec2 a = vec2(float(c) + 0.5, float(r) + 0.5);

      if (any(greaterThan(w, vec4(0.02)))) {
        float distC = length(sg - a);
        for (int ch = 0; ch < 4; ch++) {
          if (w[ch] > 0.02) {
            minD[ch] = smin(minD[ch], distC - R_DOT * w[ch], K_SMIN * w[ch]);
          }
        }

        float wOv = 0.0;
        int pIdx = 0;
        findDominantPair(w, wOv, pIdx);
        if (wOv > 0.28) {
          float dOv = distC - R_DOT * min(1.0, wOv * 1.15);
          if (dOv < minDOverlap) {
            minDOverlap = dOv;
            overlapPairIdx = pIdx;
          }
        }
      }

      if (c + 1 < u_gridDims.x) {
        vec4 bR = bridgeFactor(min(w, fetchCell(r, c + 1)));
        if (any(greaterThan(bR, vec4(0.01)))) {
          float dSeg = segDist(sg, a, a + vec2(1.0, 0.0));
          for (int ch = 0; ch < 4; ch++) {
            if (bR[ch] > 0.01) {
              minD[ch] = smin(minD[ch], dSeg - R_ORTH * bR[ch], K_SMIN);
            }
          }
        }
      }

      if (r + 1 < u_gridDims.y) {
        vec4 bD = bridgeFactor(min(w, fetchCell(r + 1, c)));
        if (any(greaterThan(bD, vec4(0.01)))) {
          float dSeg = segDist(sg, a, a + vec2(0.0, 1.0));
          for (int ch = 0; ch < 4; ch++) {
            if (bD[ch] > 0.01) {
              minD[ch] = smin(minD[ch], dSeg - R_ORTH * bD[ch], K_SMIN);
            }
          }
        }
      }

      if (r + 1 < u_gridDims.y && c + 1 < u_gridDims.x) {
        vec4 rawDR = min(w, fetchCell(r + 1, c + 1)) *
          clamp(1.0 - max(fetchCell(r, c + 1), fetchCell(r + 1, c)), 0.0, 1.0);
        vec4 bDR = bridgeFactor(rawDR);
        if (any(greaterThan(bDR, vec4(0.01)))) {
          float dSeg = segDist(sg, a, a + vec2(1.0, 1.0));
          for (int ch = 0; ch < 4; ch++) {
            if (bDR[ch] > 0.01) {
              minD[ch] = smin(minD[ch], dSeg - R_DIAG * bDR[ch], K_SMIN);
            }
          }
        }
      }

      if (r + 1 < u_gridDims.y && c - 1 >= 0) {
        vec4 rawDL = min(w, fetchCell(r + 1, c - 1)) *
          clamp(1.0 - max(fetchCell(r, c - 1), fetchCell(r + 1, c)), 0.0, 1.0);
        vec4 bDL = bridgeFactor(rawDL);
        if (any(greaterThan(bDL, vec4(0.01)))) {
          float dSeg = segDist(sg, a, a + vec2(-1.0, 1.0));
          for (int ch = 0; ch < 4; ch++) {
            if (bDL[ch] > 0.01) {
              minD[ch] = smin(minD[ch], dSeg - R_DIAG * bDL[ch], K_SMIN);
            }
          }
        }
      }
    }
  }

  vec4 masks = clamp(0.5 - minD / (2.0 * aa), 0.0, 1.0);
  float sumMasks = masks.r + masks.g + masks.b + masks.a;

  if (sumMasks <= 0.001) {
    outColor = vec4(paperDotted, 1.0);
    return;
  }

  // 3. Tintas planas calibradas por placa
  vec3 col = paperDotted;
  vec3 plates[4] = vec3[4](u_plate0, u_plate1, u_plate2, u_plate3);

  for (int ch = 0; ch < 4; ch++) {
    if (masks[ch] > 0.001) {
      vec3 flatInk = plates[ch] * (1.0 - dotMask * 0.045);
      col = mix(col, flatInk, masks[ch]);
    }
  }

  // 4. Anillo de intersección específico para el par exacto de placas en cruce
  float maskOverlap = clamp(0.5 - minDOverlap / (2.0 * aa), 0.0, 1.0);
  if (maskOverlap > 0.001) {
    vec3 contrastFlat = u_pairContrasts[overlapPairIdx];
    float whiteCore = smoothstep(0.30 - aa, 0.30 + aa, -minDOverlap);
    vec3 martensDot = mix(contrastFlat, vec3(1.0), whiteCore);
    col = mix(col, martensDot, maskOverlap);
  }

  outColor = vec4(col, 1.0);
}
`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader error: ${info}`);
  }
  return shader;
}

export class PosterRenderer {
  constructor(canvas, choreographer) {
    this.canvas = canvas;
    this.choreographer = choreographer;
    this.gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });

    this.width = 1;
    this.height = 1;
    this.dpr = 1;
    this.cols = 45;
    this.rows = 25;
    this.gridFrame = [0, 0, 32];
    this.gridBytes = new Uint8Array(this.cols * this.rows * 4);

    if (this.gl) {
      this.initGL();
    }
  }

  initGL() {
    const gl = this.gl;
    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);

    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(`Program link error: ${gl.getProgramInfoLog(prog)}`);
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    this.program = prog;

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    const posLoc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
    this.vao = vao;

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.gridTex = tex;
    this.allocateGridTexture();

    this.uniforms = {
      resolution: gl.getUniformLocation(prog, 'u_resolution'),
      gridFrame: gl.getUniformLocation(prog, 'u_gridFrame'),
      gridDims: gl.getUniformLocation(prog, 'u_gridDims'),
      grid: gl.getUniformLocation(prog, 'u_grid'),
      paper: gl.getUniformLocation(prog, 'u_paper'),
      dot: gl.getUniformLocation(prog, 'u_dot'),
      plate0: gl.getUniformLocation(prog, 'u_plate0'),
      plate1: gl.getUniformLocation(prog, 'u_plate1'),
      plate2: gl.getUniformLocation(prog, 'u_plate2'),
      plate3: gl.getUniformLocation(prog, 'u_plate3'),
      pairContrasts: Array.from({ length: 6 }, (_, idx) =>
        gl.getUniformLocation(prog, `u_pairContrasts[${idx}]`)
      ),
      skew: gl.getUniformLocation(prog, 'u_skew'),
    };
    this.skew = 0.0;
    gl.clearColor(1.0, 1.0, 1.0, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  setSkew(skew) {
    this.skew = skew;
  }

  allocateGridTexture() {
    const gl = this.gl;
    if (!gl) return;
    gl.bindTexture(gl.TEXTURE_2D, this.gridTex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      this.cols,
      this.rows,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      this.gridBytes
    );
  }

  resizeViewport(viewportWidth, viewportHeight, dpr = 1) {
    this.dpr = Math.min(2, Math.max(1, dpr));
    const cssW = Math.max(1, Math.floor(viewportWidth));
    const cssH = Math.max(1, Math.floor(viewportHeight));

    this.width = Math.floor(cssW * this.dpr);
    this.height = Math.floor(cssH * this.dpr);
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;

    if (this.gl) {
      this.gl.viewport(0, 0, this.width, this.height);
    }
  }

  setCustomGridFrame(cols, rows, offsetXPx, offsetYPx, cellPx) {
    const dimsChanged = cols !== this.cols || rows !== this.rows;
    this.cols = cols;
    this.rows = rows;
    this.gridFrame = [offsetXPx, offsetYPx, cellPx];
    this.choreographer.setGridDimensions(cols, rows);

    if (dimsChanged) {
      this.gridBytes = new Uint8Array(cols * rows * 4);
      this.allocateGridTexture();
    }
  }

  resize(viewportWidth, viewportHeight, dpr = 1) {
    this.dpr = Math.min(2, Math.max(1, dpr));
    const cssW = Math.max(1, Math.floor(viewportWidth));
    const cssH = Math.max(1, Math.floor(viewportHeight));

    this.width = Math.floor(cssW * this.dpr);
    this.height = Math.floor(cssH * this.dpr);
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;

    const wordW = this.choreographer.word?.width ?? 30;
    const wordH = this.choreographer.word?.height ?? 9;
    const targetCols = Math.max(45, Math.round(wordW * 1.48));
    const targetRows = Math.max(24, Math.round(wordH * 2.15));
    const minCols = Math.max(34, wordW + 4);
    const minRows = Math.max(14, wordH + 4);

    const minCell = wordW > 36 ? 6 : 9;
    const idealCssCell = Math.min(cssW / targetCols, cssH / targetRows);
    const maxCssCellForWord = Math.min(cssW / minCols, cssH / minRows);
    const cellCss = Math.max(minCell, Math.min(idealCssCell, maxCssCellForWord));

    const newCols = Math.max(minCols, Math.floor(cssW / cellCss));
    const newRows = Math.max(minRows, Math.floor(cssH / cellCss));

    const cellPx = cellCss * this.dpr;
    const offsetX = Math.floor((this.width - newCols * cellPx) * 0.5);
    const offsetY = Math.floor((this.height - newRows * cellPx) * 0.5);
    this.gridFrame = [offsetX, offsetY, cellPx];

    const dimsChanged = newCols !== this.cols || newRows !== this.rows;
    this.cols = newCols;
    this.rows = newRows;
    this.choreographer.setGridDimensions(newCols, newRows);

    if (dimsChanged) {
      this.gridBytes = new Uint8Array(newCols * newRows * 4);
      this.allocateGridTexture();
    }

    if (this.gl) {
      this.gl.viewport(0, 0, this.width, this.height);
    }
  }

  render(inks, time) {
    const gl = this.gl;
    if (!gl) return;

    this.choreographer.writeGrid(this.gridBytes, time);

    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.gridTex);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      this.cols,
      this.rows,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      this.gridBytes
    );

    const u = this.uniforms;
    gl.uniform1i(u.grid, 0);
    gl.uniform2f(u.resolution, this.width, this.height);
    gl.uniform3f(
      u.gridFrame,
      this.gridFrame[0],
      this.gridFrame[1],
      this.gridFrame[2]
    );
    gl.uniform2i(u.gridDims, this.cols, this.rows);

    gl.uniform3fv(u.paper, inks.paper);
    gl.uniform3fv(u.dot, inks.dot);
    gl.uniform3fv(u.plate0, inks.plates[0]);
    gl.uniform3fv(u.plate1, inks.plates[1]);
    gl.uniform3fv(u.plate2, inks.plates[2]);
    gl.uniform3fv(u.plate3, inks.plates[3]);

    for (let i = 0; i < 6; i++) {
      gl.uniform3fv(u.pairContrasts[i], inks.pairContrasts[i]);
    }
    gl.uniform1f(u.skew, this.skew || 0.0);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }
}
