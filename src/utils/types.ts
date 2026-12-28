export const DOWNLOAD_BUILD_LIMIT = 10;

export interface Project {
  project: {
    id: string;
    name: string;
  };
  versions: {
    [key: string]: string[];
  };
}

export interface ProjectVersion {
  project_id: string;
  project_name: string;
  version: string;
  builds: number[];
}

export interface VersionBuilds {
  project_id: string;
  project_name: string;
  version: string;
  builds: Build[];
}

export interface VersionFamilyBuilds {
  project_id: string;
  project_name: string;
  version_group: string;
  versions: string[];
  builds: VersionFamilyBuild[];
}

export interface VersionFamilyBuild extends Build {
  project_id: string;
  project_name: string;
  version: string;
}

export type BuildChannel = "ALPHA" | "BETA" | "STABLE" | "RECOMMENDED";

export interface Build {
  id: number;
  time: string;
  channel: BuildChannel;
  commits: BuildChange[];
  downloads: {
    [key: string]: BuildDownload;
  };
}

export interface BuildChange {
  sha: string;
  message: string;
  time: string;
}

export interface BuildDownload {
  name: string;
  checksums: {
    sha256: string;
  };
  size: number;
  url: string;
}

export interface ProjectsResponse {
  projects: Project[];
}

export interface ProjectDescriptor {
  id: string;
  name: string;
  latestStableVersion: string;
  latestExperimentalVersion: string | null;
  latestVersionGroup: string;
}

export interface ProjectProps {
  project: ProjectDescriptor;
}
