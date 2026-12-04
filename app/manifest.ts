import type { MetadataRoute } from "next";

// "Add to home screen" on Android/iOS: opens full-screen like an app, straight to the mic.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Nyaya Voice (prototype)",
    short_name: "Nyaya Voice",
    description: "Voice answers on Tamil Nadu court procedure. Study prototype, not legal advice.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f8fafc",
    theme_color: "#1e3a8a",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
