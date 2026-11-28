import type { Instrumentation } from 'next';

/**
 * Errores de servidor que ninguna ruta atrapó.
 *
 * `onRequestError` lo invoca Next cuando se escapa un error de un Route Handler,
 * un Server Component o una Server Action. Se registra con el mismo formato JSON
 * estructurado que el resto de la app (`logError`), sin cabeceras ni cookies: el
 * `digest` es lo que el usuario ve en pantalla y permite cruzar su reporte con
 * esta línea del log.
 *
 * Falla en silencio a propósito: reportar nunca debe tumbar la respuesta.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  try {
    const { logError } = await import('./lib/observability.server');
    const requestIdHeader = request.headers['x-request-id'];
    // En esta versión el parámetro llega como `unknown`: el digest es opcional.
    const digest = (error as { digest?: unknown }).digest;

    logError('unhandled_request_error', error, {
      requestId: Array.isArray(requestIdHeader) ? requestIdHeader[0] : requestIdHeader,
      route: context.routePath,
      routeType: context.routeType,
      routerKind: context.routerKind,
      method: request.method,
      digest: typeof digest === 'string' ? digest : undefined,
    });
  } catch {
    // Sin observabilidad disponible: se pierde el evento, no la respuesta.
  }
};
