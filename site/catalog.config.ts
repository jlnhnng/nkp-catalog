// Settings for the generated catalog site. Paths are relative to site/.
export default {
  title: "NKP Community Catalog",
  tagline: "Community-maintained applications for the Nutanix Kubernetes Platform",
  intro:
    "An open, community-maintained collection of catalog applications for NKP. " +
    "Add the collection to your management cluster once and enable applications per workspace.",

  siteUrl: "https://catalog.nkp-demo.dev",

  // Used for "view source" links, and to build links to tagged trees in the changelog.
  repositoryUrl: "https://github.com/jlnhnng/nkp-catalog",
  branch: "main",

  // Where the catalog collection is published, used in the install commands.
  collectionUrl: "oci://ghcr.io/jlnhnng/nkp-catalog/catalog/collection",
  workspace: "kommander-workspace",

  // Minimum NKP version the catalog has been tested on.
  nkpMinVersion: "2.18",

  applicationsDir: "../applications",
  changelog: "../CHANGELOG.md",

  // Solutions are compositions of catalog applications (see solutions/).
  solutionsDir: "../solutions",
  // While true, the Solutions feature is labelled "Preview" throughout the site.
  solutionsPreview: false,
  // Namespace used in the generated AppDeployment manifests. "kommander" is the
  // namespace of kommander-workspace, the workspace used in the install commands.
  solutionsNamespace: "kommander",

  // Links shown in the footer. Install, Changelog, Contribute and the
  // repository are always linked from the header.
  links: [
    { label: "Changelog", url: "/changelog/" },
    { label: "GitHub repository", url: "https://github.com/jlnhnng/nkp-catalog" },
    { label: "Releases", url: "https://github.com/jlnhnng/nkp-catalog/releases" },
    { label: "Request an application", url: "https://github.com/jlnhnng/nkp-catalog/issues/new/choose" },
    { label: "Contributing guide", url: "https://github.com/jlnhnng/nkp-catalog/blob/main/CONTRIBUTING.md" },
  ],

  disclaimer:
    "This is a community project. It is not an official Nutanix catalog and is not supported, " +
    "endorsed by, or otherwise connected to Nutanix or any of the software products packaged " +
    "within. Use it at your own risk. Logos and names are trademarks of their respective owners.",
};
