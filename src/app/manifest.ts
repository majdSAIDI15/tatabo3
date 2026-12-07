import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "مجلس — مجالس تدارس القرآن",
    short_name: "مجلس",
    description: "متابعة الحضور والحفظ والتحضير في مجالس تدارس القرآن الكريم",
    lang: "ar",
    dir: "rtl",
    start_url: "/start",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f4efe4",
    theme_color: "#155e4b",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icon-maskable.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
    ],
  };
}
