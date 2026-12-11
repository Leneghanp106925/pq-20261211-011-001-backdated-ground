const major = 1;
const tag = [82, 83];
const headerLength = 7;

export function encode(width, height, pixels) {
  if (!Number.isInteger(width) || !Number.isInteger(height) ||
      width < 1 || height < 1 || width > 255 || height > 255 || pixels.length !== width * height) {
    throw new Error('瓦片尺寸错误');
  }
  const repeats = [];
  for (let index = 0; index < pixels.length;) {
    const value = pixels[index];
    let run = 1;
    while (run < 255 && index + run < pixels.length && pixels[index + run] === value) run++;
    repeats.push(run, value);
    index += run;
  }
  const packed = repeats.length < pixels.length;
  return Uint8Array.from([...tag, major, width, height, Number(packed), 0, ...(packed ? repeats : pixels)]);
}

export function decode(data) {
  if (!(data instanceof Uint8Array) || data.length < headerLength ||
      data[0] !== tag[0] || data[1] !== tag[1] || data[2] !== major || data[6] !== 0) {
    throw new Error('瓦片签名或版式错误');
  }
  const [, , , width, height, mode] = data;
  if (!width || !height || mode > 1) throw new Error('瓦片头部错误');
  const content = data.subarray(headerLength);
  let pixels;
  if (mode === 0) {
    if (content.length !== width * height) throw new Error('瓦片正文长度错误');
    pixels = content.slice();
  } else {
    if (content.length % 2) throw new Error('瓦片重复段缺字节');
    pixels = new Uint8Array(width * height);
    let output = 0;
    for (let index = 0; index < content.length; index += 2) {
      const [count, value] = content.subarray(index, index + 2);
      if (!count || output + count > pixels.length) throw new Error('瓦片重复段越界');
      pixels.fill(value, output, output + count);
      output += count;
    }
    if (output !== pixels.length) throw new Error('瓦片重复段长度错误');
  }
  return {pixels, width, height};
}
