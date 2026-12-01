import { ImageResponse } from "next/og";

// App icons drawn in code, so the repo holds no binary image files.
// Served at /icons/icon-192.png, /icons/icon-512.png,
// /icons/icon-512-maskable.png and /icons/apple-touch-icon.png.
const ICONS: Record<string, { size: number; rounded: boolean; scale: number }> = {
  "icon-192.png": { size: 192, rounded: true, scale: 0.3 },
  "icon-512.png": { size: 512, rounded: true, scale: 0.3 },
  "icon-512-maskable.png": { size: 512, rounded: false, scale: 0.22 },
  "apple-touch-icon.png": { size: 180, rounded: false, scale: 0.3 },
};

export const dynamic = "force-static";

export function generateStaticParams() {
  return Object.keys(ICONS).map((name) => ({ name }));
}

export async function GET(_request: Request, ctx: RouteContext<"/icons/[name]">) {
  const { name } = await ctx.params;
  const icon = ICONS[name];
  if (!icon) return new Response("Not found", { status: 404 });

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#1f4e8c",
          borderRadius: icon.rounded ? icon.size * 0.22 : 0,
          color: "white",
          fontSize: icon.size * icon.scale,
          fontWeight: 700,
          letterSpacing: -1,
        }}
      >
        CUFC
      </div>
    ),
    { width: icon.size, height: icon.size },
  );
}
