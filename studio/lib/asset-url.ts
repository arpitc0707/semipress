// Studio URL for a file in assets/ (served by /api/asset). Browser-safe.
export const assetUrl = (rel: string) => `/api/asset?path=${encodeURIComponent(rel)}`;
