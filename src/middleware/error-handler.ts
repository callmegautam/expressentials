import type { Request, Response, NextFunction } from "express";
import { STATUS_CODES } from "node:http";
import { ApiError } from "../errors/api-error.js";
import { ValidationError } from "../errors/http-error.js";
import { getRequestId } from "../context/index.js";
import { message } from "../message/index.js";

export interface ErrorHandlerOptions {
  log?: boolean;
  format?: "json" | "problem+json";
  /** Base URI for problem types, followed by the status code. Defaults to about:blank. */
  typeBaseUrl?: string;
}

export function errorHandler(options: ErrorHandlerOptions = {}) {
  const log = options.log ?? true;
  const typeBase = options.typeBaseUrl?.replace(/\/+$/, "");

  return (err: unknown, req: Request, res: Response, next: NextFunction): void => {
    if (res.headersSent) {
      next(err);
      return;
    }

    const apiError = err instanceof ApiError ? err : undefined;
    if (!apiError && log) {
      console.error(err);
    }

    const statusCode = apiError?.statusCode ?? 500;
    const detail = apiError?.message ?? message.internalServerError;
    const details = apiError?.details;

    if (options.format === "problem+json") {
      const instance = (req.originalUrl || req.path)?.split("?")[0];
      const requestId = req.requestId ?? getRequestId();
      const extension = apiError instanceof ValidationError ? "errors" : "details";
      res
        .status(statusCode)
        .type("application/problem+json")
        .json({
          type: typeBase ? `${typeBase}/${statusCode}` : "about:blank",
          title: STATUS_CODES[statusCode] ?? "Error",
          status: statusCode,
          detail,
          ...(instance && { instance }),
          ...(requestId && { requestId }),
          ...(details !== undefined && { [extension]: details }),
        });
      return;
    }

    res.status(statusCode).json({
      error: {
        message: detail,
        statusCode,
        ...(details !== undefined && { details }),
      },
    });
  };
}
