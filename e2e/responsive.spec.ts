import { test, expect } from './fixtures/app.fixture'

test.describe('cobertura responsive integral', () => {
  test('el sidebar de escritorio se colapsa a iconos y vuelve a abrirse', async ({ appPage: page, completeOnboarding }) => {
    test.skip((page.viewportSize()?.width ?? 0) < 1040, 'El sidebar sólo existe en escritorio')
    await completeOnboarding()
    const sidebar = page.locator('aside')
    const movements = sidebar.getByRole('listitem').filter({ has: page.getByRole('button', { name: 'Movimientos', exact: true }) })
    const frequent = sidebar.getByRole('button', { name: 'Movimientos frecuentes', exact: true })
    await expect(movements.getByRole('list').getByRole('button', { name: 'Movimientos frecuentes' })).toBeVisible()
    await frequent.click()
    await expect(page.getByRole('heading', { name: 'Movimientos frecuentes' })).toBeVisible()
    await expect(frequent).toHaveAttribute('aria-current', 'page')
    const initialWidth = (await sidebar.boundingBox())?.width ?? 0
    const close = page.getByRole('button', { name: 'Cerrar barra lateral' })
    await expect(close).toHaveAttribute('aria-expanded', 'true')
    await close.click()
    await expect(page.getByRole('button', { name: 'Abrir barra lateral' })).toHaveAttribute('aria-expanded', 'false')
    await expect.poll(async () => (await sidebar.boundingBox())?.width ?? 0).toBeLessThan(initialWidth)
    await expect(sidebar.getByText('Cuentas y tarjetas', { exact: true })).toHaveCount(0)
    await sidebar.getByRole('button', { name: 'Movimientos', exact: true }).click()
    await frequent.click()
    await expect(frequent).toHaveAttribute('aria-current', 'page')
    await page.getByRole('button', { name: 'Abrir barra lateral' }).click()
    await expect(page.getByRole('button', { name: 'Cerrar barra lateral' })).toHaveAttribute('aria-expanded', 'true')
    await expect(sidebar.getByText('Cuentas y tarjetas', { exact: true })).toBeVisible()
  })

  test('onboarding se adapta al viewport', async ({ appPage: page, assertResponsivePage }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { name: /Tu plata/i })).toBeVisible()
    await assertResponsivePage()
  })

  test('todas las vistas permanecen utilizables y sin solapamientos', async ({ appPage: page, completeOnboarding, addMovement, assertResponsivePage }) => {
    await completeOnboarding()
    await addMovement('Gasto', '12500', 'Supermercado del barrio con una descripción extensa')
    await addMovement('Ingreso', '50000', 'Cobro de prueba')

    await assertResponsivePage()

    const movementsNav = (page.viewportSize()?.width ?? 0) < 1040
      ? page.getByTestId('mobile-navigation').getByRole('button', { name: 'Movimientos' })
      : page.getByRole('button', { name: 'Movimientos' }).first()
    await movementsNav.click()
    await expect(page.getByRole('heading', { name: 'Movimientos' })).toBeVisible()
    await assertResponsivePage()

    await page.getByRole('button', { name: 'Cuentas y tarjetas' }).first().click()
    await expect(page.getByRole('heading', { name: 'Cuentas y tarjetas' })).toBeVisible()
    await assertResponsivePage()

    await page.getByRole('button', { name: 'Inicio' }).first().click()
    await page.getByRole('button', { name: 'Ver análisis' }).click()
    await expect(page.getByRole('heading', { name: 'Entender para decidir.' })).toBeVisible()
    await assertResponsivePage()

    await page.getByRole('button', { name: 'Más' }).first().click()
    if ((page.viewportSize()?.width ?? 0) < 1040) {
      await expect(page.getByRole('heading', { name: 'Más', exact: true })).toBeVisible()
      await page.getByRole('button', { name: /^Categorías/ }).click()
      await expect(page.getByRole('heading', { name: 'Categorías', exact: true })).toBeVisible()
      await assertResponsivePage()
      await page.getByRole('button', { name: 'Más', exact: true }).first().click()
      await page.getByRole('button', { name: /^Herramientas/ }).click()
    }
    await expect(page.getByRole('heading', { name: 'Más herramientas' })).toBeVisible()
    await assertResponsivePage()
  })

  test('los overlays principales caben, desplazan contenido y conservan el foco', async ({ appPage: page, completeOnboarding, assertResponsivePage }) => {
    await completeOnboarding()
    const trigger = page.getByRole('button', { name: /Nuevo movimiento/i }).first()
    await trigger.focus()
    await trigger.click()
    await expect(page.getByRole('heading', { name: 'Nuevo movimiento' })).toBeVisible()
    await assertResponsivePage()
    for (const tab of ['Gasto', 'Ingreso', 'Transferencia']) {
      await page.getByRole('tab', { name: tab, exact: true }).click()
      await expect(page.getByRole('tab', { name: tab, exact: true })).toHaveAttribute('aria-selected', 'true')
    }
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()

    await page.getByRole('button', { name: 'Cuentas y tarjetas' }).first().click()
    await page.getByRole('button', { name: 'Nueva cuenta' }).click()
    await expect(page.getByRole('heading', { name: 'Nueva cuenta' })).toBeVisible()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Nueva tarjeta' }).click()
    await expect(page.getByRole('heading', { name: 'Nueva tarjeta' })).toBeVisible()
  })
})


