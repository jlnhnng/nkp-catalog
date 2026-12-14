import fs from "node:fs";
import path from "node:path";
import { loadAll } from "js-yaml";
import { marked } from "marked";
import sanitizeHtml from "sanitize-html";
import config from "../../catalog.config";

export interface Chart {
  // "oci" for an OCIRepository, "helm" for a classic HelmRepository
  type: "oci" | "helm";
  repository: string;
  name?: string;
  version?: string;
}

export interface Application {
  slug: string;
  displayName: string;
  description: string;
  categories: string[];
  scope: string[];
  licensing: string[];
  dependencies: string[];
  allowMultipleInstances: boolean;
  version: string;
  versions: string[];
  overviewHtml: string;
  iconDataUri?: string;
  chart?: Chart;
  defaultValues?: string;
  files: string[];
}

const root = path.resolve(process.cwd(), path.dirname(config.applicationsDir));
const appsDir = path.resolve(process.cwd(), config.applicationsDir);

// Versions are the upstream chart version with an optional numeric catalog
// revision ("9.0.5", "9.0.5-1"). A revision sorts after its base version,
// unlike semver pre-releases.
function parseVersion(v: string): number[] {
  const [base, revision] = v.split("-", 2);
  const parts = base.split(".").map((p) => parseInt(p, 10) || 0);
  while (parts.length < 3) parts.push(0);
  const rev = revision === undefined ? 0 : parseInt(revision.replace(/\D+/g, ""), 10) || 0;
  return [...parts, rev];
}

export function compareVersions(a: string, b: string): number {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return a.localeCompare(b);
}

function loadDocs(file: string): any[] {
  return loadAll(fs.readFileSync(file, "utf8")).filter((d) => d && typeof d === "object");
}

function listFiles(dir: string, prefix = ""): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory()
        ? listFiles(path.join(dir, e.name), `${prefix}${e.name}/`)
        : [`${prefix}${e.name}`],
    )
    .sort();
}

export function renderMarkdown(md: string): string {
  const html = marked.parse(md, { async: false }) as string;
  return sanitizeHtml(html, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(["img", "h1", "h2"]),
    allowedAttributes: {
      ...sanitizeHtml.defaults.allowedAttributes,
      code: ["class"],
    },
  });
}

function findChart(docs: any[]): Chart | undefined {
  const release = docs.find((d) => d.kind === "HelmRelease");
  if (!release) return undefined;
  const spec = release.spec ?? {};

  if (spec.chartRef?.kind === "OCIRepository") {
    const oci = docs.find((d) => d.kind === "OCIRepository" && d.metadata?.name === spec.chartRef.name);
    if (oci) return { type: "oci", repository: oci.spec?.url, version: oci.spec?.ref?.tag };
  }

  const chartSpec = spec.chart?.spec;
  if (chartSpec) {
    const repo = docs.find(
      (d) => d.kind === "HelmRepository" && d.metadata?.name === chartSpec.sourceRef?.name,
    );
    return {
      type: repo?.spec?.type === "oci" ? "oci" : "helm",
      repository: repo?.spec?.url ?? "",
      name: chartSpec.chart,
      version: chartSpec.version != null ? String(chartSpec.version) : undefined,
    };
  }
  return undefined;
}

function findDefaultValues(docs: any[]): string | undefined {
  const cm = docs.find(
    (d) => d.kind === "ConfigMap" && String(d.metadata?.name ?? "").endsWith("-config-defaults"),
  );
  const values = cm?.data?.["values.yaml"];
  return typeof values === "string" ? values.replace(/^---\n/, "").trimEnd() : undefined;
}

function loadIcon(appDir: string, metadata: any): string | undefined {
  const svg = path.join(appDir, "icon.svg");
  if (fs.existsSync(svg)) {
    return `data:image/svg+xml;base64,${fs.readFileSync(svg).toString("base64")}`;
  }
  if (typeof metadata.icon === "string" && metadata.icon.trim()) {
    return `data:image/svg+xml;base64,${metadata.icon.trim()}`;
  }
  return undefined;
}

