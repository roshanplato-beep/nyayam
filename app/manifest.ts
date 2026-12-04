import type { MetadataRoute } from "next";

// "Add to home screen" on Android/iOS: opens full-screen like an app, straight to the mic.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Nyayam (prototype)",
    short_name: "Nyayam",
    description: "Voice answers on Tamil Nadu court procedure. Study prototype, not legal advice.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#fdfcec",
    theme_color: "#1a1a18",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