test('gastos e ingresos frecuentes se programan desde el alta y se confirman al vencer', async ({ appPage: page, completeOnboarding, assertResponsivePage }) => {
  await page.clock.setFixedTime(new Date('2026-01-31T15:00:00Z'))
  await completeOnboarding()
  const mobile = (page.viewportSize()?.width ?? 0) < 1040
  const nav = mobile ? page.getByTestId('mobile-navigation') : page.getByRole('navigation', { name: 'Navegación de escritorio' })
  const add = mobile ? nav.getByRole('button', { name: 'Nuevo movimiento' }) : page.getByRole('button', { name: 'Nuevo movimiento', exact: true }).first()
  const dialog = page.getByRole('dialog', { name: 'Nuevo movimiento' })
  for (const [kind, description, amount] of [['Gasto', 'Suscripción mensual', '320'], ['Ingreso', 'Honorarios mensuales', '900']] as const) {
    await add.click()
    await dialog.getByRole('tab', { name: kind, exact: true }).click()
    await dialog.getByRole('textbox', { name: 'Importe', exact: true }).fill(amount)
    await dialog.getByLabel('Descripción o comercio').fill(description)
    const repeat = dialog.getByRole('checkbox', { name: `Repetir este ${kind.toLowerCase()}` })
    await expect(repeat).not.toBeChecked()
    await repeat.check()
    await expect(dialog.getByLabel('Próxima fecha')).toHaveText('28/02/2026')
    await dialog.getByRole('button', { name: 'Guardar movimiento' }).click()
    await expect(dialog).toBeHidden()
  }

  const dashboardPending = page.getByRole('region', { name: 'Movimientos frecuentes pendientes' })
  await expect(dashboardPending.getByText('No hay movimientos frecuentes pendientes.')).toBeVisible()
  await expect(dashboardPending.getByRole('button', { name: 'Ver configuraciones' })).toBeVisible()
  await nav.getByRole('button', { name: 'Movimientos', exact: true }).click()
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { name: 'Movimientos', exact: true })).toBeVisible()
  await expect(main.getByRole('button', { name: 'Movimientos frecuentes', exact: true })).toHaveCount(0)
  if (mobile) await nav.getByRole('button', { name: 'Más', exact: true }).click()
  await (mobile ? main : nav).getByRole('button', { name: /^Movimientos frecuentes/ }).click()
  const rules = page.getByRole('region', { name: 'Configuraciones' })
  await expect(rules.getByRole('heading', { name: 'Suscripción mensual' })).toBeVisible()
  await expect(rules.getByRole('heading', { name: 'Honorarios mensuales' })).toBeVisible()
  await expect(page.getByText('No hay movimientos pendientes.')).toBeVisible()
  await assertResponsivePage()

  await page.clock.setFixedTime(new Date('2026-02-28T15:00:00Z'))
  await nav.getByRole('button', { name: 'Inicio', exact: true }).click()
  await expect(dashboardPending.getByRole('heading', { name: 'Suscripción mensual' })).toBeVisible()
  const pendingIncome = dashboardPending.getByRole('form', { name: 'Confirmar Honorarios mensuales' })
  await expect(pendingIncome).toBeVisible()
  await expect(main.getByText('Saldo líquido confirmado').locator('..')).toContainText('100.580')
  await pendingIncome.getByRole('spinbutton', { name: /Importe real/ }).fill('950')
  await pendingIncome.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await expect(dashboardPending.getByRole('heading', { name: 'Honorarios mensuales' })).toHaveCount(0)
  await expect(main.getByText('Saldo líquido confirmado').locator('..')).toContainText('101.530')

  await nav.getByRole('button', { name: 'Más', exact: true }).click()
  await page.getByRole('main').getByRole('button', { name: /^Movimientos frecuentes/ }).click()
  const pending = page.getByRole('region', { name: 'Pendientes' })
  await page.getByRole('button', { name: 'Ingresos', exact: true }).click()
  await expect(pending.getByRole('heading', { name: 'Suscripción mensual' })).toHaveCount(0)
  await expect(pending.getByText('No hay movimientos pendientes.')).toBeVisible()
  await expect(rules.getByText('31/03/2026')).toBeVisible()
})
