import config from '@payload-config'
import '@payloadcms/next/css'
import './custom.css'
import type { ServerFunctionClient } from 'payload'
import { handleServerFunctions, RootLayout } from '@payloadcms/next/layouts'
import React from 'react'

import { importMap } from './cms/importMap'

/**
 * Layout raíz del CMS (`/cms`). Payload renderiza su propio `<html>`, así que
 * esta ruta no puede compartir el layout de la tienda: el sitio vive en
 * `app/(site)` y este árbol tiene su layout raíz independiente.
 *
 * `serverFunction` expone las server actions del panel (login, guardados) y
 * firma cada llamada con la sesión de Payload.
 */
type Args = {
  children: React.ReactNode
}

const serverFunction: ServerFunctionClient = async function (args) {
  'use server'
  return handleServerFunctions({ ...args, config, importMap })
}

const Layout = ({ children }: Args) => (
  <RootLayout config={config} importMap={importMap} serverFunction={serverFunction}>
    {children}
  </RootLayout>
)

export default Layout
