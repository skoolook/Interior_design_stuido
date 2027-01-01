import type { MetadataRoute } from "next";

/** Search engines may show the front page and the marketplace. Robots that collect pages to copy or to train on may not. */
const COLLECTORS = ["GPTBot", "ChatGPT-User", "OAI-SearchBot", "ClaudeBot", "Claude-User", "Claude-SearchBot", "anthropic-ai", "CCBot", "Google-Extended", "Applebot-Extended", "PerplexityBot", "Perplexity-User", "Bytespider", "Amazonbot", "meta-externalagent", "FacebookBot", "cohere-ai", "Diffbot", "ImagesiftBot", "Omgilibot", "AhrefsBot", "SemrushBot", "MJ12bot", "DotBot"];
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: COLLECTORS, disallow: "/" },
      { userAgent: "*", allow: ["/$", "/market"], disallow: ["/", "/market/desk", "/market/orders", "/market/basket"] },
    ],
  };
}
