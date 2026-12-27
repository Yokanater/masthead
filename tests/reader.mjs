import { chromium, expect } from '@playwright/test'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
})
try {
  for (const width of [1360, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 920 } })
    page.setDefaultTimeout(4000)
    page.on('pageerror', (err) => console.error(err))
    await page.goto(process.env.READER_URL || 'http://localhost:4321')
    await page.waitForSelector('astro-island:not([ssr])')
    await page.evaluate(() => document.fonts.ready)
    if (process.env.SCREENSHOTS)
      await page.screenshot({
        path: process.env.SCREENSHOTS + '/' + width + '.png',
      })
    expect(await page.evaluate(() => document.body.scrollWidth)).toBe(width)
    const click = (name) =>
      page.getByRole('button', { name, exact: true }).click()
    // A story is its own page, with its own bookmark and a way back.
    await page.locator('h2 a').first().click()
    await expect(page).toHaveURL(/\/2026-12-16\/earthrise\/$/)
    await expect(page.locator('.detail h1')).toContainText('Earthrise')
    expect(await page.evaluate(() => document.body.scrollWidth)).toBe(width)
    await page.getByRole('button', { name: /^Bookmark/ }).click()
    await page.getByRole('link', { name: /Next/ }).click()
    await expect(page.locator('.detail h1')).toContainText('stellar nursery')
    await page.locator('.back').click()
    await page.waitForSelector('astro-island:not([ssr])')
    await click('Appearance')
    await click('Midnight')
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'midnight')
    await page.waitForSelector('astro-island:not([ssr])')
    await click('Saved stories')
    await expect(page.locator('article')).toHaveCount(1)
    await click('Search')
    await page.getByRole('textbox').fill('Milky Way')
    await expect(page.locator('article')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await click('Astronomy')
    await expect(page.locator('article')).toHaveCount(1)
    await page.locator('.date').click()
    await page.locator('.dropdown button').last().click()
    await expect(page.locator('article')).toContainText('Milky Way')
    // An old #/date/story link still reaches the story.
    await page.goto(
      (process.env.READER_URL || 'http://localhost:4321') +
        '/#/2026-12-16/wing',
    )
    await expect(page.locator('.detail h1')).toContainText('stellar nursery')
    console.log(width, 'passed')
  }
} finally {
  await browser.close()
}
