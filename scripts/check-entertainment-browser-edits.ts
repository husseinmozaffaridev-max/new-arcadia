import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium, expect } from "@playwright/test";
import { Client } from "pg";

// Run only against a disposable database copy whose reference diagrams have
// been prefixed with QA-copy. All twenty model deletions intentionally persist there.
async function main() {
  const project = process.argv[2];
  const port = Number(process.env.CAPELLA_TEST_PORT);
  assert(
    port > 0 && port !== 3000 && project && process.env.CAPELLA_TEST_TOKEN,
  );
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const browser = await chromium.launch({ channel: "chrome" });
  const origin = `http://localhost:${port}`;
  const failures: string[] = [];
  try {
    assert.match(
      (await db.query("select current_database() db")).rows[0].db,
      /^arcadia_qa_/,
    );
    const views = await db.query(
      `select d.id,d.name,d.model_id from diagrams d join models m on m.id=d.model_id
      where m.project_id=$1 and d.viewport ? 'capellaRepresentationId' order by d.name`,
      [project],
    );
    assert.equal(views.rowCount, 20);
    const context = await browser.newContext({
      viewport: { width: 1800, height: 1000 },
    });
    await context.addCookies([
      { name: "token", value: process.env.CAPELLA_TEST_TOKEN, url: origin },
    ]);
    const selectedViews = process.argv[3]
      ? views.rows.filter((view) => view.name === process.argv[3])
      : views.rows;
    assert(selectedViews.length);
    for (const view of selectedViews) {
      const page = await context.newPage();
      try {
        assert(view.name.startsWith("QA-copy "));
        await page.goto(
          `${origin}/en/dashboard/project/${project}?diagram=${view.id}`,
        );
        await expect(
          page.getByText(view.name, { exact: true }).first(),
        ).toBeVisible({timeout:45000});
        const caption = page
          .locator(".react-flow__node div[draggable=true]")
          .first();
        await caption.waitFor({ timeout: 30000 });
        const node = caption.locator("xpath=ancestor::*[@data-id][1]");
        const id = await node.getAttribute("data-id");
        assert(id);
        const label = `QA-${randomUUID().slice(0, 8)}`;
        await caption.dispatchEvent("dblclick");
        const input = node.locator("input").first();
        await input.fill(label);
        await input.press("Enter");
        await expect
          .poll(
            async () =>
              (await db.query("select name from elements where id=$1", [id]))
                .rows[0]?.name,
            { timeout: 45000 },
          )
          .toBe(label);
        await page.goto(
          `${origin}/en/dashboard/project/${project}?diagram=${view.id}`,
        );
        const renamed = page.locator(`.react-flow__node[data-id="${id}"]`);
        await expect(renamed).toContainText(label, { timeout: 45000 });
        const peerValues = await db.query(
          `SELECT b.id FROM elements a JOIN elements b
          ON a.model_id=b.model_id AND a.properties->>'capellaSemanticId'=b.properties->>'capellaSemanticId'
          AND a.properties->>'capellaType'=b.properties->>'capellaType' WHERE a.id=$1`,
          [id],
        );
        assert(peerValues.rowCount);
        await renamed.dispatchEvent("click");
        await page
          .locator("button[aria-haspopup=menu]")
          .filter({ has: page.locator("svg.lucide-trash-2") })
          .click({ timeout: 30000 });
        await page.getByRole("menuitem", { name: "Delete from Model" }).click();
        await expect
          .poll(
            async () =>
              (await db.query("select id from elements where id=$1", [id]))
                .rowCount,
            { timeout: 45000 },
          )
          .toBe(0);
        await page.goto(
          `${origin}/en/dashboard/project/${project}?diagram=${view.id}`,
        );
        await page
          .locator(".react-flow__node")
          .first()
          .waitFor({ state: "attached", timeout: 45000 });
        await expect(renamed).toHaveCount(0);
        const remaining = await db.query(
          "SELECT id FROM elements WHERE id=ANY($1::uuid[])",
          [peerValues.rows.map((row) => row.id)],
        );
        assert.equal(remaining.rowCount, 0);
        console.log(view.name, "edit and delete passed");
      } catch (error) {
        const message =
          error instanceof Error ? error.message.slice(0, 600) : "failed";
        console.error(view.name, message, new URL(page.url()).pathname, await page.title());
        failures.push(view.name);
      } finally {
        await page.close();
      }
    }
    assert.equal(failures.length, 0);
  } finally {
    await browser.close();
    await db.end();
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
