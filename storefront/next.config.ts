import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // Slice 1.5: Catalog placeholder images are now PNG raster format
    // instead of SVG (storefront/public/images/catalog/*.png) to avoid
    // SVG rendering issues in the browser. Standard Next.js image
    // optimization applies.
  },
};

export default nextConfig;
