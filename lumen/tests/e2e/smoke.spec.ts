import { test, expect, type Page } from "@playwright/test";

// Full loop against the real Claude login: plan → live lesson (speech + drawing) → student works on the
// board → "Check my work" annotates it → end & summarize → study guide → flashcards in Review.

async function studentWritesMath(page: Page, latex: string) {
  await page.locator("[data-testid=transcript]").click(); // focus page, not an input
  await page.keyboard.press("Escape");
  await page.keyboard.press("m");
  const input = page.getByLabel("LaTeX");
  await expect(input).toBeVisible();
  await input.fill(latex);
  await input.press("Enter");
}

test("lesson smoke test", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("lumen-ok", "1"));

  // Home → plan
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "What do you want to learn?" })).toBeVisible();
  await page.getByTestId("topic-input").fill("Teach me how to find the derivative of x squared");
  await page.getByTestId("start-button").click();
  await expect(page).toHaveURL(/\/lesson\/new/);
  const steps = page.getByTestId("plan-steps").locator("li");
  await expect(steps.first()).toBeVisible({ timeout: 90_000 });
  expect(await steps.count()).toBeGreaterThanOrEqual(3);

  // Start the lesson: the tutor should speak and draw.
  await page.getByTestId("start-lesson").click();
  await expect(page).toHaveURL(/\/lesson\/[\w-]+$/);
  const t0 = Date.now();
  await expect(page.getByTestId("transcript")).toContainText(/\w{3,}/, { timeout: 60_000 });
  console.log(`first tutor sentence on screen after ${Date.now() - t0} ms`);
  await expect(page.locator("[data-author=tutor] > *").first()).toBeVisible({ timeout: 60_000 });

  // Student answers on the board with a deliberate mistake, then asks for a check.
  await expect(page.getByTestId("your-turn")).toBeVisible({ timeout: 120_000 });
  await studentWritesMath(page, "\\frac{d}{dx} x^2 = x");
  await page.getByTestId("check-work").click();
  await expect(page.locator("[data-type=mark] > *").first()).toBeVisible({ timeout: 90_000 });

  // End & summarize → study guide
  await page.getByTestId("end-lesson").click();
  await page.getByTestId("confirm-end").click();
  await expect(page).toHaveURL(/\/library\/[\w-]+$/, { timeout: 180_000 });
  await expect(page.getByTestId("study-guide")).toBeVisible();
  await page.getByTestId("tab-cards").click();
  await expect(page.getByTestId("flashcard").first()).toBeVisible();

  // Review: flip and grade a card.
  await page.goto("/review");
  await expect(page.getByTestId("flashcard-face")).toBeVisible();
  await page.keyboard.press("Space");
  await page.keyboard.press("3");
});

test("interrupting stops the tutor mid-sentence and it answers the interruption", async ({ page, request }) => {
  await page.addInitScript(() => sessionStorage.setItem("lumen-ok", "1"));
  const { id } = await (await request.post("/api/lessons", { data: { title: "Photosynthesis", topic: "Explain photosynthesis visually, in detail", subject: "biology", plan: [] } })).json();
  await page.goto(`/lesson/${id}`);
  await expect(page.getByTestId("caption")).toBeVisible({ timeout: 60_000 });
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("transcript")).toContainText("interrupted");
  await expect(page.getByTestId("caption")).toBeHidden();
  await page.getByTestId("chat-input").fill("Wait, what is chlorophyll?");
  await page.getByTestId("send").click();
  await expect(page.getByTestId("transcript")).toContainText(/chlorophyll/i, { timeout: 60_000 });
  await expect(page.locator("[data-testid=transcript] p").last()).toContainText(/\w+/, { timeout: 60_000 });
});
