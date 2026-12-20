/** @type {import('next').NextConfig} */
const nextConfig = {
  // Static export: the whole site is plain files, so it hosts free on Vercel or Netlify.
  output: "export",
  images: { unoptimized: true },
  reactStrictMode: true,
};

export default nextConfig;
