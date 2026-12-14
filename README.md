# NKP Community Catalog

![Platform](https://img.shields.io/badge/platform-Nutanix_NKP-blue)
![GitHub Actions Workflow Status](https://img.shields.io/github/actions/workflow/status/jlnhnng/nkp-catalog/catalog.yml)
![GitHub Release](https://img.shields.io/github/v/release/jlnhnng/nkp-catalog)

A community-maintained collection of catalog applications for the Nutanix Kubernetes Platform
(NKP). Every commit is validated with the official NKP tooling, bundled, and pushed to an OCI
registry as an NKP catalog collection.

Browse the catalog at **[catalog.nkp-demo.dev](https://catalog.nkp-demo.dev)**.

> [!IMPORTANT]
> This is a community project. It is not an official Nutanix catalog and is not supported,
> endorsed by, or otherwise connected to Nutanix or any of the software products packaged within.
> Use it at your own risk!
>
> Logos and names are trademarks of their respective owners.

## What's in the catalog

| Application | Version | Category | Upstream chart |
| --- | --- | --- | --- |
| [Agent Sandbox](applications/agent-sandbox/1.0.14/) | 1.0.14 | tools | vendored upstream manifest |
| [Argo CD](applications/argo-cd/10.20.11/) | 10.20.11 | tools | `oci://ghcr.io/argoproj/argo-helm/argo-cd` |
| [Envoy Gateway](applications/envoy-gateway/1.10.1/) | 1.10.1 | networking | `oci://docker.io/envoyproxy/gateway-helm` |
| [Kasten K10](applications/k10/9.0.12/) | 9.0.12 | backup | `https://charts.kasten.io/` |
| [KServe](applications/kserve/0.21.0/) | 0.21.0 | inferencing-and-serving | `oci://ghcr.io/kserve/charts/kserve-resources` |
| [KServe CRDs](applications/kserve-crd/0.21.0/) | 0.21.0 | inferencing-and-serving | `oci://ghcr.io/kserve/charts/kserve-crd` |
| [LeaderWorkerSet](applications/lws/1.1.0/) | 1.1.0 | inferencing-and-serving | `oci://registry.k8s.io/lws/charts/lws` |
| [n8n](applications/n8n/2.1.1/) | 2.1.1 | tools | `oci://8gears.container-registry.com/library/n8n` |
| [NVIDIA OpenShell](applications/openshell/0.1.12/) | 0.1.12 | tools | `oci://quay.io/ai-openshell/charts/openshell` |
| [Open WebUI](applications/open-webui/19.0.0/) | 19.0.0 | inferencing-and-serving | `oci://ghcr.io/open-webui/helm-charts/open-webui` |
| [OpenTelemetry Collector](applications/opentelemetry-collector/0.184.3/) | 0.184.3 | observability | `https://open-telemetry.github.io/opentelemetry-helm-charts` |
| [OpenTelemetry Operator](applications/opentelemetry-operator/0.131.0/) | 0.131.0 | observability | `https://open-telemetry.github.io/opentelemetry-helm-charts` |
| [Teleport](applications/teleport/19.0.3/) | 19.0.3 | security | `https://charts.releases.teleport.dev` |

All applications are workspace-scoped and require **NKP Ultimate**, as custom catalogs are not
available on other licence tiers.

> [!NOTE]
> The version is the version of the upstream Helm chart, not of the bundled application. A
> `-N` suffix (e.g. `9.0.5-1`) marks a catalog-only revision of the same chart version.

## Solutions

A solution is a composition of catalog applications, enabled together in the right order. They
are defined in [`solutions/`](solutions/) and shown on the website, which also generates a
manifest that enables all of a solution's applications at once.

| Solution | Applications |
| --- | --- |
| [Agent platform](solutions/agent-platform.yaml) | Agent Sandbox, NVIDIA OpenShell, Open WebUI, OpenTelemetry Operator and Collector |

## Installation

Requires **NKP Ultimate**, tested on **NKP 2.18** and later. Run against the management cluster.
Installing into `kommander-workspace` makes the catalog available in all workspaces and projects.

Use a released tag (see [Releases](https://github.com/jlnhnng/nkp-catalog/releases)):

```bash
nkp create catalog-collection \
  --url oci://ghcr.io/jlnhnng/nkp-catalog/catalog/collection \
  --tag <release> \
  --workspace kommander-workspace
```

Or `main` for the latest validated, but unreleased, state:

```bash
nkp create catalog-collection \
  --url oci://ghcr.io/jlnhnng/nkp-catalog/catalog/collection \
  --tag main \
  --workspace kommander-workspace
```

Once the collection is registered, the applications show up in the NKP UI under
**Applications**, where they can be enabled per workspace. Add `--dry-run` to print the generated
resources instead of applying them.

## Upgrading

Patch the collection on the management cluster to point at a newer tag:

```bash
kubectl patch \
  --type merge \
  -n kommander \
  ocirepository catalog-collection \
  --patch '{"spec": {"ref":{"tag":"<release>"}}}'
```

## Architecture

The repository is the single source of truth. CI validates it with the official NKP tooling,
builds a catalog bundle and pushes it to GHCR. NKP pulls that artifact as a catalog collection,
and the website is generated from the same files.

Each application has three layers, kept apart on purpose:

| Layer | Files | NKP-specific? |
| --- | --- | --- |
| **Flux core** | `helmrelease/*`: chart source, `HelmRelease`, default values | No |
| **Flux wrapper** | `kustomization.yaml`, `helmrelease.yaml` | Partly, it relies on a source and variables NKP provides |
| **NKP adapter** | `metadata.yaml`, dashboard `ConfigMap`s, `kommander-traefik` ingress | Yes |

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the diagrams, the contract with NKP, and the
design decisions.

## Contributing

Contributions are very welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for the repository layout,
naming and versioning rules, and how changes are validated and released.

## How it works

```mermaid
flowchart LR
  apps["applications/"] --> validate["nkp validate"]
  validate --> bundle["nkp create catalog-bundle"]
  bundle --> push["nkp push bundle"]
  push --> ghcr["ghcr.io/jlnhnng/nkp-catalog"]
  ghcr --> nkp["NKP management cluster"]
  apps --> site["Astro site"]
  site --> pages["catalog.nkp-demo.dev"]
```

[`.github/workflows/catalog.yml`](.github/workflows/catalog.yml) runs on every pull request and push:

* **All runs:** workflow audit (zizmor), secret scan (gitleaks), `nkp validate catalog-repository`,
  catalog bundle build, website build.
* **Pushes to this repository:** the bundle is pushed to GHCR, tagged with the branch or tag name
  (`/` becomes `-`). Pull requests from forks never publish anything.
* **Tags:** additionally create a GitHub release from `CHANGELOG.md` and deploy the website.

The website in [`site/`](site/) is generated from the same `applications/` tree. Its settings live
in [`site/catalog.config.ts`](site/catalog.config.ts).

```bash
cd site
npm install
npm run dev      # http://localhost:4321
npm run build    # static output in site/dist
```

## Maintainer setup (one-time)

1. **GHCR package visibility.** After the first successful push, open the
   `nkp-catalog/catalog/collection` package (and its sibling packages) under the account's
   Packages, and set visibility to **Public** so clusters can pull without credentials.
2. **GitHub Pages.** Settings, then Pages: set **Source** to **GitHub Actions**. Under Settings,
   then Environments, then `github-pages`, allow deployments from tags (e.g. a `*` tag rule).
3. **Custom domain `catalog.nkp-demo.dev`.**
   * At the DNS provider for `nkp-demo.dev`, add `CNAME catalog -> jlnhnng.github.io`.
   * Verify `nkp-demo.dev` under GitHub account Settings, then Pages, then Verified domains (TXT
     record), so nobody else can claim the subdomain on GitHub Pages.
   * In the repository, Settings, then Pages, then Custom domain: enter `catalog.nkp-demo.dev`
     and enable **Enforce HTTPS** once the certificate is issued. `.dev` domains are HTTPS-only
     in browsers.
4. **Branch protection.** Require pull request reviews and the CI checks on `main`.

## License

[Apache-2.0](LICENSE). Applications deployed by the catalog are subject to their own licences.
