import { describe, it, expect, vi } from "vitest";
import type { Request, Response } from "express";
import { errorHandler } from "../error-handler";
import { ApiError } from "../../errors/api-error";
import { NotFound, ValidationError } from "../../errors/http-error";
import { message } from "../../message";

function mockRes() {
  const res: Partial<Response> = {};
  res.status = vi.fn().mockReturnValue(res);
  res.type = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res as Response;
}

describe("errorHandler", () => {
  it("should respond with ApiError status and message", () => {
    const handler = errorHandler({ log: false });
    const err = new ApiError(400, "Bad stuff");
    const req = {} as Request;
    const res = mockRes();
    const next = vi.fn();

    handler(err, req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: { message: "Bad stuff", statusCode: 400 },
    });
  });

  it("should include details when present", () => {
    const handler = errorHandler({ log: false });
    const err = new ApiError(422, "Invalid", { field: "email" });
    const req = {} as Request;
    const res = mockRes();
    const next = vi.fn();

    handler(err, req, res, next);

    expect(res.json).toHaveBeenCalledWith({
      error: { message: "Invalid", statusCode: 422, details: { field: "email" } },
    });
  });

  it("should return 500 for non-ApiError", () => {
    const handler = errorHandler({ log: false });
    const req = {} as Request;
    const res = mockRes();
    const next = vi.fn();

    handler(new Error("boom"), req, res, next);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      error: { message: message.internalServerError, statusCode: 500 },
    });
  });

  it("should log non-ApiError by default", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = errorHandler();
    const req = {} as Request;
    const res = mockRes();
    const next = vi.fn();

    handler(new Error("boom"), req, res, next);

    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
  it("should delegate to Express when headers have already been sent", () => {
    const req = {} as Request;
    const next = vi.fn();
    const res = {
      headersSent: true,
      status: vi.fn(),
      json: vi.fn(),
    } as unknown as Response;

    const handler = errorHandler();
    const error = new Error("Something broke");

    handler(error, req, res, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });
});

describe("errorHandler with problem+json", () => {
  it("uses the HTTP title and omits the query string from instance", () => {
    const req = { originalUrl: "/users/42?view=full", requestId: "req-42" } as Request;
    const res = mockRes();
    errorHandler({ format: "problem+json" })(new NotFound("User 42 not found"), req, res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.type).toHaveBeenCalledWith("application/problem+json");
    expect(res.json).toHaveBeenCalledWith({
      type: "about:blank",
      title: "Not Found",
      status: 404,
      detail: "User 42 not found",
      instance: "/users/42",
      requestId: "req-42",
    });
  });

  it("puts validation details in errors without replacing reserved members", () => {
    const details = { status: 200, field: "status" };
    const handler = errorHandler({
      format: "problem+json",
      typeBaseUrl: "https://example.com/problems/",
    });
    const res = mockRes();
    handler(new ValidationError("Invalid input", details), {} as Request, res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(422);
    expect(res.json).toHaveBeenCalledWith({
      type: "https://example.com/problems/422",
      title: "Unprocessable Entity",
      status: 422,
      detail: "Invalid input",
      errors: details,
    });
  });

  it("keeps ordinary API details as a separate extension", () => {
    const res = mockRes();
    const err = new ApiError(400, "Invalid", { type: "custom" });
    errorHandler({ format: "problem+json" })(err, {} as Request, res, vi.fn());
    expect(res.json).toHaveBeenCalledWith({
      type: "about:blank",
      title: "Bad Request",
      status: 400,
      detail: "Invalid",
      details: { type: "custom" },
    });
  });

  it("does not return unknown error messages or stack traces", () => {
    const res = mockRes();
    const handler = errorHandler({ format: "problem+json", log: false });
    handler(new Error("internal detail"), {} as Request, res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.type).toHaveBeenCalledWith("application/problem+json");
    expect(res.json).toHaveBeenCalledWith({
      type: "about:blank",
      title: "Internal Server Error",
      status: 500,
      detail: message.internalServerError,
    });
  });
});
