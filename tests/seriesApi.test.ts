import { EventEmitter } from "node:events";
import path from "node:path";
import { PassThrough } from "node:stream";
import type { ChildProcess } from "node:child_process";
import type { NextApiRequest, NextApiResponse } from "next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { spawn } from "child_process";
import seriesHandler from "../src/pages/api/series";

vi.mock("child_process", async (importOriginal) => {
  const actual = await importOriginal<typeof import("child_process")>();
  return { ...actual, spawn: vi.fn() };
});

type MockResponse = {
  statusCode: number;
  body: unknown;
  status(code: number): MockResponse;
  json(body: unknown): MockResponse;
};

function createContext(method: string, body: unknown) {
  const req = { method, body } as NextApiRequest;
  const res: MockResponse = {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(responseBody) {
      this.body = responseBody;
      return this;
    },
  };

  return { req, res: res as MockResponse & NextApiResponse };
}

function createMockProcess() {
  const process = new EventEmitter();
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  const stdin = Object.assign(new EventEmitter(), { end: vi.fn() });
  const kill = vi.fn();
  Object.assign(process, { stdout, stderr, stdin, kill });

  return {
    process: process as unknown as ChildProcess,
    stdout,
    stderr,
    stdin,
    kill,
  };
}

const mockedSpawn = vi.mocked(spawn);

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("series API handler", () => {
  it("rejects methods other than POST", async () => {
    const context = createContext("GET", {});

    await seriesHandler(context.req, context.res);

    expect(context.res.statusCode).toBe(405);
    expect(context.res.body).toEqual({ error: "Only POST requests are allowed." });
    expect(mockedSpawn).not.toHaveBeenCalled();
  });

  it("validates the expression, variable, and start value before spawning Python", async () => {
    const context = createContext("POST", {
      expression: "1/n^2",
      variable: "n",
    });

    await seriesHandler(context.req, context.res);

    expect(context.res.statusCode).toBe(400);
    expect(context.res.body).toEqual({
      error: "Expression, variable, and start value are required.",
    });
    expect(mockedSpawn).not.toHaveBeenCalled();
  });

  it("waits for Python to close before completing the request", async () => {
    vi.useFakeTimers();
    const child = createMockProcess();
    mockedSpawn.mockReturnValue(child.process);
    const payload = { expression: "1/n^2", variable: "n", startValue: "1" };
    const context = createContext("POST", payload);

    const completed = vi.fn();
    const request = seriesHandler(context.req, context.res).then(completed);
    child.stdout.write('{"converges":true,"result":"Converges"}');
    await vi.advanceTimersByTimeAsync(1);
    expect(completed).not.toHaveBeenCalled();
    expect(context.res.body).toBeUndefined();
    child.process.emit("close", 0);
    await request;

    expect(mockedSpawn).toHaveBeenCalledWith(
      "python",
      [expect.stringContaining(path.join("src", "scripts", "series_solver.py"))],
      expect.objectContaining({
        env: expect.objectContaining({
          PYTHONPATH: expect.stringContaining(".python-libs"),
          PYTHONIOENCODING: "utf-8",
        }),
        stdio: ["pipe", "pipe", "pipe"],
      }),
    );
    expect(child.stdin.end).toHaveBeenCalledWith(JSON.stringify(payload));
    expect(vi.getTimerCount()).toBe(0);
    expect(context.res.statusCode).toBe(200);
    expect(context.res.body).toEqual({ converges: true, result: "Converges" });
  });

  it.each([null, { expression: " ", variable: "n", startValue: "1" },
    { expression: "1/n", variable: ["n"], startValue: 1 }])(
    "rejects missing or malformed fields without starting Python (%j)",
    async (body) => {
      const context = createContext("POST", body);
      await seriesHandler(context.req, context.res);
      expect(context.res.statusCode).toBe(400);
      expect(mockedSpawn).not.toHaveBeenCalled();
    },
  );

  it("allows a numeric zero start and trims the input", async () => {
    const child = createMockProcess();
    mockedSpawn.mockReturnValue(child.process);
    const context = createContext("POST", { expression: " (1/2)^n ", variable: " n ", startValue: 0 });
    const request = seriesHandler(context.req, context.res);
    expect(child.stdin.end).toHaveBeenCalledWith(
      JSON.stringify({ expression: "(1/2)^n", variable: "n", startValue: "0" }),
    );
    child.stdout.write('{"converges":true,"result":"Converges"}');
    child.process.emit("close", 0);
    await request;
    expect(context.res.statusCode).toBe(200);
  });

  it.each([
    { status: 400, body: { error: "The first term must be finite." } },
    { status: 422, body: { error: "Could not determine convergence.", undetermined: true } },
  ])("returns $status without a verdict for a solver error", async ({ status, body }) => {
    const child = createMockProcess();
    mockedSpawn.mockReturnValue(child.process);
    const context = createContext("POST", { expression: "1/n", variable: "n", startValue: "0" });
    const request = seriesHandler(context.req, context.res);
    child.stdout.write(JSON.stringify(body));
    child.process.emit("close", 0);
    await request;
    expect(context.res.statusCode).toBe(status);
    expect(context.res.body).toEqual(body);
  });

  it("terminates a stalled solver after 10 seconds and sends only one response", async () => {
    vi.useFakeTimers();
    const child = createMockProcess();
    mockedSpawn.mockReturnValue(child.process);
    const context = createContext("POST", { expression: "1/n", variable: "n", startValue: "1" });
    const send = vi.spyOn(context.res, "json");
    const request = seriesHandler(context.req, context.res);

    await vi.advanceTimersByTimeAsync(9_999);
    expect(child.kill).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await request;

    expect(child.kill).toHaveBeenCalledWith("SIGKILL");
    expect(context.res.statusCode).toBe(504);
    expect(context.res.body).toEqual({ error: "The convergence check timed out." });
    child.process.emit("close", null, "SIGKILL");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("returns a server error when Python fails to start", async () => {
    const child = createMockProcess();
    mockedSpawn.mockReturnValue(child.process);
    const context = createContext("POST", { expression: "1/n", variable: "n", startValue: "1" });
    const request = seriesHandler(context.req, context.res);
    child.process.emit("error", new Error("spawn python ENOENT"));
    await request;

    expect(context.res.statusCode).toBe(500);
    expect(context.res.body).toEqual({ error: "Could not run the series solver." });
  });

  it("returns Python errors and malformed output as server errors", async () => {
    const failedChild = createMockProcess();
    mockedSpawn.mockReturnValueOnce(failedChild.process);
    const failedContext = createContext("POST", {
      expression: "1/n",
      variable: "n",
      startValue: "1",
    });

    const failedRequest = seriesHandler(failedContext.req, failedContext.res);
    failedChild.stderr.write("invalid index variable");
    failedChild.process.emit("close", 1);
    await failedRequest;

    expect(failedContext.res.statusCode).toBe(500);
    expect(failedContext.res.body).toEqual({ error: "invalid index variable" });

    const malformedChild = createMockProcess();
    mockedSpawn.mockReturnValueOnce(malformedChild.process);
    const malformedContext = createContext("POST", {
      expression: "1/n",
      variable: "n",
      startValue: "1",
    });

    const malformedRequest = seriesHandler(malformedContext.req, malformedContext.res);
    malformedChild.stdout.write("not json");
    malformedChild.process.emit("close", 0);
    await malformedRequest;

    expect(malformedContext.res.statusCode).toBe(500);
    expect(malformedContext.res.body).toEqual({ error: "Could not parse the SymPy result." });
  });
});
