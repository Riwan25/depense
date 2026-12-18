#!/usr/bin/env node
/**
 * Interactive production release: picks the next app version and the apps to redeploy,
 * then pushes an annotated `vX.Y.Z` tag. The GitHub `deploy` workflow reads the `apps:` line of
 * the tag message to know which images to build and which Dokploy apps to redeploy.
 *
 * The version lives only in git tags (no release commit), so a hotfix branch can be released
 * and merged back into `main` without conflicts.
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";

import * as p from "@clack/prompts";

const APPS = ["frontend", "admin", "backend"];
/** Root files that end up in every image: a change here pre-selects every app. */
const SHARED_FILES = new Set([
  ".dockerignore",
  ".env.shared",
  ".npmrc",
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "turbo.json",
]);
const SEMVER_TAG = /^v(\d+)\.(\d+)\.(\d+)$/;

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();

function exitOnCancel(value) {
  if (p.isCancel(value)) {
    p.cancel("Release cancelled.");
    process.exit(0);
  }
  return value;
}

function fail(message) {
  p.cancel(message);
  process.exit(1);
}

function latestVersionTag() {
  return git("tag", "--list", "v*", "--sort=-v:refname")
    .split("\n")
    .find((tag) => SEMVER_TAG.test(tag));
}

function bump(tag, type) {
  const [, major, minor, patch] = (tag ?? "v0.0.0").match(SEMVER_TAG).map(Number);
  if (type === "major") return `v${major + 1}.0.0`;
  if (type === "minor") return `v${major}.${minor + 1}.0`;
  return `v${major}.${minor}.${patch + 1}`;
}

function readPackageJson(dir) {
  return JSON.parse(readFileSync(`${dir}/package.json`, "utf8"));
}

/** Folders of the workspace packages (`packages/*`) each app depends on, transitively. */
function appPackageDirs() {
  const dirByName = new Map(
    readdirSync("packages").map((dir) => [
      readPackageJson(`packages/${dir}`).name,
      `packages/${dir}`,
    ]),
  );
  const workspaceDeps = (dir) => {
    const pkg = readPackageJson(dir);
    return Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).filter((name) =>
      dirByName.has(name),
    );
  };

  return new Map(
    APPS.map((app) => {
      const found = new Set();
      const queue = workspaceDeps(`apps/${app}`);
      while (queue.length > 0) {
        const dir = dirByName.get(queue.pop());
        if (found.has(dir)) continue;
        found.add(dir);
        queue.push(...workspaceDeps(dir));
      }
      return [app, found];
    }),
  );
}

/** Apps touched since the last release; every app when there is no previous release. */
function changedApps(lastTag) {
  if (!lastTag) return APPS;

  const files = git("diff", "--name-only", lastTag, "HEAD").split("\n").filter(Boolean);
  if (files.some((file) => SHARED_FILES.has(file))) return APPS;

  const packageDirs = appPackageDirs();
  return APPS.filter((app) =>
    files.some(
      (file) =>
        file.startsWith(`apps/${app}/`) ||
        [...packageDirs.get(app)].some((dir) => file.startsWith(`${dir}/`)),
    ),
  );
}

p.intro("Production release");

if (git("status", "--porcelain")) fail("Commit or stash your changes first.");

git("fetch", "--tags", "--quiet", "origin");
const branch = git("rev-parse", "--abbrev-ref", "HEAD");
if (!git("branch", "--remotes", "--contains", "HEAD")) {
  fail(`HEAD is not on origin yet. Push '${branch}' first.`);
}

const lastTag = latestVersionTag();
p.log.info(`Branch: ${branch}\nLast release: ${lastTag ?? "none"}`);

const nextTag = exitOnCancel(
  await p.select({
    message: "Version bump",
    options: ["patch", "minor", "major"].map((type) => ({
      value: bump(lastTag, type),
      label: `${type} → ${bump(lastTag, type)}`,
    })),
  }),
);
if (git("tag", "--list", nextTag)) fail(`Tag ${nextTag} already exists.`);

const apps = exitOnCancel(
  await p.multiselect({
    message: "Apps to rebuild and redeploy (pre-selected: changed since last release)",
    options: APPS.map((app) => ({ value: app, label: app })),
    initialValues: changedApps(lastTag),
    required: true,
  }),
);

const changes = lastTag
  ? git("log", "--no-merges", "--format=- %s (%h)", `${lastTag}..HEAD`)
  : git("log", "--no-merges", "--format=- %s (%h)", "-n", "20");
const message = [
  nextTag,
  "",
  `apps: ${apps.join(",")}`,
  "",
  `Changes since ${lastTag ?? "the beginning"}:`,
  changes || "- (no commits)",
].join("\n");

p.note(message, "Tag message");
const confirmed = exitOnCancel(
  await p.confirm({ message: `Create and push ${nextTag}? This deploys to production.` }),
);
if (!confirmed) {
  p.cancel("Release cancelled.");
  process.exit(0);
}

execFileSync("git", ["tag", "--annotate", nextTag, "--file", "-"], { input: message });
execFileSync("git", ["push", "origin", nextTag], { stdio: "inherit" });

p.outro(`${nextTag} pushed. The GitHub deploy workflow will build and deploy: ${apps.join(", ")}.`);
