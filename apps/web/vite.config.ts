import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";

const envDir = fileURLToPath(new URL("../../", import.meta.url));

export default defineConfig(({ mode }) => {
  const { PORT = "3001" } = loadEnv(mode, envDir, "PORT");

  return {
    envDir,
    plugins: [react(), tailwindcss()],
    server: {
      proxy: { "/api": "http://127.0.0.1:" + PORT },
    },
  };
});
