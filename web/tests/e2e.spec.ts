import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOTS_DIR = path.resolve(__dirname, "..", "..", "screenshots");

test("ResolveFlow AI helpdesk inbox, AI draft approval, KB, SLA, Portal, and Analytics E2E", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const serverErrors: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("response", (res) => {
    if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
  });

  await page.goto("/login");
  await expect(page.getByText("Agent Workspace Sign In")).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "01-login.png") });
  await page.getByRole("button", { name: "Enter Inbox" }).click();

  await page.waitForURL("**/inbox");
  await expect(page.getByText("RF-1001").first()).toBeVisible();
  await page.getByRole("button", { name: /RF-1001/ }).click();
  await expect(page.getByText(/AI Draft Suggestion/)).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "02-inbox-ai-draft.png") });

  await page.getByRole("button", { name: /Approve & Send/ }).click();
  await expect(page.getByText("AI Draft approved & delivered to customer.")).toBeVisible();

  await page.goto("/kb");
  await expect(page.getByText("KB-104 Duplicate Invoice Charge Refund Policy")).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "03-kb-library.png") });

  await page.goto("/sla");
  await expect(page.getByText("Urgent Critical SLA")).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "04-sla-matrix.png") });

  await page.goto("/analytics");
  await expect(page.getByText("AI Interaction Governance Log")).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "05-analytics-governance.png") });

  await page.goto("/portal/acme-cloud");
  await expect(page.getByText("How can we help you today?")).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "06-customer-portal.png") });

  await page.goto("/widget-demo");
  await expect(page.getByText("Acme Support Widget")).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "07-widget-demo.png") });

  expect(consoleErrors).toEqual([]);
  expect(serverErrors).toEqual([]);
});
