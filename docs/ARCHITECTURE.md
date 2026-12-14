# Architecture

This document explains how the catalog is built and how it reaches an NKP cluster. It describes
the catalog as it works **today, for the Nutanix Kubernetes Platform (NKP)**.

* [The big picture](#the-big-picture)
* [Anatomy of an application](#anatomy-of-an-application)
* [From repository to cluster](#from-repository-to-cluster)
* [What happens when you enable an application](#what-happens-when-you-enable-an-application)
* [Solutions](#solutions)
* [The website](#the-website)
* [Design decisions](#design-decisions)

## The big picture

The repository is the single source of truth. Everything else is generated from it.

```mermaid
flowchart LR
  subgraph repo["Git repository"]
    apps["applications/"]
    sols["solutions/"]
  end

  subgraph ci["GitHub Actions"]
    validate["nkp validate<br/>catalog-repository"]
    bundle["nkp create<br/>catalog-bundle"]
    push["nkp push bundle"]
    build["Astro build"]
  end

  subgraph out["Published"]
    ghcr[("OCI registry<br/>ghcr.io")]
    site["Website<br/>catalog.nkp-demo.dev"]
  end

  subgraph nkp["NKP management cluster"]
    coll["Catalog collection"]
    ui["Applications UI"]
  end

  apps --> validate --> bundle --> push --> ghcr
  ghcr -- "nkp create catalog-collection" --> coll --> ui
  apps --> build
  sols --> build
  build --> site
```

There are two independent outputs:

| Output | Built from | Consumed by |
| --- | --- | --- |
| **Catalog collection**, an OCI artifact in GHCR | `applications/` | NKP clusters |
| **Website** | `applications/` and `solutions/` | People |

The website never changes what a cluster receives. `solutions/` only feeds the website.

## Anatomy of an application

Each application is a folder, `applications/<name>/<version>/`, and the version is the version
of the upstream Helm chart. The files fall into three groups, depending on who needs them:

```text
applications/open-webui/19.0.0/
├── metadata.yaml          NKP adapter     what the NKP UI shows
├── kustomization.yaml     Flux wrapper    entry point NKP renders
├── helmrelease.yaml       Flux wrapper    hands over to ./helmrelease
├── helmrelease/
│   ├── kustomization.yaml Flux core       lists the files below
│   ├── helmrelease.yaml   Flux core       chart source and HelmRelease
│   └── cm.yaml            Flux core       default values for the chart
└── dashboard.yaml         NKP adapter     optional link on the NKP dashboard
```

| Layer | Files | What it does | NKP-specific? |
| --- | --- | --- | --- |
| **Flux core** | `helmrelease/*` | Declares where the chart comes from and which values to use. Plain Flux resources. | No |
| **Flux wrapper** | `kustomization.yaml`, `helmrelease.yaml` | A Flux `Kustomization` that points at `./helmrelease` and passes the variables on. | Partly. It relies on a source and variables that NKP provides. |
| **NKP adapter** | `metadata.yaml`, dashboard `ConfigMap`s, `kommander-traefik` ingress class | Describes the application to NKP: name, category, dependencies, licence tier, overview, and links on the dashboard. | Yes |

Keeping the layers apart is a deliberate habit. When you contribute, put everything that is
purely about running the chart in `helmrelease/`, and everything that only makes sense on NKP in
the adapter files.

### Variables NKP provides

NKP renders the manifests with Flux post-build substitution and supplies these variables:

| Variable | Meaning |
| --- | --- |
| `${releaseName}` | Name of the application instance. Use it to prefix resource names. |
| `${releaseNamespace}` | Namespace the application is deployed into. |
| `${workspaceNamespace}` | Namespace of the workspace, used for dashboard `ConfigMap`s. |
| `${appVersion}` | Version of the application. |

NKP also creates the Flux source named `${releaseName}-source`, which holds the application's
files. The wrapper `Kustomization` reads `./helmrelease` from it. This source and these
variables are the whole contract between an application and NKP.

### Chart sources

The `HelmRelease` in `helmrelease/helmrelease.yaml` gets its chart in one of two ways:

* **OCI**, an `OCIRepository` plus `chartRef`. Used for charts published to OCI registries.
* **HTTP**, a `HelmRepository` plus `chart.spec`. Used for classic chart repositories.

Charts are pulled **directly from upstream** when the application is enabled. The catalog does
not copy or rebuild charts, with one exception: for upstream projects that only publish plain
manifests (such as Agent Sandbox), the manifest is vendored into the application folder.

### Dependencies

An application can declare `dependencies` in `metadata.yaml`, for example OpenShell depends on
Agent Sandbox and KServe depends on KServe CRDs. NKP uses this information to relate the
applications to each other, so the metadata must list every application that has to be
enabled first.

## From repository to cluster

[`.github/workflows/catalog.yml`](../.github/workflows/catalog.yml) turns the repository into
the artifact NKP consumes.

1. **Validate.** `nkp validate catalog-repository` checks the layout, metadata and manifests
   against the rules NKP enforces.
2. **Bundle.** `nkp create catalog-bundle` packs the applications into a bundle archive. The
   `HelmRelease` manifests keep pointing at the upstream chart sources.
3. **Push.** `nkp push bundle` publishes the bundle to GHCR under
   `ghcr.io/jlnhnng/nkp-catalog`. The tag is the branch or Git tag, so `main` always follows the
   latest validated state and releases get stable tags. Pull requests from forks never publish.
4. **Register.** An administrator runs `nkp create catalog-collection` once on the management
   cluster. It creates an `OCIRepository` that follows the tag, and NKP imports the applications
   it finds there. Upgrading the catalog means pointing that `OCIRepository` at a newer tag.

```mermaid
sequenceDiagram
  actor Contributor
  participant GH as GitHub
  participant CI as GitHub Actions
  participant R as GHCR
  actor Admin
  participant K as NKP management cluster

  Contributor->>GH: Pull request
  GH->>CI: Validate and build bundle
  CI-->>Contributor: Checks pass or fail
  Contributor->>GH: Merge, tag a release
  CI->>R: Push bundle (tag)
  CI->>GH: Create release, deploy website
  Admin->>K: nkp create catalog-collection --tag
  K->>R: Pull catalog artifact
  K-->>K: Applications appear in the UI
```

## What happens when you enable an application

Enabling an application in the NKP UI creates an `AppDeployment` that references an `App` from the
catalog. From there, Flux does the work on the target clusters:

```mermaid
flowchart TD
  ad["AppDeployment<br/>+ optional override ConfigMap"] --> src["Flux source<br/>${releaseName}-source"]
  src --> wrap["Wrapper Kustomization<br/>path ./helmrelease"]
  wrap --> core["Chart source + HelmRelease<br/>+ default values ConfigMap"]
  core --> chart[("Upstream chart")]
  core --> res["Kubernetes resources"]
```

Values are layered. The catalog supplies defaults in `cm.yaml`, and the user's overrides in the
NKP UI, or in an override `ConfigMap`, are applied on top.

## Solutions

A **solution** is a composition of catalog applications, defined in `solutions/<name>.yaml`. It
lists applications in the order they should be enabled, with optional recommended values.

Solutions are **not** part of the catalog collection. At build time the website validates each
solution against `applications/`, checking that applications exist, no application is listed twice,
and dependencies come first. It then generates a manifest of `AppDeployment` resources that
enables all of them at once.

## The website

The site in [`site/`](../site/) is a static [Astro](https://astro.build) site. At build time it reads
`applications/*/*/metadata.yaml`, the release notes in `CHANGELOG.md` and `solutions/*.yaml`, and
renders one page per application and solution. There is no runtime backend.

Settings such as the title, domain, registry and workspace live in
[`site/catalog.config.ts`](../site/catalog.config.ts). The site is deployed to GitHub Pages when a
release tag is pushed, so the website describes released versions.

## Design decisions

| Decision | Why |
| --- | --- |
| Charts are not repackaged | The catalog stays small, and users get upstream artifacts. Only plain-manifest upstreams are vendored. |
| Version folder equals chart version | Easy to see what a version contains and where updates come from. Catalog-only changes get a `-N` revision. |
| Neutral naming, no personal prefixes | This is a community catalog. Applications are named after the project, not after who added them. |
| Registry stays on GHCR | No infrastructure to operate. The custom domain is only used for the website. |
| Flux resources kept separate from NKP resources | Makes it possible to reuse the Flux part elsewhere later. See [Looking ahead](#looking-ahead). |

### Looking ahead

Today the catalog targets NKP only, because the bundle format, the metadata and the variables
come from NKP. The Flux core of every application, however, is plain Flux. Making the catalog
usable on other distributions would mean publishing that core on its own, documenting the
variable contract above, and mapping NKP `dependencies` to Flux `dependsOn`. None of this is
planned yet, and applications should keep following the layering described in
[Anatomy of an application](#anatomy-of-an-application) so that it stays possible.
