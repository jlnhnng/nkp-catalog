# Contributing

Thanks for helping to build the NKP Community Catalog! New applications, version bumps,
fixes and website improvements are all welcome as pull requests.

## Ground rules

* **Neutral naming.** This is a community catalog, so no personal, team or company prefixes or
  suffixes anywhere: not in application names, display names, versions, namespaces or ingress paths.
  Use the upstream project's name (`Open WebUI`, `Kasten K10`).
* **Upstream first.** Deploy the upstream Helm chart from its official repository wherever possible,
  rather than copying or forking it. Keep catalog defaults minimal and explain them.
* **Released versions are immutable.** Once a version has been in a tagged release, don't edit it.
  Add a new version (see [Versions](#versions)).
* **No secrets.** Never commit credentials, tokens or private keys. CI scans every commit with gitleaks.

## Repository layout

```
applications/
  <name>/                         # lowercase, hyphenated, e.g. open-webui
    icon.svg                      # optional, used by the website
    <version>/
      metadata.yaml               # NKP application metadata (required)
      kustomization.yaml          # lists the resources below
      helmrelease.yaml            # Flux Kustomization that applies ./helmrelease
      helmrelease/
        kustomization.yaml
        helmrelease.yaml          # OCIRepository or HelmRepository + HelmRelease
        cm.yaml                   # <releaseName>-config-defaults ConfigMap with values.yaml
      dashboard.yaml              # optional NKP dashboard link
      ...                         # any other manifests the app needs
solutions/                        # compositions of applications, website only
docs/                             # architecture documentation
site/                             # the catalog website (Astro)
```

[`applications/open-webui/19.0.0`](applications/open-webui/19.0.0/) is a good example of a
Helm-based application to copy.

### Versions

* The version folder is the **upstream chart version**, e.g. `19.0.0`.
* To change the catalog files (values, manifests, metadata) for a chart version that has already
  been released, add a numeric revision: `9.0.5-1`, then `9.0.5-2` and so on. Copy the previous
  folder and make your change there.
* Changes to a version that has not been in a tagged release yet can be made in place.
* Remove old versions only when they are no longer useful. NKP shows every version in the
  collection as an upgrade path.

### metadata.yaml

```yaml
schema: catalog.nkp.nutanix.com/v1/application-metadata
displayName: Example App
description: One-line description shown on application cards
category:
- general               # e.g. backup, observability, security, tools, inferencing-and-serving
scope:
- workspace
licensing:
- Ultimate
allowMultipleInstances: false
dependencies: []        # other application names from this catalog, if any
overview: |-
  ## Overview
  What it is and what the catalog deploys.

  ## Required values
  Anything users must set before it works (hostnames, credentials...).

  Source code and documentation:

  * <https://example.com/docs>
icon: <base64 encoded SVG>
```

The `overview` is Markdown and is shown both in the NKP UI and on the website. Document any
values users **must** override and how to reach the application once deployed.

The `icon` must be the project's **official logo** as an SVG, taken from the project's repository,
website or brand kit, or from the [CNCF artwork repository](https://github.com/cncf/artwork) for
CNCF projects. Do not draw your own. Keep it small (a few KB), and if the original has no fill
colour, set the project's brand colour so it shows on both light and dark backgrounds. Logos remain
the property of their respective projects.

### Flux variables

Manifests are rendered by NKP with Flux post-build substitution. Commonly used variables:

* `${releaseName}`: the application instance name, use it to prefix resource names
* `${releaseNamespace}`: the namespace the application is deployed into
* `${workspaceNamespace}`: the workspace namespace (e.g. for dashboard ConfigMaps)
* `${appVersion}`: the application version

### Dashboard links

To show a link on the NKP dashboard, add a ConfigMap labelled
`kommander.d2iq.io/application: <name>` (see
[`applications/k10/9.0.12/dashboard.yaml`](applications/k10/9.0.12/dashboard.yaml)). Link
`docsLink` to the upstream documentation. If the app needs a URL path on the shared
`kommander-traefik` ingress, name the path after the application (e.g. `/k10`).

## Solutions

A solution is a composition of catalog applications. It lives in `solutions/<name>.yaml`, is shown
on the website and produces a manifest that enables its applications together. It is **not** part
of the NKP catalog collection.

```yaml
name: Agent platform                  # required, display name
description: One line for the card    # required
overview: |-                          # optional Markdown shown on the solution page
  What it is, prerequisites, caveats.
apps:                                 # required, in the order they should be enabled
  - app: agent-sandbox                # name of a folder in applications/
    note: Shown next to the app       # optional
  - app: open-webui
    values: |-                        # optional Helm values, must be a YAML mapping
      ingress:
        host: chat.example.com
```

The website build fails when an `app` does not exist in `applications/`, is listed twice, or is
listed before an application it depends on in its `metadata.yaml`. Use the latest version of every
application, the site picks it automatically. Files starting with `_` are ignored.

## Workflow

1. Fork the repository and create a branch.
2. Add or change your application, and add an entry under `## [Unreleased]` in
   [CHANGELOG.md](CHANGELOG.md).
3. Optionally preview the website locally:
   ```bash
   cd site && npm install && npm run dev
   ```
4. Open a pull request. CI validates the catalog with the official NKP tooling
   (`nkp validate catalog-repository`), builds the catalog bundle and the website, and scans for
   secrets and workflow issues.
5. A maintainer reviews it. Maintainers can push the branch to this repository to publish a test
   collection tagged with the branch name and try it on a cluster before merging.

You can run the same validation locally with Docker:

```bash
docker run --rm --entrypoint /opt/nkp/nkp -v "$PWD:/workspace" -w /workspace \
  mesosphere/nkp-distributor-linux:v2.19.1 validate catalog-repository
```

## Releases (maintainers)

1. Rename `## [Unreleased]` in `CHANGELOG.md` to `## [x.y.z] - YYYY-MM-DD` and add a new empty
   `[Unreleased]` section above it.
2. Merge, then tag `main` with `x.y.z` and push the tag.
3. CI publishes the collection with that tag, creates the GitHub release from the changelog and
   deploys the website.
