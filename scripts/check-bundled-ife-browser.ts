import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium, expect } from "@playwright/test";
import { Client } from "pg";

const origin = process.env.IFE_TEST_ORIGIN;
const token = process.env.CAPELLA_TEST_TOKEN;
assert(
  origin && token,
  "Set IFE_TEST_ORIGIN and CAPELLA_TEST_TOKEN for an isolated test installation",
);
const name = "In-Flight Entertainment (Capella 7.1)";

async function main() {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const database = (await db.query("SELECT current_database() AS name")).rows[0]
    .name;
  assert.match(database, /^arcadia_ife_/);
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const context = await browser.newContext();
    await context.addCookies([{ name: "token", value: token!, url: origin! }]);
    const page = await context.newPage();
    page.on("pageerror", (error) =>
      console.error("Browser error:", error.message),
    );
    const projectsUrl = `${origin}/en/dashboard/project`;
    const status = await page.goto(projectsUrl);
    assert(status?.ok());
    await expect(page.getByText(name, { exact: true }).first()).toBeVisible({
      timeout: 30000,
    });

    const counts = async (id: string) => {
      const { rows } = await db.query(
        `WITH scoped AS (SELECT id FROM models WHERE project_id=$1)
          SELECT (SELECT count(*)::int FROM scoped) models,
            (SELECT count(*)::int FROM elements WHERE model_id IN (SELECT id FROM scoped)) elements,
            (SELECT count(*)::int FROM relationships WHERE model_id IN (SELECT id FROM scoped)) relationships,
            (SELECT count(*)::int FROM diagrams WHERE model_id IN (SELECT id FROM scoped)) diagrams,
            (SELECT count(*)::int FROM diagrams WHERE model_id IN (SELECT id FROM scoped) AND viewport ? 'capellaRepresentationId') reference,
            (SELECT count(*)::int FROM trace_links WHERE project_id=$1) traces`,
        [id],
      );
      return rows[0];
    };
    const expected = {
      models: 4,
      elements: 1896,
      relationships: 703,
      diagrams: 38,
      reference: 20,
      traces: 8,
    };
    await page.goto(`${projectsUrl}/8`);
    await expect.poll(() => counts("8"), { timeout: 45000 }).toEqual(expected);
    const { rows: views } = await db.query(
      `SELECT DISTINCT ON (d.type) d.id,d.type,d.name FROM diagrams d JOIN models m ON m.id=d.model_id
        WHERE m.project_id='8' AND d.viewport ? 'capellaRepresentationId' ORDER BY d.type,d.name`,
    );
    assert.equal(views.length, 4);
    for (const view of views) {
      await page.goto(`${projectsUrl}/8?diagram=${view.id}`);
      await expect(page.locator(".react-flow__node").first()).toBeAttached({
        timeout: 45000,
      });
      console.log(view.type, "bundled diagram opened");
    }
    await assert.rejects(
      db.query("UPDATE models SET name=name WHERE project_id='8'"),
      { code: "42501" },
    );
    console.log("Bundled example rejects writes");

    await page.goto(projectsUrl);
    const dialog = page.getByRole("dialog");
    await expect(async () => {
      if (!(await dialog.isVisible()))
        await page
          .getByRole("button", { name: "New Project" })
          .click({ timeout: 3000 });
      await expect(dialog).toBeVisible({ timeout: 3000 });
    }).toPass({ timeout: 25000 });
    await dialog
      .getByPlaceholder("e.g. IFE System")
      .fill(`IFE QA ${randomUUID()}`);
    await dialog
      .getByRole("checkbox", { name: /Pre-populate with IFE/ })
      .check();
    await dialog.getByRole("button", { name: "Create Project" }).click();
    const editableId = async () =>
      (
        await db.query(
          "SELECT project_id FROM installed_ife_examples WHERE kind='editable' AND project_id ~ '^[0-9]{1,3}$' ORDER BY installed_at DESC LIMIT 1",
        )
      ).rows[0]?.project_id;
    await expect.poll(editableId, { timeout: 45000 }).toBeTruthy();
    const copy = await editableId();
    assert.deepEqual(await counts(copy), expected);
    assert.equal(
      (
        await db.query("UPDATE models SET name=name WHERE project_id=$1", [
          copy,
        ])
      ).rowCount,
      4,
    );
    console.log(
      "Checkbox installed an editable copy of all 38 diagrams, including all 20 reference views",
    );
  } finally {
    await browser.close();
    await db.end();
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
