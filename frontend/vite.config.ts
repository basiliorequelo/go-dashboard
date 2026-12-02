import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig(({ mode }) => {
  const backendEnv = loadEnv(mode, "../backend", "");
  return {
    plugins: [react()],
    server: {
      port: 5173,
      allowedHosts: ["preterrestrial-jeffie-forlornly.ngrok-free.dev"],
      proxy: {
        "/api": {
          target: "http://localhost:3001",
          headers: { Authorization: `Bearer ${backendEnv.APP_TOKEN}` },
        },
      },
    },
  };
});
