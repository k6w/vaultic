import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const icons = new URL('../public/icons/', import.meta.url);

async function generateIcons() {
  const svg = await readFile(new URL('icon.svg', icons), 'utf8');
  const browser = await chromium.launch({ channel: 'chromium' });
  try {
    const page = await browser.newPage();
    for (const size of [16, 32, 48, 128]) {
      await page.setViewportSize({ width: size, height: size });
      await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg}`);
      await page.screenshot({
        path: fileURLToPath(new URL(`icon-${size}.png`, icons)),
        omitBackground: true,
      });
    }
  } finally {
    await browser.close();
  }
}

generateIcons().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
