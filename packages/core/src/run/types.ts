// A place to build and run code: WSL on Windows, plain bash elsewhere.
export type Shell = {
  exec(command: string, options?: ExecOptions): Promise<ExecResult>
}

export type ExecOptions = {
  // Made if it isn't there. Starts at the home folder unless it's absolute.
  cwd?: string
  env?: Record<string, string>
  stdin?: string | Uint8Array
  timeoutSeconds?: number
  signal?: AbortSignal
  // Runs when the command is over, however it ended, also when the app was killed.
  lastly?: string
  onOutput?: (chunk: string) => void
}

export type ExecResult = { code: number | null; output: string; timedOut: boolean }

export type RunResult = {
  phase: 'build' | 'run'
  ok: boolean
  code: number | null
  output: string
  timedOut: boolean
}

export type CaseResult = {
  name: string
  stage: string
  try: string
  status: 'pass' | 'fail' | 'skipped'
  detail: string
}

export type TestResult = { built: boolean; buildOutput: string; cases: CaseResult[] }

export type Files = Record<string, string>

export type Runner = {
  // The Run button. Output streams while it goes.
  run(files: Files, onOutput: (chunk: string) => void, signal?: AbortSignal): Promise<RunResult>
  // Every hidden case that applies at this stage. Cases needing an untold answer are skipped.
  test(files: Files, stageId: string, told: ReadonlySet<string>): Promise<TestResult>
  dispose(): Promise<void>
}
