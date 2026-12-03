/**
 * Persistencia durable fuera del filesystem efímero de Render.
 * Fuente de verdad: rama GitHub (por defecto `persistent-data`).
 * Caché local: backend/data/* para lecturas rápidas.
 *
 * Env:
 *   GITHUB_DATA_TOKEN  — token con permiso contents:write
 *   GITHUB_DATA_REPO   — owner/repo (default: basiliorequelo/go-dashboard)
 *   GITHUB_DATA_BRANCH — rama de datos (default: persistent-data)
 */

const DEFAULT_REPO = "basiliorequelo/go-dashboard";
const DEFAULT_BRANCH = "persistent-data";

type GhFile = {
  content: string;
  sha: string;
};

function config() {
  const token = process.env.GITHUB_DATA_TOKEN?.trim() || "";
  const repo = process.env.GITHUB_DATA_REPO?.trim() || DEFAULT_REPO;
  const branch = process.env.GITHUB_DATA_BRANCH?.trim() || DEFAULT_BRANCH;
  return { token, repo, branch, enabled: Boolean(token) };
}

export function persistentStoreEnabled() {
  return config().enabled;
}

async function gh<T>(
  path: string,
  init?: RequestInit & { raw?: boolean },
): Promise<T | null> {
  const { token, repo } = config();
  if (!token) return null;
  const response = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init?.headers ?? {}),
    },
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`GitHub ${response.status}: ${body.slice(0, 300)}`);
  }
  return (await response.json()) as T;
}

export async function remoteGetFile(repoPath: string): Promise<GhFile | null> {
  const { branch } = config();
  const data = await gh<{
    content?: string;
    encoding?: string;
    sha: string;
  }>(
    `/contents/${repoPath.replace(/^\/+/, "")}?ref=${encodeURIComponent(branch)}`,
  );
  if (!data?.content || data.encoding !== "base64") return null;
  return {
    content: Buffer.from(data.content.replace(/\n/g, ""), "base64").toString(
      "utf8",
    ),
    sha: data.sha,
  };
}

export async function remotePutFile(
  repoPath: string,
  content: string,
  message: string,
): Promise<void> {
  const { branch, enabled } = config();
  if (!enabled) return;
  const clean = repoPath.replace(/^\/+/, "");
  const existing = await remoteGetFile(clean);
  await gh(`/contents/${clean}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message,
      content: Buffer.from(content, "utf8").toString("base64"),
      branch,
      ...(existing?.sha ? { sha: existing.sha } : {}),
    }),
  });
}

export async function remoteDeleteFile(
  repoPath: string,
  message: string,
): Promise<void> {
  const { branch, enabled } = config();
  if (!enabled) return;
  const clean = repoPath.replace(/^\/+/, "");
  const existing = await remoteGetFile(clean);
  if (!existing) return;
  await gh(`/contents/${clean}`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message,
      branch,
      sha: existing.sha,
    }),
  });
}

export async function remoteListQuadrantFiles(): Promise<string[]> {
  const { branch, enabled } = config();
  if (!enabled) return [];
  const data = await gh<Array<{ name: string; type: string }>>(
    `/contents/backend/data/quadrants?ref=${encodeURIComponent(branch)}`,
  );
  if (!Array.isArray(data)) return [];
  return data
    .filter((row) => row.type === "file" && /^\d{4}-W\d{2}\.json$/.test(row.name))
    .map((row) => row.name);
}

let hydratePromise: Promise<void> | null = null;

/** Trae cuadrantes y gastos fijos remotos a la caché local (una vez por proceso). */
export async function hydrateLocalData(options: {
  quadrantsDir: string;
  fixedExpensesFile: string;
  writeFile: (path: string, content: string) => Promise<void>;
  mkdir: (path: string) => Promise<void>;
}): Promise<void> {
  if (!config().enabled) return;
  if (!hydratePromise) {
    hydratePromise = (async () => {
      await options.mkdir(options.quadrantsDir);
      const names = await remoteListQuadrantFiles();
      for (const name of names) {
        const file = await remoteGetFile(`backend/data/quadrants/${name}`);
        if (!file) continue;
        await options.writeFile(
          `${options.quadrantsDir.replace(/\/$/, "")}/${name}`,
          file.content.endsWith("\n") ? file.content : `${file.content}\n`,
        );
      }
      const expenses = await remoteGetFile("backend/data/fixed-expenses.json");
      if (expenses) {
        await options.writeFile(
          options.fixedExpensesFile,
          expenses.content.endsWith("\n")
            ? expenses.content
            : `${expenses.content}\n`,
        );
      }
    })().catch((error) => {
      hydratePromise = null;
      console.error("[persistent-store] hydrate failed", error);
      throw error;
    });
  }
  await hydratePromise;
}
