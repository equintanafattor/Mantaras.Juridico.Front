import {
  notificarSesionNoAutorizada,
  obtenerAccessToken,
} from "@/features/autenticacion/lib/authSession";

const API_URL = process.env.NEXT_PUBLIC_API_URL;

export type ApiErrorItem = {
  code: string;
  message: string;
};

type ValidationProblemErrors = Record<string, string[]>;

type ApiErrorResponse = {
  vistaPrevia?: unknown;
  title?: string;
  errors?: ApiErrorItem[] | ValidationProblemErrors;
};

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly errors: ApiErrorItem[] = [],
    public readonly vistaPrevia?: unknown,
    // Cuerpo JSON completo de la respuesta, para datos extra del error (p. ej. casoId en un 409).
    public readonly cuerpo?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type ApiRequestOptions = Omit<RequestInit, "body"> & {
  body?: unknown;
};

async function solicitar(
  accept: string,
  endpoint: string,
  options: ApiRequestOptions = {},
): Promise<Response> {
  if (!API_URL) {
    throw new Error("No se configuró NEXT_PUBLIC_API_URL.");
  }

  const headers = new Headers(options.headers);
  headers.set("Accept", accept);

  const accessToken = obtenerAccessToken();

  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }

  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (!response.ok) {
    if (response.status === 401) {
      notificarSesionNoAutorizada();
    }
    
    let errorResponse: ApiErrorResponse | undefined;

    try {
      errorResponse = (await response.json()) as ApiErrorResponse;
    } catch {
      errorResponse = undefined;
    }

    const rawErrors = errorResponse?.errors;

    let errors: ApiErrorItem[] = [];

    if (Array.isArray(rawErrors)) {
      errors = rawErrors;
    } else if (rawErrors && typeof rawErrors === "object") {
      errors = Object.entries(rawErrors).flatMap(([field, messages]) =>
        messages.map((message) => ({
          code: field,
          message,
        })),
      );
    }

    // Mensajes claros para errores generales del servidor.
    const MENSAJES_GENERALES: Record<string, string> = {
      "General.RegistroConcurrente": "Otra operación guardó lo mismo al mismo tiempo. Actualizá la pantalla y probá de nuevo.",
      "General.ErrorInterno": "Ocurrió un error en el servidor. Probá de nuevo en unos minutos; si sigue, avisá al equipo técnico.",
    };
    errors = errors.map((error) => MENSAJES_GENERALES[error.code] ? { ...error, message: MENSAJES_GENERALES[error.code] } : error);

    const message =
      errors.map((error) => error.message).join(" ") ||
      errorResponse?.title ||
      `La solicitud falló con estado ${response.status}.`;

    throw new ApiError(message, response.status, errors, errorResponse?.vistaPrevia, errorResponse);
  }

  return response;
}

export async function apiRequest<T>(endpoint: string, options?: ApiRequestOptions): Promise<T> {
  const response = await solicitar("application/json", endpoint, options);
  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export function solicitarExcel(endpoint: string) {
  return solicitar("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", endpoint);
}
