// The place's splats as they are shipped: splats.pack, which holds every number of splats.bin bit for bit in less room.
//
//   const { count, position, scale, quat, rgba, filmed, flat, rest } = await unpackSplats(arrayBuffer);
//
// What the pack does to be smaller, and what is undone here (tools: pack_splats.py made it):
// - every float's four bytes lie apart, a plane of N bytes for each; a plane is deflated or stored as it is;
// - a quaternion is of unit length: its largest part is kept as the few last-place steps it lies from the value the
//   other three give, with which part it is and its sign;
// - red, green and blue are kept as their difference from the bytes the colour from everywhere gives;
// - of the by-direction bytes, green is kept less red and blue less green.
// The directions the splats were filmed from are in the pack only where its header says so; without them `filmed` is
// all noughts (splats.js reads it only for uTrust, which a game that never sets it never uses).
//
// Started as a worker and sent the pack's address, this file fetches and unpacks it off the page's thread, which has the
// game's models to read meanwhile, and sends the arrays back (splats.js does that, and unpacks on the page where a
// worker cannot be had).
export async function unpackSplats(buffer) {
  const size = new DataView(buffer).getUint32(0, true);
  const about = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size)));
  const N = about.count, terms = about.terms, planes = {};
  let at = 4 + size;
  await Promise.all(about.planes.map(async ([name, bytes, method]) => {
    const packed = new Uint8Array(buffer, at, bytes); at += bytes;
    planes[name] = method === 'stored' ? packed
      : new Uint8Array(await new Response(new Response(packed).body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    if (planes[name].length !== N) throw new Error('splats.pack: ' + name + ' is ' + planes[name].length + ' bytes for ' + N + ' splats');
  }));

  // a table of floats from its planes: the four bytes of each put back together (lowest first, as the file has them)
  const floats = (name, parts) => {
    const out = new Float32Array(N * parts), words = new Uint32Array(out.buffer);
    for (let c = 0; c < parts; c++) {
      const b0 = planes[name + '.' + c + '.0'], b1 = planes[name + '.' + c + '.1'], b2 = planes[name + '.' + c + '.2'], b3 = planes[name + '.' + c + '.3'];
      for (let i = 0, o = c; i < N; i++, o += parts) words[o] = b0[i] | b1[i] << 8 | b2[i] << 16 | b3[i] << 24;
    }
    return out;
  };
  // the same sum pack_splats.py made of a field's 32-bit words: a pack that unpacks to other numbers is refused
  const check = (name, array) => {
    const words = new Uint32Array(array.buffer); let sum = 0;
    for (let i = 0, k = 1; i < words.length; i++) { sum = (sum + Math.imul(words[i], k)) | 0; if (++k > 65521) k = 1; }
    if ((sum >>> 0) !== about.check[name]) throw new Error('splats.pack: ' + name + ' does not unpack to the numbers it was made from');
  };

  const position = floats('position', 3), scale = floats('scale', 3), flat = floats('flat', 3);
  const filmed = about.filmed ? floats('filmed', 3) : new Float32Array(N * 3);

  const quat = new Float32Array(N * 4), bits = new Int32Array(quat.buffer), others = floats('quat.other', 3);
  const which = planes['quat.which'], step = planes['quat.step'], one = new Float32Array(1), oneBits = new Int32Array(one.buffer);
  for (let i = 0; i < N; i++) {
    const big = which[i] & 3, a = others[3 * i], b = others[3 * i + 1], c = others[3 * i + 2];
    let sum = a * a; sum = sum + b * b; sum = sum + c * c;
    one[0] = Math.sqrt(Math.max(0, 1 - sum));
    const k = 4 * i;                                           // the other three keep their order around the largest
    quat[k + (big === 0 ? 1 : 0)] = a; quat[k + (big <= 1 ? 2 : 1)] = b; quat[k + (big === 3 ? 2 : 3)] = c;
    bits[k + big] = (oneBits[0] + (step[i] << 24 >> 24)) | (which[i] & 4 ? 0x80000000 : 0);
  }
  check('quat', quat);

  const rgba = new Uint8Array(N * 4), alpha = planes['rgba.alpha'], red = planes['rgba.0'], green = planes['rgba.1'], blue = planes['rgba.2'];
  const given = v => Math.floor(Math.min(1, Math.max(0, v)) * 255 + 0.5);
  for (let i = 0; i < N; i++) {
    rgba[4 * i] = given(flat[3 * i]) + red[i]; rgba[4 * i + 1] = given(flat[3 * i + 1]) + green[i]; rgba[4 * i + 2] = given(flat[3 * i + 2]) + blue[i];
    rgba[4 * i + 3] = alpha[i];
  }
  check('rgba', rgba);

  const wide = 3 * terms, rest = new Uint8Array(N * wide);
  for (let t = 0; t < terms; t++) {
    const r = planes['rest.' + 3 * t], g = planes['rest.' + (3 * t + 1)], b = planes['rest.' + (3 * t + 2)];
    for (let i = 0, o = 3 * t; i < N; i++, o += wide) { const R = r[i], G = (g[i] + R) & 255; rest[o] = R; rest[o + 1] = G; rest[o + 2] = b[i] + G; }
  }
  return { count: N, position, scale, quat, rgba, filmed, flat, rest };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async event => {
    try {
      const response = await fetch(event.data); if (!response.ok) throw new Error(event.data + ': ' + response.status);
      const got = await unpackSplats(await response.arrayBuffer());
      self.postMessage(got, [got.position.buffer, got.scale.buffer, got.quat.buffer, got.rgba.buffer, got.filmed.buffer, got.flat.buffer, got.rest.buffer]);
    } catch (error) { self.postMessage({ error: String((error && error.message) || error) }); }
  };
}
