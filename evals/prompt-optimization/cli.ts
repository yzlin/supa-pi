import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import {
  ModelRegistry,
  discoverAndLoadExtensions,
  ModelRuntime,
  resolveCliModel,
} from "@earendil-works/pi-coding-agent";

import {
  type AggregateDelta,
  aggregateVariants,
  type CaseSplit,
  CORE_EVAL_BASE_PROMPT,
  type EvalCase,
  type EvalCorpus,
  isReviewLensPath,
  loadPromptPair,
  type PromptPair,
  parseCorpus,
  readStableContainedFile,
} from "./index";
import {
  type EvalVariant,
  planRuns,
  type RunRecord,
  runVariant,
} from "./runner";
import {
  detectionFloorMessage,
  type PairedStats,
  pairedStats,
  pairedSummaryLine,
} from "./stats";

const DEFAULT_MODEL = "claude-code/claude-opus-5-5";
const DEFAULT_THINKING: ThinkingLevel = "high";
const DEFAULT_TIMEOUT_MS = 300_000;
const DEFAULT_MAX_TURNS = 20;

interface CliOptions {
  caseIds: string[];
  split: CaseSplit | "all";
  extensionPaths: string[];
  dryRun: boolean;
  help: boolean;
  model: string;
  modelExplicit: boolean;
  thinking: ThinkingLevel;
  candidateThinking?: ThinkingLevel;
  candidateModel?: string;
  compareServiceTier: boolean;
  repetitions: number;
  timeoutMs: number;
  maxTurns: number;
}

interface VariantConfig {
  promptContent: string;
  promptSha256: string;
  thinking: ThinkingLevel;
  serviceTier?: "default" | "priority";
}

type ComparisonKind = "prompt" | "reasoning" | "service-tier" | "model";
type PromptSource = "head" | "working-tree";

interface ComparisonArm {
  thinking: ThinkingLevel;
  promptSource: PromptSource;
  serviceTier?: "default" | "priority";
  requestedModel?: string;
  resolvedModel?: string;
}

interface Comparison {
  kind: ComparisonKind;
  baseline: ComparisonArm;
  candidate: ComparisonArm;
}

interface ReasoningModelSupport {
  reasoning: boolean;
  thinkingLevelMap?: Partial<Record<ThinkingLevel, string | null>>;
}

interface ModelChoice extends ReasoningModelSupport {
  id: string;
  provider: string;
}

export interface ModelComparisonSelection<T extends ModelChoice> {
  baseline: T;
  candidate: T;
  comparison: Comparison;
}

const THINKING_LEVELS: ThinkingLevel[] = [
  "off",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
];

interface EvalSummary {
  aggregate: AggregateDelta;
  paired: PairedStats;
  cases: Record<string, AggregateDelta & { paired: PairedStats }>;
}

async function registerExtensionProviders(
  modelRuntime: ModelRuntime,
  extensionPaths: string[],
  cwd: string,
): Promise<void> {
  if (extensionPaths.length === 0) {
    return;
  }
  // Discovery also loads project and global extension dirs. Only their
  // providers are registered, which matters only on a provider-id collision.
  const loaded = await discoverAndLoadExtensions(extensionPaths, cwd);
  if (loaded.errors.length > 0) {
    throw new Error(
      `extension load failed: ${loaded.errors.map(({ path, error }) => `${path}: ${error}`).join("; ")}`,
    );
  }
  const { runtime } = loaded;
  for (const { name, config } of runtime.pendingProviderRegistrations) {
    modelRuntime.registerProvider(name, config);
  }
  for (const { provider } of runtime.pendingNativeProviderRegistrations) {
    modelRuntime.registerNativeProvider(provider);
  }
  await modelRuntime.refresh({ allowNetwork: true });
}

function parsePositiveInteger(value: string | undefined, flag: string): number {
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) {
    throw new Error(`${flag} requires a positive integer`);
  }
  return number;
}

