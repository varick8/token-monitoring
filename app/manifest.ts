import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Token AI Monitor',
    short_name: 'Token Monitor',
    start_url: '/dashboard',
    display: 'standalone',
    background_color: '#f5f7fb',
    theme_color: '#2563eb',
  };
}
