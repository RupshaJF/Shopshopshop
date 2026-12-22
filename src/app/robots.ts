import type { MetadataRoute } from 'next';

/** Account, checkout, admin and API areas are never crawled. (The sitemap line is added with the storefront catalogue pages.) */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        disallow: ['/admin', '/api', '/account', '/checkout', '/en/account', '/en/checkout'],
      },
    ],
  };
}
