import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ImageResponse } from "next/og";

export const alt = "AegisCode: zero-upload application security";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The link preview card: the mark and name on the midnight brand background. */
export default async function OpengraphImage() {
  const mark = await readFile(join(process.cwd(), "src/app/icon.svg"), "utf8");
  const src = `data:image/svg+xml;base64,${Buffer.from(mark).toString("base64")}`;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "0 96px",
          color: "#f4f7ff",
          backgroundColor: "#0b0e16",
          backgroundImage:
            "radial-gradient(circle at 78% 30%, rgba(69,211,234,0.22), transparent 45%), radial-gradient(circle at 20% 90%, rgba(44,98,215,0.35), transparent 50%)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
          <img src={src} width={120} height={120} alt="" />
          <div style={{ fontSize: 76, fontWeight: 700, letterSpacing: -2 }}>AegisCode</div>
        </div>
        <div style={{ marginTop: 40, fontSize: 38, lineHeight: 1.3, color: "#c7d2f0", maxWidth: 900 }}>
          Zero-upload application security. SAST, DAST and IAST run on your machine; only findings reach the
          dashboard.
        </div>
        <div style={{ marginTop: 44, display: "flex", gap: 14 }}>
          {["SAST", "DAST", "IAST", "OWASP Top 10"].map((t) => (
            <div
              key={t}
              style={{
                fontSize: 24,
                padding: "8px 18px",
                borderRadius: 999,
                border: "1px solid rgba(69,211,234,0.45)",
                color: "#45d3ea",
              }}
            >
              {t}
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
