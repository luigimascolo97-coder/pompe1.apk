// Lettura ZIP senza librerie esterne (archivi annuali Aruba): central directory + inflate (deflate raw, RFC 1951).
// Gestisce file "stored" e "deflate", ZIP annidati compresi.

const LBITS = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const LBASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const DBITS = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const DBASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const CLC = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

interface Tree { table: Uint16Array; trans: Uint16Array }
const tree = (): Tree => ({ table: new Uint16Array(16), trans: new Uint16Array(288) });

function build(t: Tree, lengths: Uint8Array, off: number, num: number) {
  t.table.fill(0);
  for (let i = 0; i < num; i++) t.table[lengths[off + i]]++;
  t.table[0] = 0;
  const offs = new Uint16Array(16);
  for (let i = 0, sum = 0; i < 16; i++) {
    offs[i] = sum;
    sum += t.table[i];
  }
  for (let i = 0; i < num; i++) if (lengths[off + i]) t.trans[offs[lengths[off + i]]++] = i;
}

export function inflateRaw(src: Uint8Array, size = 0): Uint8Array {
  let pos = 0;
  let tag = 0;
  let bits = 0;
  let out = new Uint8Array(size > 0 ? size : Math.max(1024, src.length * 4));
  let len = 0;
  const ensure = (n: number) => {
    if (len + n <= out.length) return;
    const next = new Uint8Array(Math.max(out.length * 2, len + n));
    next.set(out.subarray(0, len));
    out = next;
  };
  const bit = () => {
    if (!bits--) {
      tag = src[pos++];
      bits = 7;
    }
    const b = tag & 1;
    tag >>>= 1;
    return b;
  };
  const read = (num: number, base: number) => {
    let v = 0;
    for (let i = 0; i < num; i++) v |= bit() << i;
    return v + base;
  };
  const decode = (t: Tree) => {
    let sum = 0;
    let cur = 0;
    let l = 0;
    do {
      cur = 2 * cur + bit();
      l++;
      sum += t.table[l];
      cur -= t.table[l];
    } while (cur >= 0);
    return t.trans[sum + cur];
  };
  const lt = tree();
  const dt = tree();
  const lengths = new Uint8Array(320);
  let final = 0;
  do {
    final = bit();
    const type = read(2, 0);
    if (type === 0) {
      bits = 0;
      const n = src[pos] | (src[pos + 1] << 8);
      pos += 4;
      ensure(n);
      out.set(src.subarray(pos, pos + n), len);
      len += n;
      pos += n;
      continue;
    }
    if (type === 1) {
      lengths.fill(0);
      for (let i = 0; i < 144; i++) lengths[i] = 8;
      for (let i = 144; i < 256; i++) lengths[i] = 9;
      for (let i = 256; i < 280; i++) lengths[i] = 7;
      for (let i = 280; i < 288; i++) lengths[i] = 8;
      build(lt, lengths, 0, 288);
      for (let i = 0; i < 30; i++) lengths[i] = 5;
      build(dt, lengths, 0, 30);
    } else if (type === 2) {
      const hlit = read(5, 257);
      const hdist = read(5, 1);
      const hclen = read(4, 4);
      lengths.fill(0);
      for (let i = 0; i < hclen; i++) lengths[CLC[i]] = read(3, 0);
      const ct = tree();
      build(ct, lengths, 0, 19);
      lengths.fill(0);
      for (let num = 0; num < hlit + hdist; ) {
        const sym = decode(ct);
        if (sym === 16) {
          const prev = lengths[num - 1];
          for (let n = read(2, 3); n; n--) lengths[num++] = prev;
        } else if (sym === 17) {
          for (let n = read(3, 3); n; n--) lengths[num++] = 0;
        } else if (sym === 18) {
          for (let n = read(7, 11); n; n--) lengths[num++] = 0;
        } else lengths[num++] = sym;
      }
      build(lt, lengths, 0, hlit);
      build(dt, lengths, hlit, hdist);
    } else throw new Error("ZIP danneggiato");
    for (;;) {
      const sym = decode(lt);
      if (sym === 256) break;
      if (sym < 256) {
        ensure(1);
        out[len++] = sym;
        continue;
      }
      const s = sym - 257;
      const l = read(LBITS[s], LBASE[s]);
      const ds = decode(dt);
      const d = read(DBITS[ds], DBASE[ds]);
      ensure(l);
      for (let i = 0; i < l; i++, len++) out[len] = out[len - d];
    }
  } while (!final);
  return out.subarray(0, len);
}

export interface ZipEntry { name: string; data: Uint8Array }

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

export function isZip(b: Uint8Array) {
  return b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;
}

// tutti i file contenuti (anche dentro ZIP annidati); onEntry permette di elaborare a blocchi
export async function unzip(buf: Uint8Array, onEntry?: (done: number, total: number) => Promise<void> | void): Promise<ZipEntry[]> {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) {
    if (u32(buf, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("Archivio ZIP non valido");
  const count = u16(buf, eocd + 10);
  let p = u32(buf, eocd + 16);
  const out: ZipEntry[] = [];
  for (let n = 0; n < count; n++) {
    if (u32(buf, p) !== 0x02014b50) break;
    const method = u16(buf, p + 10);
    const csize = u32(buf, p + 20);
    const usize = u32(buf, p + 24);
    const nlen = u16(buf, p + 28);
    const elen = u16(buf, p + 30);
    const clen = u16(buf, p + 32);
    const local = u32(buf, p + 42);
    const name = utf8(buf.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + elen + clen;
    if (name.endsWith("/")) continue;
    const start = local + 30 + u16(buf, local + 26) + u16(buf, local + 28);
    const raw = buf.subarray(start, start + csize);
    const data = method === 0 ? raw : method === 8 ? inflateRaw(raw, usize) : null;
    if (!data) continue;
    if (isZip(data)) out.push(...(await unzip(data)));
    else out.push({ name, data });
    await onEntry?.(n + 1, count);
  }
  return out;
}

export function utf8(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; ) {
    const c = b[i++];
    if (c < 0x80) s += String.fromCharCode(c);
    else if (c < 0xe0) s += String.fromCharCode(((c & 0x1f) << 6) | (b[i++] & 0x3f));
    else if (c < 0xf0) s += String.fromCharCode(((c & 0x0f) << 12) | ((b[i++] & 0x3f) << 6) | (b[i++] & 0x3f));
    else {
      const cp = ((c & 0x07) << 18) | ((b[i++] & 0x3f) << 12) | ((b[i++] & 0x3f) << 6) | (b[i++] & 0x3f);
      s += String.fromCodePoint(cp);
    }
  }
  return s;
}

export function base64ToBytes(b64: string): Uint8Array {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const map = new Uint8Array(256);
  for (let i = 0; i < 64; i++) map[A.charCodeAt(i)] = i;
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, "");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n = (map[clean.charCodeAt(i)] << 18) | (map[clean.charCodeAt(i + 1)] << 12) | (map[clean.charCodeAt(i + 2)] << 6) | map[clean.charCodeAt(i + 3)];
    if (o < out.length) out[o++] = (n >> 16) & 255;
    if (o < out.length) out[o++] = (n >> 8) & 255;
    if (o < out.length) out[o++] = n & 255;
  }
  return out;
}
