/** Local product artwork map kept minimal for Enku Made custom brand tiles. */
export type BrandAsset = {
  name: string;
  category: "Payments" | "Banks" | "Apps" | "Crypto";
  light: string;
  dark: string;
  tileArtwork?: string;
  tileBackground?: string;
  proportion: number;
  scale: number;
};

export const brandMarks: Record<string, BrandAsset> = {};

export type BrandName = keyof typeof brandMarks;
