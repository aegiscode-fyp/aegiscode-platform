import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Security guard rails (XSS / code injection). React escapes everything it renders;
    // these rules stop code from bypassing that.
    rules: {
      "react/no-danger": "error",
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      "no-script-url": "error",
      "react/jsx-no-script-url": "error",
      "react/jsx-no-target-blank": ["error", { allowReferrer: false }],
      "no-restricted-properties": [
        "error",
        { property: "innerHTML", message: "Render with React instead (XSS risk)." },
        { property: "outerHTML", message: "Render with React instead (XSS risk)." },
        { property: "insertAdjacentHTML", message: "Render with React instead (XSS risk)." },
        { object: "document", property: "write", message: "Not allowed (XSS risk)." },
      ],
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "src/lib/api/schema.d.ts"]),
]);

export default eslintConfig;
