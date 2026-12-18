import { useQuery } from "@tanstack/react-query";
import { ENV } from "varlock/env";

import { apiClient } from "@/lib/api-client";

export type AppVersions = {
  frontend: string | null;
  admin: string | null;
  backend: string | null;
};

/// Each nginx app serves the `version.json` written at Docker build time.
/// Missing in local dev (Vite serves index.html instead), hence "dev".
async function fetchStaticVersion(baseUrl: string): Promise<string | null> {
  try {
    const res = await fetch(new URL("/version.json", baseUrl), { cache: "no-store" });
    if (!res.ok) return null;
    const body = (await res.json()) as { version?: string };
    return body.version || "dev";
  } catch (error) {
    return error instanceof SyntaxError ? "dev" : null;
  }
}

async function fetchBackendVersion(): Promise<string | null> {
  try {
    const res = await apiClient.api.version.$get();
    return res.ok ? (await res.json()).version : null;
  } catch {
    return null;
  }
}

export function useAppVersions() {
  return useQuery({
    queryKey: ["app-versions"],
    queryFn: async (): Promise<AppVersions> => {
      const [frontend, admin, backend] = await Promise.all([
        fetchStaticVersion(ENV.FRONTEND_URL),
        fetchStaticVersion(window.location.origin),
        fetchBackendVersion(),
      ]);
      return { frontend, admin, backend };
    },
  });
}

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

/// Highest release among the known versions. Staging versions are commit SHAs
/// that can't be ordered, so the first known one is returned then.
export function highestVersion(versions: AppVersions): string | null {
  const known = Object.values(versions).filter((v): v is string => !!v);
  const releases = known.filter((v) => SEMVER.test(v));
  if (releases.length === 0) return known[0] ?? null;
  return releases.reduce((max, v) => (compareSemver(v, max) > 0 ? v : max));
}

function compareSemver(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}
