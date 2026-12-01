import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 產生精簡的獨立伺服器（.next/standalone），Docker 映像只需要這些檔案
  output: "standalone",
};

export default nextConfig;
