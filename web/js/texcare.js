// Surface pictures (brick, tiles, wood and so on) live in the phone's graphics memory. On an iPhone some
// were found empty, most likely because memory was short, and those surfaces turned black. So they
// are sent a few at a time before a scene is first drawn, then looked at, and any that came up empty are sent
// again.
const wait = () => new Promise((r) => setTimeout(r, 0));

// every picture used under some objects that has its own pixels here (not ones drawn by the GPU itself)
function pictures(renderer, roots) {
  const out = new Set(), add = (t) => { if (t && t.isTexture && !t.isRenderTargetTexture && !t.isDepthTexture && t.image && (t.image.data || t.image.width)) out.add(t); };
  for (const r of roots) r.traverse((o) => {
    for (const m of o.material ? [].concat(o.material) : []) {
      for (const k in m) if (m[k] && m[k].isTexture) add(m[k]);
      // (and those only its shader knows: the ground's layers)
      const U = m.uniforms || renderer.properties.get(m).uniforms;
      if (U) for (const u of Object.values(U)) if (u) [].concat(u.value).forEach(add);
    }
  });
  return [...out];
}

export async function sendPictures(renderer, roots, gate = wait) {
  let n = 0;
  for (const t of pictures(renderer, roots)) { renderer.initTexture(t); if (++n % 3 === 0) await gate(); }
}

// Is a picture empty in graphics memory? Its smallest copy is one pixel, the average of all the others: an empty
// one has no colour and no alpha. The full-size copy is looked at in the middle too when it is solid.
let fb = null; const px = new Uint8Array(4);
function empty(renderer, t) {
  const g = renderer.properties.get(t).__webglTexture; if (!g) return false;      // not sent yet
  const gl = renderer.getContext(), w = t.image.width, h = t.image.height;
  const read = (level, x, y, z) => {
    if (t.isDataArrayTexture) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, g, level, z);
    else gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, g, level);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return true;     // can't be read: leave it be
    gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return px[0] + px[1] + px[2] + px[3] > 0;
  };
  fb = fb || gl.createFramebuffer(); renderer.state.bindFramebuffer(gl.FRAMEBUFFER, fb);
  let ok = true;
  for (let z = 0; ok && z < (t.isDataArrayTexture ? t.image.depth : 1); z++) {
    if (t.generateMipmaps && t.minFilter > 1006) ok = read(Math.floor(Math.log2(Math.max(w, h))), 0, 0, z);
    if (ok && t.image.data) ok = read(0, w >> 1, h >> 1, z) || !t.image.data[((z * h + (h >> 1)) * w + (w >> 1)) * 4 + 3];
  }
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
  renderer.state.bindFramebuffer(gl.FRAMEBUFFER, null);
  return !ok;
}

// look over what is on show and send again whatever is empty; returns how many were
// (one look at a time: a second waits for the first)
let looking = Promise.resolve(0);
export function healPictures(renderer, roots, busy = () => false) {
  return looking = looking.catch(() => 0).then(() => look(renderer, roots, busy));
}
async function look(renderer, roots, busy) {
  let bad = 0, n = 0;
  for (const t of pictures(renderer, roots)) {
    while (busy()) await new Promise((r) => setTimeout(r, 300));
    if (t.isCubeTexture || t.isData3DTexture || t.isCompressedTexture) continue;
    if (t.image.data && (t.type !== 1009 || t.format !== 1023)) continue;      // only plain RGBA pictures can be read back
    const before = renderer.getRenderTarget();
    if (empty(renderer, t)) { bad++; t.dispose(); t.needsUpdate = true; renderer.initTexture(t); }
    renderer.setRenderTarget(before);
    if (++n % 2 === 0) await wait();
  }
  return bad;
}
