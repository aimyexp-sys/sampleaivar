import sharp from "sharp";

const HASH_WIDTH = 9;
const HASH_HEIGHT = 8;
const TOTAL_HASH_BITS = (HASH_WIDTH - 1) * HASH_HEIGHT;

/** Difference-hash (dHash) of a screenshot crop — the healing engine's visual-similarity signal. */
export async function computeCropHash(imageBuffer: Buffer): Promise<string> {
  if (imageBuffer.length === 0) return "";
  const { data } = await sharp(imageBuffer)
    .resize(HASH_WIDTH, HASH_HEIGHT, { fit: "fill" })
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  let bits = "";
  for (let row = 0; row < HASH_HEIGHT; row++) {
    for (let col = 0; col < HASH_WIDTH - 1; col++) {
      const left = data[row * HASH_WIDTH + col];
      const right = data[row * HASH_WIDTH + col + 1];
      bits += left < right ? "1" : "0";
    }
  }
  return BigInt(`0b${bits}`).toString(16);
}

/** 1.0 = identical crop, 0.0 = maximally different (Hamming distance over the hash bits). */
export function hashSimilarity(hashA: string, hashB: string): number {
  if (!hashA || !hashB) return 0;
  let xor = BigInt(`0x${hashA}`) ^ BigInt(`0x${hashB}`);
  let distance = 0;
  while (xor > BigInt(0)) {
    distance += Number(xor & BigInt(1));
    xor >>= BigInt(1);
  }
  return 1 - distance / TOTAL_HASH_BITS;
}
