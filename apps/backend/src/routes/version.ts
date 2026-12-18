import { readFileSync } from "node:fs";
import { join } from "node:path";

import { Hono } from "hono";

/// Written by the Dockerfile from the release tag (or commit SHA on staging).
/// Missing in local dev, where the version is "dev".
function readVersion(): string {
  try {
    const file = readFileSync(join(process.cwd(), "version.json"), "utf8");
    return (JSON.parse(file) as { version?: string }).version || "dev";
  } catch {
    return "dev";
  }
}

const version = readVersion();

export const versionRoutes = new Hono().get("/", (c) => c.json({ version }));
