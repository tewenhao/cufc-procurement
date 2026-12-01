import type { MetadataRoute } from "next";

// Lets people add the app to their home screen. Push notifications on
// iPhone only work once it's installed this way.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CUFC procurement",
    short_name: "CUFC kit",
    description: "Request, approve and track kit purchases for CUFC.",
    start_url: "/",
    display: "standalone",
    background_color: "#f9fafb",
    theme_color: "#1f4e8c",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/icon-512-maskable.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
