/** @type {import('next').NextConfig} */
const nextConfig = {
  // Make sure the prompt and knowledge files ship with the serverless chat route.
  outputFileTracingIncludes: {
    "/api/chat": ["./prompts/**/*", "./knowledge/**/*"],
  },
};

export default nextConfig;
