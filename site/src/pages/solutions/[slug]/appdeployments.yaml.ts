import type { APIRoute } from "astro";
import { appDeploymentsYaml, getSolutions, type Solution } from "../../../lib/solutions";

export function getStaticPaths() {
  return getSolutions().map((solution) => ({ params: { slug: solution.slug }, props: { solution } }));
}

export const GET: APIRoute = ({ props }) => {
  const { solution } = props as { solution: Solution };
  return new Response(appDeploymentsYaml(solution), {
    headers: { "Content-Type": "application/yaml; charset=utf-8" },
  });
};