export function parseCliOptions(args: string[]): CliOptions {
  const options: CliOptions = {
    caseIds: [],
    split: "all",
    extensionPaths: [],
    dryRun: false,
    help: false,
    model: DEFAULT_MODEL,
    modelExplicit: false,
    thinking: DEFAULT_THINKING,
    compareServiceTier: false,
    repetitions: 1,
    timeoutMs: DEFAULT_TIMEOUT_MS,
    maxTurns: DEFAULT_MAX_TURNS,
  };
  for (let index = 0; index < args.length; index += 1) {
    const flag = args[index];
    const value = args[index + 1];
    switch (flag) {
      case "--case":
        if (!value) {
          throw new Error("--case requires an id");
        }
        if (!options.caseIds.includes(value)) {
          options.caseIds.push(value);
        }
        index += 1;
        break;
      case "--split":
        if (value !== "dev" && value !== "test" && value !== "all") {
          throw new Error("--split must be dev, test, or all");
        }
        options.split = value;
        index += 1;
        break;
      case "--model":
        if (!value) {
          throw new Error("--model requires provider/model");
        }
        options.model = value;
        options.modelExplicit = true;
        index += 1;
        break;
      case "--candidate-model":
        if (!value) {
          throw new Error("--candidate-model requires provider/model");
        }
        options.candidateModel = value;
        index += 1;
        break;
      case "--thinking":
        if (!THINKING_LEVELS.includes(value as ThinkingLevel)) {
          throw new Error(
            `--thinking must be one of: ${THINKING_LEVELS.join(", ")}`,
          );
        }
        options.thinking = value as ThinkingLevel;
        index += 1;
        break;
      case "--compare-service-tier":
        options.compareServiceTier = true;
        break;
      case "--candidate-thinking":
        if (!THINKING_LEVELS.includes(value as ThinkingLevel)) {
          throw new Error(
            `--candidate-thinking must be one of: ${THINKING_LEVELS.join(", ")}`,
          );
        }
        options.candidateThinking = value as ThinkingLevel;
        index += 1;
        break;
      case "--repetitions":
        options.repetitions = parsePositiveInteger(value, flag);
        index += 1;
        break;
      case "--timeout-ms":
        options.timeoutMs = parsePositiveInteger(value, flag);
        index += 1;
        break;
      case "--max-turns":
        options.maxTurns = parsePositiveInteger(value, flag);
        index += 1;
        break;
      case "--dry-run":
        options.dryRun = true;
        break;
      case "--help":
        options.help = true;
        break;
      case "--extension":
        if (!value) {
          throw new Error("--extension requires a path");
        }
        options.extensionPaths.push(value);
        index += 1;
        break;
      default:
        throw new Error(`unknown option: ${flag}`);
    }
  }

  if (options.candidateModel && !options.modelExplicit) {
    throw new Error("--candidate-model requires an explicit --model baseline");
  }
  if (
    options.candidateModel &&
    (options.candidateThinking || options.compareServiceTier)
  ) {
    throw new Error(
      "cannot combine model comparison with reasoning or service-tier comparisons",
    );
  }
  if (options.candidateThinking === options.thinking) {
    throw new Error("reasoning comparison requires different thinking levels");
  }
  if (options.compareServiceTier && options.candidateThinking) {
    throw new Error("cannot combine reasoning and service-tier comparisons");
  }
  if (options.compareServiceTier && options.repetitions % 2 !== 0) {
    throw new Error(
      "service-tier comparison requires an even repetition count to balance arm ordering",
    );
  }

  return options;
}

export function createVariantConfigs(
  pair: PromptPair,
  options: Pick<
    CliOptions,
    "thinking" | "candidateThinking" | "candidateModel"
  > & {
    compareServiceTier?: boolean;
  },
): Record<EvalVariant, VariantConfig> {
  if (options.compareServiceTier) {
    return {
      baseline: {
        promptContent: pair.candidate.content,
        promptSha256: pair.candidate.sha256,
        thinking: options.thinking,
        serviceTier: "default",
      },
      candidate: {
        promptContent: pair.candidate.content,
        promptSha256: pair.candidate.sha256,
        thinking: options.thinking,
        serviceTier: "priority",
      },
    };
  }

  if (options.candidateModel) {
    return {
      baseline: {
        promptContent: pair.candidate.content,
        promptSha256: pair.candidate.sha256,
        thinking: options.thinking,
      },
      candidate: {
        promptContent: pair.candidate.content,
        promptSha256: pair.candidate.sha256,
        thinking: options.thinking,
      },
    };
  }

  if (options.candidateThinking) {
    return {
      baseline: {
        promptContent: pair.candidate.content,
        promptSha256: pair.candidate.sha256,
        thinking: options.thinking,
      },
      candidate: {
        promptContent: pair.candidate.content,
        promptSha256: pair.candidate.sha256,
        thinking: options.candidateThinking,
      },
    };
  }

  return {
    baseline: {
      promptContent: pair.baseline.content,
      promptSha256: pair.baseline.sha256,
      thinking: options.thinking,
    },
    candidate: {
      promptContent: pair.candidate.content,
      promptSha256: pair.candidate.sha256,
      thinking: options.thinking,
    },
  };
}