function loadApplication(slug: string): Application | undefined {
  const appDir = path.join(appsDir, slug);
  const versions = fs
    .readdirSync(appDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(appDir, e.name, "metadata.yaml")))
    .map((e) => e.name)
    .sort(compareVersions)
    .reverse();
  if (versions.length === 0) return undefined;

  const version = versions[0];
  const versionDir = path.join(appDir, version);
  const metadata = loadDocs(path.join(versionDir, "metadata.yaml"))[0] ?? {};
  const files = listFiles(versionDir);
  const docs = files
    .filter((f) => /\.ya?ml$/.test(f) && f !== "metadata.yaml")
    .flatMap((f) => {
      try {
        return loadDocs(path.join(versionDir, f));
      } catch {
        return [];
      }
    });

  return {
    slug,
    displayName: metadata.displayName ?? slug,
    description: metadata.description ?? "",
    categories: metadata.category ?? [],
    scope: metadata.scope ?? [],
    licensing: metadata.licensing ?? [],
    dependencies: metadata.dependencies ?? [],
    allowMultipleInstances: Boolean(metadata.allowMultipleInstances),
    version,
    versions,
    overviewHtml: renderMarkdown(metadata.overview ?? ""),
    iconDataUri: loadIcon(appDir, metadata),
    chart: findChart(docs),
    defaultValues: findDefaultValues(docs),
    files,
  };
}

let cache: Application[] | undefined;

export function getApplications(): Application[] {
  cache ??= fs
    .readdirSync(appsDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith(".") && !e.name.startsWith("_"))
    .map((e) => loadApplication(e.name))
    .filter((a): a is Application => a !== undefined)
    .sort((a, b) => a.displayName.toLowerCase().localeCompare(b.displayName.toLowerCase()));
  return cache;
}

export function getApplication(slug: string): Application | undefined {
  return getApplications().find((a) => a.slug === slug);
}

export function getCategories(): [string, number][] {
  const counts = new Map<string, number>();
  for (const app of getApplications()) {
    for (const c of app.categories) counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  return [...counts.entries()].sort(([a], [b]) => a.localeCompare(b));
}

export function categoryLabel(category: string): string {
  const s = category.replace(/-/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function requiredBy(app: Application): Application[] {
  return getApplications().filter((a) => a.dependencies.includes(app.slug));
}

export function sourceUrl(app: Application, version = app.version, ref = config.branch): string {
  const dir = path.relative(root, appsDir);
  return `${config.repositoryUrl}/tree/${ref}/${dir}/${app.slug}/${version}`;
}

function changelogMarkdown(): string {
  const file = path.resolve(process.cwd(), config.changelog);
  return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
}

// The release used in install commands: CATALOG_TAG when building a tag,
// otherwise the newest released version in the changelog ("## [x.y.z] - date").
export function releaseTag(): string | undefined {
  return process.env.CATALOG_TAG || changelogMarkdown().match(/^## \[(\d[^\]]*)\]/m)?.[1];
}

export function releaseDate(): string | undefined {
  const tag = releaseTag();
  if (!tag) return undefined;
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return changelogMarkdown().match(new RegExp(`^## \\[${escaped}\\] - (\\S+)`, "m"))?.[1];
}

// The changelog without its title, with links to applications/<slug>/<version>
// pointing at the app page (current version) or the tagged source tree.
export function changelogHtml(): string {
  const dir = path.relative(root, appsDir).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const link = new RegExp(`\\]\\(${dir}/([^/)]+)/([^/)]+)/?\\)`, "g");
  let currentTag: string | undefined;
  const md = changelogMarkdown()
    .replace(/^# .*\n/, "")
    .split("\n")
    .map((line) => {
      const heading = line.match(/^## \[(\d[^\]]*)\]/);
      if (heading) currentTag = heading[1];
      return line.replace(link, (match, slug: string, version: string) => {
        const app = getApplication(slug);
        if (!app) return match;
        if (app.version === version) return `](/apps/${app.slug}/)`;
        return `](${sourceUrl(app, version, currentTag ?? config.branch)})`;
      });
    })
    .join("\n");
  return renderMarkdown(md);
}

export function installCommand(tag = releaseTag() ?? config.branch): string {
  return [
    "nkp create catalog-collection \\",
    `  --url ${config.collectionUrl} \\`,
    `  --tag ${tag} \\`,
    `  --workspace ${config.workspace}`,
  ].join("\n");
}

export function upgradeCommand(tag = releaseTag() ?? config.branch): string {
  return [
    "kubectl patch \\",
    "  --type merge \\",
    "  -n kommander \\",
    "  ocirepository catalog-collection \\",
    `  --patch '{"spec": {"ref":{"tag":"${tag}"}}}'`,
  ].join("\n");
}
