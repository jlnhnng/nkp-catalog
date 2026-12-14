import fs from "node:fs";
import path from "node:path";
import { load } from "js-yaml";
import config from "../../catalog.config";
import { getApplication, renderMarkdown, type Application } from "./catalog";

export interface SolutionApp {
  app: Application;
  // Name of the AppDeployment, and the prefix of its override ConfigMap
  deploymentName: string;
  note?: string;
  values?: string;
}

export interface Solution {
  slug: string;
  name: string;
  description: string;
  overviewHtml: string;
  apps: SolutionApp[];
}

const solutionsDir = path.resolve(process.cwd(), config.solutionsDir);

function fail(file: string, message: string): never {
  throw new Error(`Invalid solution ${path.basename(file)}: ${message}`);
}

function requireString(file: string, value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) fail(file, `"${field}" must be a non-empty string`);
  return value;
}

function parseSolution(file: string): Solution {
  const slug = path.basename(file).replace(/\.ya?ml$/, "");
  const raw = load(fs.readFileSync(file, "utf8"));
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail(file, "the file must contain a mapping");
  const doc = raw as Record<string, unknown>;

  const name = requireString(file, doc.name, "name");
  const description = requireString(file, doc.description, "description");
  const overview = typeof doc.overview === "string" ? doc.overview : "";

  if (!Array.isArray(doc.apps) || doc.apps.length === 0) fail(file, '"apps" must be a non-empty list');

  const seen = new Set<string>();
  const apps: SolutionApp[] = (doc.apps as unknown[]).map((entry, index) => {
    if (!entry || typeof entry !== "object") fail(file, `apps[${index}] must be a mapping`);
    const e = entry as Record<string, unknown>;
    const slugRef = requireString(file, e.app, `apps[${index}].app`);

    const app = getApplication(slugRef);
    if (!app) fail(file, `apps[${index}] references "${slugRef}", which is not in applications/`);
    if (seen.has(slugRef)) fail(file, `"${slugRef}" is listed more than once`);

    // Dependencies must be part of the solution and enabled earlier
    for (const dep of app.dependencies) {
      if (!seen.has(dep)) {
        fail(
          file,
          `"${slugRef}" depends on "${dep}", which must be listed before it in the solution`,
        );
      }
    }
    seen.add(slugRef);

    let values: string | undefined;
    if (e.values !== undefined) {
      values = requireString(file, e.values, `apps[${index}].values`).trimEnd();
      let parsed: unknown;
      try {
        parsed = load(values);
      } catch (error) {
        fail(file, `apps[${index}].values is not valid YAML: ${(error as Error).message}`);
      }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        fail(file, `apps[${index}].values must be a YAML mapping of Helm values`);
      }
    }
    const note = e.note === undefined ? undefined : requireString(file, e.note, `apps[${index}].note`);

    return { app, deploymentName: app.slug, note, values };
  });

  return { slug, name, description, overviewHtml: renderMarkdown(overview), apps };
}

let cache: Solution[] | undefined;

export function getSolutions(): Solution[] {
  if (!cache) {
    cache = fs.existsSync(solutionsDir)
      ? fs
          .readdirSync(solutionsDir)
          .filter((f) => /\.ya?ml$/.test(f) && !f.startsWith("_"))
          .sort()
          .map((f) => parseSolution(path.join(solutionsDir, f)))
      : [];
  }
  return cache;
}

export function getSolution(slug: string): Solution | undefined {
  return getSolutions().find((s) => s.slug === slug);
}

function indent(text: string, spaces: number): string {
  const pad = " ".repeat(spaces);
  return text
    .split("\n")
    .map((line) => (line ? pad + line : line))
    .join("\n");
}

// A multi-document manifest that enables the solution's applications, in
// order, with an override ConfigMap for each application that has values.
export function appDeploymentsYaml(solution: Solution, namespace = config.solutionsNamespace): string {
  const header = [
    `# ${solution.name}`,
    `# ${solution.description}`,
    "#",
    ...(config.solutionsPreview
      ? [
          "# PREVIEW: this manifest has not been tested against a live NKP cluster yet.",
          "# Review it, and try it on a non-production workspace first.",
          "#",
        ]
      : []),
    "# Prerequisite: the catalog collection must be registered first, see",
    `# ${config.siteUrl}/how-to/`,
    "#",
    `# The resources go into the "${namespace}" namespace, the namespace of the`,
    `# "${config.workspace}" workspace. Change it to the namespace of another`,
    "# workspace if you want the applications there.",
    "#",
    "# Applications are listed in the order they should be enabled. Apply the",
    "# whole file, or enable them one at a time and wait for each to become ready.",
  ].join("\n");

  const docs = solution.apps.map(({ app, deploymentName, values, note }) => {
    const parts: string[] = [];
    if (note) parts.push(note.split("\n").map((l) => `# ${l}`).join("\n"));

    if (values) {
      parts.push(
        [
          "apiVersion: v1",
          "kind: ConfigMap",
          "metadata:",
          `  name: ${deploymentName}-overrides`,
          `  namespace: ${namespace}`,
          "data:",
          "  values.yaml: |",
          indent(values, 4),
        ].join("\n"),
      );
      parts.push("---");
    }

    parts.push(
      [
        "apiVersion: apps.kommander.d2iq.io/v1alpha3",
        "kind: AppDeployment",
        "metadata:",
        `  name: ${deploymentName}`,
        `  namespace: ${namespace}`,
        "spec:",
        "  appRef:",
        "    kind: App",
        `    name: ${app.slug}-${app.version}`,
        ...(values ? ["  configOverrides:", `    name: ${deploymentName}-overrides`] : []),
      ].join("\n"),
    );
    return parts.join("\n");
  });

  return `${header}\n---\n${docs.join("\n---\n")}\n`;
}