async function gitOutput(
  repositoryRoot: string,
  args: string[],
): Promise<string> {
  const process = spawn("git", args, {
    cwd: repositoryRoot,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const stdout: Buffer[] = [];
  const stderr: Buffer[] = [];
  process.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
  process.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
  const exitCode = await new Promise<number | null>((resolveExit, reject) => {
    process.once("error", reject);
    process.once("close", resolveExit);
  });
  const output = Buffer.concat(stdout).toString("utf8");
  const errorOutput = Buffer.concat(stderr).toString("utf8");
  if (exitCode !== 0) {
    throw new Error(errorOutput.trim() || `git ${args.join(" ")} failed`);
  }
  return output;
}

export async function snapshotPromptCandidates(
  repositoryRoot: string,
  promptPaths: string[],
): Promise<string> {
  const states = await Promise.resolve(
    [...new Set(promptPaths)].sort().map((promptPath) => {
      try {
        const content = readStableContainedFile(repositoryRoot, promptPath);
        return {
          path: promptPath,
          state: "file",
          sha256: createHash("sha256").update(content).digest("hex"),
        };
      } catch (error) {
        const cause =
          typeof error === "object" && error !== null && "cause" in error
            ? error.cause
            : error;
        if (
          typeof cause === "object" &&
          cause !== null &&
          "code" in cause &&
          cause.code === "ENOENT"
        ) {
          return { path: promptPath, state: "missing" };
        }
        throw error;
      }
    }),
  );
  return createHash("sha256").update(JSON.stringify(states)).digest("hex");
}

export async function changedPromptPaths(
  repositoryRoot: string,
): Promise<string[]> {
  const supportedFiles = [
    "extensions/core-prompt/prompt.md",
    "skills/diagnose/SKILL.md",
    "skills/showing-me/SKILL.md",
    "skills/e2e-testing/SKILL.md",
    "skills/context-docs/SKILL.md",
    "AGENTS.global.md",
  ];
  const pathspecs = [
    "agents",
    "skills/review-orchestration/lenses",
    ...supportedFiles,
  ];
  const outputs = await Promise.all([
    gitOutput(repositoryRoot, [
      "diff",
      "--name-only",
      "HEAD",
      "--",
      ...pathspecs,
    ]),
    gitOutput(repositoryRoot, [
      "ls-files",
      "--others",
      "--exclude-standard",
      "--",
      ...pathspecs,
    ]),
  ]);
  return [
    ...new Set(
      outputs
        .join("\n")
        .split("\n")
        .map((path) => path.trim())
        .filter(Boolean)
        .filter(
          (path) =>
            supportedFiles.includes(path) ||
            (isReviewLensPath(path) &&
              existsSync(resolve(repositoryRoot, path))) ||
            (path.startsWith("agents/") &&
              path.endsWith(".md") &&
              existsSync(resolve(repositoryRoot, path))),
        ),
    ),
  ].sort();
}

export async function establishChangedPromptSnapshot(
  repositoryRoot: string,
  operations: {
    discover?: typeof changedPromptPaths;
    snapshot?: typeof snapshotPromptCandidates;
  } = {},
): Promise<{ paths: string[]; stateSha256: string }> {
  const discover = operations.discover ?? changedPromptPaths;
  const snapshot = operations.snapshot ?? snapshotPromptCandidates;
  const paths = await discover(repositoryRoot);
  const stateSha256 = await snapshot(repositoryRoot, paths);
  const pathsAfterSnapshot = await discover(repositoryRoot);
  if (JSON.stringify(pathsAfterSnapshot) !== JSON.stringify(paths)) {
    throw new Error(
      "changed prompt path set changed while establishing the protected startup snapshot; discard results and rerun",
    );
  }
  return { paths, stateSha256 };
}

export async function changedPromptSnapshotMatches(
  repositoryRoot: string,
  startingPaths: string[],
  startingStateSha256: string,
): Promise<boolean> {
  const currentPaths = await changedPromptPaths(repositoryRoot);
  if (JSON.stringify(currentPaths) !== JSON.stringify(startingPaths)) {
    return false;
  }
  const currentState = await snapshotPromptCandidates(
    repositoryRoot,
    currentPaths,
  );
  const pathsAfterSnapshot = await changedPromptPaths(repositoryRoot);
  return (
    JSON.stringify(pathsAfterSnapshot) === JSON.stringify(currentPaths) &&
    currentState === startingStateSha256
  );
}

function assertCorpusCoverage(
  corpus: EvalCorpus,
  changedPaths: string[],
): void {
  const coveredPaths = new Set(
    corpus.cases.map((evalCase) => evalCase.promptPath),
  );
  const missing = changedPaths.filter((path) => !coveredPaths.has(path));
  if (missing.length > 0) {
    throw new Error(
      `corpus does not cover changed prompts: ${missing.join(", ")}`,
    );
  }
}

function successfulForAggregate(record: RunRecord): boolean {
  return record.taskPassed && (record.testPassed ?? true);
}

function pairedStatsForRecords(records: RunRecord[]): PairedStats {
  return pairedStats(
    records.map((record) => ({
      caseId: record.caseId,
      repetition: record.repetition,
      variant: record.variant,
      succeeded: successfulForAggregate(record),
    })),
  );
}

function aggregateRecords(records: RunRecord[]): AggregateDelta {
  const baseline = records
    .filter((record) => record.variant === "baseline")
    .map((record) => ({
      score: record.score.overall,
      metrics: record.metrics,
      succeeded: successfulForAggregate(record),
    }));
  const candidate = records
    .filter((record) => record.variant === "candidate")
    .map((record) => ({
      score: record.score.overall,
      metrics: record.metrics,
      succeeded: successfulForAggregate(record),
    }));
  return aggregateVariants(baseline, candidate);
}

function createSummary(records: RunRecord[]): EvalSummary {
  const caseIds = [...new Set(records.map((record) => record.caseId))];
  return {
    aggregate: aggregateRecords(records),
    paired: pairedStatsForRecords(records),
    cases: Object.fromEntries(
      caseIds.map((caseId) => {
        const caseRecords = records.filter(
          (record) => record.caseId === caseId,
        );
        return [
          caseId,
          {
            ...aggregateRecords(caseRecords),
            paired: pairedStatsForRecords(caseRecords),
          },
        ];
      }),
    ),
  };
}

export function plannedCallMessage(
  caseCount: number,
  repetitions: number,
): string {
  return `Running ${caseCount * repetitions * 2} live calls: ${caseCount} case(s) × ${repetitions} repetition(s) × 2 variants\nDetection floor: ${detectionFloorMessage(caseCount)}\n`;
}

function signed(value: number, digits = 2): string {
  return `${value >= 0 ? "+" : ""}${value.toFixed(digits)}`;
}

export function createComparison(options: CliOptions): Comparison {
  if (options.candidateModel) {
    return {
      kind: "model",
      baseline: {
        thinking: options.thinking,
        promptSource: "working-tree",
        requestedModel: options.model,
      },
      candidate: {
        thinking: options.thinking,
        promptSource: "working-tree",
        requestedModel: options.candidateModel,
      },
    };
  }

  if (options.compareServiceTier) {
    return {
      kind: "service-tier",
      baseline: {
        thinking: options.thinking,
        promptSource: "working-tree",
        serviceTier: "default",
      },
      candidate: {
        thinking: options.thinking,
        promptSource: "working-tree",
        serviceTier: "priority",
      },
    };
  }

  return {
    kind: options.candidateThinking ? "reasoning" : "prompt",
    baseline: {
      thinking: options.thinking,
      promptSource: options.candidateThinking ? "working-tree" : "head",
    },
    candidate: {
      thinking: options.candidateThinking ?? options.thinking,
      promptSource: "working-tree",
    },
  };
}

function exactModelChoice<T extends ModelChoice>(
  requested: string,
  models: readonly T[],
): T {
  const normalized = requested.trim().toLowerCase();
  const canonicalMatches = models.filter(
    (model) => `${model.provider}/${model.id}`.toLowerCase() === normalized,
  );
  const idMatches = models.filter(
    (model) => model.id.toLowerCase() === normalized,
  );
  const matches = canonicalMatches.length > 0 ? canonicalMatches : idMatches;
  if (matches.length !== 1) {
    throw new Error(`exact model not found: ${requested}`);
  }
  return matches[0]!;
}

function effectiveThinkingEffort(
  model: ModelChoice,
  thinking: ThinkingLevel,
  arm: "baseline" | "candidate",
): string {
  if (!model.reasoning) {
    if (thinking === "off") {
      return "off";
    }
    throw new Error(
      `${arm} model does not support thinking level: ${thinking}`,
    );
  }
  const mapped = model.thinkingLevelMap?.[thinking];
  if (
    mapped === null ||
    (mapped === undefined && (thinking === "xhigh" || thinking === "max"))
  ) {
    throw new Error(
      `${arm} model does not support thinking level: ${thinking}`,
    );
  }
  return mapped ?? thinking;
}

export function resolveModelComparison<T extends ModelChoice>(
  baselineRequested: string,
  candidateRequested: string,
  thinking: ThinkingLevel,
  models: readonly T[],
): ModelComparisonSelection<T> {
  const baseline = exactModelChoice(baselineRequested, models);
  const candidate = exactModelChoice(candidateRequested, models);
  const baselineResolved = `${baseline.provider}/${baseline.id}`;
  const candidateResolved = `${candidate.provider}/${candidate.id}`;
  if (baselineResolved.toLowerCase() === candidateResolved.toLowerCase()) {
    throw new Error("model comparison arms must resolve to different models");
  }
  const baselineEffort = effectiveThinkingEffort(
    baseline,
    thinking,
    "baseline",
  );
  const candidateEffort = effectiveThinkingEffort(
    candidate,
    thinking,
    "candidate",
  );
  if (baselineEffort !== candidateEffort) {
    throw new Error(
      `effective thinking efforts are not comparable: ${baselineEffort} versus ${candidateEffort}`,
    );
  }
  return {
    baseline,
    candidate,
    comparison: {
      kind: "model",
      baseline: {
        thinking,
        promptSource: "working-tree",
        requestedModel: baselineRequested,
        resolvedModel: baselineResolved,
      },
      candidate: {
        thinking,
        promptSource: "working-tree",
        requestedModel: candidateRequested,
        resolvedModel: candidateResolved,
      },
    },
  };
}

export function modelForVariant<T>(
  models: Pick<
    ModelComparisonSelection<T & ModelChoice>,
    "baseline" | "candidate"
  >,
  variant: EvalVariant,
): T {
  return models[variant];
}

export function validateServiceTierComparison(
  model: { api?: string },
  comparison: Comparison,
): void {
  if (comparison.kind !== "service-tier") {
    return;
  }
  if (model.api !== "openai-codex-responses") {
    throw new Error(
      "service-tier comparison currently requires an openai-codex Responses model",
    );
  }
}

export function validateServiceTierEvidence(
  records: readonly Pick<
    RunRecord,
    "caseId" | "variant" | "repetition" | "payloadServiceTier"
  >[],
  comparison: Comparison,
): void {
  if (comparison.kind !== "service-tier") {
    return;
  }
  for (const record of records) {
    const expected = record.variant === "candidate" ? "priority" : "absent";
    if (record.payloadServiceTier !== expected) {
      throw new Error(
        `invalid service-tier payload evidence for ${record.caseId} ${record.variant} r${record.repetition}: expected ${expected}, got ${record.payloadServiceTier ?? "missing"}`,
      );
    }
  }
}

export function validateReasoningComparison(
  model: ReasoningModelSupport,
  comparison: Comparison,
): void {
  if (comparison.kind !== "reasoning") {
    return;
  }
  if (!model.reasoning) {
    throw new Error("selected model does not support reasoning");
  }

  const baselineLevel = comparison.baseline.thinking;
  const candidateLevel = comparison.candidate.thinking;
  const baselineEffort = model.thinkingLevelMap?.[baselineLevel];
  const candidateEffort = model.thinkingLevelMap?.[candidateLevel];
  if (baselineEffort === null) {
    throw new Error(
      `selected model does not support baseline thinking level: ${baselineLevel}`,
    );
  }
  if (candidateEffort === null) {
    throw new Error(
      `selected model does not support candidate thinking level: ${candidateLevel}`,
    );
  }
  if (
    typeof baselineEffort === "string" &&
    baselineEffort === candidateEffort
  ) {
    throw new Error(
      `${baselineLevel} and ${candidateLevel} map to the same provider effort`,
    );
  }
}

function summaryMarkdown(summary: EvalSummary, comparison: Comparison): string {
  const aggregate = summary.aggregate;
  const baseline = aggregate.baselineMetrics;
  const candidate = aggregate.candidateMetrics;
  let title = "Prompt";
  if (comparison.kind === "reasoning") {
    title = "Reasoning";
  } else if (comparison.kind === "service-tier") {
    title = "Service tier";
  } else if (comparison.kind === "model") {
    title = "Model";
  }
  let baselineLabel = `Baseline (${comparison.baseline.thinking})`;
  let candidateLabel = `Candidate (${comparison.candidate.thinking})`;
  if (comparison.kind === "service-tier") {
    baselineLabel = `Baseline (${comparison.baseline.serviceTier})`;
    candidateLabel = `Candidate (${comparison.candidate.serviceTier})`;
  } else if (comparison.kind === "model") {
    baselineLabel = `Baseline (${comparison.baseline.resolvedModel})`;
    candidateLabel = `Candidate (${comparison.candidate.resolvedModel})`;
  }
  const lines = [
    `# ${title} eval summary`,
    "",
    "Candidate minus baseline. Positive quality/pass deltas are better; negative latency/token/cost deltas are better.",
    "",
    `| Metric | ${baselineLabel} | ${candidateLabel} | Delta |`,
    "| --- | ---: | ---: | ---: |",
    `| Pass rate | ${(aggregate.baselinePassRate * 100).toFixed(1)}% | ${(aggregate.candidatePassRate * 100).toFixed(1)}% | ${signed(aggregate.passRateDelta * 100, 1)} pp |`,
    `| Deterministic score | ${aggregate.baselineScore.toFixed(3)} | ${aggregate.candidateScore.toFixed(3)} | ${signed(aggregate.scoreDelta, 3)} |`,
    `| Input tokens | ${baseline.inputTokens.toFixed(0)} | ${candidate.inputTokens.toFixed(0)} | ${signed(aggregate.inputTokenDelta, 0)} |`,
    `| Output tokens | ${baseline.outputTokens.toFixed(0)} | ${candidate.outputTokens.toFixed(0)} | ${signed(aggregate.outputTokenDelta, 0)} |`,
    `| Reasoning tokens | ${baseline.reasoningTokens.toFixed(0)} | ${candidate.reasoningTokens.toFixed(0)} | ${signed(aggregate.reasoningTokenDelta, 0)} |`,
    `| Cache read tokens | ${baseline.cacheReadTokens.toFixed(0)} | ${candidate.cacheReadTokens.toFixed(0)} | ${signed(aggregate.cacheReadTokenDelta, 0)} |`,
    `| Cache write tokens | ${baseline.cacheWriteTokens.toFixed(0)} | ${candidate.cacheWriteTokens.toFixed(0)} | ${signed(aggregate.cacheWriteTokenDelta, 0)} |`,
    `| Latency | ${baseline.latencyMs.toFixed(0)} ms | ${candidate.latencyMs.toFixed(0)} ms | ${signed(aggregate.latencyMsDelta, 0)} ms |`,
    `| Tool calls | ${baseline.toolCalls.toFixed(1)} | ${candidate.toolCalls.toFixed(1)} | ${signed(aggregate.toolCallDelta, 1)} |`,
    `| Turns | ${baseline.turns.toFixed(1)} | ${candidate.turns.toFixed(1)} | ${signed(aggregate.turnDelta, 1)} |`,
    `| Retries | ${baseline.retries.toFixed(1)} | ${candidate.retries.toFixed(1)} | ${signed(aggregate.retryDelta, 1)} |`,
    `| Cost | ${baseline.costUsd.toFixed(4)} USD | ${candidate.costUsd.toFixed(4)} USD | ${signed(aggregate.costUsdDelta, 4)} USD |`,
    "",
    "## Paired pass-rate delta",
    "",
    pairedSummaryLine(summary.paired),
    "",
    "## Per case",
    "",
    "| Case | Pass delta | Improved / regressed | Pass^k baseline / candidate | Score delta | Input token delta | Latency delta |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
  ];
  for (const [caseId, result] of Object.entries(summary.cases)) {
    const paired = result.paired;
    lines.push(
      `| ${caseId} | ${signed(result.passRateDelta * 100, 1)} pp | ${paired.improvedPairs} / ${paired.regressedPairs} | ${paired.baselineAllPassCases ? "yes" : "no"} / ${paired.candidateAllPassCases ? "yes" : "no"} | ${signed(result.scoreDelta, 3)} | ${signed(result.inputTokenDelta, 0)} | ${signed(result.latencyMsDelta, 0)} ms |`,
    );
  }
  return `${lines.join("\n")}\n`;
}

async function writePromptSnapshot(
  outputDirectory: string,
  variant: EvalVariant,
  path: string,
  content: string,
): Promise<void> {
  const target = join(outputDirectory, "prompts", variant, path);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, content);
}

function dryRunPreview(
  options: CliOptions,
  selectedCases: readonly EvalCase[],
  selectedModel: string,
  comparison: Comparison,
  variantConfigs: ReadonlyMap<string, Record<EvalVariant, VariantConfig>>,
  totalRuns: number,
): string {
  const arms: EvalVariant[] = ["baseline", "candidate"];
  const mode = `${comparison.kind} comparison`;
  const lines = [
    "DRY RUN — no model runtime, credentials, network, fixture copies, or eval artifacts.",
    `Cases (${selectedCases.length}): ${selectedCases.map((evalCase) => evalCase.id).join(", ")}`,
    `Mode: ${mode}`,
  ];
  for (const variant of arms) {
    const arm = comparison[variant];
    const requestedModel = arm.requestedModel ?? selectedModel;
    const serviceTier = arm.serviceTier
      ? `; service tier ${arm.serviceTier}`
      : "";
    lines.push(
      `${variant}: requested ${requestedModel} (unresolved/unverified); effort ${arm.thinking}; prompt ${arm.promptSource}${serviceTier}`,
    );
  }
  lines.push(
    `Repetitions: ${options.repetitions}`,
    `RUNS: ${totalRuns} (${selectedCases.length} case(s) × ${options.repetitions} repetition(s) × ${arms.length} arms)`,
    `MODEL RESPONSE turns: at most ${totalRuns * options.maxTurns} (${totalRuns} runs × maxTurns ${options.maxTurns})`,
    `DETECTION FLOOR: ${detectionFloorMessage(selectedCases.length)}`,
    `maxTurns: ${options.maxTurns} per run; timeout: ${options.timeoutMs} ms per run (abort deadline)`,
    "Transport attempts/retries: not bounded by maxTurns; provider retry behavior is unresolved/unverified.",
  );
  for (const [path, configs] of variantConfigs) {
    const hashes = arms.map(
      (variant) =>
        `${variant} ${comparison[variant].promptSource} sha256=${configs[variant].promptSha256}`,
    );
    lines.push(`Prompt ${path}: ${hashes.join("; ")}`);
  }
  lines.push(
    `Core eval base prompt sha256=${createHash("sha256").update(CORE_EVAL_BASE_PROMPT).digest("hex")}`,
    "Live transmission: evaluated system prompt, case task, conversation messages, tool calls/results, and fixture contents exposed through tools go to each requested model provider.",
    "Cost: unknown; token budget: none.",
  );
  return `${lines.join("\n")}\n`;
}

export async function main(): Promise<void> {
  const options = parseCliOptions(process.argv.slice(2));
  if (options.help) {
    process.stdout.write(
      "Usage: bun run eval:prompts -- [options]\n\nOptions:\n  --case <id> (repeatable)\n  --split dev|test|all (default all; tune on dev, report on test; not with --case)\n  --model <provider/model> (baseline in model comparison)\n  --candidate-model <provider/model> (compare exact models)\n  --extension <path> (repeatable; load a Pi extension that registers a model provider)\n  --thinking <level>\n  --candidate-thinking <level>\n  --compare-service-tier\n  --repetitions <count>\n  --timeout-ms <milliseconds>\n  --max-turns <count>\n  --dry-run (offline approval preview; no model calls or artifacts)\n",
    );
    return;
  }
  const moduleDirectory = fileURLToPath(new URL(".", import.meta.url));
  const repositoryRoot = resolve(moduleDirectory, "../..");
  const corpusPath = join(moduleDirectory, "corpus.json");
  const fixturePath = join(moduleDirectory, "fixtures/sample-project");
  const corpusContent = await readFile(corpusPath, "utf8");
  const corpusSha256 = createHash("sha256").update(corpusContent).digest("hex");
  const standardCorpus = parseCorpus(
    JSON.parse(await readFile(corpusPath, "utf8")),
  );
  if (options.split !== "all" && options.caseIds.length > 0) {
    throw new Error("--split cannot be combined with --case");
  }
  const activeCases = standardCorpus.cases;
  const casesById = new Map(
    activeCases.map((evalCase) => [evalCase.id, evalCase]),
  );
  const unknownCaseIds = options.caseIds.filter(
    (caseId) => !casesById.has(caseId),
  );
  if (unknownCaseIds.length > 0) {
    throw new Error(`unknown eval case: ${unknownCaseIds.join(", ")}`);
  }
  const requestedCaseIds = options.caseIds;
  const selectedCases =
    requestedCaseIds.length > 0
      ? requestedCaseIds.map((caseId) => {
          const evalCase = casesById.get(caseId);
          if (!evalCase) {
            throw new Error(`unknown eval case: ${caseId}`);
          }
          return evalCase;
        })
      : activeCases.filter(
          (evalCase) =>
            options.split === "all" || evalCase.split === options.split,
        );
  const {
    paths: startingChangedPromptPaths,
    stateSha256: startingChangedPromptStateSha256,
  } = await establishChangedPromptSnapshot(repositoryRoot);
  if (options.caseIds.length === 0 && options.split === "all") {
    assertCorpusCoverage(standardCorpus, startingChangedPromptPaths);
  }
  const selectedPromptPaths = [
    ...new Set(selectedCases.map((evalCase) => evalCase.promptPath)),
  ].sort();
  let comparison = createComparison(options);
  const startedFromHead = (
    await gitOutput(repositoryRoot, ["rev-parse", "HEAD"])
  ).trim();
  const candidateDiff = await gitOutput(repositoryRoot, [
    "diff",
    "--binary",
    startedFromHead,
  ]);
  const candidateDiffSha256 = createHash("sha256")
    .update(candidateDiff)
    .digest("hex");
  const candidatePromptStateSha256 = await snapshotPromptCandidates(
    repositoryRoot,
    selectedPromptPaths,
  );

  const selectedModel = options.model;
  const variantConfigs = new Map<string, Record<EvalVariant, VariantConfig>>();
  for (const path of selectedPromptPaths) {
    const pair = await loadPromptPair(repositoryRoot, path, startedFromHead);
    if (
      comparison.kind === "prompt" &&
      pair.baseline.sha256 === pair.candidate.sha256
    ) {
      throw new Error(
        `prompt is unchanged between HEAD and working tree: ${path}`,
      );
    }
    variantConfigs.set(path, createVariantConfigs(pair, options));
  }

  const plannedRuns = planRuns(
    selectedCases.map((evalCase) => evalCase.id),
    options.repetitions,
  );
  const totalCalls = plannedRuns.length;
  if (options.dryRun) {
    process.stdout.write(
      dryRunPreview(
        options,
        selectedCases,
        selectedModel,
        comparison,
        variantConfigs,
        totalCalls,
      ),
    );
    return;
  }
  if (process.env.SUPA_PI_EVAL_FORBID_LIVE === "1") {
    throw new Error("live execution forbidden by SUPA_PI_EVAL_FORBID_LIVE");
  }

  const modelRuntime = await ModelRuntime.create();
  await registerExtensionProviders(
    modelRuntime,
    options.extensionPaths,
    repositoryRoot,
  );
  const modelRegistry = new ModelRegistry(modelRuntime);
  type EvalModel = NonNullable<ReturnType<typeof resolveCliModel>["model"]>;
  let baselineModel: EvalModel;
  let modelComparison: ModelComparisonSelection<EvalModel> | undefined;
  if (options.candidateModel) {
    modelComparison = resolveModelComparison(
      selectedModel,
      options.candidateModel,
      options.thinking,
      [...modelRuntime.getModels()],
    );
    baselineModel = modelComparison.baseline;
    comparison = modelComparison.comparison;
  } else {
    const resolvedModel = resolveCliModel({
      cliModel: selectedModel,
      cliThinking: options.thinking,
      modelRuntime,
    });
    if (resolvedModel.error || !resolvedModel.model) {
      throw new Error(
        resolvedModel.error ?? `model not found: ${selectedModel}`,
      );
    }
    baselineModel = resolvedModel.model;
  }
  validateReasoningComparison(baselineModel, comparison);
  validateServiceTierComparison(baselineModel, comparison);
  const variantModels = modelComparison ?? {
    baseline: baselineModel,
    candidate: baselineModel,
  };
  for (const model of new Set([
    variantModels.baseline,
    variantModels.candidate,
  ])) {
    const auth = await modelRegistry.getApiKeyAndHeaders(model);
    if (auth.ok === false) {
      throw new Error(auth.error);
    }
  }
  process.stdout.write(
    plannedCallMessage(selectedCases.length, options.repetitions),
  );

  const records: RunRecord[] = [];
  for (const plannedRun of plannedRuns) {
    const evalCase = casesById.get(plannedRun.caseId);
    if (!evalCase) {
      throw new Error(`missing planned eval case: ${plannedRun.caseId}`);
    }
    const configs = variantConfigs.get(evalCase.promptPath);
    if (!configs) {
      throw new Error(`missing variant configs: ${evalCase.promptPath}`);
    }
    const { variant, repetition } = plannedRun;
    process.stdout.write(
      `[${records.length + 1}/${totalCalls}] ${evalCase.id} ${variant} r${repetition}\n`,
    );
    const config = configs[variant];
    records.push(
      await runVariant({
        evalCase,
        variant,
        repetition,
        promptContent: config.promptContent,
        promptSha256: config.promptSha256,
        fixturePath,
        model: modelForVariant(variantModels, variant),
        thinking: config.thinking,
        ...(config.serviceTier ? { serviceTier: config.serviceTier } : {}),
        timeoutMs: options.timeoutMs,
        maxTurns: options.maxTurns,
        getApiKey: (provider) => modelRegistry.getApiKeyForProvider(provider),
        // Extension providers live only in this runtime, not pi-ai's global
        // API registry that the agent loop streams through by default.
        ...(options.extensionPaths.length > 0
          ? {
              streamFn: (model, context, streamOptions) =>
                modelRuntime.streamSimple(model, context, streamOptions),
            }
          : {}),
      }),
    );
  }

  const endedAtHead = (
    await gitOutput(repositoryRoot, ["rev-parse", "HEAD"])
  ).trim();
  const endedAtDiff = await gitOutput(repositoryRoot, [
    "diff",
    "--binary",
    startedFromHead,
  ]);
  const endedAtDiffSha256 = createHash("sha256")
    .update(endedAtDiff)
    .digest("hex");
  const endedAtCorpusSha256 = createHash("sha256")
    .update(await readFile(corpusPath, "utf8"))
    .digest("hex");
  const endedAtPromptStateSha256 = await snapshotPromptCandidates(
    repositoryRoot,
    selectedPromptPaths,
  );
  const changedPromptsUnchanged = await changedPromptSnapshotMatches(
    repositoryRoot,
    startingChangedPromptPaths,
    startingChangedPromptStateSha256,
  );
  if (
    endedAtHead !== startedFromHead ||
    endedAtDiffSha256 !== candidateDiffSha256 ||
    endedAtCorpusSha256 !== corpusSha256 ||
    endedAtPromptStateSha256 !== candidatePromptStateSha256 ||
    !changedPromptsUnchanged
  ) {
    throw new Error(
      "repository prompts, HEAD, or eval corpus changed during the run; discard results and rerun",
    );
  }
  validateServiceTierEvidence(records, comparison);
  const timestamp = new Date().toISOString().replaceAll(/[:.]/g, "-");
  const outputDirectory = join(
    repositoryRoot,
    ".pi",
    "evals",
    `${timestamp}-${startedFromHead.slice(0, 8)}`,
  );
  await mkdir(join(outputDirectory, "runs"), { recursive: true });
  for (const [path, configs] of variantConfigs) {
    await writePromptSnapshot(
      outputDirectory,
      "baseline",
      path,
      configs.baseline.promptContent,
    );
    await writePromptSnapshot(
      outputDirectory,
      "candidate",
      path,
      configs.candidate.promptContent,
    );
  }
  for (const record of records) {
    await writeFile(
      join(
        outputDirectory,
        "runs",
        `${record.caseId}-${record.variant}-r${record.repetition}.json`,
      ),
      `${JSON.stringify(record, null, 2)}\n`,
    );
  }
  const summary = createSummary(records);
  const summaryMarkdownContent = summaryMarkdown(summary, comparison);
  const manifest = {
    schemaVersion: 1,
    startedFromHead,
    candidateDiffSha256,
    candidatePromptStateSha256,
    changedPromptPaths: startingChangedPromptPaths,
    changedPromptStateSha256: startingChangedPromptStateSha256,
    corpusSha256,
    coreEvalBasePromptSha256: createHash("sha256")
      .update(CORE_EVAL_BASE_PROMPT)
      .digest("hex"),
    partial: options.caseIds.length > 0 || options.split !== "all",
    split: options.split,
    mode: "paired",
    plannedCalls: totalCalls,
    selectedCases: selectedCases.map((evalCase) => evalCase.id),
    model: `${baselineModel.provider}/${baselineModel.id}`,
    thinking: options.thinking,
    candidateThinking: options.candidateThinking,
    compareServiceTier: options.compareServiceTier,
    comparison,
    repetitions: options.repetitions,
    timeoutMs: options.timeoutMs,
    maxTurns: options.maxTurns,
    completedAt: new Date().toISOString(),
    promptHashes: Object.fromEntries(
      [...variantConfigs].map(([path, configs]) => [
        path,
        {
          baseline: configs.baseline.promptSha256,
          candidate: configs.candidate.promptSha256,
        },
      ]),
    ),
  };
  await Promise.all([
    writeFile(
      join(outputDirectory, "manifest.json"),
      `${JSON.stringify(manifest, null, 2)}\n`,
    ),
    writeFile(
      join(outputDirectory, "summary.json"),
      `${JSON.stringify(summary, null, 2)}\n`,
    ),
    writeFile(join(outputDirectory, "summary.md"), summaryMarkdownContent),
  ]);

  process.stdout.write(
    `\n${summaryMarkdownContent}\nArtifacts: ${outputDirectory}\n`,
  );
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    process.stderr.write(
      `${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exitCode = 1;
  });
}
