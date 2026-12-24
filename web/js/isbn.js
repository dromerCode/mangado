// EAN-13 de libros. Se valida también al pegar o usar un lector de teclado.
export function validISBN(code) {
  return /^97[89]\d{10}$/.test(code) &&
    [...code].reduce((sum, d, i) => sum + Number(d) * (i % 2 ? 3 : 1), 0) % 10 === 0;
}

/** Las cifras de un código escrito con espacios, guiones o «ISBN» delante. null si no lo parece. */
export function codeIn(text) {
  const code = text.trim().replace(/^isbn(?:-13)?[:\s]*/i, "").replace(/[\s-]/g, "");
  return /^\d{8,}$/.test(code) ? code : null;
}

/** El tomo que lleva ese código, si ya lo has apuntado alguna vez. */
export function byISBN(code, series) {
  for (const s of series) {
    const volume = s.volumes.find((v) => v.isbn === code);
    if (volume) return { series: s, number: volume.number };
  }
  return null;
}

// Cada dígito ocupa siete módulos en cuatro franjas. El primer 9 se
// codifica en la paridad LGGLGL de los seis dígitos de la izquierda.
const widths = ["3211","2221","2122","1411","1132","1231","1114","1312","1213","3112"];
function decode(runs, start) {
  const unit = runs.slice(start, start + 59).reduce((a,b) => a+b, 0) / 95;
  if (unit < 1 || [0,1,2,27,28,29,30,31,56,57,58].some(i => Math.abs(runs[start+i]/unit - 1) > .75)) return;
  let code = "9";
  for (let i = 0; i < 12; i++) {
    const offset = start + (i < 6 ? 3 : 8) + i * 4;
    const bars = runs.slice(offset, offset + 4);
    if ([1,2,4].includes(i)) bars.reverse();
    const scale = bars.reduce((a,b) => a+b, 0) / 7;
    const digit = widths.indexOf(bars.map(x => Math.round(x / scale)).join(""));
    if (digit < 0) return;
    code += digit;
  }
  if (validISBN(code)) return code;
}

export function scanLine(line) {
  const threshold = (Math.min(...line) + Math.max(...line)) / 2;
  const runs = [0];
  for (const pixel of line) {
    if ((pixel < threshold) !== (runs.length % 2 === 0)) runs.push(0);
    runs[runs.length - 1]++;
  }
  if (runs.length % 2 === 0) runs.push(0);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i + 58 < runs.length; i += 2) {
      const code = decode(runs, i);
      if (code) return code;
    }
    runs.reverse();
  }
}

/** Busca un ISBN en una imagen. Si salen dos distintos, no se fía. */
export function scanPixels({ data, width, height }, lines = 80) {
  const hits = new Set();
  for (const vertical of [false, true]) {
    const length = vertical ? height : width, across = vertical ? width : height;
    const line = new Uint8Array(length);
    for (let y = 0; y < across; y += Math.max(1, Math.floor(across / lines))) {
      for (let x = 0; x < length; x++) line[x] = data[4 * (vertical ? x * width + y : y * width + x) + 1];
      const code = scanLine(line);
      if (code) hits.add(code);
    }
  }
  return hits.size === 1 ? [...hits][0] : null;
}

export async function scanPhoto(file) {
  const image = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 2000 / Math.max(image.width, image.height));
  canvas.width = image.width * scale;
  canvas.height = image.height * scale;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return scanPixels(ctx.getImageData(0, 0, canvas.width, canvas.height));
}
