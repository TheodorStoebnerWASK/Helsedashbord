/** @type {import('next').NextConfig} */
const nextConfig = {
  images: { unoptimized: true },
  outputFileTracingIncludes: { '/api/pa/radar': ['./data/pa/radar/**/*', './data/pa/marked.json'], '/api/pa/marked': ['./data/pa/marked.json', './data/pa/radar/**/*'], '/api/data': ['./data/dashboard.json'], '/api/innspill': ['./data/innspill.json'], '/api/debatter': ['./data/debatter.json'] },
};
export default nextConfig;
