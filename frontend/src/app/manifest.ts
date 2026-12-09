import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "AegisCode",
    short_name: "AegisCode",
    description: "Zero-upload application security: only findings, never code, reach the dashboard.",
    start_url: "/orgs",
    display: "standalone",
    background_color: "#0b0e16",
    theme_color: "#0b163f",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
