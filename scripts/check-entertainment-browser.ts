import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { Client } from "pg";

type ReferenceView = {
  id: string;
  name: string;
  nodes: { id: string; hidden: boolean }[];
  edges: {
    id: string;
    hidden: boolean;
    source: string;
    target: string;
    route?: { routing: string };
  }[];
};

async function main() {
  const [file, projectId] = process.argv.slice(2);
  const token = process.env.CAPELLA_TEST_TOKEN;
  assert(
    file && projectId && token,
    "Supply the extracted reference file, project ID and CAPELLA_TEST_TOKEN",
  );
  const views: ReferenceView[] = JSON.parse(await readFile(file, "utf8"));
  assert.equal(views.length, 20);
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const failures: string[] = [];
  try {
    await db.connect();
    const port = Number(process.env.CAPELLA_TEST_PORT ?? 3000);
    assert(Number.isInteger(port) && port > 0 && port <= 65535);
    const origin = `http://localhost:${port}`;
    const context = await browser.newContext({
      viewport: { width: 1500, height: 900 },
    });
    await context.addCookies([{ name: "token", value: token, url: origin }]);
    const page = await context.newPage();
    for (const view of views) {
      try {
        const { rows } = await db.query(
          `SELECT d.id,d.model_id FROM diagrams d JOIN models m ON m.id=d.model_id
           WHERE m.project_id=$1 AND d.viewport->>'capellaRepresentationId'=$2`,
          [projectId, view.id],
        );
        assert.equal(rows.length, 1);
        const ids = await db.query<{ id: string; uid: string }>(
          `SELECT id,properties->>'capellaGraphicalId' uid FROM elements
           WHERE model_id=$1 AND properties->>'capellaRepresentationId'=$2
           UNION ALL SELECT id,properties->>'capellaGraphicalId' FROM relationships
           WHERE model_id=$1 AND properties->>'capellaRepresentationId'=$2`,
          [rows[0].model_id, view.id],
        );
        const occurrence = new Map(ids.rows.map((row) => [row.uid, row.id]));
        const visible = new Set(
          view.nodes.filter((n) => !n.hidden).map((n) => n.id),
        );
        const expectedNodes = [...visible]
          .map((id) => occurrence.get(id))
          .sort();
        const expectedEdges = view.edges
          .filter(
            (e) => !e.hidden && visible.has(e.source) && visible.has(e.target),
          )
          .map((e) => occurrence.get(e.id))
          .sort();
        await page.goto(
          `${origin}/en/dashboard/project/${projectId}?diagram=${rows[0].id}`,
          { waitUntil: "domcontentloaded" },
        );
        const nodes = page.locator(".react-flow__node");
        const edges = page.locator(".react-flow__edge");
        await nodes.first().waitFor({ state: "attached", timeout: 30000 });
        await page
          .waitForFunction(
            ([n, e]) =>
              document.querySelectorAll(".react-flow__node").length === n &&
              document.querySelectorAll(".react-flow__edge").length === e,
            [expectedNodes.length, expectedEdges.length],
            { timeout: 15000 },
          )
          .catch(() => {
            // Report the actual identities below if the canvas never stabilizes.
          });
        const renderedIds = (els: Element[]) =>
          els.map((el) => el.getAttribute("data-id")).sort();
        assert.deepEqual(
          await nodes.evaluateAll(renderedIds),
          expectedNodes,
          "visible node identities differ",
        );
        const actualEdges = await edges.evaluateAll(renderedIds);
        assert.deepEqual(
          actualEdges,
          expectedEdges,
          `expected ${expectedEdges.length} edges, rendered ${actualEdges.length}`,
        );
        const renderedRoutes = await edges.evaluateAll((items) =>
          items.map((item) => ({
            id: item.getAttribute("data-id"),
            path: item
              .querySelector(".react-flow__edge-path")
              ?.getAttribute("d"),
          })),
        );
        const routedIds = new Set(
          view.edges.filter((e) => e.route).map((e) => occurrence.get(e.id)),
        );
        for (const edge of renderedRoutes) {
          if (edge.id && routedIds.has(edge.id)) {
            assert(
              edge.path &&
                /^M/.test(edge.path) &&
                !/NaN|Infinity|C/.test(edge.path),
              `Invalid imported polyline: ${edge.id}`,
            );
          }
        }
        console.log(
          `${view.name}: browser passed (${expectedNodes.length} nodes, ${expectedEdges.length} edges)`,
        );
      } catch (error) {
        const reason =
          error instanceof Error ? error.message.split("\n")[0] : "failed";
        failures.push(`${view.name}: ${reason}`);
        console.error(failures.at(-1));
      }
    }
    assert.equal(
      failures.length,
      0,
      `${failures.length} views failed browser checks`,
    );
  } finally {
    await browser.close();
    await db.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
