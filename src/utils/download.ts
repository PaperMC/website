import { getLatestBuild, getProject, getVersionBuilds } from "@/utils/fill";
import { getHangarProjects } from "@/utils/hangar";
import { DOWNLOAD_BUILD_LIMIT, type ProjectDescriptor, type Build, type Project } from "@/utils/types";

export const DOWNLOAD_PROJECT_IDS = ["paper", "velocity", "waterfall", "folia"] as const;
export type DownloadProjectId = (typeof DOWNLOAD_PROJECT_IDS)[number];

const DOWNLOAD_PROJECT_ID_SET: ReadonlySet<string> = new Set(DOWNLOAD_PROJECT_IDS);

export function isDownloadProjectId(value: unknown): value is DownloadProjectId {
  return typeof value === "string" && DOWNLOAD_PROJECT_ID_SET.has(value);
}

export type ProjectDescriptorOrError = { error?: string; value?: ProjectDescriptor };
export type ProjectBuildsOrError = { error?: string; value?: { latest?: Build; builds: Build[] } };
export type DownloadsPageData = {
  projectResult: ProjectDescriptorOrError;
  stableBuildsResult: ProjectBuildsOrError;
  experimentalBuildsResult: ProjectBuildsOrError | null;
};

export function downloadsPageDataKvKey(projectId: string) {
  return `downloads:${projectId}`;
}

export const PAPER_TERMINAL_VERSION_KEY = "terminal:paper:stable-version";
const TERMINAL_VERSION_TTL_SECONDS = 60 * 60;

function limitBuildHistory(result: ProjectBuildsOrError): ProjectBuildsOrError {
  if (!result.value || result.value.builds.length <= DOWNLOAD_BUILD_LIMIT) return result;
  return { ...result, value: { ...result.value, builds: result.value.builds.slice(0, DOWNLOAD_BUILD_LIMIT) } };
}

function limitPageBuildHistory(data: DownloadsPageData): DownloadsPageData {
  return {
    ...data,
    stableBuildsResult: limitBuildHistory(data.stableBuildsResult),
    experimentalBuildsResult: data.experimentalBuildsResult ? limitBuildHistory(data.experimentalBuildsResult) : null,
  };
}

export async function getCachedPaperStableVersion(kv: KVNamespace): Promise<string | null> {
  const version = await kv.get(PAPER_TERMINAL_VERSION_KEY);
  if (version) return version;

  const cached = await kv.get(downloadsPageDataKvKey("paper"));
  if (cached === null) return null;
  const pageData: DownloadsPageData = JSON.parse(cached);
  return pageData.projectResult.value?.latestStableVersion || null;
}

export async function refreshDownloadsPageCache(projectId: string, kv: KVNamespace): Promise<void> {
  const data = await fetchDownloadsPageData(projectId);
  if (
    data.projectResult.error === undefined &&
    data.stableBuildsResult.error === undefined &&
    data.experimentalBuildsResult?.error === undefined
  ) {
    await kv.put(downloadsPageDataKvKey(projectId), JSON.stringify(data));

    const stableVersion = data.projectResult.value?.latestStableVersion;
    if (projectId === "paper" && stableVersion) {
      try {
        await kv.put(PAPER_TERMINAL_VERSION_KEY, stableVersion, { expirationTtl: TERMINAL_VERSION_TTL_SECONDS });
      } catch (error) {
        console.warn("Failed to refresh Paper terminal version:", error);
      }
    }
  }
}

