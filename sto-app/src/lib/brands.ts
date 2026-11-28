// Значки марок — той самий файл, що й на основному сайті (js/brands.js, Simple Icons CC0)
import '../../../js/brands.js';

export interface Brand { key: string; t: string; c: string; d?: string; m?: string }
interface BrandsApi { detect(s: string): Brand | null }

export function detectBrand(model: string | null | undefined): Brand | null {
  const b = (globalThis as unknown as { Brands?: BrandsApi }).Brands;
  return b && model ? b.detect(model) : null;
}
