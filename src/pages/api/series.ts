import { spawn } from "child_process";
import path from "path";
import type { NextApiRequest, NextApiResponse } from "next";

type SeriesResponse = {
  result?: string;
  converges?: boolean;
  error?: string;
};

const SOLVER_TIMEOUT_MS = 10_000;

class SolverTimeoutError extends Error {}

async function runSolver(input: string) {
  const scriptPath = path.join(process.cwd(), "src", "scripts", "series_solver.py");
  const pythonPath = path.join(process.cwd(), ".python-libs");
  const python = spawn("python", [scriptPath], {
    env: { ...process.env, PYTHONPATH: pythonPath },
    stdio: ["pipe", "pipe", "pipe"],
  });

  let stdout = "";
  let stderr = "";
  python.stdout.setEncoding("utf8").on("data", (chunk: string) => {
    stdout += chunk;
  });
  python.stderr.setEncoding("utf8").on("data", (chunk: string) => {
    stderr += chunk;
  });

  let timer: NodeJS.Timeout | undefined;
  try {
    return await new Promise<string>((resolve, reject) => {
      timer = setTimeout(() => {
        reject(new SolverTimeoutError("The convergence check timed out."));
        python.kill("SIGKILL");
      }, SOLVER_TIMEOUT_MS);

      python.once("error", () => reject(new Error("Could not run the series solver.")));
      python.stdin.once("error", () => {
        reject(new Error("Could not send the series to the solver."));
        python.kill("SIGKILL");
      });
      python.once("close", (code) => {
        if (code === 0) {
          resolve(stdout);
        } else {
          reject(new Error(stderr.trim() || "Could not analyze the series."));
        }
      });
      python.stdin.end(input);
    });
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<SeriesResponse>,
) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Only POST requests are allowed." });
    return;
  }

  const { expression, variable, startValue } = req.body as {
    expression?: string;
    variable?: string;
    startValue?: string;
  };

  if (!expression || !variable || !startValue) {
    res.status(400).json({
      error: "Expression, variable, and start value are required.",
    });
    return;
  }

  try {
    const stdout = await runSolver(JSON.stringify({ expression, variable, startValue }));
    res.status(200).json(JSON.parse(stdout) as SeriesResponse);
  } catch (error) {
    const status = error instanceof SolverTimeoutError ? 504 : 500;
    let message = "Could not analyze the series.";
    if (error instanceof SyntaxError) {
      message = "Could not parse the SymPy result.";
    } else if (error instanceof Error) {
      message = error.message;
    }
    res.status(status).json({ error: message });
  }
}
