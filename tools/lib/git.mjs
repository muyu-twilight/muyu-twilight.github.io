import { spawn } from "node:child_process";
import { closeSync, openSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { AppError } from "./errors.mjs";
import { ROOT } from "./paths.mjs";

function formatResult(result) {
  const parts = [];
  if (result.stdout && result.stdout.trim()) parts.push(result.stdout.trim());
  if (result.stderr && result.stderr.trim()) parts.push(result.stderr.trim());
  if (result.timedOut) parts.push("命令执行超时。");
  if (result.error) parts.push(result.error.message);
  return parts.join("\n").trim() || `git 命令失败，退出码 ${result.code}`;
}

async function captureGit(args, options = {}) {
  const timeoutMs = options.timeoutMs || 180000;
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "muyu-blog-git-"));
  const stdoutPath = path.join(tempDir, "stdout.log");
  const stderrPath = path.join(tempDir, "stderr.log");
  const stdoutFd = openSync(stdoutPath, "w");
  const stderrFd = openSync(stderrPath, "w");

  try {
    const result = await new Promise((resolve) => {
      let done = false;
      let timedOut = false;
      let child;
      try {
        child = spawn("git", args, {
          cwd: ROOT,
          env: {
            ...process.env,
            GIT_TERMINAL_PROMPT: "0",
            GIT_PAGER: "cat",
            ...(options.env || {})
          },
          stdio: ["ignore", stdoutFd, stderrFd],
          windowsHide: true
        });
      } catch (error) {
        resolve({ code: -1, error });
        return;
      }

      const timer = setTimeout(() => {
        timedOut = true;
        try {
          child.kill();
        } catch {
          // 忽略结束进程失败，下面会按超时报告
        }
      }, timeoutMs);

      child.on("error", (error) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve({ code: -1, error });
      });
      child.on("close", (code) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve({ code: typeof code === "number" ? code : -1, timedOut });
      });
    });

    closeSync(stdoutFd);
    closeSync(stderrFd);
    const stdout = await readFile(stdoutPath, "utf8").catch(() => "");
    const stderr = await readFile(stderrPath, "utf8").catch(() => "");
    return { ...result, stdout, stderr };
  } finally {
    await rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

export async function runGit(args, options = {}) {
  return captureGit(args, options);
}

export async function getRepoInfo() {
  const branch = await runGit(["rev-parse", "--abbrev-ref", "HEAD"], { timeoutMs: 15000 });
  if (branch.code !== 0) {
    return { branch: "", remoteUrl: "", upstream: "", ahead: 0, available: false };
  }

  const remote = await runGit(["remote", "get-url", "origin"], { timeoutMs: 15000 });
  const upstream = await runGit(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"], {
    timeoutMs: 15000
  });

  let ahead = 0;
  if (upstream.code === 0 && upstream.stdout.trim()) {
    const count = await runGit(["rev-list", "--count", "@{u}..HEAD"], { timeoutMs: 15000 });
    if (count.code === 0) ahead = Number.parseInt(count.stdout.trim(), 10) || 0;
  }

  return {
    branch: branch.stdout.trim(),
    remoteUrl: remote.code === 0 ? remote.stdout.trim() : "",
    upstream: upstream.code === 0 ? upstream.stdout.trim() : "",
    ahead,
    available: true
  };
}

export async function stageCommitAndPush({ paths, forcePaths = [], message }) {
  if (!Array.isArray(paths) || !paths.length) {
    throw new AppError("没有指定要提交的文件", { status: 500 });
  }

  const add = await runGit(["add", "-A", "--", ...paths]);
  if (add.code !== 0) {
    throw new AppError("内容已生成，但暂存到 Git 失败。请检查 Git 状态后重试。", {
      status: 500,
      stage: "git-add",
      detail: formatResult(add),
      extra: { committed: false }
    });
  }

  if (forcePaths.length) {
    const addUploads = await runGit(["add", "-f", "--", ...forcePaths]);
    if (addUploads.code !== 0) {
      throw new AppError("内容已生成，但暂存图片文件失败。请检查 Git 状态后重试。", {
        status: 500,
        stage: "git-add",
        detail: formatResult(addUploads),
        extra: { committed: false }
      });
    }
  }

  const diff = await runGit(["diff", "--cached", "--quiet"]);
  if (diff.code === 0) {
    return { committed: false, pushed: false, commit: "", output: "没有需要提交的变更。" };
  }
  if (diff.code !== 1) {
    throw new AppError("检查 Git 暂存区失败。", {
      status: 500,
      stage: "git-commit",
      detail: formatResult(diff),
      extra: { committed: false }
    });
  }

  const commit = await runGit(["commit", "-m", message]);
  if (commit.code !== 0) {
    throw new AppError("内容已生成，但 Git 提交失败。请查看详细信息。", {
      status: 500,
      stage: "git-commit",
      detail: formatResult(commit),
      extra: { committed: false }
    });
  }

  const hashResult = await runGit(["rev-parse", "--short", "HEAD"]);
  const commitHash = hashResult.code === 0 ? hashResult.stdout.trim() : "";

  const push = await runGit(["push", "origin", "HEAD"]);
  if (push.code !== 0) {
    throw new AppError(
      "内容已在本地生成并提交，但推送到远端失败。请检查网络、仓库权限或 Git 凭据后，点击“推送待同步提交”重试。",
      {
        status: 502,
        stage: "push",
        detail: formatResult(push),
        extra: { committed: true, commit: commitHash }
      }
    );
  }

  return {
    committed: true,
    pushed: true,
    commit: commitHash,
    output: formatResult(push)
  };
}

export async function pushCurrentHead() {
  const push = await runGit(["push", "origin", "HEAD"]);
  if (push.code !== 0) {
    throw new AppError("推送到远端失败。请检查网络、仓库权限或 Git 凭据。", {
      status: 502,
      stage: "push",
      detail: formatResult(push)
    });
  }
  return {
    pushed: true,
    message: "已把本地提交推送到远端。",
    detail: formatResult(push)
  };
}
