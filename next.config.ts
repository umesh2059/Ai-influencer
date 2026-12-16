import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  // There's an extra package-lock.json in the user's home folder, which made Next.js guess
  // the wrong project root. Point it at this folder explicitly.
  turbopack: {
    root: path.join(__dirname),
  },
  async redirects() {
    return [
      {
        source: "/signin",
        destination: "/auth/signin",
        permanent: true,
      },
      {
        source: "/login",
        destination: "/auth/signin",
        permanent: true,
      },
      {
        source: "/signup",
        destination: "/auth/signin",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
