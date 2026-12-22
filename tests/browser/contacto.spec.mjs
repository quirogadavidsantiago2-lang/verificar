import {test, expect} from '@playwright/test';

test('el pie del verificador muestra las líneas de contacto en móvil y escritorio', async ({page}) => {
  for (const width of [375, 1280]) {
    await page.setViewportSize({width, height: 800});
    await page.goto('/');
    const contacto = page.getByRole('region', {name: '¿Necesitas ayuda?'});
    await expect(contacto).toBeVisible();
    await expect(contacto.locator('a[href="tel:32029019068"]')).toBeVisible();
    await expect(contacto.locator('a[href="tel:3186782931"]')).toBeVisible();
    await expect(contacto.locator('a[href="mailto:eyfgrupoempresarial2022@gmail.com"]')).toBeVisible();
    await expect(contacto.locator('a[href="mailto:gestionefgrupoempresarial@gmail.com"]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
