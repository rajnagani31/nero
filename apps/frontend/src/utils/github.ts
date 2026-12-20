import { authFetch } from "./auth";

async function githubRequest(path: string, body?: Record<string, string>) {
  const response = await authFetch(`/api/github/${path}`, {
    cache: "no-store",
    ...(body ? {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    } : {}),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    throw new Error(typeof data?.detail === "string" ? data.detail : "Cannot connect GitHub. Please retry.");
  }
  return data;
}

function redirectToGithub(url: unknown) {
  if (typeof url !== "string" || new URL(url).origin !== "https://github.com") {
    throw new Error("Invalid GitHub redirect. Please reconnect.");
  }
  window.location.assign(url);
}

export async function startGithubInstall() {
  redirectToGithub((await githubRequest("install")).url);
}

export async function finishGithubInstall(params: URLSearchParams): Promise<boolean> {
  const state = params.get("state");
  const code = params.get("code");
  const installationId = params.get("installation_id");
  if (!state || params.has("error")) {
    throw new Error("GitHub authorization was cancelled or expired. Please reconnect.");
  }
  if (code) {
    const result = await githubRequest("callback", { code, state });
    if (result.success !== true) throw new Error("Could not verify the GitHub installation.");
    return true;
  }
  if (!installationId) throw new Error("Select a GitHub installation and try again.");
  const result = await githubRequest("authorize", { state, installation_id: installationId });
  redirectToGithub(result.url);
  return false;
}