export async function fetchDownloadsPageData(projectId: string, kv?: KVNamespace): Promise<DownloadsPageData> {
  if (kv) {
    const cachedString = await kv.get(downloadsPageDataKvKey(projectId));
    if (cachedString !== null) {
      const data = JSON.parse(cachedString);
      if (data.projectResult && data.stableBuildsResult) {
        return limitPageBuildHistory(data);
      }
    }
  }

  const projectResult = await getProjectDescriptorOrError(projectId);
  let stableBuildsResultPromise: Promise<ProjectBuildsOrError> | null = null;
  let experimentalBuildsResultPromise: Promise<ProjectBuildsOrError> | null = null;
  if (projectResult.value) {
    stableBuildsResultPromise = fetchBuildsOrError(projectId, projectResult.value.latestStableVersion);
    if (projectResult.value.latestExperimentalVersion) {
      experimentalBuildsResultPromise = fetchBuildsOrError(projectId, projectResult.value.latestExperimentalVersion);
    }
  } else {
    stableBuildsResultPromise = Promise.resolve({ error: projectResult.error });
    experimentalBuildsResultPromise = Promise.resolve({ error: projectResult.error });
  }

  const [stableBuildsResult, experimentalBuildsResult] = await Promise.all([stableBuildsResultPromise, experimentalBuildsResultPromise]);

  return { projectResult, stableBuildsResult, experimentalBuildsResult };
}

export async function fetchBuildsOrError(projectId: string, versionId: string): Promise<ProjectBuildsOrError> {
  try {
    const res = await getVersionBuilds(projectId, versionId);
    const builds = Array.isArray(res) ? res.slice(0, DOWNLOAD_BUILD_LIMIT) : [];
    const latestBuild = builds[0] || undefined;
    return { value: { latest: latestBuild, builds } };
  } catch (e) {
    return { error: `Failed to load builds for ${projectId} ${versionId}: ${e}` };
  }
}

export async function getProjectDescriptorOrError(id: string): Promise<ProjectDescriptorOrError> {
  try {
    const result = await getProjectDescriptor(id);
    if (result == null) {
      return { error: `Project ${id} not found` };
    }
    return { value: result };
  } catch (error) {
    return { error: `Failed to fetch project ${id}: ${error}` };
  }
}

const preReleaseRegex = /-pre|-rc/;

async function findStableAndExperimentalVersions(
  project: Project
): Promise<{ latestStableVersion: string; latestExperimentalVersion: string | null }> {
  const flattenedVersions = Object.values(project.versions).flat().reverse();
  let latestStableVersion = flattenedVersions[flattenedVersions.length - 1];

  // Check for stable builds
  for (let i = flattenedVersions.length - 1; i >= 0; i--) {
    if (preReleaseRegex.test(flattenedVersions[i])) continue; // Skip pre-release versions
    try {
      const build = await getLatestBuild(project.project.id, flattenedVersions[i]);
      if (build !== null && (build.channel === "STABLE" || build.channel === "RECOMMENDED")) {
        latestStableVersion = flattenedVersions[i];
        break;
      }
    } catch {
      // Continue to next version if this one fails
    }
  }

  const latestExperimentalVersion =
    latestStableVersion !== flattenedVersions[flattenedVersions.length - 1] ? flattenedVersions[flattenedVersions.length - 1] : null;

  return { latestStableVersion, latestExperimentalVersion };
}

export async function getProjectDescriptor(id: string): Promise<ProjectDescriptor | null> {
  try {
    const projectData = await getProject(id);
    const { latestStableVersion, latestExperimentalVersion } = await findStableAndExperimentalVersions(projectData);

    return {
      id,
      name: projectData.project.name,
      latestStableVersion,
      latestExperimentalVersion,
      latestVersionGroup: Object.keys(projectData.versions)[0],
    };
  } catch (error) {
    console.error(`Failed to fetch project ${id}:`, error);
    return null;
  }
}

export async function getProjectDescriptorWithHangar(id: string): Promise<{ project: ProjectDescriptor; hangarCount: number } | null> {
  try {
    const [projectData, hangarData] = await Promise.all([getProject(id), getHangarProjects(id)]);

    const { latestStableVersion, latestExperimentalVersion } = await findStableAndExperimentalVersions(projectData);

    return {
      project: {
        id,
        name: projectData.project.name,
        latestStableVersion,
        latestExperimentalVersion,
        latestVersionGroup: Object.keys(projectData.versions)[0],
      },
      hangarCount: hangarData?.pagination?.count || 0,
    };
  } catch (error) {
    console.error(`Failed to fetch project ${id}:`, error);
    return null;
  }
}
