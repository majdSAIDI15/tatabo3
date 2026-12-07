import "server-only";
import QRCode from "qrcode";

/** Crisp vector QR code (prints sharply). Colours follow the ink palette. */
export async function qrSvg(text: string, opts: { dark?: string; light?: string } = {}) {
  return QRCode.toString(text, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 1,
    color: { dark: opts.dark ?? "#1b2420", light: opts.light ?? "#ffffff00" },
  });
}
